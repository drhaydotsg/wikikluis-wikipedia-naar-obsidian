import crypto from 'node:crypto';
import type {Request} from 'express';

export type AnalyticsEventName =
  | 'zip_download'
  | 'json_export'
  | 'folder_link'
  | 'dashboard_open'
  | 'dashboard_export'
  | 'share_link';

export const ALLOWED_ANALYTICS_EVENTS = new Set<AnalyticsEventName>([
  'zip_download',
  'json_export',
  'folder_link',
  'dashboard_open',
  'dashboard_export',
  'share_link',
]);

export interface ActivityEntry {
  id: string;
  at: string;
  type: string;
  summary: string;
  visitorTag: string;
}

export interface BackendAnalyticsSnapshot {
  startedAt: string;
  uptimeSeconds: number;
  activeVisitors15m: number;
  uniqueVisitorsTotal: number;
  pageViews: number;
  vaultsGenerated: number;
  failedGenerations: number;
  totalArticlesServed: number;
  totalBytesGenerated: number;
  aiSuggestionsTotal: number;
  aiNicheSuggestions: number;
  sizeBreakdown: {compact: number; standard: number; deep: number};
  eventCounts: Record<AnalyticsEventName, number>;
  topTopics: Array<{topic: string; count: number}>;
  recentActivity: ActivityEntry[];
}

const DISCORD_WEBHOOK_HOSTS = new Set([
  'discord.com',
  'discordapp.com',
  'ptb.discord.com',
  'canary.discord.com',
]);

const MAX_RECENT_ACTIVITY = 24;
const ACTIVE_WINDOW_MS = 15 * 60 * 1000;
const HOURLY_INTERVAL_MS = 60 * 60 * 1000;
const VISITOR_SALT = crypto.randomBytes(16).toString('hex');

let lastLiveWebhookMs = 0;
let hourlyTimer: NodeJS.Timeout | null = null;

// Ephemeral anonymized analytics state
const startedAt = new Date().toISOString();
const startedAtMs = Date.now();
const visitorLastSeen = new Map<string, number>();
const topicCounts = new Map<string, number>();
const recentActivity: ActivityEntry[] = [];
const rateLimitMap = new Map<string, {count: number; resetAt: number}>();

let pageViews = 0;
let vaultsGenerated = 0;
let failedGenerations = 0;
let totalArticlesServed = 0;
let totalBytesGenerated = 0;
let aiSuggestionsTotal = 0;
let aiNicheSuggestions = 0;
const sizeBreakdown = {compact: 0, standard: 0, deep: 0};
const eventCounts: Record<AnalyticsEventName, number> = {
  zip_download: 0,
  json_export: 0,
  folder_link: 0,
  dashboard_open: 0,
  dashboard_export: 0,
  share_link: 0,
};

export function sanitizeDiscordText(input: string, maxLen = 140): string {
  return input
    .replace(/@everyone/gi, '@\u200beveryone')
    .replace(/@here/gi, '@\u200bhere')
    .replace(/<@[!&]?\d+>/g, '[mention]')
    .replace(/[\r\n\t]+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

export function parseAndValidateDiscordWebhookUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 300) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:') return null;
  if (parsed.username || parsed.password || parsed.port) return null;
  if (!DISCORD_WEBHOOK_HOSTS.has(parsed.hostname.toLowerCase())) return null;

  if (!/^\/api\/webhooks\/\d{10,25}\/[A-Za-z0-9_-]{20,120}$/.test(parsed.pathname)) {
    return null;
  }

  return `https://${parsed.hostname.toLowerCase()}${parsed.pathname}`;
}

function getEnvWebhookUrl(): string | null {
  const envRaw = process.env.DISCORD_WEBHOOK_URL?.trim() || '';
  if (!envRaw) return null;
  return parseAndValidateDiscordWebhookUrl(envRaw);
}

export function getVisitorTag(req: Request): string {
  const ip =
    (typeof req.headers['x-forwarded-for'] === 'string'
      ? req.headers['x-forwarded-for'].split(',')[0].trim()
      : req.ip) || 'unknown';
  const ua = typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : '';
  const digest = crypto
    .createHash('sha256')
    .update(`${VISITOR_SALT}:${ip}:${ua}`)
    .digest('hex');
  return digest.slice(0, 6).toUpperCase();
}

export function checkPublicRateLimit(req: Request, maxPerMinute = 45): boolean {
  const key = getVisitorTag(req);
  const now = Date.now();
  const existing = rateLimitMap.get(key);
  if (!existing || now > existing.resetAt) {
    rateLimitMap.set(key, {count: 1, resetAt: now + 60_000});
    return true;
  }
  if (existing.count >= maxPerMinute) {
    return false;
  }
  existing.count += 1;
  return true;
}

function pushActivity(type: string, summary: string, visitorTag: string): void {
  recentActivity.unshift({
    id: crypto.randomUUID(),
    at: new Date().toISOString(),
    type,
    summary: sanitizeDiscordText(summary, 120),
    visitorTag,
  });
  if (recentActivity.length > MAX_RECENT_ACTIVITY) {
    recentActivity.length = MAX_RECENT_ACTIVITY;
  }
}

