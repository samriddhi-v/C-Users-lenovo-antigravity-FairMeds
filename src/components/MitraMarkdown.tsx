import React from 'react';

interface MitraMarkdownProps {
  text: string;
  className?: string;
}

const SAFE_URL_RE = /^(https?:\/\/|mailto:)/i;

/**
 * Renders inline Markdown safely as React nodes without dangerouslySetInnerHTML.
 * Supports bold (** / __), italic (* / _), bold-italic (***), inline code (`),
 * and safe links ([label](url)), plus graceful handling of unclosed streaming markers.
 * Arbitrary HTML tags are always rendered as escaped plain text.
 */
function renderInline(input: string, keyPrefix: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  let i = 0;
  let buf = '';
  let tok = 0;

  const flush = () => {
    if (buf) {
      nodes.push(buf);
      buf = '';
    }
  };

  while (i < input.length) {
    const ch = input[i];

    // 1. Inline code: `code` (also tolerates unclosed trailing ` mid-stream)
    if (ch === '`') {
      const end = input.indexOf('`', i + 1);
      if (end !== -1) {
        flush();
        nodes.push(
          <code
            key={`${keyPrefix}-c${tok++}`}
            className="px-1.5 py-0.5 rounded bg-[var(--fm-surface-2)] border border-[var(--fm-border)] text-[0.86em] font-mono text-[var(--fm-heading)] break-words"
          >
            {input.slice(i + 1, end)}
          </code>
        );
        i = end + 1;
        continue;
      }
      // Graceful streaming inline code without showing raw backtick
      if (i < input.length - 1) {
        flush();
        nodes.push(
          <code
            key={`${keyPrefix}-cs${tok++}`}
            className="px-1.5 py-0.5 rounded bg-[var(--fm-surface-2)] border border-[var(--fm-border)] text-[0.86em] font-mono text-[var(--fm-heading)] break-words"
          >
            {input.slice(i + 1)}
          </code>
        );
        break;
      }
    }

    // 2. Safe Markdown link: [label](url)
    if (ch === '[') {
      const closeBracket = input.indexOf(']', i + 1);
      if (closeBracket !== -1 && input[closeBracket + 1] === '(') {
        const closeParen = input.indexOf(')', closeBracket + 2);
        if (closeParen !== -1) {
          const label = input.slice(i + 1, closeBracket);
          const rawUrl = input.slice(closeBracket + 2, closeParen).trim();
          if (SAFE_URL_RE.test(rawUrl)) {
            flush();
            nodes.push(
              <a
                key={`${keyPrefix}-a${tok++}`}
                href={rawUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-[var(--fm-accent)] underline underline-offset-2 hover:text-[var(--fm-heading)] break-words"
              >
                {renderInline(label, `${keyPrefix}-al${tok}`)}
              </a>
            );
            i = closeParen + 1;
            continue;
          }
        }
      }
    }

    // 3. Bold-italic: ***text***
    if (input.startsWith('***', i) && input[i + 3] && !/\s/.test(input[i + 3])) {
      const end = input.indexOf('***', i + 3);
      if (end !== -1 && !/\s/.test(input[end - 1])) {
        flush();
        nodes.push(
          <strong key={`${keyPrefix}-bi${tok++}`} className="font-semibold italic text-[var(--fm-heading)]">
            {renderInline(input.slice(i + 3, end), `${keyPrefix}-bii${tok}`)}
          </strong>
        );
        i = end + 3;
        continue;
      }
    }

    // 4. Bold: **text** or __text__ (tolerates unclosed trailing marker mid-stream)
    if (input.startsWith('**', i) || input.startsWith('__', i)) {
      const marker = input.slice(i, i + 2);
      const nextChar = input[i + 2];
      const prevChar = i > 0 ? input[i - 1] : '';
      const canOpen =
        Boolean(nextChar) &&
        !/\s/.test(nextChar) &&
        (marker === '**' || !/\w/.test(prevChar));

      if (canOpen) {
        const end = input.indexOf(marker, i + 2);
        if (end !== -1 && end > i + 2 && !/\s/.test(input[end - 1])) {
          flush();
          nodes.push(
            <strong key={`${keyPrefix}-b${tok++}`} className="font-semibold text-[var(--fm-heading)]">
              {renderInline(input.slice(i + 2, end), `${keyPrefix}-bi${tok}`)}
            </strong>
          );
          i = end + 2;
          continue;
        }
        // Unclosed ** at end of streamed text — render bold without literal marker
        if (marker === '**' && end === -1 && input.length > i + 2) {
          flush();
          nodes.push(
            <strong key={`${keyPrefix}-bs${tok++}`} className="font-semibold text-[var(--fm-heading)]">
              {renderInline(input.slice(i + 2), `${keyPrefix}-bsi${tok}`)}
            </strong>
          );
          break;
        }
      }
    }

    // 5. Italic: *text* or _text_
    if (ch === '*' || ch === '_') {
      const nextChar = input[i + 1];
      const prevChar = i > 0 ? input[i - 1] : '';
      const canOpen =
        Boolean(nextChar) &&
        nextChar !== ch &&
        !/\s/.test(nextChar) &&
        (ch === '*' || !/\w/.test(prevChar));

      if (canOpen) {
        let end = i + 1;
        let found = -1;
        while (end < input.length) {
          const idx = input.indexOf(ch, end);
          if (idx === -1) break;
          const beforeEnd = input[idx - 1];
          const afterEnd = input[idx + 1] || '';
          const doubled = input[idx + 1] === ch || input[idx - 1] === ch;
          const wordBoundOk = ch === '*' || !/\w/.test(afterEnd);
          if (!doubled && beforeEnd && !/\s/.test(beforeEnd) && wordBoundOk) {
            found = idx;
            break;
          }
          end = idx + 1;
        }
        if (found !== -1) {
          flush();
          nodes.push(
            <em key={`${keyPrefix}-i${tok++}`} className="italic">
              {renderInline(input.slice(i + 1, found), `${keyPrefix}-ii${tok}`)}
            </em>
          );
          i = found + 1;
          continue;
        }
      }
    }

    buf += ch;
    i++;
  }

  flush();
  return nodes;
}

function isTableSeparator(line: string): boolean {
  const trimmed = line.trim();
  return /^\|?[\s:-]+\|[\s|:-]*$/.test(trimmed) && trimmed.includes('-');
}

function parseTableCells(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim());
}

