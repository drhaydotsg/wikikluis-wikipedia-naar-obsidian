import React from 'react';

interface MarkdownViewerProps {
  content: string;
  onNavigateLink: (targetTitle: string) => void;
  availableTitles: Set<string>;
}

interface ParsedFrontmatter {
  meta: Array<{key: string; value: string}>;
  body: string;
}

export interface MarkdownHeading {
  level: 2 | 3;
  text: string;
  id: string;
}

function cleanHeadingText(raw: string): string {
  return raw
    .replace(/\[\[([^|\]]+)\|([^\]]+)\]\]/g, '$2')
    .replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .trim();
}

function slugifyHeading(text: string, idx: number): string {
  const base = text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-');
  return `sec-${base || 'kop'}-${idx}`;
}

export function extractHeadings(markdown: string): MarkdownHeading[] {
  const {body} = parseFrontmatter(markdown);
  const headings: MarkdownHeading[] = [];
  body.split('\n').forEach((line, idx) => {
    const trimmed = line.trim();
    if (trimmed.startsWith('## ')) {
      const text = cleanHeadingText(trimmed.slice(3));
      if (text) headings.push({level: 2, text, id: slugifyHeading(text, idx)});
    } else if (trimmed.startsWith('### ')) {
      const text = cleanHeadingText(trimmed.slice(4));
      if (text) headings.push({level: 3, text, id: slugifyHeading(text, idx)});
    }
  });
  return headings;
}

function parseFrontmatter(markdown: string): ParsedFrontmatter {
  const match = markdown.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!match) {
    return {meta: [], body: markdown};
  }

  const rawMeta = match[1];
  const body = match[2].trim();
  const meta: Array<{key: string; value: string}> = [];

  const lines = rawMeta.split('\n');
  let currentKey = '';
  let listItems: string[] = [];

  const flushList = () => {
    if (currentKey && listItems.length > 0) {
      meta.push({key: currentKey, value: listItems.map((i) => `#${i}`).join(' · ')});
      listItems = [];
      currentKey = '';
    }
  };

  for (const line of lines) {
    const listMatch = line.match(/^\s*-\s+(.+)$/);
    if (listMatch && currentKey) {
      listItems.push(listMatch[1].trim());
      continue;
    }

    flushList();
    const kvMatch = line.match(/^([^:]+):\s*(.*)$/);
    if (kvMatch) {
      const key = kvMatch[1].trim();
      const val = kvMatch[2].trim().replace(/^"(.*)"$/, '$1');
      if (!val) {
        currentKey = key;
      } else {
        meta.push({key, value: val});
      }
    }
  }
  flushList();

  return {meta, body};
}

