import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import path from 'path';
import {fileURLToPath} from 'url';
import {GoogleGenAI, Type} from '@google/genai';
import type {
  GenerationProgressEvent,
  OnThisDayEvent,
  OnThisDayResponse,
  TextDetail,
  TopicBreadth,
  VaultFile,
  VaultResult,
  VaultSize,
} from './src/types/vault.ts';
import {
  ALLOWED_ANALYTICS_EVENTS,
  buildDiscordStatsEmbed,
  checkPublicRateLimit,
  recordAiSuggestion,
  recordClientEvent,
  recordGenerationError,
  recordVaultGenerated,
  recordVisit,
  startHourlyDiscordStatsJob,
  verifyDiscordEd25519Signature,
  type AnalyticsEventName,
} from './server/discordAnalytics.ts';

const resolvedDirname =
  typeof __dirname !== 'undefined'
    ? __dirname
    : path.dirname(fileURLToPath(import.meta.url));

const PORT = Number(process.env.PORT || 3000);
const WIKI_API = 'https://nl.wikipedia.org/w/api.php';
const WIKI_USER_AGENT =
  'WikiKluis/1.0 (https://nl.wikipedia.org/wiki/Wikipedia:Gebruikersportaal; wikikluis-app@example.org)';

const wikiArticleCache = new Map<string, WikiArticleData>();
let wikiLastCallMs = 0;
let wikiQueue: Promise<unknown> = Promise.resolve();

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

interface TaxonomySubcategory {
  name: string;
  description: string;
  topics: string[];
}

interface TaxonomyCategory {
  name: string;
  description: string;
  subcategories: TaxonomySubcategory[];
}

interface TaxonomyPlan {
  rootFolder: string;
  categories: TaxonomyCategory[];
}

interface WikiArticleData {
  requestedTitle: string;
  canonicalTitle: string;
  url: string;
  extract: string;
}

function sanitizeSegment(input: string): string {
  return input
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
}

function toTagSlug(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

function countWords(text: string): number {
  const cleaned = text.trim();
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).length;
}

function cleanWikiPlainText(rawText: string): string {
  const lines = rawText.split('\n');
  const output: string[] = [];
  const stopSections = new Set([
    'zie ook',
    'externe links',
    'externe link',
    'referenties',
    'bronnen',
    'bronnen, noten en/of referenties',
    'noten',
    'literatuur',
    'voetnoten',
    'verder lezen',
  ]);

  let skipping = false;

  for (const line of lines) {
    const headingMatch = line.match(/^(=+)\s*(.+?)\s*\1$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const title = headingMatch[2].trim();
      const lower = title.toLowerCase();

      if (level === 2 && stopSections.has(lower)) {
        skipping = true;
        continue;
      }

      if (level === 2) {
        skipping = false;
      }

      if (!skipping) {
        const mdLevel = Math.min(Math.max(level, 2), 4);
        output.push('');
        output.push(`${'#'.repeat(mdLevel)} ${title}`);
        output.push('');
      }
      continue;
    }

    if (!skipping) {
      // Remove residual citation markers like [1], [2], [bron?]
      const cleanedLine = line
        .replace(/\[\d+\]/g, '')
        .replace(/\[bron\?\]/gi, '')
        .replace(/\[bewerken\]/gi, '')
        .replace(/\s{2,}/g, ' ')
        .trimEnd();
      output.push(cleanedLine);
    }
  }

  return output
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function injectCrossLinks(
  markdownBody: string,
  selfTitle: string,
  allTitles: string[],
): {text: string; linkedTitles: string[]} {
  const candidates = allTitles
    .filter((t) => t.toLowerCase() !== selfTitle.toLowerCase() && t.length >= 4)
    .sort((a, b) => b.length - a.length);

  const linkedSet = new Set<string>();
  const lines = markdownBody.split('\n');

  const processedLines = lines.map((line) => {
    if (line.startsWith('#') || line.trim().length === 0) {
      return line;
    }

    let current = line;
    for (const target of candidates) {
      if (linkedSet.has(target)) continue;
      // Avoid matching inside existing [[...]] wikilinks
      const pattern = new RegExp(
        `(?<!\\[\\[)(?<![\\p{L}\\p{N}_-])(${escapeRegExp(target)})(?![\\p{L}\\p{N}_-])(?!\\]\\])`,
        'iu',
      );
      if (pattern.test(current)) {
        current = current.replace(pattern, `[[${target}|$1]]`);
        linkedSet.add(target);
      }
    }
    return current;
  });

  return {
    text: processedLines.join('\n'),
    linkedTitles: Array.from(linkedSet),
  };
}

async function fetchWikiJson(params: Record<string, string>): Promise<any> {
  const url = new URL(WIKI_API);
  url.searchParams.set('format', 'json');
  url.searchParams.set('formatversion', '2');
  for (const [k, v] of Object.entries(params)) {
    url.searchParams.set(k, v);
  }

  const execute = async (): Promise<any> => {
    const maxAttempts = 4;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const elapsed = Date.now() - wikiLastCallMs;
      if (elapsed < 300) {
        await sleep(300 - elapsed);
      }
      wikiLastCallMs = Date.now();

      const res = await fetch(url.toString(), {
        headers: {
          'User-Agent': WIKI_USER_AGENT,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(15_000),
      });

      if (res.status === 429 || res.status === 503) {
        if (attempt === maxAttempts - 1) {
          throw new Error(
            'Wikipedia API beperkt tijdelijk het aantal verzoeken (status 429). Wacht een paar seconden en probeer het opnieuw.',
          );
        }
        const retryAfterRaw = res.headers.get('retry-after');
        const retrySeconds = retryAfterRaw ? Number(retryAfterRaw) : NaN;
        const waitMs = Number.isFinite(retrySeconds)
          ? Math.min(12000, Math.max(1500, retrySeconds * 1000))
          : 2000 * (attempt + 1);
        await sleep(waitMs);
        continue;
      }

      if (!res.ok) {
        throw new Error(`Wikipedia API gaf status ${res.status}`);
      }
      return res.json();
    }
  };

  const nextTask = wikiQueue.then(execute, execute);
  wikiQueue = nextTask.catch(() => undefined);
  return nextTask;
}

async function searchWikiTitles(query: string, limit = 10): Promise<string[]> {
  try {
    const data = await fetchWikiJson({
      action: 'query',
      list: 'search',
      srsearch: query,
      srlimit: String(limit),
      srnamespace: '0',
    });
    const results = data?.query?.search;
    if (!Array.isArray(results)) return [];
    return results.map((r: {title: string}) => r.title).filter(Boolean);
  } catch {
    return [];
  }
}

async function fetchCategoryMembers(categoryName: string, limit = 30): Promise<string[]> {
  const normalized = categoryName.startsWith('Categorie:')
    ? categoryName
    : `Categorie:${categoryName}`;
  try {
    const data = await fetchWikiJson({
      action: 'query',
      list: 'categorymembers',
      cmtitle: normalized,
      cmtype: 'page',
      cmlimit: String(limit),
    });
    const members = data?.query?.categorymembers;
    if (!Array.isArray(members)) return [];
    return members.map((m: {title: string}) => m.title).filter(Boolean);
  } catch {
    return [];
  }
}

async function fetchRandomWikiTitles(limit = 10): Promise<string[]> {
  try {
    const data = await fetchWikiJson({
      action: 'query',
      list: 'random',
      rnnamespace: '0',
      rnlimit: String(limit),
    });
    const items = data?.query?.random;
    if (!Array.isArray(items)) return [];
    return items.map((r: {title: string}) => r.title).filter(Boolean);
  } catch {
    return [];
  }
}

async function fetchWikiIntroBatch(
  titles: string[],
): Promise<Map<string, WikiArticleData>> {
  const resolvedMap = new Map<string, WikiArticleData>();
  if (titles.length === 0) return resolvedMap;

  const chunkSize = 20;
  for (let i = 0; i < titles.length; i += chunkSize) {
    const chunk = titles.slice(i, i + chunkSize);
    const data = await fetchWikiJson({
      action: 'query',
      prop: 'extracts|info',
      exintro: '1',
      explaintext: '1',
      exlimit: String(chunk.length),
      redirects: '1',
      inprop: 'url',
      titles: chunk.join('|'),
    });

    const normalizedMap = new Map<string, string>();
    for (const n of data?.query?.normalized || []) {
      if (n.from && n.to) normalizedMap.set(n.from, n.to);
    }

    const redirectMap = new Map<string, string>();
    for (const r of data?.query?.redirects || []) {
      if (r.from && r.to) redirectMap.set(r.from, r.to);
    }

    const pageByTitle = new Map<string, any>();
    for (const page of data?.query?.pages || []) {
      if (page?.title && !page.missing && page.extract && String(page.extract).trim()) {
        pageByTitle.set(page.title, page);
      }
    }

    for (const reqTitle of chunk) {
      let current = normalizedMap.get(reqTitle) || reqTitle;
      const seen = new Set<string>();
      while (redirectMap.has(current) && !seen.has(current)) {
        seen.add(current);
        current = redirectMap.get(current)!;
      }

      const page = pageByTitle.get(current);
      if (page) {
        const cleaned = cleanWikiPlainText(String(page.extract));
        if (cleaned.length > 30) {
          const item: WikiArticleData = {
            requestedTitle: reqTitle,
            canonicalTitle: page.title || current,
            url:
              page.fullurl ||
              `https://nl.wikipedia.org/wiki/${encodeURIComponent(
                (page.title || current).replace(/ /g, '_'),
              )}`,
            extract: cleaned,
          };
          resolvedMap.set(reqTitle, item);
          wikiArticleCache.set(`summary:${reqTitle.toLowerCase()}`, item);
          wikiArticleCache.set(`summary:${item.canonicalTitle.toLowerCase()}`, item);
        }
      }
    }
  }

  return resolvedMap;
}

async function fetchFullWikiText(canonicalTitle: string): Promise<string | null> {
  const cached = wikiArticleCache.get(`full:${canonicalTitle.toLowerCase()}`);
  if (cached) return cached.extract;

  try {
    const data = await fetchWikiJson({
      action: 'query',
      prop: 'extracts',
      explaintext: '1',
      exsectionformat: 'wiki',
      redirects: '1',
      titles: canonicalTitle,
    });
    const page = data?.query?.pages?.[0];
    if (!page || page.missing || !page.extract) return null;
    const cleaned = cleanWikiPlainText(String(page.extract));
    if (cleaned.length > 40) {
      return cleaned;
    }
    return null;
  } catch {
    return null;
  }
}

async function fetchArticlesBatchedAndPaced(
  titles: string[],
  detail: TextDetail,
  onProgress: (done: number, total: number, currentTitle: string) => void,
): Promise<Map<string, WikiArticleData>> {
  const result = new Map<string, WikiArticleData>();
  const uncached: string[] = [];

  for (const t of titles) {
    const cached = wikiArticleCache.get(`${detail}:${t.toLowerCase()}`);
    if (cached) {
      result.set(t, cached);
    } else {
      uncached.push(t);
    }
  }

  if (uncached.length > 0) {
    // Step A: Fetch summaries in 1-2 batched API calls (20 titles per HTTP request)
    const batchResolved = await fetchWikiIntroBatch(uncached);
    const missingTitles: string[] = [];

    for (const t of uncached) {
      const found = batchResolved.get(t);
      if (found) {
        result.set(t, found);
      } else {
        missingTitles.push(t);
      }
    }

    // Step B: Search fallback only for the few missing titles (if any), then batch-fetch them
    if (missingTitles.length > 0) {
      const fallbackTargets = new Map<string, string>();
      for (const miss of missingTitles.slice(0, 12)) {
        const hits = await searchWikiTitles(miss, 1);
        if (hits[0]) {
          fallbackTargets.set(miss, hits[0]);
        }
      }
      if (fallbackTargets.size > 0) {
        const hitBatch = await fetchWikiIntroBatch(
          Array.from(new Set(fallbackTargets.values())),
        );
        for (const [origTitle, hitTitle] of fallbackTargets.entries()) {
          const hitData = hitBatch.get(hitTitle);
          if (hitData) {
            result.set(origTitle, {
              ...hitData,
              requestedTitle: origTitle,
            });
          }
        }
      }
    }

    // Step C: If full plain-text mode is requested, expand each article politely
    if (detail === 'full') {
      const entries = Array.from(result.entries());
      let idx = 0;
      for (const [reqTitle, summaryItem] of entries) {
        idx += 1;
        onProgress(idx, entries.length, summaryItem.canonicalTitle);
        const fullExtract = await fetchFullWikiText(summaryItem.canonicalTitle);
        if (fullExtract) {
          const fullItem: WikiArticleData = {
            ...summaryItem,
            extract: fullExtract,
          };
          result.set(reqTitle, fullItem);
          wikiArticleCache.set(`full:${reqTitle.toLowerCase()}`, fullItem);
          wikiArticleCache.set(
            `full:${summaryItem.canonicalTitle.toLowerCase()}`,
            fullItem,
          );
        }
      }
    } else {
      onProgress(result.size, titles.length, 'Alle samenvattingen opgehaald');
    }
  } else {
    onProgress(titles.length, titles.length, 'Uit cache geladen');
  }

  return result;
}

const taxonomyCache = new Map<string, TaxonomyPlan>();

function isTransientGeminiError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return (
    msg.includes('503') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('high demand') ||
    msg.includes('429') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('ECONNRESET') ||
    msg.includes('ETIMEDOUT')
  );
}

