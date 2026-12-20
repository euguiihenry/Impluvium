import type { ReactNode } from 'react';
import { Checkbox } from '@heroui/react';
import { normalizeGravitusText } from '../../lib/gravitus/parser';
import { cn } from '../../lib/utils';

interface GravitusPreviewProps {
  body: string;
  sourceSystem: string;
  notesIndex: Array<{ id: string; title: string; system: string }>;
  onOpenNoteById: (id: string) => void;
  onCreateGhostNote: (title: string, sourceSystem: string) => void;
  onFilterByTag: (tag: string) => void;
  onToggleCheckboxLine: (lineIndex: number) => void;
}

/**
 * Pure React JSX Markdown preview — NEVER uses dangerouslySetInnerHTML.
 * Immune to XSS (<script>, onerror=, etc.) by construction.
 */
export function GravitusPreview({
  body,
  sourceSystem,
  notesIndex,
  onOpenNoteById,
  onCreateGhostNote,
  onFilterByTag,
  onToggleCheckboxLine,
}: GravitusPreviewProps) {
  const byId = new Map(notesIndex.map((n) => [n.id, n]));
  const byNormTitle = new Map<string, Array<{ id: string; title: string; system: string }>>();
  for (const n of notesIndex) {
    const key = normalizeGravitusText(n.title);
    const list = byNormTitle.get(key) ?? [];
    list.push(n);
    byNormTitle.set(key, list);
  }

  const resolveTarget = (target: string): { id: string; title: string } | null => {
    const exact = byId.get(target);
    if (exact) return exact;
    const candidates = byNormTitle.get(normalizeGravitusText(target));
    if (!candidates || candidates.length === 0) return null;
    return candidates.find((c) => c.system === sourceSystem) ?? candidates[0];
  };

  const renderInline = (text: string, keyPrefix: string): ReactNode[] => {
    const nodes: ReactNode[] = [];
    const tokenRegex =
      /(\[\[[^\]\n]+\]\]|`[^`\n]+`|\*\*[^*\n]+\*\*|~~[^~\n]+~~|\*[^*\n]+\*|(?:^|\s)#[a-zA-ZÀ-ÿ0-9][a-zA-ZÀ-ÿ0-9_-]*)/g;
    let lastIndex = 0;
    let match: RegExpExecArray | null;
    let idx = 0;

    while ((match = tokenRegex.exec(text)) !== null) {
      if (match.index > lastIndex) {
        nodes.push(text.slice(lastIndex, match.index));
      }
      const token = match[0];
      const key = `${keyPrefix}-${idx++}`;

      if (token.startsWith('[[')) {
        const inner = token.slice(2, -2).trim();
        const pipeIdx = inner.indexOf('|');
        const beforeAlias = (pipeIdx >= 0 ? inner.slice(0, pipeIdx) : inner).trim();
        const alias = pipeIdx >= 0 ? inner.slice(pipeIdx + 1).trim() : '';
        const hashIdx = beforeAlias.indexOf('#');
        const target = (hashIdx >= 0 ? beforeAlias.slice(0, hashIdx) : beforeAlias).trim();
        const label = alias || beforeAlias;
        const resolved = resolveTarget(target);

        nodes.push(
          <button
            key={key}
            type="button"
            onClick={() => {
              if (resolved) onOpenNoteById(resolved.id);
              else onCreateGhostNote(target, sourceSystem);
            }}
            className={cn(
              'inline rounded px-1 py-0.5 text-left font-medium transition-colors focus-visible:outline-2 focus-visible:outline-focus',
              resolved
                ? 'bg-accent/15 text-foreground hover:bg-accent/25'
                : 'border border-dashed border-separator text-muted hover:text-foreground',
            )}
          >
            {label}
          </button>,
        );
      } else if (token.startsWith('`')) {
        nodes.push(
          <code
            key={key}
            className="rounded bg-surface-secondary px-1.5 py-0.5 font-mono text-[13px] text-foreground"
          >
            {token.slice(1, -1)}
          </code>,
        );
      } else if (token.startsWith('**')) {
        nodes.push(<strong key={key} className="font-semibold text-foreground">{token.slice(2, -2)}</strong>);
      } else if (token.startsWith('~~')) {
        nodes.push(<del key={key} className="line-through text-muted">{token.slice(2, -2)}</del>);
      } else if (token.startsWith('*')) {
        nodes.push(<em key={key} className="italic">{token.slice(1, -1)}</em>);
      } else {
        const leadingSpace = token.match(/^\s*/)?.[0] ?? '';
        const tagText = token.trim().slice(1);
        if (leadingSpace) nodes.push(leadingSpace);
        nodes.push(
          <button
            key={key}
            type="button"
            onClick={() => onFilterByTag(tagText.toLowerCase())}
            className="rounded bg-surface-secondary px-1.5 py-0.5 text-xs font-medium text-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-focus"
          >
            #{tagText}
          </button>,
        );
      }

      lastIndex = match.index + token.length;
    }

    if (lastIndex < text.length) {
      nodes.push(text.slice(lastIndex));
    }
    return nodes;
  };

  const lines = body.replace(/\r\n/g, '\n').split('\n');
  const blocks: ReactNode[] = [];
  let inCode = false;
  let codeLines: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.trim().startsWith('```')) {
      if (inCode) {
        blocks.push(
          <pre
            key={`code-${i}`}
            className="overflow-x-auto rounded-lg bg-surface-secondary p-3 font-mono text-xs text-foreground"
          >
            <code>{codeLines.join('\n')}</code>
          </pre>,
        );
        codeLines = [];
        inCode = false;
      } else {
        inCode = true;
      }
      continue;
    }
    if (inCode) {
      codeLines.push(line);
      continue;
    }

    const trimmed = line.trim();
    if (!trimmed) {
      blocks.push(<div key={`sp-${i}`} className="h-2" />);
      continue;
    }
    if (/^[=\-_*]{3,}$/.test(trimmed)) {
      blocks.push(<hr key={`hr-${i}`} className="my-3 border-separator" />);
      continue;
    }

    const taskMatch = line.match(/^(\s*[-*+]\s+)\[([ xX])\]\s+(.*)$/);
    if (taskMatch) {
      const checked = taskMatch[2].toLowerCase() === 'x';
      blocks.push(
        <div key={`chk-${i}`} className="flex items-start gap-2 py-0.5">
          <Checkbox
            aria-label={taskMatch[3]}
            isSelected={checked}
            onChange={() => onToggleCheckboxLine(i)}
            className="mt-0.5"
          />
          <span className={cn('text-sm leading-relaxed', checked && 'line-through text-muted')}>
            {renderInline(taskMatch[3], `chk-${i}`)}
          </span>
        </div>,
      );
      continue;
    }

    if (line.startsWith('### ')) {
      blocks.push(
        <h3 key={`h3-${i}`} className="pt-2 text-base font-semibold text-foreground">
          {renderInline(line.slice(4), `h3-${i}`)}
        </h3>,
      );
    } else if (line.startsWith('## ')) {
      blocks.push(
        <h2 key={`h2-${i}`} className="pt-3 text-lg font-semibold text-foreground">
          {renderInline(line.slice(3), `h2-${i}`)}
        </h2>,
      );
    } else if (line.startsWith('# ')) {
      blocks.push(
        <h1 key={`h1-${i}`} className="pt-1 text-xl font-bold text-foreground">
          {renderInline(line.slice(2), `h1-${i}`)}
        </h1>,
      );
    } else if (line.startsWith('> ')) {
      blocks.push(
        <blockquote
          key={`bq-${i}`}
          className="border-l-2 border-accent pl-3 text-sm italic leading-relaxed text-muted"
        >
          {renderInline(line.slice(2), `bq-${i}`)}
        </blockquote>,
      );
    } else if (/^[-*+]\s+/.test(trimmed)) {
      blocks.push(
        <div key={`li-${i}`} className="flex items-start gap-2 pl-2 text-sm leading-relaxed text-foreground">
          <span aria-hidden="true" className="mt-2 size-1.5 shrink-0 rounded-full bg-muted" />
          <span>{renderInline(trimmed.replace(/^[-*+]\s+/, ''), `li-${i}`)}</span>
        </div>,
      );
    } else if (/^\d+\.\s+/.test(trimmed)) {
      const numMatch = trimmed.match(/^(\d+\.)\s+(.*)$/)!;
      blocks.push(
        <div key={`ol-${i}`} className="flex items-start gap-2 pl-2 text-sm leading-relaxed text-foreground">
          <span className="shrink-0 font-medium text-muted tabular-nums">{numMatch[1]}</span>
          <span>{renderInline(numMatch[2], `ol-${i}`)}</span>
        </div>,
      );
    } else {
      blocks.push(
        <p key={`p-${i}`} className="text-sm leading-relaxed text-foreground">
          {renderInline(line, `p-${i}`)}
        </p>,
      );
    }
  }

  return (
    <div className="space-y-1.5 text-foreground" aria-label="Pré-visualização da nota">
      {blocks.length > 0 ? blocks : <p className="text-xs text-muted">Nota vazia.</p>}
    </div>
  );
}
