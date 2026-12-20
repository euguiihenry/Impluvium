import { useEffect, useRef } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Placeholder from '@tiptap/extension-placeholder';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import { Markdown } from '@tiptap/markdown';
import {
  Bold,
  CheckSquare,
  Code,
  Heading1,
  Heading2,
  Heading3,
  Italic,
  List,
  ListOrdered,
  Minus,
  Quote,
  Strikethrough,
} from 'lucide-react';
import { cn } from '../lib/utils';

interface MarkdownEditorProps {
  /** Unique ID of the document being edited (forces content sync on switch) */
  docId: string;
  value: string;
  onChange: (markdown: string) => void;
  placeholder?: string;
  minHeightClass?: string;
  ariaLabel?: string;
}

/**
 * Reusable Tiptap Open-Source Markdown Editor (same engine as Gravitus).
 * Stores and emits strictly pure Markdown via @tiptap/markdown.
 */
export function MarkdownEditor({
  docId,
  value,
  onChange,
  placeholder = 'Escreva em Markdown…',
  minHeightClass = 'min-h-[300px]',
  ariaLabel = 'Editor Markdown',
}: MarkdownEditorProps) {
  const lastDocIdRef = useRef<string>(docId);
  const lastEmittedMdRef = useRef<string>(value);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
      }),
      TaskList,
      TaskItem.configure({ nested: true }),
      Placeholder.configure({ placeholder }),
      Markdown.configure({
        indentation: { style: 'space', size: 2 },
      }),
    ],
    content: value || '',
    contentType: 'markdown',
    onUpdate: ({ editor: ed }) => {
      const md = ed.getMarkdown();
      if (md !== lastEmittedMdRef.current) {
        lastEmittedMdRef.current = md;
        onChange(md);
      }
    },
    editorProps: {
      attributes: {
        'aria-label': ariaLabel,
        class: cn('outline-none text-sm leading-relaxed text-foreground', minHeightClass),
      },
    },
  });

  useEffect(() => {
    if (!editor) return;
    if (lastDocIdRef.current !== docId) {
      lastDocIdRef.current = docId;
      lastEmittedMdRef.current = value;
      editor.commands.setContent(value || '', { contentType: 'markdown', emitUpdate: false });
      return;
    }
    if (!editor.isFocused && value !== lastEmittedMdRef.current) {
      lastEmittedMdRef.current = value;
      editor.commands.setContent(value || '', { contentType: 'markdown', emitUpdate: false });
    }
  }, [editor, docId, value]);

  return (
    <div className="flex flex-1 flex-col gap-2">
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
        </div>
      )}

      <div
        className={cn(
          'min-h-0 flex-1 overflow-y-auto px-1 py-1 select-text',
          '[&_.ProseMirror]:select-text [&_.ProseMirror]:whitespace-pre-wrap [&_.ProseMirror]:break-words',
          '[&_.ProseMirror_h1]:mt-3 [&_.ProseMirror_h1]:mb-2 [&_.ProseMirror_h1]:text-xl [&_.ProseMirror_h1]:font-bold',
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
  );
}