function formatFriendlyError(err: unknown): string {
  const raw =
    err instanceof Error
      ? err.message
      : 'Er trad een fout op bij het genereren van de Obsidian-kluis.';

  if (raw.includes('503') || raw.includes('UNAVAILABLE') || raw.includes('high demand')) {
    return 'De AI-service is tijdelijk erg druk (503). Wacht een paar seconden en klik opnieuw op "Automatisch genereren".';
  }
  if (raw.includes('PERMISSION_DENIED') || raw.includes('API_KEY_INVALID')) {
    return 'De Gemini API-sleutel is ongeldig of ontbreekt. Controleer deze in Settings > Secrets.';
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || (raw.includes('429') && !raw.includes('Wikipedia'))) {
    return 'Het AI-verzoeklimiet is tijdelijk bereikt (429). Probeer het over een moment opnieuw.';
  }
  if (
    raw.includes('fetch failed') ||
    raw.includes('ENOTFOUND') ||
    raw.includes('EAI_AGAIN') ||
    raw.includes('ECONNREFUSED') ||
    raw.includes('TimeoutError') ||
    raw.includes('aborted due to timeout')
  ) {
    return 'Kon geen verbinding maken met nl.wikipedia.org. Controleer je internetverbinding en probeer opnieuw.';
  }
  return raw;
}

