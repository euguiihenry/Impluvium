import { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@heroui/react';
import {
  Bold,
  Check,
  CheckSquare,
  Code,
  Heading1,
  Heading2,
  Heading3,
  Italic,
  Link2,
  List,
  ListOrdered,
  Minus,
  Plus,
  Quote,
  Strikethrough,
  Sun,
  Trash2,
} from 'lucide-react';
import { toggleMarkdownCheckboxAtLine } from '../../lib/gravitus/links';
import { normalizeGravitusText } from '../../lib/gravitus/parser';
import type { GravitusNote, GravitusSystem } from '../../lib/gravitus/types';
import { GravitusPreview } from './GravitusPreview';
import { cn } from '../../lib/utils';

interface GravitusEditorProps {
  note: GravitusNote;
  allNotes: GravitusNote[];
  systems: GravitusSystem[];
  saveStatus: 'saved' | 'saving' | 'error';
  isSun?: boolean;
  onToggleSun?: (noteId: string) => void;
  onChangeTitle: (title: string) => void;
  onChangeBody: (body: string) => void;
  onForceSave: () => void;
  onDeleteNote: (id: string) => void;
  onOpenNoteById: (id: string) => void;
  onCreateGhostNote: (title: string, sourceSystem: string) => void;
  onFilterByTag: (tag: string) => void;
  onRenameLinksRequest: (oldTitle: string, newTitle: string) => void;
}

/**
 * Organic Live-Preview Markdown Editor (Obsidian-style):
 * Every line renders formatted immediately as React JSX (zero XSS),
 * and clicking any line opens inline Markdown editing without switching tabs.
 */
export function GravitusEditor({
  note,
  allNotes,
  systems,
  saveStatus,
  isSun = false,
  onToggleSun,
  onChangeTitle,
  onChangeBody,
  onForceSave,
  onDeleteNote,
  onOpenNoteById,
  onCreateGhostNote,
  onFilterByTag,
  onRenameLinksRequest,
}: GravitusEditorProps) {
  const [activeLineIdx, setActiveLineIdx] = useState<number | null>(null);
  const [pendingRename, setPendingRename] = useState<{ oldTitle: string; newTitle: string } | null>(
    null,
  );
  const initialTitleRef = useRef<string>(note.title);
  const lastNoteIdRef = useRef<string>(note.id);
  const activeInputRef = useRef<HTMLTextAreaElement>(null);

  // Autocomplete [[ on active line
  const [wikiQuery, setWikiQuery] = useState<string | null>(null);
  const [wikiRange, setWikiRange] = useState<{ start: number; end: number } | null>(null);

  // Notion-style slash command menu (/)
  const [slashQuery, setSlashQuery] = useState<string | null>(null);
  const [slashRange, setSlashRange] = useState<{ start: number; end: number } | null>(null);
  const [slashActiveIdx, setSlashActiveIdx] = useState(0);

  // Selection bubble toolbar
  const [selectionRange, setSelectionRange] = useState<{ start: number; end: number } | null>(null);

  const SLASH_COMMANDS = useMemo(
    () => [
      { id: 'h1', label: 'Título 1', desc: 'Seção principal', prefix: '# ', icon: Heading1 },
      { id: 'h2', label: 'Título 2', desc: 'Subtítulo', prefix: '## ', icon: Heading2 },
      { id: 'h3', label: 'Título 3', desc: 'Tópico menor', prefix: '### ', icon: Heading3 },
      { id: 'list', label: 'Lista', desc: 'Lista com marcadores', prefix: '- ', icon: List },
      { id: 'todo', label: 'Checklist', desc: 'Tarefa clicável', prefix: '- [ ] ', icon: CheckSquare },
      { id: 'num', label: 'Lista numerada', desc: 'Itens em ordem', prefix: '1. ', icon: ListOrdered },
      { id: 'quote', label: 'Citação', desc: 'Destaque em bloco', prefix: '> ', icon: Quote },
      { id: 'code', label: 'Código', desc: 'Bloco monospace', prefix: '```\n', icon: Code },
      { id: 'link', label: 'Link para nota', desc: 'Vincular [[Nota]]', prefix: '[[', icon: Link2 },
      { id: 'hr', label: 'Divisor', desc: 'Linha horizontal', prefix: '---', icon: Minus },
    ],
    [],
  );

  const filteredSlash = useMemo(() => {
    if (slashQuery === null) return [];
    const q = normalizeGravitusText(slashQuery);
    return SLASH_COMMANDS.filter(
      (cmd) =>
        !q ||
        normalizeGravitusText(cmd.label).includes(q) ||
        normalizeGravitusText(cmd.desc).includes(q),
    );
  }, [slashQuery, SLASH_COMMANDS]);

  const lines = useMemo(() => {
    const raw = note.body.replace(/\r\n/g, '\n');
    return raw.length === 0 ? [''] : raw.split('\n');
  }, [note.body]);

  useEffect(() => {
    if (lastNoteIdRef.current !== note.id) {
      lastNoteIdRef.current = note.id;
      initialTitleRef.current = note.title;
      setPendingRename(null);
      setActiveLineIdx(null);
      setWikiQuery(null);
      setWikiRange(null);
      setSlashQuery(null);
      setSlashRange(null);
      setSelectionRange(null);
    }
  }, [note.id, note.title]);

  useEffect(() => {
    const el = activeInputRef.current;
    if (!el) return;
    el.focus();
    el.style.height = 'auto';
    el.style.height = `${Math.max(28, el.scrollHeight)}px`;
  }, [activeLineIdx]);

  // Ctrl/Cmd+S manual flush
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        onForceSave();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onForceSave]);

  const sysName = (id: string) => systems.find((s) => s.id === id)?.name ?? id;

  const suggestions = useMemo(() => {
    if (wikiQuery === null) return [];
    const q = normalizeGravitusText(wikiQuery);
    return allNotes
      .filter((n) => n.id !== note.id)
      .filter((n) => !q || normalizeGravitusText(n.title).includes(q))
      .slice(0, 6);
  }, [wikiQuery, allNotes, note.id]);

  const updateLine = (index: number, nextValue: string, cursorPos?: number) => {
    const copy = [...lines];
    copy[index] = nextValue;
    onChangeBody(copy.join('\n'));

    if (typeof cursorPos === 'number') {
      const before = nextValue.slice(0, cursorPos);
      // 1) Check [[ wikilink autocomplete
      const openIdx = before.lastIndexOf('[[');
      if (openIdx !== -1 && !before.slice(openIdx + 2).includes(']]')) {
        setWikiQuery(before.slice(openIdx + 2));
        setWikiRange({ start: openIdx + 2, end: cursorPos });
        setSlashQuery(null);
        setSlashRange(null);
      } else {
        setWikiQuery(null);
        setWikiRange(null);

        // 2) Check Notion-style slash command (at line start or after whitespace)
        const slashMatch = before.match(/(?:^|\s)\/([^\s/]*)$/);
        if (slashMatch) {
          const query = slashMatch[1];
          const slashStart = before.length - query.length - 1;
          setSlashQuery(query);
          setSlashRange({ start: slashStart, end: cursorPos });
          setSlashActiveIdx(0);
        } else {
          setSlashQuery(null);
          setSlashRange(null);
        }
      }
    }
  };

  const applySlashCommand = (prefix: string) => {
    if (activeLineIdx === null || !slashRange) return;
    const line = lines[activeLineIdx] ?? '';
    const nextLine = `${line.slice(0, slashRange.start)}${prefix}${line.slice(slashRange.end)}`;
    updateLine(activeLineIdx, nextLine);
    setSlashQuery(null);
    setSlashRange(null);
    if (prefix === '[[') {
      const pos = slashRange.start + 2;
      setWikiQuery('');
      setWikiRange({ start: pos, end: pos });
    }
  };

  const wrapSelection = (before: string, after: string) => {
    if (activeLineIdx === null || !selectionRange) return;
    const line = lines[activeLineIdx] ?? '';
    const selected = line.slice(selectionRange.start, selectionRange.end);
    if (!selected) return;
    const nextLine = `${line.slice(0, selectionRange.start)}${before}${selected}${after}${line.slice(selectionRange.end)}`;
    updateLine(activeLineIdx, nextLine);
    setSelectionRange(null);
  };

  const insertWikiLink = (targetTitle: string) => {
    if (activeLineIdx === null || !wikiRange) return;
    const line = lines[activeLineIdx] ?? '';
    const nextLine = `${line.slice(0, wikiRange.start)}${targetTitle}]]${line.slice(wikiRange.end)}`;
    updateLine(activeLineIdx, nextLine);
    setWikiQuery(null);
    setWikiRange(null);
  };

  const handleLineKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>, idx: number) => {
    // Handle slash menu keyboard navigation first
    if (slashQuery !== null && filteredSlash.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSlashActiveIdx((i) => (i + 1) % filteredSlash.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSlashActiveIdx((i) => (i - 1 + filteredSlash.length) % filteredSlash.length);
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        applySlashCommand(filteredSlash[slashActiveIdx].prefix);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setSlashQuery(null);
        setSlashRange(null);
        return;
      }
    }

    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      const copy = [...lines];
      copy.splice(idx + 1, 0, '');
      onChangeBody(copy.join('\n'));
      setWikiQuery(null);
      setWikiRange(null);
      setActiveLineIdx(idx + 1);
    } else if (e.key === 'Backspace' && lines[idx] === '' && lines.length > 1) {
      e.preventDefault();
      const copy = [...lines];
      copy.splice(idx, 1);
      onChangeBody(copy.join('\n'));
      setActiveLineIdx(Math.max(0, idx - 1));
    } else if (e.key === 'ArrowUp' && idx > 0 && e.currentTarget.selectionStart === 0) {
      e.preventDefault();
      setActiveLineIdx(idx - 1);
    } else if (
      e.key === 'ArrowDown' &&
      idx < lines.length - 1 &&
      e.currentTarget.selectionStart === e.currentTarget.value.length
    ) {
      e.preventDefault();
      setActiveLineIdx(idx + 1);
    } else if (e.key === 'Escape') {
      setWikiQuery(null);
      setWikiRange(null);
      setActiveLineIdx(null);
    }
  };

  const handleTitleBlur = () => {
    const oldT = initialTitleRef.current.trim();
    const newT = note.title.trim();
    if (oldT && newT && normalizeGravitusText(oldT) !== normalizeGravitusText(newT)) {
      setPendingRename({ oldTitle: oldT, newTitle: newT });
    }
  };

  return (
    <section
      aria-label="Editor orgânico de nota"
      className="flex h-full min-w-0 flex-col rounded-xl bg-surface p-4 md:p-6"
    >
      <div className="flex h-full w-full flex-col gap-3">
      {/* Minimal top status bar with breadcrumb */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-separator pb-2.5">
        <div className="flex min-w-0 items-center gap-1.5 text-xs text-muted">
          <span className="truncate font-medium text-foreground">{sysName(note.system)}</span>
          {note.hostSunId && (() => {
            const hostSun = allNotes.find((n) => n.id === note.hostSunId);
            if (!hostSun) return null;
            return (
              <>
                <span aria-hidden="true">/</span>
                <button
                  type="button"
                  onClick={() => onOpenNoteById(hostSun.id)}
                  className="truncate hover:text-foreground"
                >
                  {hostSun.title}
                </button>
              </>
            );
          })()}
          {onToggleSun && (
            <button
              type="button"
              onClick={() => onToggleSun(note.id)}
              className={cn(
                'ml-1 inline-flex h-6 items-center gap-1 rounded-full px-2 text-xs font-medium transition-colors',
                isSun
                  ? 'bg-accent text-accent-foreground'
                  : 'bg-surface-secondary text-muted hover:text-foreground',
              )}
              title={isSun ? 'Remover de Sol (tema central)' : 'Definir como Sol (tema central)'}
            >
              <Sun size={12} />
              <span>{isSun ? 'Sol' : 'Tornar Sol'}</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1 text-xs text-muted">
            {saveStatus === 'saved' && <Check size={13} className="text-success" />}
            {saveStatus === 'saved'
              ? 'Salvo'
              : saveStatus === 'saving'
                ? 'Salvando…'
                : 'Erro ao salvar'}
          </span>

          <Button
            isIconOnly
            size="sm"
            variant="ghost"
            onPress={() => onDeleteNote(note.id)}
            aria-label="Mover nota para lixeira"
            className="h-8 w-8 rounded-lg text-muted hover:text-danger"
          >
            <Trash2 size={15} />
          </Button>
        </div>
      </div>

      {/* Rename link update prompt */}
      {pendingRename && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-surface-secondary px-3 py-2 text-xs">
          <span className="text-foreground">
            Atualizar links de <strong>{pendingRename.oldTitle}</strong> para{' '}
            <strong>{pendingRename.newTitle}</strong>?
          </span>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="primary"
              onPress={() => {
                onRenameLinksRequest(pendingRename.oldTitle, pendingRename.newTitle);
                initialTitleRef.current = pendingRename.newTitle;
                setPendingRename(null);
              }}
              className="h-7 rounded-lg px-2.5 text-xs"
            >
              Atualizar links
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onPress={() => {
                initialTitleRef.current = pendingRename.newTitle;
                setPendingRename(null);
              }}
              className="h-7 rounded-lg px-2 text-xs"
            >
              Ignorar
            </Button>
          </div>
        </div>
      )}

      {/* Title input */}
      <input
        type="text"
        aria-label="Título da nota"
        value={note.title}
        onChange={(e) => onChangeTitle(e.target.value)}
        onBlur={handleTitleBlur}
        placeholder="Título do tema ou assunto…"
        className="w-full bg-transparent text-2xl font-bold tracking-tight text-foreground placeholder:text-muted/60 focus:outline-none sm:text-3xl"
      />

      {/* Organic Live-Preview Blocks — full-area transparent canvas */}
      <div
        className="flex min-h-0 flex-1 cursor-text flex-col overflow-y-auto pr-1"
        onClick={(e) => {
          if (
            (e.target as HTMLElement).closest(
              'button, input, textarea, [role="listbox"], [role="toolbar"], a, [data-gravitus-line]',
            )
          ) {
            return;
          }
          const lastIdx = lines.length - 1;
          if (lines[lastIdx]?.trim() === '') {
            if (activeLineIdx === lastIdx) {
              activeInputRef.current?.focus();
            } else {
              setActiveLineIdx(lastIdx);
            }
          } else {
            const next = [...lines, ''];
            onChangeBody(next.join('\n'));
            setActiveLineIdx(next.length - 1);
          }
        }}
      >
        <div className="space-y-0.5">
          {lines.map((line, idx) => {
            const isEditing = activeLineIdx === idx;
            if (isEditing) {
              return (
                <div key={`line-${idx}`} className="relative">
                  <textarea
                    ref={activeInputRef}
                    rows={1}
                    value={line}
                    onChange={(e) => {
                      e.target.style.height = 'auto';
                      e.target.style.height = `${Math.max(28, e.target.scrollHeight)}px`;
                      updateLine(idx, e.target.value, e.target.selectionStart);
                    }}
                    onSelect={(e) => {
                      const el = e.currentTarget;
                      if (el.selectionStart !== el.selectionEnd) {
                        setSelectionRange({ start: el.selectionStart, end: el.selectionEnd });
                      } else {
                        setSelectionRange(null);
                      }
                    }}
                    onKeyDown={(e) => handleLineKeyDown(e, idx)}
                    onBlur={() => {
                      setTimeout(() => {
                        setWikiQuery(null);
                        setWikiRange(null);
                        setSlashQuery(null);
                        setSlashRange(null);
                        setSelectionRange(null);
                      }, 160);
                    }}
                    placeholder="Digite / para comandos ou comece a escrever…"
                    className={cn(
                      'w-full resize-none bg-transparent py-0.5 text-sm leading-relaxed text-foreground placeholder:text-muted/60 focus:outline-none',
                      idx === lines.length - 1 && line === '' && 'min-h-[45dvh]',
                    )}
                  />

                  {/* Bubble formatting toolbar on text selection */}
                  {selectionRange && (
                    <div
                      role="toolbar"
                      aria-label="Formatação de texto"
                      className="absolute left-0 bottom-full z-40 mb-1 flex items-center gap-0.5 rounded-lg bg-overlay p-1 shadow-xl"
                    >
                      <button
                        type="button"
                        aria-label="Negrito"
                        title="Negrito (**texto**)"
                        onMouseDown={(ev) => {
                          ev.preventDefault();
                          wrapSelection('**', '**');
                        }}
                        className="rounded p-1.5 text-foreground hover:bg-surface-secondary"
                      >
                        <Bold size={14} />
                      </button>
                      <button
                        type="button"
                        aria-label="Itálico"
                        title="Itálico (*texto*)"
                        onMouseDown={(ev) => {
                          ev.preventDefault();
                          wrapSelection('*', '*');
                        }}
                        className="rounded p-1.5 text-foreground hover:bg-surface-secondary"
                      >
                        <Italic size={14} />
                      </button>
                      <button
                        type="button"
                        aria-label="Taxado"
                        title="Taxado (~~texto~~)"
                        onMouseDown={(ev) => {
                          ev.preventDefault();
                          wrapSelection('~~', '~~');
                        }}
                        className="rounded p-1.5 text-foreground hover:bg-surface-secondary"
                      >
                        <Strikethrough size={14} />
                      </button>
                      <button
                        type="button"
                        aria-label="Código inline"
                        title="Código (`texto`)"
                        onMouseDown={(ev) => {
                          ev.preventDefault();
                          wrapSelection('`', '`');
                        }}
                        className="rounded p-1.5 text-foreground hover:bg-surface-secondary"
                      >
                        <Code size={14} />
                      </button>
                      <button
                        type="button"
                        aria-label="Transformar em link para nota"
                        title="Link ([[texto]])"
                        onMouseDown={(ev) => {
                          ev.preventDefault();
                          wrapSelection('[[', ']]');
                        }}
                        className="rounded p-1.5 text-foreground hover:bg-surface-secondary"
                      >
                        <Link2 size={14} />
                      </button>
                    </div>
                  )}

                  {/* Notion-style slash command menu */}
                  {slashQuery !== null && filteredSlash.length > 0 && (
                    <div
                      role="listbox"
                      aria-label="Tipos de bloco"
                      className="absolute left-0 top-full z-40 mt-1 w-64 rounded-xl bg-overlay p-1.5 shadow-xl"
                    >
                      {filteredSlash.map((cmd, cIdx) => {
                        const Icon = cmd.icon;
                        return (
                          <button
                            key={cmd.id}
                            type="button"
                            onMouseDown={(ev) => {
                              ev.preventDefault();
                              applySlashCommand(cmd.prefix);
                            }}
                            className={cn(
                              'flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs transition-colors',
                              cIdx === slashActiveIdx
                                ? 'bg-surface-secondary text-foreground'
                                : 'text-foreground/85 hover:bg-surface-secondary',
                            )}
                          >
                            <Icon size={14} className="shrink-0 text-accent" />
                            <div className="min-w-0">
                              <p className="font-medium text-foreground">{cmd.label}</p>
                              <p className="truncate text-[11px] text-muted">{cmd.desc}</p>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {wikiQuery !== null && (
                    <div
                      role="listbox"
                      aria-label="Sugestões de link"
                      className="absolute left-0 top-full z-30 mt-1 w-full max-w-sm rounded-xl bg-overlay p-1.5 shadow-lg"
                    >
                      {suggestions.map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          onMouseDown={(ev) => {
                            ev.preventDefault();
                            insertWikiLink(s.title);
                          }}
                          className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs hover:bg-surface-secondary"
                        >
                          <span className="truncate font-medium text-foreground">{s.title}</span>
                          <span className="shrink-0 text-muted">{sysName(s.system)}</span>
                        </button>
                      ))}
                      {wikiQuery.trim() && (
                        <button
                          type="button"
                          onMouseDown={(ev) => {
                            ev.preventDefault();
                            const clean = wikiQuery.trim();
                            insertWikiLink(clean);
                            onCreateGhostNote(clean, note.system);
                          }}
                          className="flex w-full items-center gap-1.5 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-accent hover:bg-surface-secondary"
                        >
                          <Plus size={13} />
                          <span>Criar nota &ldquo;{wikiQuery.trim()}&rdquo;</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            }

            if (!line.trim()) {
              return (
                <button
                  key={`line-${idx}`}
                  type="button"
                  aria-label="Editar linha"
                  onClick={() => setActiveLineIdx(idx)}
                  className="block h-6 w-full cursor-text text-left"
                />
              );
            }

            return (
              <div
                key={`line-${idx}`}
                data-gravitus-line="true"
                onClick={(e) => {
                  // Do not swallow clicks on buttons/checkboxes inside rendered line
                  if ((e.target as HTMLElement).closest('button, input, label, a')) return;
                  e.stopPropagation();
                  setActiveLineIdx(idx);
                }}
                className="cursor-text rounded-md px-1 -mx-1 py-0.5 transition-colors hover:bg-surface-secondary/40"
              >
                <GravitusPreview
                  body={line}
                  sourceSystem={note.system}
                  notesIndex={allNotes}
                  onOpenNoteById={onOpenNoteById}
                  onCreateGhostNote={onCreateGhostNote}
                  onFilterByTag={onFilterByTag}
                  onToggleCheckboxLine={() => {
                    onChangeBody(toggleMarkdownCheckboxAtLine(note.body, idx));
                  }}
                />
              </div>
            );
          })}
        </div>
      </div>
      </div>
    </section>
  );
}
