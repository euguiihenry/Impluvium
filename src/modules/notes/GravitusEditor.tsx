import { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@heroui/react';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Placeholder from '@tiptap/extension-placeholder';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import { Markdown } from '@tiptap/markdown';
import {
  Bold,
  Check,
  CheckSquare,
  Code,
  Heading1,
  Heading2,
  Heading3,
  Image as ImageIcon,
  Italic,
  Layers,
  Link2,
  List,
  ListOrdered,
  Minus,
  Paperclip,
  Quote,
  Strikethrough,
  Sun,
  Trash2,
} from 'lucide-react';
import { getCyclesForPlanningYear, getPlanningYearForDate } from '../../lib/cycles';
import { normalizeGravitusText } from '../../lib/gravitus/parser';
import type { GravitusNote, GravitusSystem } from '../../lib/gravitus/types';
import type { GoalItem } from '../../lib/projectsGoals';
import { ResponsiveModal } from '../../components/dialogs/ResponsiveModal';
import { cn } from '../../lib/utils';

interface GravitusEditorProps {
  note: GravitusNote;
  allNotes: GravitusNote[];
  systems: GravitusSystem[];
  saveStatus: 'saved' | 'saving' | 'error';
  isSun?: boolean;
  onToggleSun?: (noteId: string) => void;
  goals?: GoalItem[];
  linkedGoalId?: string;
  linkedCycleId?: string;
  onChangeLinkedGoal?: (noteId: string, goalId?: string) => void;
  onChangeLinkedCycle?: (noteId: string, cycleId?: string) => void;
  onChangeTitle: (title: string) => void;
  onChangeBody: (body: string) => void;
  onForceSave: () => void;
  onDeleteNote: (id: string) => void;
  onOpenNoteById: (id: string) => void;
  onCreateGhostNote: (title: string, sourceSystem: string) => void;
  onFilterByTag: (tag: string) => void;
  onRenameLinksRequest: (oldTitle: string, newTitle: string) => void;
}

type SlashCommandId =
  | 'flashcard'
  | 'h1'
  | 'h2'
  | 'h3'
  | 'list'
  | 'todo'
  | 'num'
  | 'quote'
  | 'code'
  | 'link'
  | 'hr';

/**
 * Ensures legacy single-newline plain-text lines become independent Markdown paragraphs
 * so toggling lists, checkboxes, headings or blockquotes only affects the current line.
 * Keeps code fences, lists, blockquotes and `#card` Q&A pairs intact.
 */
function normalizeMarkdownForTiptap(md: string): string {
  if (!md) return '';
  const rawLines = md.replace(/\r\n/g, '\n').split('\n');
  const out: string[] = [];
  let inCodeFence = false;

  const isBlockPrefix = (line: string) =>
    /^(\s*[-*+]\s+|\s*\d+\.\s+|>\s*|#{1,6}\s+|```|---+$)/.test(line);

  for (let i = 0; i < rawLines.length; i++) {
    const cur = rawLines[i];
    const trimmed = cur.trim();
    if (/^```/.test(trimmed)) {
      inCodeFence = !inCodeFence;
      out.push(cur);
      continue;
    }
    out.push(cur);
    if (inCodeFence || i === rawLines.length - 1) continue;

    const next = rawLines[i + 1];
    const nextTrimmed = next.trim();
    if (!trimmed || !nextTrimmed) continue;
    // Keep `#card` question attached to its indented answer line
    if (/(^|\s)#card\b/i.test(trimmed)) continue;
    // Keep consecutive list / blockquote lines together
    if (isBlockPrefix(cur) && isBlockPrefix(next)) continue;
    // Separate plain lines into distinct paragraphs
    if (!isBlockPrefix(cur) && !isBlockPrefix(next)) {
      out.push('');
    }
  }
  return out.join('\n');
}

/**
 * Tiptap Open-Source Editor backed strictly by pure Markdown (@tiptap/markdown).
 * Preserves all Gravitus features: [[wiki links]], #tags, / slash menu, inline Flashcards,
 * checklists, rename-links prompt, and Sun toggle.
 */
export function GravitusEditor({
  note,
  allNotes,
  systems,
  saveStatus,
  isSun = false,
  onToggleSun,
  goals = [],
  linkedGoalId,
  linkedCycleId,
  onChangeLinkedGoal,
  onChangeLinkedCycle,
  onChangeTitle,
  onChangeBody,
  onForceSave,
  onDeleteNote,
  onOpenNoteById,
  onRenameLinksRequest,
}: GravitusEditorProps) {
  const [pendingRename, setPendingRename] = useState<{ oldTitle: string; newTitle: string } | null>(
    null,
  );
  const initialTitleRef = useRef<string>(note.title);
  const lastNoteIdRef = useRef<string>(note.id);
  const lastEmittedMdRef = useRef<string>(note.body);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleInsertImageFile = (file: File | undefined) => {
    if (!file || !editor) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) return;
      const alt = file.name.replace(/[[\]()]/g, '');
      const insertDataUrl = (url: string) => {
        editor.chain().focus().insertContent(`\n![${alt}](${url})\n`).run();
      };
      // Redimensiona imagens grandes (> 400KB) para manter o arquivo leve no Google Drive
      if (file.size > 400 * 1024 && file.type.startsWith('image/')) {
        const img = new window.Image();
        img.onload = () => {
          const maxW = 1200;
          const scale = img.width > maxW ? maxW / img.width : 1;
          const canvas = document.createElement('canvas');
          canvas.width = Math.round(img.width * scale);
          canvas.height = Math.round(img.height * scale);
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            insertDataUrl(canvas.toDataURL('image/jpeg', 0.82));
          } else {
            insertDataUrl(dataUrl);
          }
        };
        img.onerror = () => insertDataUrl(dataUrl);
        img.src = dataUrl;
      } else {
        insertDataUrl(dataUrl);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleInsertAttachmentFile = (file: File | undefined) => {
    if (!file || !editor) return;
    if (file.type.startsWith('image/')) {
      handleInsertImageFile(file);
      return;
    }
    const maxBytes = 2 * 1024 * 1024;
    if (file.size > maxBytes) {
      window.alert('Arquivo muito grande para embutir na nota (limite: 2 MB).');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) return;
      const kb = Math.max(1, Math.round(file.size / 1024));
      const safeName = file.name.replace(/[[\]()]/g, '');
      editor.chain().focus().insertContent(`\n[📎 ${safeName} (${kb} KB)](${dataUrl})\n`).run();
    };
    reader.readAsDataURL(file);
  };

  // Slash command menu (/)
  const [slashState, setSlashState] = useState<{
    query: string;
    from: number;
    to: number;
    top: number;
    left: number;
  } | null>(null);
  const [slashActiveIdx, setSlashActiveIdx] = useState(0);

  // Wiki link autocomplete ([[)
  const [wikiState, setWikiState] = useState<{
    query: string;
    from: number;
    to: number;
    top: number;
    left: number;
  } | null>(null);

  // Inline Quizlet-style Flashcard composer
  const [cardComposer, setCardComposer] = useState<{
    front: string;
    back: string;
  } | null>(null);

  const SLASH_COMMANDS = useMemo(
    () => [
      { id: 'flashcard' as SlashCommandId, label: 'Flashcard', desc: 'Criar cartão (Frente / Verso)', icon: Layers },
      { id: 'h1' as SlashCommandId, label: 'Título 1', desc: 'Seção principal', icon: Heading1 },
      { id: 'h2' as SlashCommandId, label: 'Título 2', desc: 'Subtítulo', icon: Heading2 },
      { id: 'h3' as SlashCommandId, label: 'Título 3', desc: 'Tópico menor', icon: Heading3 },
      { id: 'list' as SlashCommandId, label: 'Lista', desc: 'Lista com marcadores', icon: List },
      { id: 'todo' as SlashCommandId, label: 'Checklist', desc: 'Tarefa clicável', icon: CheckSquare },
      { id: 'num' as SlashCommandId, label: 'Lista numerada', desc: 'Itens em ordem', icon: ListOrdered },
      { id: 'quote' as SlashCommandId, label: 'Citação', desc: 'Destaque em bloco', icon: Quote },
      { id: 'code' as SlashCommandId, label: 'Código', desc: 'Bloco monospace', icon: Code },
      { id: 'link' as SlashCommandId, label: 'Link para nota', desc: 'Vincular [[Nota]]', icon: Link2 },
      { id: 'hr' as SlashCommandId, label: 'Divisor', desc: 'Linha horizontal', icon: Minus },
    ],
    [],
  );

  const filteredSlash = useMemo(() => {
    if (!slashState) return [];
    const q = normalizeGravitusText(slashState.query);
    return SLASH_COMMANDS.filter(
      (cmd) =>
        !q ||
        normalizeGravitusText(cmd.label).includes(q) ||
        normalizeGravitusText(cmd.desc).includes(q),
    );
  }, [slashState, SLASH_COMMANDS]);

  const suggestions = useMemo(() => {
    if (!wikiState) return [];
    const q = normalizeGravitusText(wikiState.query);
    return allNotes
      .filter((n) => n.id !== note.id)
      .filter((n) => !q || normalizeGravitusText(n.title).includes(q))
      .slice(0, 6);
  }, [wikiState, allNotes, note.id]);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
      }),
      TaskList,
      TaskItem.configure({ nested: true }),
      Placeholder.configure({
        placeholder: 'Escreva em Markdown… Digite / para comandos ou [[ para vincular notas',
      }),
      Markdown.configure({
        indentation: { style: 'space', size: 2 },
      }),
    ],
    content: normalizeMarkdownForTiptap(note.body || ''),
    contentType: 'markdown',
    onUpdate: ({ editor: ed }) => {
      const md = ed.getMarkdown();
      if (md !== lastEmittedMdRef.current) {
        lastEmittedMdRef.current = md;
        onChangeBody(md);
      }

      // Detect [[ wiki-link trigger or / slash command trigger around cursor
      const { from } = ed.state.selection;
      const $pos = ed.state.selection.$from;
      const textBefore = $pos.parent.textBetween(0, $pos.parentOffset, undefined, '\ufffc');

      const getPopupCoords = () => {
        try {
          const c = ed.view.coordsAtPos(from);
          const maxLeft = typeof window !== 'undefined' ? window.innerWidth - 280 : c.left;
          const maxTop = typeof window !== 'undefined' ? window.innerHeight - 260 : c.bottom + 6;
          return {
            top: Math.max(12, Math.min(c.bottom + 6, maxTop)),
            left: Math.max(12, Math.min(c.left, maxLeft)),
          };
        } catch {
          return { top: 120, left: 40 };
        }
      };

      const wikiMatch = textBefore.match(/\[\[([^\[\]\n]*)$/);
      if (wikiMatch) {
        const coords = getPopupCoords();
        setWikiState({
          query: wikiMatch[1],
          from: from - wikiMatch[1].length - 2,
          to: from,
          ...coords,
        });
        setSlashState(null);
        return;
      }
      setWikiState(null);

      const slashMatch = textBefore.match(/(?:^|\s)\/([a-zA-Z0-9À-ÿ_-]*)$/);
      if (slashMatch) {
        const coords = getPopupCoords();
        setSlashState({
          query: slashMatch[1],
          from: from - slashMatch[1].length - 1,
          to: from,
          ...coords,
        });
        setSlashActiveIdx(0);
      } else {
        setSlashState(null);
      }
    },
    editorProps: {
      attributes: {
        class: 'outline-none min-h-[280px] text-sm leading-relaxed text-foreground',
      },
      handleKeyDown: (_view, event) => {
        if (slashState && filteredSlash.length > 0) {
          if (event.key === 'ArrowDown') {
            event.preventDefault();
            setSlashActiveIdx((i) => (i + 1) % filteredSlash.length);
            return true;
          }
          if (event.key === 'ArrowUp') {
            event.preventDefault();
            setSlashActiveIdx((i) => (i - 1 + filteredSlash.length) % filteredSlash.length);
            return true;
          }
          if (event.key === 'Enter' || event.key === 'Tab') {
            event.preventDefault();
            const chosen = filteredSlash[slashActiveIdx];
            if (chosen) applySlashCommand(chosen.id);
            return true;
          }
          if (event.key === 'Escape') {
            event.preventDefault();
            setSlashState(null);
            return true;
          }
        }
        return false;
      },
    },
  });

  // Sync editor content ONLY when switching notes or when external changes happen while unfocused
  useEffect(() => {
    if (!editor) return;
    if (lastNoteIdRef.current !== note.id) {
      lastNoteIdRef.current = note.id;
      initialTitleRef.current = note.title;
      lastEmittedMdRef.current = note.body;
      setPendingRename(null);
      setSlashState(null);
      setWikiState(null);
      setCardComposer(null);
      editor.commands.setContent(normalizeMarkdownForTiptap(note.body || ''), {
        contentType: 'markdown',
        emitUpdate: false,
      });
      return;
    }
    if (!editor.isFocused && note.body !== lastEmittedMdRef.current) {
      lastEmittedMdRef.current = note.body;
      editor.commands.setContent(normalizeMarkdownForTiptap(note.body || ''), {
        contentType: 'markdown',
        emitUpdate: false,
      });
    }
  }, [editor, note.id, note.body, note.title]);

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

  const applySlashCommand = (id: SlashCommandId) => {
    if (!editor) return;
    if (slashState) {
      editor.chain().focus().deleteRange({ from: slashState.from, to: slashState.to }).run();
      setSlashState(null);
    } else {
      editor.chain().focus().run();
    }

    switch (id) {
      case 'flashcard':
        setCardComposer({ front: '', back: '' });
        break;
      case 'h1':
        editor.chain().focus().toggleHeading({ level: 1 }).run();
        break;
      case 'h2':
        editor.chain().focus().toggleHeading({ level: 2 }).run();
        break;
      case 'h3':
        editor.chain().focus().toggleHeading({ level: 3 }).run();
        break;
      case 'list':
        editor.chain().focus().toggleBulletList().run();
        break;
      case 'todo':
        editor.chain().focus().toggleTaskList().run();
        break;
      case 'num':
        editor.chain().focus().toggleOrderedList().run();
        break;
      case 'quote':
        editor.chain().focus().toggleBlockquote().run();
        break;
      case 'code':
        editor.chain().focus().toggleCodeBlock().run();
        break;
      case 'hr':
        editor.chain().focus().setHorizontalRule().run();
        break;
      case 'link': {
        const pos = editor.state.selection.from;
        editor.chain().focus().insertContent('[[').run();
        const c = editor.view.coordsAtPos(pos + 2);
        setWikiState({
          query: '',
          from: pos,
          to: pos + 2,
          top: Math.max(12, Math.min(c.bottom + 6, window.innerHeight - 240)),
          left: Math.max(12, Math.min(c.left, window.innerWidth - 280)),
        });
        break;
      }
    }
  };

  const insertWikiLink = (targetTitle: string) => {
    if (!editor || !wikiState) return;
    editor
      .chain()
      .focus()
      .deleteRange({ from: wikiState.from, to: wikiState.to })
      .insertContent(`[[${targetTitle}]]`)
      .run();
    setWikiState(null);
  };

  const handleInsertInlineCard = () => {
    if (!editor || !cardComposer) return;
    const front = cardComposer.front.trim();
    const back = cardComposer.back.trim();
    if (!front || !back) return;
    const backLines = back
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .map((l) => `  - ${l}`)
      .join('\n');
    const cardMd = `- ${front} #card\n${backLines}\n\n`;
    editor.chain().focus().insertContent(cardMd, { contentType: 'markdown' }).run();
    setCardComposer(null);
  };

  const sysName = (id: string) => systems.find((s) => s.id === id)?.name ?? id;

  const handleTitleBlur = () => {
    const oldT = initialTitleRef.current.trim();
    const newT = note.title.trim();
    if (oldT && newT && normalizeGravitusText(oldT) !== normalizeGravitusText(newT)) {
      setPendingRename({ oldTitle: oldT, newTitle: newT });
    }
  };

  return (
    <section
      aria-label="Editor Markdown Tiptap"
      className="flex h-full min-w-0 flex-col rounded-xl bg-surface p-4 md:p-6"
    >
      <div className="flex h-full w-full flex-col gap-3">
        {/* Top status bar with breadcrumb */}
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
                    className="truncate text-accent hover:underline"
                  >
                    {hostSun.title || 'Sol'}
                  </button>
                </>
              );
            })()}
          </div>

          <div className="flex items-center gap-1.5">
            {onToggleSun && (
              <Button
                size="sm"
                variant={isSun ? 'secondary' : 'ghost'}
                onPress={() => onToggleSun(note.id)}
                className={cn(
                  'h-7 gap-1 rounded-lg px-2 text-xs',
                  isSun && 'text-accent',
                )}
              >
                <Sun size={13} />
                <span>{isSun ? 'Sol' : 'Tornar Sol'}</span>
              </Button>
            )}

            <span className="inline-flex items-center gap-1 px-1.5 text-[11px] text-muted">
              {saveStatus === 'saved' && <Check size={12} className="text-success" />}
              {saveStatus === 'saved' ? 'Salvo' : saveStatus === 'saving' ? 'Salvando…' : 'Erro'}
            </span>

            <Button
              isIconOnly
              size="sm"
              variant="ghost"
              aria-label="Mover nota para a lixeira"
              onPress={() => onDeleteNote(note.id)}
              className="h-7 w-7 rounded-lg text-muted hover:text-danger"
            >
              <Trash2 size={14} />
            </Button>
          </div>
        </div>

        {/* Rename links prompt */}
        {pendingRename && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-accent/15 px-3 py-2 text-xs text-foreground">
            <span>
              Atualizar referências <code>[[{pendingRename.oldTitle}]]</code> para{' '}
              <code>[[{pendingRename.newTitle}]]</code> nas outras notas?
            </span>
            <div className="flex items-center gap-1.5">
              <Button
                size="sm"
                variant="ghost"
                onPress={() => {
                  initialTitleRef.current = pendingRename.newTitle;
                  setPendingRename(null);
                }}
                className="h-7 rounded-lg text-xs"
              >
                Ignorar
              </Button>
              <Button
                size="sm"
                variant="primary"
                onPress={() => {
                  onRenameLinksRequest(pendingRename.oldTitle, pendingRename.newTitle);
                  initialTitleRef.current = pendingRename.newTitle;
                  setPendingRename(null);
                }}
                className="h-7 rounded-lg text-xs font-semibold"
              >
                Atualizar links
              </Button>
            </div>
          </div>
        )}

        {/* Note Title */}
        <input
          type="text"
          aria-label="Título da nota"
          value={note.title}
          onChange={(e) => onChangeTitle(e.target.value)}
          onBlur={handleTitleBlur}
          placeholder="Sem título"
          className="w-full bg-transparent text-xl font-bold tracking-tight text-foreground placeholder:text-muted/60 focus:outline-none sm:text-2xl"
        />

        {/* Optional Nota ↔ Meta / Ciclo link bar */}
        {(onChangeLinkedGoal || onChangeLinkedCycle) && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {onChangeLinkedCycle && (() => {
              const curY = getPlanningYearForDate(new Date());
              const cycles = [
                ...getCyclesForPlanningYear(curY),
                ...getCyclesForPlanningYear(curY + 1),
              ];
              return (
                <select
                  aria-label="Vincular nota a um Ciclo"
                  value={linkedCycleId ?? ''}
                  onChange={(e) =>
                    onChangeLinkedCycle(note.id, e.target.value || undefined)
                  }
                  className="h-7 rounded-lg border border-field-border bg-field px-2 text-[11px] text-muted focus:text-foreground focus:outline-none focus:ring-1 focus:ring-accent"
                >
                  <option value="">Sem ciclo vinculado</option>
                  {cycles.map((c) => (
                    <option key={c.id} value={c.id}>
                      Ciclo: {c.title} ({c.season})
                    </option>
                  ))}
                </select>
              );
            })()}
            {onChangeLinkedGoal && goals.length > 0 && (
              <select
                aria-label="Vincular nota a uma Meta"
                value={linkedGoalId ?? ''}
                onChange={(e) =>
                  onChangeLinkedGoal(note.id, e.target.value || undefined)
                }
                className="h-7 max-w-[220px] rounded-lg border border-field-border bg-field px-2 text-[11px] text-muted focus:text-foreground focus:outline-none focus:ring-1 focus:ring-accent"
              >
                <option value="">Sem meta vinculada</option>
                {goals.map((g) => (
                  <option key={g.id} value={g.id}>
                    Meta: {g.name}
                  </option>
                ))}
              </select>
            )}
          </div>
        )}

        {/* Compact Markdown Formatting Toolbar */}
        {editor && (
          <div className="flex items-center gap-0.5 overflow-x-auto border-y border-separator py-1.5">
            <button
              type="button"
              title="Negrito"
              onMouseDown={(e) => {
                e.preventDefault();
                editor.chain().focus().toggleBold().run();
              }}
              className={cn(
                'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-foreground/80 hover:bg-surface-secondary',
                editor.isActive('bold') && 'bg-surface-secondary text-accent',
              )}
            >
              <Bold size={14} />
            </button>
            <button
              type="button"
              title="Itálico"
              onMouseDown={(e) => {
                e.preventDefault();
                editor.chain().focus().toggleItalic().run();
              }}
              className={cn(
                'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-foreground/80 hover:bg-surface-secondary',
                editor.isActive('italic') && 'bg-surface-secondary text-accent',
              )}
            >
              <Italic size={14} />
            </button>
            <button
              type="button"
              title="Tachado"
              onMouseDown={(e) => {
                e.preventDefault();
                editor.chain().focus().toggleStrike().run();
              }}
              className={cn(
                'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-foreground/80 hover:bg-surface-secondary',
                editor.isActive('strike') && 'bg-surface-secondary text-accent',
              )}
            >
              <Strikethrough size={14} />
            </button>
            <button
              type="button"
              title="Código inline"
              onMouseDown={(e) => {
                e.preventDefault();
                editor.chain().focus().toggleCode().run();
              }}
              className={cn(
                'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-foreground/80 hover:bg-surface-secondary',
                editor.isActive('code') && 'bg-surface-secondary text-accent',
              )}
            >
              <Code size={14} />
            </button>
            <span className="mx-1 h-4 w-px shrink-0 bg-separator" />
            <button
              type="button"
              title="Título 1"
              onMouseDown={(e) => {
                e.preventDefault();
                editor.chain().focus().toggleHeading({ level: 1 }).run();
              }}
              className={cn(
                'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-foreground/80 hover:bg-surface-secondary',
                editor.isActive('heading', { level: 1 }) && 'bg-surface-secondary text-accent',
              )}
            >
              <Heading1 size={14} />
            </button>
            <button
              type="button"
              title="Título 2"
              onMouseDown={(e) => {
                e.preventDefault();
                editor.chain().focus().toggleHeading({ level: 2 }).run();
              }}
              className={cn(
                'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-foreground/80 hover:bg-surface-secondary',
                editor.isActive('heading', { level: 2 }) && 'bg-surface-secondary text-accent',
              )}
            >
              <Heading2 size={14} />
            </button>
            <button
              type="button"
              title="Título 3"
              onMouseDown={(e) => {
                e.preventDefault();
                editor.chain().focus().toggleHeading({ level: 3 }).run();
              }}
              className={cn(
                'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-foreground/80 hover:bg-surface-secondary',
                editor.isActive('heading', { level: 3 }) && 'bg-surface-secondary text-accent',
              )}
            >
              <Heading3 size={14} />
            </button>
            <span className="mx-1 h-4 w-px shrink-0 bg-separator" />
            <button
              type="button"
              title="Lista"
              onMouseDown={(e) => {
                e.preventDefault();
                editor.chain().focus().toggleBulletList().run();
              }}
              className={cn(
                'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-foreground/80 hover:bg-surface-secondary',
                editor.isActive('bulletList') && 'bg-surface-secondary text-accent',
              )}
            >
              <List size={14} />
            </button>
            <button
              type="button"
              title="Lista numerada"
              onMouseDown={(e) => {
                e.preventDefault();
                editor.chain().focus().toggleOrderedList().run();
              }}
              className={cn(
                'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-foreground/80 hover:bg-surface-secondary',
                editor.isActive('orderedList') && 'bg-surface-secondary text-accent',
              )}
            >
              <ListOrdered size={14} />
            </button>
            <button
              type="button"
              title="Checklist"
              onMouseDown={(e) => {
                e.preventDefault();
                editor.chain().focus().toggleTaskList().run();
              }}
              className={cn(
                'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-foreground/80 hover:bg-surface-secondary',
                editor.isActive('taskList') && 'bg-surface-secondary text-accent',
              )}
            >
              <CheckSquare size={14} />
            </button>
            <button
              type="button"
              title="Citação"
              onMouseDown={(e) => {
                e.preventDefault();
                editor.chain().focus().toggleBlockquote().run();
              }}
              className={cn(
                'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-foreground/80 hover:bg-surface-secondary',
                editor.isActive('blockquote') && 'bg-surface-secondary text-accent',
              )}
            >
              <Quote size={14} />
            </button>
            <button
              type="button"
              title="Bloco de código"
              onMouseDown={(e) => {
                e.preventDefault();
                editor.chain().focus().toggleCodeBlock().run();
              }}
              className={cn(
                'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg font-mono text-[11px] font-semibold text-foreground/80 hover:bg-surface-secondary',
                editor.isActive('codeBlock') && 'bg-surface-secondary text-accent',
              )}
            >
              {'{}'}
            </button>
            <button
              type="button"
              title="Divisor horizontal"
              onMouseDown={(e) => {
                e.preventDefault();
                editor.chain().focus().setHorizontalRule().run();
              }}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-foreground/80 hover:bg-surface-secondary"
            >
              <Minus size={14} />
            </button>
            <span className="mx-1 h-4 w-px shrink-0 bg-separator" />
            <input
              ref={imageInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                handleInsertImageFile(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
            <input
              ref={fileInputRef}
              type="file"
              className="hidden"
              onChange={(e) => {
                handleInsertAttachmentFile(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              title="Inserir imagem"
              aria-label="Inserir imagem"
              onMouseDown={(e) => {
                e.preventDefault();
                imageInputRef.current?.click();
              }}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-foreground/80 hover:bg-surface-secondary"
            >
              <ImageIcon size={14} />
            </button>
            <button
              type="button"
              title="Anexar arquivo"
              aria-label="Anexar arquivo"
              onMouseDown={(e) => {
                e.preventDefault();
                fileInputRef.current?.click();
              }}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-foreground/80 hover:bg-surface-secondary"
            >
              <Paperclip size={14} />
            </button>
            <button
              type="button"
              title="Link para nota ([[)"
              onMouseDown={(e) => {
                e.preventDefault();
                applySlashCommand('link');
              }}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-foreground/80 hover:bg-surface-secondary"
            >
              <Link2 size={14} />
            </button>
            <span className="mx-1 h-4 w-px shrink-0 bg-separator" />
            <button
              type="button"
              title="Inserir Flashcard (/flashcard)"
              onMouseDown={(e) => {
                e.preventDefault();
                setSlashState(null);
                setWikiState(null);
                setCardComposer({ front: '', back: '' });
              }}
              className="flex h-8 shrink-0 items-center gap-1 rounded-lg px-2 text-xs font-medium text-foreground/85 hover:bg-surface-secondary"
            >
              <Layers size={14} className="text-accent" />
              <span className="hidden sm:inline">Flashcard</span>
            </button>
          </div>
        )}

        {/* Overlay Quizlet-style Flashcard Composer */}
        <ResponsiveModal
          isOpen={Boolean(cardComposer)}
          onOpenChange={(open) => {
            if (!open) setCardComposer(null);
          }}
          title="Novo Flashcard"
          description="Salvo em Markdown puro (#card) direto na nota."
          size="md"
          footer={
            <div className="flex w-full items-center justify-end gap-2">
              <Button
                size="sm"
                variant="ghost"
                onPress={() => setCardComposer(null)}
                className="h-9 rounded-lg text-xs"
              >
                Cancelar
              </Button>
              <Button
                size="sm"
                variant="primary"
                isDisabled={!cardComposer?.front.trim() || !cardComposer?.back.trim()}
                onPress={handleInsertInlineCard}
                className="h-9 rounded-lg text-xs font-semibold"
              >
                Inserir cartão
              </Button>
            </div>
          }
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-muted">
                Termo / Frente
              </label>
              <input
                type="text"
                autoFocus
                value={cardComposer?.front ?? ''}
                onChange={(ev) =>
                  setCardComposer((prev) => (prev ? { ...prev, front: ev.target.value } : null))
                }
                placeholder="Ex.: O que é mitocôndria?"
                className="h-10 w-full rounded-lg border border-field-border bg-field px-3 text-sm text-foreground placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-muted">
                Definição / Verso
              </label>
              <input
                type="text"
                value={cardComposer?.back ?? ''}
                onChange={(ev) =>
                  setCardComposer((prev) => (prev ? { ...prev, back: ev.target.value } : null))
                }
                onKeyDown={(ev) => {
                  if (ev.key === 'Enter') {
                    ev.preventDefault();
                    handleInsertInlineCard();
                  }
                }}
                placeholder="Ex.: Organela responsável pela respiração celular"
                className="h-10 w-full rounded-lg border border-field-border bg-field px-3 text-sm text-foreground placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent"
              />
            </div>
          </div>
        </ResponsiveModal>

        {/* Floating Slash Command Menu (/) anchored to cursor */}
        {slashState && filteredSlash.length > 0 && (
          <div
            role="listbox"
            aria-label="Comandos de bloco"
            style={{ top: slashState.top, left: slashState.left }}
            className="fixed z-50 max-h-60 w-64 overflow-y-auto rounded-xl bg-overlay p-1.5 shadow-xl"
          >
            {filteredSlash.map((cmd, cIdx) => {
              const Icon = cmd.icon;
              return (
                <button
                  key={cmd.id}
                  type="button"
                  onMouseDown={(ev) => {
                    ev.preventDefault();
                    applySlashCommand(cmd.id);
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
                    <div className="font-medium">{cmd.label}</div>
                    <div className="truncate text-[11px] text-muted">{cmd.desc}</div>
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {/* Floating Wiki-link autocomplete ([[) anchored to cursor */}
        {wikiState && suggestions.length > 0 && (
          <div
            role="listbox"
            aria-label="Vincular nota"
            style={{ top: wikiState.top, left: wikiState.left }}
            className="fixed z-50 max-h-52 w-64 overflow-y-auto rounded-xl bg-overlay p-1.5 shadow-xl"
          >
            {suggestions.map((item) => (
              <button
                key={item.id}
                type="button"
                onMouseDown={(ev) => {
                  ev.preventDefault();
                  insertWikiLink(item.title);
                }}
                className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-foreground hover:bg-surface-secondary"
              >
                <span className="truncate font-medium">{item.title}</span>
                <span className="shrink-0 text-[11px] text-muted">{sysName(item.system)}</span>
              </button>
            ))}
          </div>
        )}

        {/* Tiptap ProseMirror Editor Surface */}
        <div
          className={cn(
            'min-h-0 flex-1 overflow-y-auto pr-1 select-text',
            '[&_.ProseMirror]:select-text [&_.ProseMirror]:whitespace-pre-wrap [&_.ProseMirror]:break-words',
            '[&_.ProseMirror_h1]:mt-4 [&_.ProseMirror_h1]:mb-2 [&_.ProseMirror_h1]:text-xl [&_.ProseMirror_h1]:font-bold',
            '[&_.ProseMirror_h2]:mt-3 [&_.ProseMirror_h2]:mb-1.5 [&_.ProseMirror_h2]:text-lg [&_.ProseMirror_h2]:font-semibold',
            '[&_.ProseMirror_h3]:mt-2.5 [&_.ProseMirror_h3]:mb-1 [&_.ProseMirror_h3]:text-base [&_.ProseMirror_h3]:font-semibold',
            '[&_.ProseMirror_p]:my-1.5',
            '[&_.ProseMirror_ul]:my-1.5 [&_.ProseMirror_ul]:list-disc [&_.ProseMirror_ul]:pl-5',
            '[&_.ProseMirror_ol]:my-1.5 [&_.ProseMirror_ol]:list-decimal [&_.ProseMirror_ol]:pl-5',
            '[&_.ProseMirror_blockquote]:my-2 [&_.ProseMirror_blockquote]:rounded-r-lg [&_.ProseMirror_blockquote]:border-l-[3px] [&_.ProseMirror_blockquote]:border-solid [&_.ProseMirror_blockquote]:border-accent [&_.ProseMirror_blockquote]:bg-surface-secondary/60 [&_.ProseMirror_blockquote]:py-1.5 [&_.ProseMirror_blockquote]:pr-3 [&_.ProseMirror_blockquote]:pl-3.5 [&_.ProseMirror_blockquote]:italic [&_.ProseMirror_blockquote]:text-muted',
            '[&_.ProseMirror_pre]:my-2 [&_.ProseMirror_pre]:overflow-x-auto [&_.ProseMirror_pre]:rounded-lg [&_.ProseMirror_pre]:bg-surface-secondary [&_.ProseMirror_pre]:p-3 [&_.ProseMirror_pre]:font-mono [&_.ProseMirror_pre]:text-xs',
            '[&_.ProseMirror_code]:rounded [&_.ProseMirror_code]:bg-surface-secondary [&_.ProseMirror_code]:px-1 [&_.ProseMirror_code]:py-0.5 [&_.ProseMirror_code]:font-mono [&_.ProseMirror_code]:text-xs',
            '[&_.ProseMirror_hr]:my-4 [&_.ProseMirror_hr]:border-separator',
            '[&_.ProseMirror_ul[data-type="taskList"]]:list-none [&_.ProseMirror_ul[data-type="taskList"]]:pl-0',
            '[&_.ProseMirror_ul[data-type="taskList"]_li]:flex [&_.ProseMirror_ul[data-type="taskList"]_li]:items-start [&_.ProseMirror_ul[data-type="taskList"]_li]:gap-2',
            '[&_.ProseMirror_p.is-editor-empty:first-child::before]:pointer-events-none [&_.ProseMirror_p.is-editor-empty:first-child::before]:float-left [&_.ProseMirror_p.is-editor-empty:first-child::before]:h-0 [&_.ProseMirror_p.is-editor-empty:first-child::before]:text-muted/60 [&_.ProseMirror_p.is-editor-empty:first-child::before]:content-[attr(data-placeholder)]',
          )}
        >
          <EditorContent editor={editor} />
        </div>
      </div>
    </section>
  );
}