async function buildWikipediaFallbackTaxonomy(
  topic: string,
  size: VaultSize,
  breadth: TopicBreadth,
  wikiHints: string[],
): Promise<TaxonomyPlan> {
  const sizeConfig = {
    compact: {categories: 3, subsPerCat: 2, topicsPerSub: 2},
    standard: {categories: 4, subsPerCat: 2, topicsPerSub: 3},
    deep: {categories: 5, subsPerCat: 3, topicsPerSub: 3},
  }[size];

  const needed =
    sizeConfig.categories * sizeConfig.subsPerCat * sizeConfig.topicsPerSub;

  const extraSearch = await searchWikiTitles(topic, Math.max(24, needed + 10));
  const seen = new Set<string>();
  const pool: string[] = [];

  const combined = [
    ...(breadth === 'niche' ? wikiHints : [...extraSearch, ...wikiHints]),
    ...extraSearch,
  ];

  for (const title of combined) {
    const clean = title.trim();
    if (!clean || clean.includes(':') || /^\d{1,4}$/.test(clean)) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    pool.push(clean);
    if (pool.length >= needed + 4) break;
  }

  // Top up with category searches if pool is still short
  if (pool.length < needed && pool.length > 0) {
    const related = await searchWikiTitles(pool[0], needed);
    for (const title of related) {
      const clean = title.trim();
      if (!clean || clean.includes(':')) continue;
      const key = clean.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        pool.push(clean);
      }
      if (pool.length >= needed) break;
    }
  }

  const catLabels = [
    {
      name: 'Kernbegrippen',
      desc: `Directe en fundamentele artikelen rondom ${topic}.`,
      subs: ['Overzicht & Basis', 'Belangrijkste Begrippen', 'Algemene Context'],
    },
    {
      name: 'Verdieping & Thema',
      desc: `Specifieke deelonderwerpen en achtergronden van ${topic}.`,
      subs: ['Deelgebieden', 'Bijzondere Aspecten', 'Detailonderwerpen'],
    },
    {
      name: 'Context & Geschiedenis',
      desc: `Historische en bredere verbanden bij ${topic}.`,
      subs: ['Ontwikkeling', 'Verwante Onderwerpen', 'Toepassingen'],
    },
    {
      name: 'Praktijk & Varianten',
      desc: `Praktische voorbeelden en varianten binnen ${topic}.`,
      subs: ['Voorbeelden', 'Methoden', 'Vormen'],
    },
    {
      name: 'Overige Verbindingen',
      desc: `Aanvullende Wikipedia-artikelen die raken aan ${topic}.`,
      subs: ['Aanverwant', 'Extra Bronnen', 'Specifiek'],
    },
  ];

  let cursor = 0;
  const categories: TaxonomyCategory[] = [];

  for (let c = 0; c < sizeConfig.categories; c++) {
    const template = catLabels[c % catLabels.length];
    const subcategories: TaxonomySubcategory[] = [];

    for (let s = 0; s < sizeConfig.subsPerCat; s++) {
      const topics: string[] = [];
      for (let t = 0; t < sizeConfig.topicsPerSub; t++) {
        if (cursor < pool.length) {
          topics.push(pool[cursor]);
          cursor += 1;
        }
      }
      if (topics.length > 0) {
        subcategories.push({
          name: template.subs[s % template.subs.length],
          description: `${template.subs[s % template.subs.length]} voor ${topic}.`,
          topics,
        });
      }
    }

    if (subcategories.length > 0) {
      categories.push({
        name: template.name,
        description: template.desc,
        subcategories,
      });
    }
  }

  return {
    rootFolder: `Wikipedia - ${sanitizeSegment(topic)}`,
    categories,
  };
}

async function planTaxonomyWithGemini(
  topic: string,
  size: VaultSize,
  breadth: TopicBreadth,
  wikiHints: string[],
  onRetry?: (message: string) => void,
): Promise<TaxonomyPlan> {
  const cacheKey = `${topic.toLowerCase()}::${size}::${breadth}`;
  const cachedPlan = taxonomyCache.get(cacheKey);
  if (cachedPlan) {
    return cachedPlan;
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    if (process.env.WIKIKLUIS_DESKTOP === '1') {
      const fallbackPlan = await buildWikipediaFallbackTaxonomy(
        topic,
        size,
        breadth,
        wikiHints,
      );
      taxonomyCache.set(cacheKey, fallbackPlan);
      return fallbackPlan;
    }
    throw new Error(
      'GEMINI_API_KEY ontbreekt op de server. Stel deze in via Settings > Secrets.',
    );
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const sizeConfig = {
    compact: {categories: 3, subsPerCat: 2, topicsPerSub: 2},
    standard: {categories: 4, subsPerCat: 2, topicsPerSub: 3},
    deep: {categories: 5, subsPerCat: 3, topicsPerSub: 3},
  }[size];

  const hintBlock =
    wikiHints.length > 0
      ? `\nBestaande Nederlandse Wikipedia-pagina's (inclusief diepere/specifieke resultaten) als inspiratie:\n- ${wikiHints.join('\n- ')}\n`
      : '';

  const depthRule =
    breadth === 'niche'
      ? `- NICHE-MODUS: Sla oppervlakkige, allerbekendste basispagina's grotendeels over. Kies juist verdiepende, specifieke en minder bekende niche-artikelen die écht op nl.wikipedia.org bestaan (zoals bijzondere deelonderwerpen, zeldzame fenomenen, historische randgevallen, specialistische begrippen, vergeten uitvindingen of specifieke organismen/technieken).`
      : `- MIX VAN KERN & NICHE: Beperk je NIET tot alleen de 5 bekendste standaardpagina's. Combineer in elke subcategorie één essentieel kernbegrip met één of twee specifieke, verdiepende of minder bekende niche-artikelen die echt op nl.wikipedia.org bestaan.`;

  const prompt = `Ontwerp een logische, overzichtelijke Obsidian kennisstructuur in het Nederlands voor het onderwerp: "${topic}".
${hintBlock}
Eisen:
- Maak exact ${sizeConfig.categories} hoofdcategorieën.
- Elke hoofdcategorie heeft exact ${sizeConfig.subsPerCat} subcategorieën.
- Elke subcategorie bevat ${sizeConfig.topicsPerSub} concrete artikeltitels die exact bestaan op de Nederlandstalige Wikipedia (nl.wikipedia.org).
${depthRule}
- Gebruik geen dubbele artikeltitels over verschillende subcategorieën heen.
- Gebruik natuurlijke, korte Nederlandse namen voor categorieën en subcategorieën (zonder speciale tekens zoals / of :).
- Kies voor "rootFolder" een korte, nette mapnaam (bijv. "Wikipedia - ${sanitizeSegment(topic)}").`;

  const modelAttempts: Array<{model: string; delayBeforeMs: number}> = [
    {model: 'gemini-4-hydrogen', delayBeforeMs: 0},
    {model: 'gemini-4-hydrogen', delayBeforeMs: 1800},
    {model: 'gemini-3.5-flash-lite', delayBeforeMs: 1200},
    {model: 'gemini-3.5-flash-lite', delayBeforeMs: 2500},
  ];

  let lastError: unknown;

  for (let i = 0; i < modelAttempts.length; i++) {
    const {model, delayBeforeMs} = modelAttempts[i];
    if (delayBeforeMs > 0) {
      onRetry?.(
        `AI-model tijdelijk druk, automatisch opnieuw proberen (${i + 1}/${modelAttempts.length})...`,
      );
      await sleep(delayBeforeMs);
    }

    try {
      const response = await ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          systemInstruction:
            'Je bent een nauwkeurige Nederlandse encyclopedie-architect die onderwerpen indeelt volgens echte nl.wikipedia.org artikeltitels.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              rootFolder: {type: Type.STRING},
              categories: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    name: {type: Type.STRING},
                    description: {type: Type.STRING},
                    subcategories: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          name: {type: Type.STRING},
                          description: {type: Type.STRING},
                          topics: {
                            type: Type.ARRAY,
                            items: {type: Type.STRING},
                          },
                        },
                        required: ['name', 'description', 'topics'],
                      },
                    },
                  },
                  required: ['name', 'description', 'subcategories'],
                },
              },
            },
            required: ['rootFolder', 'categories'],
          },
        },
      });

      const rawJson = (response.text ?? '').trim();
      if (!rawJson) {
        throw new Error('Geen structuur ontvangen van het AI-model.');
      }

      const parsed = JSON.parse(rawJson) as TaxonomyPlan;
      taxonomyCache.set(cacheKey, parsed);
      return parsed;
    } catch (err: unknown) {
      lastError = err;
      if (!isTransientGeminiError(err)) {
        throw err;
      }
    }
  }

  throw lastError;
}