function renderInlineSegments(
  text: string,
  onNavigateLink: (targetTitle: string) => void,
  availableTitles: Set<string>,
): React.ReactNode[] {
  const tokenRegex =
    /(\[\[[^[\]]+\]\]|\[[^\]]+\]\(https?:\/\/[^)]+\)|\*\*[^*]+\*\*)/g;
  const parts = text.split(tokenRegex);

  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong
          key={idx}
          className="font-semibold text-slate-900 dark:text-slate-100"
        >
          {part.slice(2, -2)}
        </strong>
      );
    }

    if (part.startsWith('[[') && part.endsWith(']]')) {
      const inner = part.slice(2, -2);
      const [rawTarget, rawAlias] = inner.split('|');
      const target = rawTarget.trim();
      const label = (rawAlias || rawTarget).trim();
      const exists = availableTitles.has(target.toLowerCase());

      if (exists) {
        return (
          <button
            key={idx}
            type="button"
            onClick={() => onNavigateLink(target)}
            className="inline text-indigo-700 dark:text-indigo-400 hover:text-indigo-900 dark:hover:text-indigo-300 underline decoration-indigo-300 dark:decoration-indigo-500/50 underline-offset-2 font-medium cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 rounded-xs"
          >
            {label}
          </button>
        );
      }

      return (
        <span
          key={idx}
          className="text-slate-700 dark:text-slate-300 font-medium"
          title="Link naar bestaande of externe notitie"
        >
          {label}
        </span>
      );
    }

    const mdLink = part.match(/^\[([^\]]+)\]\((https?:\/\/[^)]+)\)$/);
    if (mdLink) {
      return (
        <a
          key={idx}
          href={mdLink[2]}
          target="_blank"
          rel="noopener noreferrer"
          className="text-indigo-700 dark:text-indigo-400 hover:text-indigo-900 dark:hover:text-indigo-300 underline decoration-indigo-300 dark:decoration-indigo-500/50 underline-offset-2"
        >
          {mdLink[1]}
        </a>
      );
    }

    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export const MarkdownViewer: React.FC<MarkdownViewerProps> = ({
  content,
  onNavigateLink,
  availableTitles,
}) => {
  const {meta, body} = parseFrontmatter(content);
  const lines = body.split('\n');

  const elements: React.ReactNode[] = [];
  let listBuffer: Array<{indent: number; text: string}> = [];

  const flushList = (keyPrefix: number) => {
    if (listBuffer.length === 0) return;
    elements.push(
      <ul
        key={`ul-${keyPrefix}`}
        className="my-3 space-y-1.5 text-slate-700 dark:text-slate-300"
      >
        {listBuffer.map((item, idx) => (
          <li
            key={idx}
            className="flex items-start gap-2.5 leading-relaxed"
            style={{paddingLeft: `${item.indent * 16}px`}}
          >
            <span className="text-slate-400 dark:text-slate-500 select-none mt-0.5">
              •
            </span>
            <span className="min-w-0">
              {renderInlineSegments(item.text, onNavigateLink, availableTitles)}
            </span>
          </li>
        ))}
      </ul>,
    );
    listBuffer = [];
  };

  lines.forEach((line, idx) => {
    const listMatch = line.match(/^(\s*)-\s+(.+)$/);
    if (listMatch) {
      const indent = Math.floor(listMatch[1].length / 2);
      listBuffer.push({indent, text: listMatch[2]});
      return;
    }

    flushList(idx);

    const trimmed = line.trim();
    if (!trimmed) {
      return;
    }

    if (trimmed === '?') {
      elements.push(
        <div
          key={idx}
          className="text-[11px] font-mono uppercase tracking-wider text-indigo-700 dark:text-indigo-400 -mt-2 mb-1"
        >
          Antwoord
        </div>,
      );
      return;
    }

    if (trimmed === '---') {
      elements.push(
        <hr key={idx} className="my-6 border-slate-200 dark:border-slate-800" />,
      );
      return;
    }

    if (trimmed.startsWith('# ')) {
      elements.push(
        <h1
          key={idx}
          className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-50 mb-4 mt-1"
        >
          {trimmed.slice(2)}
        </h1>,
      );
      return;
    }

    if (trimmed.startsWith('## ')) {
      const headingId = slugifyHeading(cleanHeadingText(trimmed.slice(3)), idx);
      elements.push(
        <h2
          key={idx}
          id={headingId}
          className="text-lg font-semibold text-slate-900 dark:text-slate-100 mt-7 mb-2.5 pt-4 border-t border-slate-100 dark:border-slate-800/80 scroll-mt-4"
        >
          {renderInlineSegments(trimmed.slice(3), onNavigateLink, availableTitles)}
        </h2>,
      );
      return;
    }

    if (trimmed.startsWith('### ')) {
      const headingId = slugifyHeading(cleanHeadingText(trimmed.slice(4)), idx);
      elements.push(
        <h3
          key={idx}
          id={headingId}
          className="text-base font-semibold text-slate-800 dark:text-slate-200 mt-5 mb-2 scroll-mt-4"
        >
          {renderInlineSegments(trimmed.slice(4), onNavigateLink, availableTitles)}
        </h3>,
      );
      return;
    }

    if (trimmed.startsWith('#### ')) {
      elements.push(
        <h4
          key={idx}
          className="text-sm font-semibold text-slate-800 dark:text-slate-200 mt-4 mb-1.5"
        >
          {renderInlineSegments(trimmed.slice(5), onNavigateLink, availableTitles)}
        </h4>,
      );
      return;
    }

    elements.push(
      <p
        key={idx}
        className="text-[15px] leading-7 text-slate-700 dark:text-slate-300 mb-3.5 max-w-[72ch]"
      >
        {renderInlineSegments(trimmed, onNavigateLink, availableTitles)}
      </p>,
    );
  });

  flushList(lines.length);

  return (
    <div>
      {meta.length > 0 && (
        <div className="mb-6 pb-4 border-b border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-xs">
          {meta.map((entry) => (
            <div key={entry.key} className="flex items-baseline gap-2 min-w-0">
              <span className="font-mono text-slate-400 dark:text-slate-500 shrink-0">
                {entry.key}:
              </span>
              <span className="text-slate-600 dark:text-slate-300 truncate">
                {entry.value.startsWith('http') ? (
                  <a
                    href={entry.value}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-indigo-700 dark:text-indigo-400 hover:underline"
                  >
                    {entry.value}
                  </a>
                ) : (
                  entry.value
                )}
              </span>
            </div>
          ))}
        </div>
      )}
      <div>{elements}</div>
    </div>
  );
};