function touchVisitor(visitorTag: string): void {
  visitorLastSeen.set(visitorTag, Date.now());
  if (visitorLastSeen.size > 10_000) {
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    for (const [tag, seenAt] of visitorLastSeen.entries()) {
      if (seenAt < cutoff) visitorLastSeen.delete(tag);
    }
  }
}

export function recordVisit(req: Request): void {
  const tag = getVisitorTag(req);
  touchVisitor(tag);
  pageViews += 1;
}

export function recordClientEvent(
  req: Request,
  event: AnalyticsEventName,
  detail?: string,
): void {
  const tag = getVisitorTag(req);
  touchVisitor(tag);
  eventCounts[event] += 1;

  const labels: Record<AnalyticsEventName, string> = {
    zip_download: 'Bundel (.zip) gedownload',
    json_export: 'Back-up (.json) geëxporteerd',
    folder_link: 'Lokale Obsidian-map gekoppeld',
    dashboard_open: 'Obsidian Dashboard geopend',
    dashboard_export: 'Dashboard.md geëxporteerd',
    share_link: 'Wachtrij-link gedeeld',
  };

  const detailClean = detail ? sanitizeDiscordText(detail, 60) : '';
  pushActivity(
    event,
    detailClean ? `${labels[event]} (${detailClean})` : labels[event],
    tag,
  );
}

export function recordAiSuggestion(
  req: Request,
  mode: 'mixed' | 'niche',
  theme?: string,
): void {
  const tag = getVisitorTag(req);
  touchVisitor(tag);
  aiSuggestionsTotal += 1;
  if (mode === 'niche') aiNicheSuggestions += 1;

  const summary = theme
    ? `AI-suggestie (${mode}): ${theme}`
    : `AI-suggestie (${mode})`;
  pushActivity('ai_suggest', summary, tag);
}

export function recordVaultGenerated(
  req: Request,
  info: {
    topic: string;
    size: 'compact' | 'standard' | 'deep';
    articlesCount: number;
    bytes: number;
  },
): void {
  const tag = getVisitorTag(req);
  touchVisitor(tag);
  vaultsGenerated += 1;
  totalArticlesServed += info.articlesCount;
  totalBytesGenerated += info.bytes;
  sizeBreakdown[info.size] += 1;

  const cleanTopic = sanitizeDiscordText(info.topic, 80);
  if (cleanTopic) {
    topicCounts.set(cleanTopic, (topicCounts.get(cleanTopic) || 0) + 1);
  }

  pushActivity(
    'vault_generated',
    `${cleanTopic} (${info.articlesCount} art. · ${(info.bytes / 1024).toFixed(0)} KB)`,
    tag,
  );

  void sendLiveDiscordEvent({
    title: 'Nieuwe Obsidian-kluis gegenereerd',
    description: `Onderwerp **${cleanTopic}** gegenereerd door bezoeker \`#${tag}\`.`,
    color: 0x4f46e5,
    fields: [
      {name: 'Artikelen', value: `${info.articlesCount}`, inline: true},
      {name: 'Formaat', value: info.size, inline: true},
      {name: 'Grootte', value: `${(info.bytes / 1024).toFixed(1)} KB`, inline: true},
    ],
  });
}

export function recordGenerationError(
  req: Request,
  topic: string,
  errorMessage: string,
): void {
  const tag = getVisitorTag(req);
  touchVisitor(tag);
  failedGenerations += 1;
  const cleanTopic = sanitizeDiscordText(topic, 60);
  const cleanErr = sanitizeDiscordText(errorMessage, 120);
  pushActivity('vault_error', `Fout bij "${cleanTopic}": ${cleanErr}`, tag);

  void sendLiveDiscordEvent({
    title: 'Fout bij genereren',
    description: `Onderwerp **${cleanTopic}** mislukte voor bezoeker \`#${tag}\`.`,
    color: 0xdc2626,
    fields: [{name: 'Melding', value: cleanErr || 'Onbekende fout', inline: false}],
  });
}

export function getAnalyticsSnapshot(): BackendAnalyticsSnapshot {
  const now = Date.now();
  let active15m = 0;
  for (const seenAt of visitorLastSeen.values()) {
    if (now - seenAt <= ACTIVE_WINDOW_MS) {
      active15m += 1;
    }
  }

  const topTopics = Array.from(topicCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([topic, count]) => ({topic, count}));

  return {
    startedAt,
    uptimeSeconds: Math.floor((now - startedAtMs) / 1000),
    activeVisitors15m: active15m,
    uniqueVisitorsTotal: visitorLastSeen.size,
    pageViews,
    vaultsGenerated,
    failedGenerations,
    totalArticlesServed,
    totalBytesGenerated,
    aiSuggestionsTotal,
    aiNicheSuggestions,
    sizeBreakdown: {...sizeBreakdown},
    eventCounts: {...eventCounts},
    topTopics,
    recentActivity: [...recentActivity],
  };
}