function extractConciseSentences(text: string, maxChars = 240): string {
  const cleaned = text
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2')
    .replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';

  const sentences = cleaned.match(/[^.!?]+[.!?]+/g) || [cleaned];
  let result = '';
  for (const s of sentences) {
    const candidate = result ? `${result} ${s.trim()}` : s.trim();
    if (candidate.length > maxChars && result.length >= 60) break;
    result = candidate;
    if (result.length >= 170) break;
  }
  return result.slice(0, maxChars).trim();
}

function buildArticleFlashcards(
  title: string,
  plainBody: string,
  category: string,
): Array<{question: string; answer: string}> {
  const cards: Array<{question: string; answer: string}> = [];
  const usedAnswers = new Set<string>();

  const paragraphs = plainBody
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0 && !p.startsWith('#'));

  if (paragraphs.length > 0) {
    const introAnswer = extractConciseSentences(paragraphs[0], 240);
    if (introAnswer.length >= 35) {
      usedAnswers.add(introAnswer.toLowerCase());
      cards.push({
        question: `Wat is of betekent **${title}** (binnen *${category}*)?`,
        answer: introAnswer,
      });
    }
  }

  // Extract section-based cards from ## Headings
  const sectionRegex = /^##\s+(.+)\n+([^#\n][\s\S]{30,}?)(?=\n##|\n*$)/gm;
  let match: RegExpExecArray | null;
  while ((match = sectionRegex.exec(plainBody)) !== null && cards.length < 3) {
    const heading = match[1].trim();
    const sectionText = match[2].trim();
    if (
      heading.toLowerCase().includes('gerelateerd') ||
      heading.toLowerCase().includes('flashcards')
    ) {
      continue;
    }
    const answer = extractConciseSentences(sectionText, 220);
    if (answer.length >= 40 && !usedAnswers.has(answer.toLowerCase())) {
      usedAnswers.add(answer.toLowerCase());
      cards.push({
        question: `Wat beschrijft het onderdeel "${heading}" over **${title}**?`,
        answer,
      });
    }
  }

  // If still fewer than 2 cards, pull another distinct paragraph
  if (cards.length < 2 && paragraphs.length > 1) {
    for (const p of paragraphs.slice(1)) {
      const answer = extractConciseSentences(p, 220);
      if (answer.length >= 40 && !usedAnswers.has(answer.toLowerCase())) {
        usedAnswers.add(answer.toLowerCase());
        cards.push({
          question: `Welk belangrijk detail of kenmerk hoort bij **${title}**?`,
          answer,
        });
        break;
      }
    }
  }

  return cards.slice(0, 3);
}

function buildArticleMarkdown(params: {
  title: string;
  category: string;
  subcategory: string;
  wikiUrl: string;
  body: string;
  plainBodyForCards: string;
  relatedTitles: string[];
  includeFlashcards: boolean;
}): string {
  const {
    title,
    category,
    subcategory,
    wikiUrl,
    body,
    plainBodyForCards,
    relatedTitles,
    includeFlashcards,
  } = params;
  const tags = [
    'wikipedia-nl',
    toTagSlug(category),
    toTagSlug(subcategory),
  ].filter(Boolean);

  const frontmatter = [
    '---',
    `titel: "${title.replace(/"/g, '\\"')}"`,
    `categorie: "${category.replace(/"/g, '\\"')}"`,
    `subcategorie: "${subcategory.replace(/"/g, '\\"')}"`,
    `bron: "${wikiUrl}"`,
    'tags:',
    ...tags.map((t) => `  - ${t}`),
    ...(includeFlashcards ? ['  - flashcards'] : []),
    '---',
  ].join('\n');

  const relatedSection =
    relatedTitles.length > 0
      ? `\n\n## Gerelateerd in deze kluis\n${relatedTitles
          .map((t) => `- [[${t}]]`)
          .join('\n')}`
      : '';

  const cards = includeFlashcards
    ? buildArticleFlashcards(title, plainBodyForCards, category)
    : [];
  const flashcardsSection =
    cards.length > 0
      ? `\n\n## Overhoorvragen #flashcards\n${cards
          .map((c) => `${c.question}\n?\n${c.answer}`)
          .join('\n\n')}`
      : '';

  const sourceFooter = `\n\n---\nBron: [Nederlandse Wikipedia — ${title}](${wikiUrl})\n`;

  return `${frontmatter}\n\n# ${title}\n\n${body}${relatedSection}${flashcardsSection}${sourceFooter}`;
}

const DUTCH_MONTHS = [
  'januari',
  'februari',
  'maart',
  'april',
  'mei',
  'juni',
  'juli',
  'augustus',
  'september',
  'oktober',
  'november',
  'december',
];

const onThisDayCache = new Map<string, {expiresAt: number; payload: OnThisDayResponse}>();

