import { normalizeGravitusText } from './parser';

/**
 * Replaces [[oldTitle]], [[oldTitle|alias]], and [[oldTitle#section]] with [[newTitle...]]
 * while ignoring fenced code blocks and inline code spans.
 */
export function renameWikiLinksInBody(
  body: string,
  oldTitle: string,
  newTitle: string,
): { body: string; replacedCount: number } {
  const normOld = normalizeGravitusText(oldTitle);
  const cleanNew = newTitle.trim();
  if (!normOld || !cleanNew) return { body, replacedCount: 0 };

  let replacedCount = 0;
  // Split preserving fenced code blocks and inline code
  const parts = body.split(/(```[\s\S]*?```|~~~[\s\S]*?~~~|`[^`\n]+`)/g);
  const updated = parts
    .map((segment, idx) => {
      // Odd indices are code blocks/spans — leave untouched
      if (idx % 2 === 1) return segment;
      return segment.replace(/\[\[([^\]\n]+)\]\]/g, (full, inner: string) => {
        const pipeIdx = inner.indexOf('|');
        const beforeAlias = pipeIdx >= 0 ? inner.slice(0, pipeIdx) : inner;
        const aliasPart = pipeIdx >= 0 ? inner.slice(pipeIdx) : '';

        const hashIdx = beforeAlias.indexOf('#');
        const targetRaw = (hashIdx >= 0 ? beforeAlias.slice(0, hashIdx) : beforeAlias).trim();
        const sectionPart = hashIdx >= 0 ? beforeAlias.slice(hashIdx) : '';

        if (normalizeGravitusText(targetRaw) !== normOld) return full;
        replacedCount += 1;
        return `[[${cleanNew}${sectionPart}${aliasPart}]]`;
      });
    })
    .join('');

  return { body: updated, replacedCount };
}

/** Toggles a markdown task checkbox (- [ ] / - [x]) at a 0-based line index. */
export function toggleMarkdownCheckboxAtLine(body: string, lineIndex: number): string {
  const lines = body.split('\n');
  if (lineIndex < 0 || lineIndex >= lines.length) return body;
  const line = lines[lineIndex];
  if (/^(\s*[-*+]\s+)\[ \]/.test(line)) {
    lines[lineIndex] = line.replace(/^(\s*[-*+]\s+)\[ \]/, '$1[x]');
  } else if (/^(\s*[-*+]\s+)\[[xX]\]/.test(line)) {
    lines[lineIndex] = line.replace(/^(\s*[-*+]\s+)\[[xX]\]/, '$1[ ]');
  }
  return lines.join('\n');
}

/** Returns CSS variable name for a Gravitus system colorIndex (0..7). */
export function getSystemColorVar(colorIndex: number): string {
  const safe = ((Math.floor(colorIndex) % 8) + 8) % 8;
  return `var(--system-${safe + 1})`;
}