export function buildDiscordStatsEmbed(snapshot = getAnalyticsSnapshot()) {
  const mb = (snapshot.totalBytesGenerated / (1024 * 1024)).toFixed(2);
  const topTopicsStr =
    snapshot.topTopics.length > 0
      ? snapshot.topTopics
          .slice(0, 5)
          .map((t, i) => `${i + 1}. **${t.topic}** (${t.count}×)`)
          .join('\n')
      : 'Nog geen onderwerpen gegenereerd.';

  const hours = Math.floor(snapshot.uptimeSeconds / 3600);
  const mins = Math.floor((snapshot.uptimeSeconds % 3600) / 60);

  return {
    title: 'WikiKluis — Live Backend Statistieken (Elk uur)',
    description: 'Actueel overzicht van eindgebruikers en gegenereerde kluizen.',
    color: 0x4f46e5,
    fields: [
      {
        name: 'Bezoekers',
        value: `Actief (15m): **${snapshot.activeVisitors15m}**\nUniek totaal: **${snapshot.uniqueVisitorsTotal}**\nBezoeken: **${snapshot.pageViews}**`,
        inline: true,
      },
      {
        name: 'Gegenereerd',
        value: `Kluizen: **${snapshot.vaultsGenerated}**\nArtikelen: **${snapshot.totalArticlesServed}**\nData: **${mb} MB**`,
        inline: true,
      },
      {
        name: 'Gebruik & Exports',
        value: `AI-suggesties: **${snapshot.aiSuggestionsTotal}**\nZIP downloads: **${snapshot.eventCounts.zip_download}**\nMap-koppelingen: **${snapshot.eventCounts.folder_link}**`,
        inline: true,
      },
      {
        name: 'Populairste Onderwerpen',
        value: topTopicsStr,
        inline: false,
      },
    ],
    footer: {
      text: `WikiKluis Server · Uptime ${hours}u ${mins}m · Fouten: ${snapshot.failedGenerations}`,
    },
    timestamp: new Date().toISOString(),
  };
}

async function postToDiscordWebhook(payload: {
  embeds: unknown[];
}): Promise<{ok: boolean; error?: string}> {
  const url = getEnvWebhookUrl();
  if (!url) {
    return {ok: false, error: 'DISCORD_WEBHOOK_URL niet geconfigureerd.'};
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6000);
    const response = await fetch(url, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        username: 'WikiKluis Statistieken',
        embeds: payload.embeds,
      }),
      signal: controller.signal,
    });
    clearTimeout(timeout);

    if (!response.ok) {
      return {ok: false, error: `Discord gaf status ${response.status}.`};
    }

    return {ok: true};
  } catch (err: unknown) {
    return {
      ok: false,
      error:
        err instanceof Error ? err.message : 'Verbinding met Discord mislukt.',
    };
  }
}

async function sendLiveDiscordEvent(embed: {
  title: string;
  description: string;
  color: number;
  fields?: Array<{name: string; value: string; inline?: boolean}>;
}): Promise<void> {
  if (!getEnvWebhookUrl()) return;

  const now = Date.now();
  if (now - lastLiveWebhookMs < 4000) return;
  lastLiveWebhookMs = now;

  await postToDiscordWebhook({
    embeds: [
      {
        ...embed,
        footer: {text: 'WikiKluis Live Backend'},
        timestamp: new Date().toISOString(),
      },
    ],
  });
}

export async function sendStatsDigestToDiscord(): Promise<{
  ok: boolean;
  error?: string;
}> {
  return postToDiscordWebhook({
    embeds: [buildDiscordStatsEmbed()],
  });
}

export function startHourlyDiscordStatsJob(): void {
  if (hourlyTimer) {
    clearInterval(hourlyTimer);
    hourlyTimer = null;
  }

  hourlyTimer = setInterval(() => {
    if (getEnvWebhookUrl()) {
      void sendStatsDigestToDiscord();
    }
  }, HOURLY_INTERVAL_MS);
  hourlyTimer.unref?.();
}

// ============================================================
// Discord Slash Command Ed25519 Signature Verification (Node native crypto)
// ============================================================

export function verifyDiscordEd25519Signature(
  rawBody: Buffer,
  signatureHex: string,
  timestamp: string,
  publicKeyHex: string,
): boolean {
  try {
    if (
      !/^[0-9a-f]{128}$/i.test(signatureHex) ||
      !/^[0-9a-f]{64}$/i.test(publicKeyHex) ||
      !timestamp
    ) {
      return false;
    }
    const spkiPrefix = Buffer.from('302a300506032b6570032100', 'hex');
    const pubKeyDer = Buffer.concat([
      spkiPrefix,
      Buffer.from(publicKeyHex, 'hex'),
    ]);
    const keyObject = crypto.createPublicKey({
      key: pubKeyDer,
      format: 'der',
      type: 'spki',
    });

    const message = Buffer.concat([Buffer.from(timestamp, 'utf8'), rawBody]);
    const signature = Buffer.from(signatureHex, 'hex');
    return crypto.verify(null, message, keyObject, signature);
  } catch {
    return false;
  }
}