/**
 * Zero-dependency, XSS-safe Markdown renderer for Mitra responses.
 * Renders headings, bold, italic, bullet/numbered lists, code blocks,
 * inline code, blockquotes, horizontal rules, tables, and line breaks.
 * Works identically on completed and partially streamed responses.
 */
export const MitraMarkdown: React.FC<MitraMarkdownProps> = ({ text, className = '' }) => {
  const normalized = text.replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');
  const blocks: React.ReactNode[] = [];
  let i = 0;
  let blockKey = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    // Skip blank separator lines
    if (!trimmed) {
      i++;
      continue;
    }

    // 1. Fenced code block (tolerates unclosed fence during streaming)
    const fenceMatch = trimmed.match(/^```([\w-]*)\s*$/);
    if (fenceMatch) {
      const codeLang = fenceMatch[1];
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length && lines[i].trim().startsWith('```')) {
        i++;
      }
      blocks.push(
        <div
          key={`bk-${blockKey++}`}
          className="my-2 rounded-lg border border-[var(--fm-border)] bg-[var(--fm-surface-2)] overflow-hidden"
        >
          {codeLang && (
            <div className="px-2.5 py-1 border-b border-[var(--fm-border)] text-[10px] font-mono uppercase tracking-wider text-[var(--fm-muted)]">
              {codeLang}
            </div>
          )}
          <pre className="p-2.5 overflow-x-auto text-[0.82em] font-mono leading-relaxed text-[var(--fm-text)]">
            <code>{codeLines.join('\n')}</code>
          </pre>
        </div>
      );
      continue;
    }

    // 2. Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push(
        <hr key={`bk-${blockKey++}`} className="my-2.5 border-0 border-t border-[var(--fm-border)]" />
      );
      i++;
      continue;
    }

    // 3. Headings (# .. ####)
    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const content = headingMatch[2].replace(/\s+#+$/, '');
      const headingCls =
        level === 1
          ? 'text-[1.06em] font-bold text-[var(--fm-heading)] mt-2.5 mb-1 leading-snug'
          : level === 2
          ? 'text-[1em] font-semibold text-[var(--fm-heading)] mt-2 mb-1 leading-snug'
          : 'text-[0.94em] font-semibold text-[var(--fm-heading)] mt-1.5 mb-0.5 leading-snug';
      blocks.push(
        <p key={`bk-${blockKey++}`} role="heading" aria-level={Math.min(level + 2, 6)} className={headingCls}>
          {renderInline(content, `h-${blockKey}`)}
        </p>
      );
      i++;
      continue;
    }

    // 4. GFM Table
    if (
      trimmed.includes('|') &&
      i + 1 < lines.length &&
      isTableSeparator(lines[i + 1])
    ) {
      const headers = parseTableCells(trimmed);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().includes('|') && lines[i].trim() !== '') {
        rows.push(parseTableCells(lines[i]));
        i++;
      }
      blocks.push(
        <div
          key={`bk-${blockKey++}`}
          className="my-2 overflow-x-auto rounded-lg border border-[var(--fm-border)]"
        >
          <table className="w-full border-collapse text-left text-[0.88em]">
            <thead className="bg-[var(--fm-surface-2)] text-[var(--fm-heading)]">
              <tr>
                {headers.map((h, ci) => (
                  <th key={ci} className="px-2.5 py-1.5 font-semibold border-b border-[var(--fm-border)]">
                    {renderInline(h, `th-${blockKey}-${ci}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--fm-border)]/70">
              {rows.map((row, ri) => (
                <tr key={ri}>
                  {headers.map((_, ci) => (
                    <td key={ci} className="px-2.5 py-1.5 text-[var(--fm-text)]">
                      {renderInline(row[ci] ?? '', `td-${blockKey}-${ri}-${ci}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // 5. Blockquote
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }
      blocks.push(
        <blockquote
          key={`bk-${blockKey++}`}
          className="my-1.5 pl-3 border-l-2 border-[var(--fm-cyan)] text-[var(--fm-text-soft)] space-y-0.5"
        >
          {quoteLines.map((ql, qi) => (
            <p key={qi}>{renderInline(ql, `q-${blockKey}-${qi}`)}</p>
          ))}
        </blockquote>
      );
      continue;
    }

    // 6. Unordered bullet list (-, *, •)
    if (/^\s*([-*•])\s+/.test(line)) {
      const items: Array<{ indent: number; text: string }> = [];
      while (i < lines.length && /^\s*([-*•])\s+/.test(lines[i])) {
        const m = lines[i].match(/^(\s*)([-*•])\s+(.*)$/);
        if (!m) break;
        items.push({ indent: m[1].length, text: m[3] });
        i++;
      }
      blocks.push(
        <ul key={`bk-${blockKey++}`} className="my-1.5 space-y-1 pl-4 list-disc marker:text-[var(--fm-accent)]">
          {items.map((item, li) => (
            <li
              key={li}
              className={item.indent >= 2 ? 'ml-3 list-[circle]' : undefined}
            >
              {renderInline(item.text, `ul-${blockKey}-${li}`)}
            </li>
          ))}
        </ul>
      );
      continue;
    }

    // 7. Ordered numbered list (1. , 2. )
    if (/^\s*\d+[.)]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+[.)]\s+/, ''));
        i++;
      }
      blocks.push(
        <ol
          key={`bk-${blockKey++}`}
          className="my-1.5 space-y-1 pl-5 list-decimal marker:font-semibold marker:text-[var(--fm-accent)]"
        >
          {items.map((item, li) => (
            <li key={li}>{renderInline(item, `ol-${blockKey}-${li}`)}</li>
          ))}
        </ol>
      );
      continue;
    }

    // 8. Standard paragraph (preserving intentional single line breaks)
    const paraLines: string[] = [];
    while (i < lines.length) {
      const cur = lines[i];
      const curTrim = cur.trim();
      if (
        !curTrim ||
        curTrim.startsWith('```') ||
        /^#{1,4}\s+/.test(curTrim) ||
        /^(-{3,}|\*{3,}|_{3,})$/.test(curTrim) ||
        curTrim.startsWith('>') ||
        /^\s*([-*•])\s+/.test(cur) ||
        /^\s*\d+[.)]\s+/.test(cur) ||
        (curTrim.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1]))
      ) {
        break;
      }
      paraLines.push(cur);
      i++;
    }
    const thisKey = blockKey++;
    blocks.push(
      <p key={`bk-${thisKey}`} className="leading-relaxed break-words">
        {paraLines.map((pl, pi) => (
          <React.Fragment key={pi}>
            {pi > 0 && <br />}
            {renderInline(pl, `p-${thisKey}-${pi}`)}
          </React.Fragment>
        ))}
      </p>
    );
  }

  return (
    <div className={`space-y-1.5 text-inherit break-words ${className}`}>
      {blocks}
    </div>
  );
};
