import type {FlashcardItem, VaultResult} from '../types/vault';

function stripMarkdownTokens(text: string): string {
  return text
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2')
    .replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractBodyWithoutFrontmatter(markdown: string): string {
  const match = markdown.match(/^---\n[\s\S]*?\n---\n([\s\S]*)$/);
  return match ? match[1].trim() : markdown.trim();
}

function parseExplicitFlashcards(
  markdown: string,
  sourceTitle: string,
  sourcePath: string,
  category?: string,
): FlashcardItem[] {
  const marker = '## Overhoorvragen #flashcards';
  const markerIdx = markdown.indexOf(marker);
  if (markerIdx < 0) return [];

  const afterMarker = markdown.slice(markerIdx + marker.length);
  const footerIdx = afterMarker.indexOf('\n---\n');
  const blockSection = (
    footerIdx >= 0 ? afterMarker.slice(0, footerIdx) : afterMarker
  ).trim();

  const cards: FlashcardItem[] = [];
  const rawBlocks = blockSection.split(/\n{2,}/);
  rawBlocks.forEach((raw, idx) => {
    const parts = raw.split(/\n\?\n/);
    if (parts.length !== 2) return;
    const q = stripMarkdownTokens(parts[0]);
    const a = stripMarkdownTokens(parts[1]);
    if (q.length >= 8 && a.length >= 12) {
      cards.push({
        id: `${sourcePath}#card-${idx}`,
        question: q,
        answer: a,
        sourceTitle,
        sourcePath,
        category,
        fromMarkdownBlock: true,
      });
    }
  });

  return cards;
}

function deriveFallbackCards(
  markdown: string,
  sourceTitle: string,
  sourcePath: string,
  category?: string,
): FlashcardItem[] {
  const body = extractBodyWithoutFrontmatter(markdown);
  const footerIdx = body.lastIndexOf('\n---\nBron:');
  const cleanBody = footerIdx >= 0 ? body.slice(0, footerIdx) : body;

  const paragraphs = cleanBody
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0 && !p.startsWith('#') && !p.startsWith('- '));

  if (paragraphs.length === 0) return [];
  const firstClean = stripMarkdownTokens(paragraphs[0]);
  if (firstClean.length < 30) return [];

  const sentences = firstClean.match(/[^.!?]+[.!?]+/g) || [firstClean];
  const answer = sentences.slice(0, 2).join(' ').slice(0, 240).trim();
  if (answer.length < 25) return [];

  return [
    {
      id: `${sourcePath}#auto-0`,
      question: category
        ? `Wat is of betekent ${sourceTitle} (${category})?`
        : `Wat is of betekent ${sourceTitle}?`,
      answer,
      sourceTitle,
      sourcePath,
      category,
      fromMarkdownBlock: false,
    },
  ];
}

export function extractVaultFlashcards(
  vaults: VaultResult[],
  topicFilter?: string,
): FlashcardItem[] {
  const allCards: FlashcardItem[] = [];

  for (const vault of vaults) {
    if (topicFilter && vault.topic !== topicFilter) continue;
    for (const file of vault.files) {
      if (file.kind !== 'article') continue;
      const explicit = parseExplicitFlashcards(
        file.content,
        file.title,
        file.path,
        file.category,
      );
      if (explicit.length > 0) {
        allCards.push(...explicit);
      } else {
        allCards.push(
          ...deriveFallbackCards(
            file.content,
            file.title,
            file.path,
            file.category,
          ),
        );
      }
    }
  }

  return allCards;
}