function stripWikitextTags(raw: string): {
  plain: string;
  links: Array<{target: string; label: string}>;
} {
  let cleaned = raw
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<ref\b[^>]*>[\s\S]*?<\/ref>/gi, '')
    .replace(/<ref\b[^>]*\/>/gi, '')
    .replace(/\{\{[^{}]*\}\}/g, '')
    .replace(/\{\{[^{}]*\}\}/g, '')
    .replace(/'''([^']+)'''/g, '$1')
    .replace(/''([^']+)''/g, '$1');

  const links: Array<{target: string; label: string}> = [];
  const seenTargets = new Set<string>();

  cleaned = cleaned.replace(
    /\[\[([^[\]]+)\]\]/g,
    (_full, inner: string) => {
      const [rawTarget, rawAlias] = inner.split('|');
      const target = rawTarget.trim().replace(/_/g, ' ');
      const label = (rawAlias || rawTarget).trim();
      if (
        target &&
        !target.includes(':') &&
        !/^\d{1,4}$/.test(target) &&
        !/^\d{1,2}\s+[a-z]+$/i.test(target) &&
        !seenTargets.has(target.toLowerCase())
      ) {
        seenTargets.add(target.toLowerCase());
        links.push({target, label});
      }
      return label;
    },
  );

  const plain = cleaned.replace(/\s+/g, ' ').trim();
  return {plain, links};
}

async function fetchDutchOnThisDay(
  month: number,
  day: number,
  isoDate: string,
): Promise<OnThisDayResponse> {
  const mm = String(month).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  const cacheKey = `${isoDate}:${mm}-${dd}`;
  const cached = onThisDayCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.payload;
  }

  const dutchMonth = DUTCH_MONTHS[month - 1] || 'januari';
  const dateLabel = `${day} ${dutchMonth}`;
  const events: OnThisDayEvent[] = [];

  try {
    const parseData = await fetchWikiJson({
      action: 'parse',
      page: dateLabel,
      prop: 'wikitext',
      redirects: '1',
    });
    const wikitext = String(parseData?.parse?.wikitext || '');
    if (wikitext) {
      // Isolate == Gebeurtenissen == section up to next level-2 heading
      const secMatch = wikitext.match(
        /==\s*Gebeurtenissen\s*==([\s\S]*?)(?:\n==[^=]|$)/i,
      );
      const sectionBody = secMatch ? secMatch[1] : wikitext;
      const lines = sectionBody.split('\n');

      for (const line of lines) {
        const itemMatch = line.match(
          /^\*+\s*(?:\[\[)?(-?\d{1,4})(?:\]\])?\s*[-–—:]\s*(.+)$/,
        );
        if (!itemMatch) continue;
        const year = Number(itemMatch[1]);
        if (!Number.isFinite(year)) continue;
        const {plain, links} = stripWikitextTags(itemMatch[2]);
        if (plain.length < 15) continue;

        events.push({
          year,
          text: plain,
          pages: links.slice(0, 3).map((l) => ({
            title: l.target,
            extract: '',
            url: `https://nl.wikipedia.org/wiki/${encodeURIComponent(
              l.target.replace(/ /g, '_'),
            )}`,
          })),
        });
      }
    }
  } catch {
    // Fallback below if action=parse fails
  }

  // Fallback via MediaWiki REST feed if available for other locales/future support
  if (events.length === 0) {
    try {
      const restUrl = `https://nl.wikipedia.org/api/rest_v1/feed/onthisday/events/${mm}/${dd}`;
      const res = await fetch(restUrl, {
        headers: {
          'User-Agent': WIKI_USER_AGENT,
          Accept: 'application/json',
        },
      });
      if (res.ok) {
        const json = (await res.json()) as {
          events?: Array<{
            year?: number;
            text?: string;
            pages?: Array<{
              normalizedtitle?: string;
              title?: string;
              extract?: string;
              content_urls?: {desktop?: {page?: string}};
            }>;
          }>;
        };
        const rawEvents = Array.isArray(json.events) ? json.events : [];
        for (const ev of rawEvents) {
          if (typeof ev.year !== 'number' || typeof ev.text !== 'string') continue;
          const cleanText = ev.text.replace(/\s+/g, ' ').trim();
          if (cleanText.length < 12) continue;
          const pages = Array.isArray(ev.pages)
            ? ev.pages
                .filter(
                  (p) =>
                    (p.normalizedtitle || p.title) &&
                    !/^\d{4}$/.test(p.normalizedtitle || p.title || '') &&
                    !/^\d{1,2}\s+[a-z]+$/i.test(p.normalizedtitle || p.title || ''),
                )
                .slice(0, 3)
                .map((p) => {
                  const pageTitle = String(p.normalizedtitle || p.title || '').replace(
                    /_/g,
                    ' ',
                  );
                  return {
                    title: pageTitle,
                    extract: cleanWikiPlainText(String(p.extract || '')).slice(0, 200),
                    url:
                      p.content_urls?.desktop?.page ||
                      `https://nl.wikipedia.org/wiki/${encodeURIComponent(
                        pageTitle.replace(/ /g, '_'),
                      )}`,
                  };
                })
            : [];
          events.push({
            year: ev.year,
            text: cleanText,
            pages,
          });
        }
      }
    } catch {
      // Leave empty if unreachable
    }
  }

  // Curate up to 12 diverse events (spread across the list, newest first) and 8 featured topic titles
  const withPages = events.filter((e) => e.pages.length > 0);
  const sourcePool = withPages.length > 0 ? withPages : events;
  const step = Math.max(1, Math.floor(sourcePool.length / 12));
  const sampled: OnThisDayEvent[] = [];
  for (let i = 0; i < sourcePool.length && sampled.length < 12; i += step) {
    sampled.push(sourcePool[i]);
  }
  const finalEvents = sampled.sort((a, b) => b.year - a.year);

  const topicSet = new Set<string>();
  for (const ev of finalEvents) {
    for (const p of ev.pages) {
      if (topicSet.size >= 8) break;
      const cleanTopic = sanitizeSegment(p.title);
      if (cleanTopic.length >= 3) {
        topicSet.add(cleanTopic);
      }
    }
    if (topicSet.size >= 8) break;
  }
  const featuredTopics = Array.from(topicSet);
  const dailyNoteTitle = `${isoDate} — Vandaag op Wikipedia NL`;

  const eventLines =
    finalEvents.length > 0
      ? finalEvents
          .map((ev) => {
            const links =
              ev.pages.length > 0
                ? ` — ${ev.pages.map((p) => `[[${p.title}]]`).join(' · ')}`
                : '';
            return `- **${ev.year}** — ${ev.text}${links}`;
          })
          .join('\n')
      : `- Geen historische gebeurtenissen opgehaald voor ${dateLabel}.`;

  const topicLines =
    featuredTopics.length > 0
      ? featuredTopics.map((t) => `- [[${t}]]`).join('\n')
      : '';

  const dailyNoteMarkdown = [
    '---',
    `titel: "${dailyNoteTitle}"`,
    `datum: "${isoDate}"`,
    `dag: "${dateLabel}"`,
    'type: "dagnotitie"',
    'bron: "Nederlandse Wikipedia"',
    'tags:',
    '  - wikipedia-nl',
    '  - dagnotitie',
    '  - vandaag-in-de-geschiedenis',
    '---',
    '',
    `# ${dailyNoteTitle}`,
    '',
    `Dagelijkse kennis-notitie voor **${dateLabel}**, samengesteld uit de Nederlandstalige Wikipedia.`,
    '',
    '## Op deze dag in de geschiedenis',
    eventLines,
    '',
    ...(topicLines
      ? [
          '## Aanbevolen onderwerpen om uit te diepen',
          topicLines,
          '',
        ]
      : []),
    '---',
    `Bron: [Nederlandse Wikipedia — ${dateLabel}](https://nl.wikipedia.org/wiki/${encodeURIComponent(
      dateLabel.replace(/ /g, '_'),
    )})`,
    '',
  ].join('\n');

  const payload: OnThisDayResponse = {
    dateLabel,
    isoDate,
    events: finalEvents,
    featuredTopics,
    dailyNoteTitle,
    dailyNoteMarkdown,
  };

  if (finalEvents.length > 0) {
    onThisDayCache.set(cacheKey, {
      expiresAt: Date.now() + 6 * 60 * 60 * 1000,
      payload,
    });
  }

  return payload;
}

export interface StartServerOptions {
  port?: number;
  host?: string;
  distDir?: string;
  skipViteDev?: boolean;
}

export interface StartedServer {
  httpServer: http.Server;
  port: number;
  close: () => Promise<void>;
}

export async function startServer(
  options: StartServerOptions = {},
): Promise<StartedServer> {
  const app = express();
  app.set('trust proxy', 1);

  // Discord Slash Commands Interactions endpoint (must receive raw JSON buffer for Ed25519 verification)
  app.post(
    '/api/discord/interactions',
    express.raw({type: 'application/json', limit: '256kb'}),
    (req, res) => {
      const publicKey = process.env.DISCORD_PUBLIC_KEY?.trim() || '';
      if (!publicKey) {
        res.status(503).json({error: 'DISCORD_PUBLIC_KEY niet geconfigureerd.'});
        return;
      }
      const signature = String(req.headers['x-signature-ed25519'] || '');
      const timestamp = String(req.headers['x-signature-timestamp'] || '');
      const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.from('');

      if (!verifyDiscordEd25519Signature(rawBody, signature, timestamp, publicKey)) {
        res.status(401).send('Invalid request signature');
        return;
      }

      try {
        const interaction = JSON.parse(rawBody.toString('utf8')) as {type?: number};
        if (interaction.type === 1) {
          res.json({type: 1});
          return;
        }
        if (interaction.type === 2) {
          res.json({
            type: 4,
            data: {
              embeds: [buildDiscordStatsEmbed()],
            },
          });
          return;
        }
        res.status(400).json({error: 'Niet-ondersteund interactietype.'});
      } catch {
        res.status(400).json({error: 'Ongeldige JSON payload.'});
      }
    },
  );

  app.use(express.json({limit: '1mb'}));

  app.get('/api/health', (_req, res) => {
    res.json({ok: true});
  });

  app.get('/api/on-this-day', async (req, res) => {
    if (!checkPublicRateLimit(req, 30)) {
      res.status(429).json({error: 'Te veel verzoeken. Wacht een minuut en probeer opnieuw.'});
      return;
    }

    try {
      const nowParts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Europe/Amsterdam',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).formatToParts(new Date());
      const yearNum = Number(nowParts.find((p) => p.type === 'year')?.value || new Date().getFullYear());
      const defaultMonth = Number(nowParts.find((p) => p.type === 'month')?.value || new Date().getMonth() + 1);
      const defaultDay = Number(nowParts.find((p) => p.type === 'day')?.value || new Date().getDate());

      const monthParam = req.query.month ? Number(req.query.month) : defaultMonth;
      const dayParam = req.query.day ? Number(req.query.day) : defaultDay;

      if (
        !Number.isInteger(monthParam) ||
        monthParam < 1 ||
        monthParam > 12 ||
        !Number.isInteger(dayParam) ||
        dayParam < 1 ||
        dayParam > 31
      ) {
        res.status(400).json({error: 'Ongeldige datumparameters (month 1-12, day 1-31).'});
        return;
      }

      const isoDate = `${yearNum}-${String(monthParam).padStart(2, '0')}-${String(dayParam).padStart(2, '0')}`;
      const payload = await fetchDutchOnThisDay(monthParam, dayParam, isoDate);
      res.json(payload);
    } catch (err: unknown) {
      res.status(502).json({
        error:
          err instanceof Error
            ? err.message
            : 'Kon "Vandaag op Wikipedia NL" niet ophalen.',
      });
    }
  });

  // Public anonymized end-user analytics beacons
  app.post('/api/analytics/visit', (req, res) => {
    if (!checkPublicRateLimit(req, 30)) {
      res.status(429).json({ok: false});
      return;
    }
    recordVisit(req);
    res.json({ok: true});
  });

  app.post('/api/analytics/event', (req, res) => {
    if (!checkPublicRateLimit(req, 45)) {
      res.status(429).json({ok: false});
      return;
    }
    const event = req.body?.event as AnalyticsEventName | undefined;
    if (!event || !ALLOWED_ANALYTICS_EVENTS.has(event)) {
      res.status(400).json({error: 'Ongeldig gebeurtenistype.'});
      return;
    }
    const detail =
      typeof req.body?.detail === 'string' ? req.body.detail.slice(0, 60) : undefined;
    recordClientEvent(req, event, detail);
    res.json({ok: true});
  });

  app.post('/api/suggest-topics', async (req, res) => {
    const theme =
      typeof req.body?.theme === 'string' && req.body.theme.trim()
        ? req.body.theme.trim()
        : '';
    const mode: 'mixed' | 'niche' =
      req.body?.mode === 'niche' ? 'niche' : 'mixed';
    const countRaw = Number(req.body?.count);
    const count = Number.isFinite(countRaw)
      ? Math.min(12, Math.max(4, Math.round(countRaw)))
      : 8;
    const excludeTopics: string[] = Array.isArray(req.body?.excludeTopics)
      ? req.body.excludeTopics
          .filter((t: unknown): t is string => typeof t === 'string')
          .map((t: string) => t.trim())
          .filter(Boolean)
      : [];

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      if (process.env.WIKIKLUIS_DESKTOP === '1') {
        const excludeSet = new Set(excludeTopics.map((t) => t.toLowerCase()));
        const rawPool = theme
          ? await searchWikiTitles(theme, count * 2)
          : await fetchRandomWikiTitles(count * 3);
        const topics = rawPool
          .map((t) => sanitizeSegment(t))
          .filter(
            (t) =>
              t.length >= 3 &&
              !t.includes(':') &&
              !/^\d{1,4}$/.test(t) &&
              !excludeSet.has(t.toLowerCase()),
          )
          .slice(0, count);
        if (topics.length === 0) {
          res.status(502).json({
            error:
              'Kon geen onderwerpen ophalen van nl.wikipedia.org. Controleer je internetverbinding.',
          });
          return;
        }
        res.json({topics});
        return;
      }
      res.status(500).json({
        error:
          'GEMINI_API_KEY ontbreekt op de server. Stel deze in via Settings > Secrets.',
      });
      return;
    }

    const randomSeeds = await fetchRandomWikiTitles(10);

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const excludeBlock =
      excludeTopics.length > 0
        ? `\nReeds aanwezige onderwerpen (NOOIT herhalen of te sterk op laten lijken):\n- ${excludeTopics.join('\n- ')}\n`
        : '';

    const seedBlock =
      randomSeeds.length > 0
        ? `\nWillekeurige inspiratie-artikelen van nl.wikipedia.org voor onverwachte invalshoeken:\n- ${randomSeeds.join('\n- ')}\n`
        : '';

    const focusInstruction =
      mode === 'niche'
        ? `Kies UITSLUITEND verrassende, specifieke en niche-onderwerpen (geen standaard schoolvakken zoals "Geschiedenis", "Biologie" of "Sterrenkunde"). Put uit totaal uiteenlopende domeinen zoals vergeten ambachten, zeldzame natuurverschijnselen, bijzondere deelwetenschappen, historische curiositeiten, taalkundige verschijnselen, micro-ecologie, muziektheorie, techniekgeschiedenis of regionale cultuur — laat je inspireren door de willekeurige Wikipedia-titels hieronder zodat elke reeks volledig nieuw is.`
        : `Zorg voor een avontuurlijke MIX: ongeveer 2 herkenbare kennisgebieden en 6 verrassende, specifieke of niche-onderwerpen die je niet als eerste verwacht, maar die wel rijk zijn aan artikelen op de Nederlandse Wikipedia.`;

    const themeLine = theme
      ? `Binnen of geïnspireerd door het thema: "${theme}".`
      : 'Verspreid over onverwachte hoeken van wetenschap, natuur, techniek, geschiedenis en cultuur.';

    const prompt = `Bedenk exact ${count} verschillende hoofdonderwerpen voor een Nederlandstalige Wikipedia-kennisbank in Obsidian.
${themeLine}
${focusInstruction}
${seedBlock}${excludeBlock}
Eisen:
- Schrijf alle onderwerpen in foutloos, natuurlijk Nederlands (2 tot 4 woorden per onderwerp).
- Brede spreiding zonder overlap tussen de ${count} onderwerpen onderling.
- Elk onderwerp moet voldoende echte artikelen op nl.wikipedia.org hebben om categorieën en subcategorieën mee te vullen.`;

    const models = [
      {model: 'gemini-4-hydrogen', delayMs: 0},
      {model: 'gemini-4-hydrogen', delayMs: 1500},
      {model: 'gemini-3.5-flash-lite', delayMs: 1000},
    ];

    let lastErr: unknown;
    for (const attempt of models) {
      if (attempt.delayMs > 0) {
        await sleep(attempt.delayMs);
      }
      try {
        const response = await ai.models.generateContent({
          model: attempt.model,
          contents: prompt,
          config: {
            systemInstruction:
              'Je bent een nieuwsgierige Nederlandse encyclopedie-curator die ook verborgen, specialistische en niche-kennisgebieden op nl.wikipedia.org ontsluit.',
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                topics: {
                  type: Type.ARRAY,
                  items: {type: Type.STRING},
                },
              },
              required: ['topics'],
            },
          },
        });
        const parsed = JSON.parse((response.text ?? '{}').trim()) as {
          topics?: string[];
        };
        const excludeSet = new Set(excludeTopics.map((t) => t.toLowerCase()));
        const topics = Array.isArray(parsed.topics)
          ? parsed.topics
              .map((t) => sanitizeSegment(t))
              .filter((t) => t && !excludeSet.has(t.toLowerCase()))
              .slice(0, count)
          : [];
        if (topics.length === 0) {
          throw new Error('Geen nieuwe onderwerpen ontvangen van het AI-model.');
        }
        recordAiSuggestion(req, mode, theme);
        res.json({topics});
        return;
      } catch (err: unknown) {
        lastErr = err;
        if (!isTransientGeminiError(err)) break;
      }
    }

    res.status(502).json({error: formatFriendlyError(lastErr)});
  });

  app.post('/api/generate-vault', async (req, res) => {
    const topic = typeof req.body?.topic === 'string' ? req.body.topic.trim() : '';
    const size: VaultSize = ['compact', 'standard', 'deep'].includes(req.body?.size)
      ? req.body.size
      : 'standard';
    const detail: TextDetail = ['summary', 'full'].includes(req.body?.detail)
      ? req.body.detail
      : 'summary';
    const breadth: TopicBreadth = req.body?.breadth === 'niche' ? 'niche' : 'balanced';
    const includeFlashcards: boolean = req.body?.includeFlashcards !== false;
    const existingTitles: string[] = Array.isArray(req.body?.existingTitles)
      ? req.body.existingTitles
          .filter((t: unknown): t is string => typeof t === 'string')
          .map((t: string) => t.trim())
          .filter((t: string) => t.length >= 2)
      : [];

    if (!topic || topic.length < 2) {
      res.status(400).json({error: 'Vul een geldig onderwerp of Wikipedia-categorie in.'});
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const sendEvent = (event: GenerationProgressEvent) => {
      res.write(`data: ${JSON.stringify(event)}\n\n`);
    };

    try {
      sendEvent({
        type: 'progress',
        phase: 'Verkennen',
        message: `Nederlandse Wikipedia verkennen voor "${topic}"...`,
        percent: 8,
      });

      const isCategoryInput = topic.toLowerCase().startsWith('categorie:');
      let wikiHints: string[] = [];
      if (isCategoryInput) {
        wikiHints = await fetchCategoryMembers(topic, 28);
      } else {
        const searchHits = await searchWikiTitles(topic, 25);
        const catHits = await fetchCategoryMembers(topic, 15);
        const combined = new Set<string>([
          ...(breadth === 'niche' ? searchHits.slice(4) : searchHits),
          ...catHits,
        ]);
        wikiHints = Array.from(combined).slice(0, 24);
      }

      sendEvent({
        type: 'progress',
        phase: 'Structuur',
        message:
          breadth === 'niche'
            ? 'Categorieën en diepere niche-onderwerpen indelen...'
            : 'Categorieën en subcategorieën automatisch indelen...',
        percent: 18,
      });

      const plan = await planTaxonomyWithGemini(topic, size, breadth, wikiHints, (msg) => {
        sendEvent({
          type: 'progress',
          phase: 'Structuur',
          message: msg,
          percent: 20,
        });
      });
      const rootFolder = sanitizeSegment(plan.rootFolder || `Wikipedia - ${topic}`);

      // Flatten unique topics while keeping order and structure
      interface PlannedItem {
        categoryIdx: number;
        categoryName: string;
        categoryDesc: string;
        subIdx: number;
        subName: string;
        subDesc: string;
        topicTitle: string;
      }

      const plannedItems: PlannedItem[] = [];
      const seenRequested = new Set<string>();

      plan.categories.forEach((cat, cIdx) => {
        const catName = sanitizeSegment(cat.name) || `Categorie ${cIdx + 1}`;
        cat.subcategories.forEach((sub, sIdx) => {
          const subName = sanitizeSegment(sub.name) || `Subcategorie ${sIdx + 1}`;
          sub.topics.forEach((t) => {
            const cleanT = t.trim();
            if (!cleanT) return;
            const key = cleanT.toLowerCase();
            if (seenRequested.has(key)) return;
            seenRequested.add(key);
            plannedItems.push({
              categoryIdx: cIdx,
              categoryName: catName,
              categoryDesc: cat.description || '',
              subIdx: sIdx,
              subName,
              subDesc: sub.description || '',
              topicTitle: cleanT,
            });
          });
        });
      });

      if (plannedItems.length === 0) {
        throw new Error('Er zijn geen onderwerpen gevonden om op te halen.');
      }

      sendEvent({
        type: 'progress',
        phase: 'Ophalen',
        message: `${plannedItems.length} tekstpagina's ophalen van nl.wikipedia.org...`,
        percent: 28,
      });

      const uniqueTitles = plannedItems.map((i) => i.topicTitle);
      const fetchedMap = await fetchArticlesBatchedAndPaced(
        uniqueTitles,
        detail,
        (done, total, currentTitle) => {
          const pct = Math.min(78, 28 + Math.round((done / Math.max(total, 1)) * 50));
          sendEvent({
            type: 'progress',
            phase: 'Ophalen',
            message: `Artikel ${done}/${total}: ${currentTitle}`,
            percent: pct,
          });
        },
      );

      const fetchedArticles = plannedItems.map((item) => ({
        item,
        article: fetchedMap.get(item.topicTitle) || null,
      }));

      // Deduplicate by canonical Wikipedia title so we never write duplicate .md notes
      const seenCanonical = new Set<string>();
      const validEntries: Array<{item: PlannedItem; article: WikiArticleData}> = [];
      for (const entry of fetchedArticles) {
        if (!entry.article) continue;
        const canonKey = entry.article.canonicalTitle.toLowerCase();
        if (seenCanonical.has(canonKey)) continue;
        seenCanonical.add(canonKey);
        validEntries.push({item: entry.item, article: entry.article});
      }

      if (validEntries.length === 0) {
        throw new Error(
          'Geen bijpassende Nederlandse Wikipedia-artikelen gevonden. Probeer een breder onderwerp.',
        );
      }

      sendEvent({
        type: 'progress',
        phase: 'Koppelen',
        message: 'Onderlinge [[wikilinks]] en Obsidian-overzichtspagina’s opbouwen...',
        percent: 86,
      });

      const existingLowerSet = new Set(existingTitles.map((t) => t.toLowerCase()));
      const allLinkTargets = Array.from(
        new Set([
          ...validEntries.map((e) => e.article.canonicalTitle),
          ...existingTitles,
        ]),
      );
      const files: VaultFile[] = [];

      // Group back into categories -> subcategories
      const categoryMap = new Map<
        string,
        {
          index: number;
          name: string;
          description: string;
          folder: string;
          subs: Map<
            string,
            {
              index: number;
              name: string;
              description: string;
              folder: string;
              articles: Array<{
                title: string;
                url: string;
                body: string;
                filePath: string;
                fileName: string;
              }>;
            }
          >;
        }
      >();

      for (const {item, article} of validEntries) {
        if (!categoryMap.has(item.categoryName)) {
          const catPrefix = String(item.categoryIdx + 1).padStart(2, '0');
          categoryMap.set(item.categoryName, {
            index: item.categoryIdx,
            name: item.categoryName,
            description: item.categoryDesc,
            folder: `${catPrefix}. ${item.categoryName}`,
            subs: new Map(),
          });
        }
        const catObj = categoryMap.get(item.categoryName)!;
        if (!catObj.subs.has(item.subName)) {
          catObj.subs.set(item.subName, {
            index: item.subIdx,
            name: item.subName,
            description: item.subDesc,
            folder: `${catObj.folder}/${item.subName}`,
            articles: [],
          });
        }
        const subObj = catObj.subs.get(item.subName)!;
        const safeFileTitle = sanitizeSegment(article.canonicalTitle) || 'Artikel';
        const fileName = `${safeFileTitle}.md`;
        subObj.articles.push({
          title: article.canonicalTitle,
          url: article.url,
          body: article.extract,
          filePath: `${subObj.folder}/${fileName}`,
          fileName,
        });
      }

      // Build article files with cross-links + subcategory index + category index
      const categoryEntries = Array.from(categoryMap.values()).sort(
        (a, b) => a.index - b.index,
      );

      for (const cat of categoryEntries) {
        const subEntries = Array.from(cat.subs.values()).sort(
          (a, b) => a.index - b.index,
        );

        const catIndexLinks: string[] = [];

        for (const sub of subEntries) {
          const subArticleTitles = sub.articles.map((a) => a.title);

          for (const art of sub.articles) {
            const {text: linkedBody, linkedTitles} = injectCrossLinks(
              art.body,
              art.title,
              allLinkTargets,
            );

            // Sibling notes in same subcategory + discovered inline links
            const relatedSet = new Set<string>([
              ...subArticleTitles.filter((t) => t !== art.title),
              ...linkedTitles,
            ]);
            const relatedTitles = Array.from(relatedSet).slice(0, 8);

            const md = buildArticleMarkdown({
              title: art.title,
              category: cat.name,
              subcategory: sub.name,
              wikiUrl: art.url,
              body: linkedBody,
              plainBodyForCards: art.body,
              relatedTitles,
              includeFlashcards,
            });

            files.push({
              path: art.filePath,
              name: art.fileName,
              title: art.title,
              kind: 'article',
              category: cat.name,
              subcategory: sub.name,
              wikiTitle: art.title,
              wikiUrl: art.url,
              content: md,
              byteSize: Buffer.byteLength(md, 'utf8'),
              wordCount: countWords(md),
              links: relatedTitles,
              skippedExisting: existingLowerSet.has(art.title.toLowerCase()),
            });
          }

          // Subcategory Index Note
          const subIndexTitle = `_Overzicht - ${sub.name}`;
          const subIndexName = `${subIndexTitle}.md`;
          const subIndexMd = [
            '---',
            `titel: "${sub.name}"`,
            `categorie: "${cat.name}"`,
            'type: "subcategorie-index"',
            '---',
            '',
            `# ${sub.name}`,
            '',
            sub.description ? `${sub.description}\n` : '',
            `Onderdeel van: [[_Overzicht - ${cat.name}|${cat.name}]]`,
            '',
            '## Onderwerpen',
            ...sub.articles.map((a) => `- [[${a.title}]]`),
            '',
          ]
            .filter((line) => line !== undefined)
            .join('\n');

          files.push({
            path: `${sub.folder}/${subIndexName}`,
            name: subIndexName,
            title: subIndexTitle,
            kind: 'subcategory-index',
            category: cat.name,
            subcategory: sub.name,
            content: subIndexMd,
            byteSize: Buffer.byteLength(subIndexMd, 'utf8'),
            wordCount: countWords(subIndexMd),
            links: sub.articles.map((a) => a.title),
          });

          catIndexLinks.push(
            `### [[${subIndexTitle}|${sub.name}]]\n${
              sub.description ? `${sub.description}\n\n` : ''
            }${sub.articles.map((a) => `- [[${a.title}]]`).join('\n')}`,
          );
        }

        // Category Index Note
        const catIndexTitle = `_Overzicht - ${cat.name}`;
        const catIndexName = `${catIndexTitle}.md`;
        const catIndexMd = [
          '---',
          `titel: "${cat.name}"`,
          'type: "categorie-index"',
          '---',
          '',
          `# ${cat.name}`,
          '',
          cat.description ? `${cat.description}\n` : '',
          'Terug naar: [[00 - Overzicht (MOC)|Hoofdoverzicht]]',
          '',
          '## Subcategorieën & Pagina’s',
          '',
          catIndexLinks.join('\n\n'),
          '',
        ].join('\n');

        files.push({
          path: `${cat.folder}/${catIndexName}`,
          name: catIndexName,
          title: catIndexTitle,
          kind: 'category-index',
          category: cat.name,
          content: catIndexMd,
          byteSize: Buffer.byteLength(catIndexMd, 'utf8'),
          wordCount: countWords(catIndexMd),
          links: subEntries.map((s) => `_Overzicht - ${s.name}`),
        });
      }

      // Master MOC (Map of Content)
      const mocTitle = '00 - Overzicht (MOC)';
      const mocName = `${mocTitle}.md`;
      const mocSections = categoryEntries.map((cat) => {
        const subEntries = Array.from(cat.subs.values()).sort(
          (a, b) => a.index - b.index,
        );
        const subLines = subEntries
          .map(
            (s) =>
              `  - [[_Overzicht - ${s.name}|${s.name}]] (${s.articles.length} pagina’s): ${s.articles
                .map((a) => `[[${a.title}]]`)
                .join(' · ')}`,
          )
          .join('\n');

        return `## [[_Overzicht - ${cat.name}|${cat.name}]]\n${
          cat.description ? `${cat.description}\n\n` : ''
        }${subLines}`;
      });

      const mocMd = [
        '---',
        `titel: "${rootFolder}"`,
        `onderwerp: "${topic.replace(/"/g, '\\"')}"`,
        `bron: "Nederlandse Wikipedia (alleen tekst)"`,
        `aangemaakt: "${new Date().toISOString().slice(0, 10)}"`,
        '---',
        '',
        `# ${rootFolder}`,
        '',
        `Automatisch samengestelde kennisbank op basis van de Nederlandstalige Wikipedia (${validEntries.length} tekstpagina’s, verdeeld over ${categoryEntries.length} categorieën).`,
        '',
        mocSections.join('\n\n'),
        '',
      ].join('\n');

      files.unshift({
        path: mocName,
        name: mocName,
        title: mocTitle,
        kind: 'moc',
        content: mocMd,
        byteSize: Buffer.byteLength(mocMd, 'utf8'),
        wordCount: countWords(mocMd),
        links: categoryEntries.map((c) => `_Overzicht - ${c.name}`),
      });

      const totalBytes = files.reduce((acc, f) => acc + f.byteSize, 0);
      const totalWords = files.reduce((acc, f) => acc + f.wordCount, 0);
      const totalSubcategories = categoryEntries.reduce(
        (acc, c) => acc + c.subs.size,
        0,
      );

      const vault: VaultResult = {
        topic,
        rootFolder,
        generatedAt: new Date().toISOString(),
        detail,
        files,
        stats: {
          totalFiles: files.length,
          totalArticles: validEntries.length,
          totalCategories: categoryEntries.length,
          totalSubcategories,
          totalBytes,
          totalWords,
        },
      };

      recordVaultGenerated(req, {
        topic,
        size,
        articlesCount: validEntries.length,
        bytes: totalBytes,
      });

      sendEvent({
        type: 'complete',
        phase: 'Gereed',
        message: `${validEntries.length} artikelen klaar (${(totalBytes / 1024).toFixed(1)} KB totaal).`,
        percent: 100,
        vault,
      });
      res.end();
    } catch (err: unknown) {
      const message = formatFriendlyError(err);
      recordGenerationError(req, topic || 'onbekend', message);
      sendEvent({
        type: 'error',
        error: message,
      });
      res.end();
    }
  });

  const httpServer = http.createServer(app);

  const isProduction =
    process.env.NODE_ENV === 'production' || Boolean(options.skipViteDev);

  if (!isProduction) {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: {server: httpServer},
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = options.distDir || path.resolve(resolvedDirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  if (process.env.WIKIKLUIS_DESKTOP !== '1') {
    startHourlyDiscordStatsJob();
  }

  const listenPort = options.port ?? PORT;
  const listenHost = options.host ?? '0.0.0.0';

  await new Promise<void>((resolve, reject) => {
    const onError = (err: Error) => {
      httpServer.off('listening', onListening);
      reject(err);
    };
    const onListening = () => {
      httpServer.off('error', onError);
      resolve();
    };
    httpServer.once('error', onError);
    httpServer.once('listening', onListening);
    httpServer.listen(listenPort, listenHost);
  });

  const addr = httpServer.address();
  const actualPort =
    typeof addr === 'object' && addr !== null ? addr.port : listenPort;
  console.log(`WikiKluis server draait op http://${listenHost}:${actualPort}`);

  return {
    httpServer,
    port: actualPort,
    close: () =>
      new Promise<void>((resolve, reject) => {
        httpServer.close((err) => {
          if (err) reject(err);
          else resolve();
        });
      }),
  };
}

if (process.env.WIKIKLUIS_EMBEDDED !== '1') {
  void startServer();
}
