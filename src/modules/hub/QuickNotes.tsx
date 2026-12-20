import { Button, Card, ScrollShadow } from '@heroui/react';
import { ArrowRight, Plus, StickyNote } from 'lucide-react';
import type { QuickNote } from '../../hooks/usePriorityStore';

interface QuickNotesProps {
  notes: QuickNote[];
  onNavigateNotes: () => void;
}

function stripMarkdownPreview(raw?: string): string {
  if (!raw) return '';
  return raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !/^[=\-_*#`~]{2,}$/.test(line))
    .map((line) =>
      line
        .replace(/^#{1,6}\s+/, '')
        .replace(/^[-*+]\s+\[[ xX]\]\s+/, '')
        .replace(/^[-*+>]\s+/, '')
        .replace(/[*_`~]/g, ''),
    )
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function QuickNotes({ notes, onNavigateNotes }: QuickNotesProps) {
  const recent = notes.slice(0, 3);

  return (
    <Card className="flex flex-1 flex-col rounded-xl bg-surface p-4 md:p-5">
      <Card.Header className="flex flex-row items-center justify-between gap-2 pb-2">
        <div className="flex items-center gap-2">
          <StickyNote size={16} className="text-accent shrink-0" />
          <Card.Title className="text-sm font-semibold text-foreground">
            Notas Rápidas
          </Card.Title>
        </div>
        <Button
          variant="ghost"
          size="sm"
          onPress={onNavigateNotes}
          className="h-7 gap-1 rounded-lg px-2 text-xs text-muted hover:text-foreground"
        >
          <span>Abrir notas</span>
          <ArrowRight size={13} />
        </Button>
      </Card.Header>

      <Card.Content className="flex-1 min-h-0">
        {recent.length === 0 ? (
          <div className="flex flex-col items-start gap-2 py-2">
            <p className="text-xs text-muted">Nenhuma nota salva ainda.</p>
            <Button
              size="sm"
              variant="secondary"
              onPress={onNavigateNotes}
              className="rounded-lg gap-1.5"
            >
              <Plus size={14} />
              <span>Nova nota</span>
            </Button>
          </div>
        ) : (
          <ScrollShadow className="max-h-[260px] overflow-y-auto pr-1">
            <ul className="divide-y divide-separator" aria-label="Notas recentes">
              {recent.map((note) => {
                const preview = stripMarkdownPreview(note.body);
                return (
                  <li key={note.id}>
                    <button
                      type="button"
                      onClick={onNavigateNotes}
                      className="flex min-h-[44px] w-full flex-col items-start justify-center gap-0.5 rounded-lg px-1.5 py-2 text-left transition-colors hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-focus sm:min-h-[40px]"
                    >
                      <span className="truncate w-full text-sm font-medium text-foreground">
                        {note.title || 'Sem título'}
                      </span>
                      {preview && (
                        <span className="line-clamp-2 w-full text-xs text-muted">
                          {preview}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </ScrollShadow>
        )}
      </Card.Content>
    </Card>
  );
}
