import type {VaultResult} from '../types/vault';

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function getUtf8Bytes(text: string): number {
  return new TextEncoder().encode(text).length;
}

function countWords(text: string): number {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

/**
 * Adds cross-topic [[wikilinks]] across all articles in a multi-topic bundle
 * plus any existing notes already discovered in the user's Obsidian vault.
 */
export function crossLinkVaultBundle(
  vaults: VaultResult[],
  existingObsidianTitles: string[] = [],
): VaultResult[] {
  if (vaults.length <= 1 && existingObsidianTitles.length === 0) {
    return vaults;
  }

  const allTargets = new Map<string, string>();
  for (const title of existingObsidianTitles) {
    if (title.length >= 4 && !title.startsWith('_Overzicht')) {
      allTargets.set(title.toLowerCase(), title);
    }
  }
  for (const v of vaults) {
    for (const f of v.files) {
      if (f.kind === 'article' && f.title.length >= 4) {
        allTargets.set(f.title.toLowerCase(), f.title);
      }
    }
  }

  const candidateTitles = Array.from(allTargets.values()).sort(
    (a, b) => b.length - a.length,
  );

  return vaults.map((vault) => {
    const updatedFiles = vault.files.map((file) => {
      if (file.kind !== 'article') return file;

      const match = file.content.match(/^(---\n[\s\S]*?\n---\n)([\s\S]*)$/);
      const frontmatter = match ? match[1] : '';
      const bodyAndFooter = match ? match[2] : file.content;

      // Split off flashcards + footer ("## Overhoorvragen #flashcards" / "--- \n Bron: ...") so Q&A cards and URLs stay clean
      const flashcardsIdx = bodyAndFooter.indexOf('\n## Overhoorvragen #flashcards');
      const footerIdx = bodyAndFooter.lastIndexOf('\n---\nBron:');
      const splitIdx =
        flashcardsIdx >= 0 && footerIdx >= 0
          ? Math.min(flashcardsIdx, footerIdx)
          : flashcardsIdx >= 0
            ? flashcardsIdx
            : footerIdx;
      const mainBody =
        splitIdx >= 0 ? bodyAndFooter.slice(0, splitIdx) : bodyAndFooter;
      const footer = splitIdx >= 0 ? bodyAndFooter.slice(splitIdx) : '';

      const linkedSet = new Set<string>(file.links);
      const existingLower = new Set(file.links.map((l) => l.toLowerCase()));
      const selfLower = file.title.toLowerCase();

      const lines = mainBody.split('\n');
      const newLines = lines.map((line) => {
        if (line.startsWith('#') || line.trim().length === 0) return line;
        let current = line;
        for (const target of candidateTitles) {
          const targetLower = target.toLowerCase();
          if (targetLower === selfLower || existingLower.has(targetLower)) {
            continue;
          }
          const pattern = new RegExp(
            `(?<!\\[\\[)(?<![\\p{L}\\p{N}_-])(${escapeRegExp(target)})(?![\\p{L}\\p{N}_-])(?!\\]\\])`,
            'iu',
          );
          if (pattern.test(current)) {
            current = current.replace(pattern, `[[${target}|$1]]`);
            existingLower.add(targetLower);
            linkedSet.add(target);
          }
        }
        return current;
      });

      const nextContent = `${frontmatter}${newLines.join('\n')}${footer}`;
      if (nextContent === file.content) return file;

      return {
        ...file,
        content: nextContent,
        links: Array.from(linkedSet),
        byteSize: getUtf8Bytes(nextContent),
        wordCount: countWords(nextContent),
      };
    });

    const totalBytes = updatedFiles.reduce((s, f) => s + f.byteSize, 0);
    const totalWords = updatedFiles.reduce((s, f) => s + f.wordCount, 0);

    return {
      ...vault,
      files: updatedFiles,
      stats: {
        ...vault.stats,
        totalBytes,
        totalWords,
      },
    };
  });
}
