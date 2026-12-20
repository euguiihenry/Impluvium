import { useEffect, useMemo, useState } from 'react';
import { Button, Card, Chip } from '@heroui/react';
import { CheckCircle2, ExternalLink, Layers, RotateCcw } from 'lucide-react';
import {
  extractFlashcardsFromNotes,
  formatNextIntervalLabel,
  getDueFlashcards,
  type FlashcardRating,
  type GravitusFlashcardProgress,
} from '../../lib/gravitus/flashcards';
import type { GravitusNote, GravitusSystem } from '../../lib/gravitus/types';
import { cn } from '../../lib/utils';

interface GravitusFlashcardsViewProps {
  notes: GravitusNote[];
  systems: GravitusSystem[];
  progressByCard: Record<string, GravitusFlashcardProgress>;
  onReviewCard: (cardId: string, rating: FlashcardRating) => void;
  onOpenNote: (noteId: string) => void;
}

const RATINGS: Array<{
  id: FlashcardRating;
  label: string;
  keyHint: string;
  toneClass: string;
}> = [
  { id: 'again', label: 'Errei', keyHint: '1', toneClass: 'bg-danger/15 text-danger hover:bg-danger/25' },
  { id: 'hard', label: 'Difícil', keyHint: '2', toneClass: 'bg-warning/15 text-warning hover:bg-warning/25' },
  { id: 'good', label: 'Bom', keyHint: '3', toneClass: 'bg-accent/20 text-foreground hover:bg-accent/30' },
  { id: 'easy', label: 'Fácil', keyHint: '4', toneClass: 'bg-success/15 text-success hover:bg-success/25' },
];

export function GravitusFlashcardsView({
  notes,
  systems,
  progressByCard,
  onReviewCard,
  onOpenNote,
}: GravitusFlashcardsViewProps) {
  const [selectedSystemId, setSelectedSystemId] = useState<string>('all');
  const [revealed, setRevealed] = useState(false);

  const allCards = useMemo(() => extractFlashcardsFromNotes(notes), [notes]);
  const filteredCards = useMemo(
    () =>
      selectedSystemId === 'all'
        ? allCards
        : allCards.filter((c) => c.system === selectedSystemId),
    [allCards, selectedSystemId],
  );
  const dueCards = useMemo(
    () => getDueFlashcards(filteredCards, progressByCard),
    [filteredCards, progressByCard],
  );

  const currentCard = dueCards[0] ?? null;
  const sysById = useMemo(() => new Map(systems.map((s) => [s.id, s])), [systems]);

  useEffect(() => {
    setRevealed(false);
  }, [currentCard?.id]);

  // Keyboard shortcuts: Space to reveal, 1-4 to rate
  useEffect(() => {
    if (!currentCard) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if (e.code === 'Space' && !revealed) {
        e.preventDefault();
        setRevealed(true);
      } else if (revealed) {
        const map: Record<string, FlashcardRating> = {
          '1': 'again',
          '2': 'hard',
          '3': 'good',
          '4': 'easy',
        };
        const rating = map[e.key];
        if (rating) {
          e.preventDefault();
          onReviewCard(currentCard.id, rating);
          setRevealed(false);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [currentCard, revealed, onReviewCard]);

  const handleRate = (rating: FlashcardRating) => {
    if (!currentCard) return;
    onReviewCard(currentCard.id, rating);
    setRevealed(false);
  };

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col gap-4 overflow-y-auto rounded-xl bg-surface p-4 md:p-6">
      {/* Header & system filter */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-separator pb-3">
        <div className="flex items-center gap-2">
          <Layers size={18} className="text-accent" />
          <div>
            <h3 className="text-sm font-semibold text-foreground">Flashcards (Logseq)</h3>
            <p className="text-xs text-muted tabular-nums">
              {dueCards.length} pendente(s) de {filteredCards.length} cartão(ões)
            </p>
          </div>
        </div>

        <select
          aria-label="Filtrar flashcards por sistema"
          value={selectedSystemId}
          onChange={(e) => setSelectedSystemId(e.target.value)}
          className="h-8 rounded-lg border border-field-border bg-field px-2.5 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-accent"
        >
          <option value="all">Todos os sistemas ({allCards.length})</option>
          {systems.map((sys) => {
            const count = allCards.filter((c) => c.system === sys.id).length;
            return (
              <option key={sys.id} value={sys.id}>
                {sys.name} ({count})
              </option>
            );
          })}
        </select>
      </div>

      {/* Empty: no cards at all */}
      {allCards.length === 0 ? (
        <div className="mx-auto my-auto max-w-md space-y-3 rounded-xl bg-surface-secondary p-6 text-center">
          <Layers size={28} className="mx-auto text-accent" />
          <h4 className="text-sm font-semibold text-foreground">Nenhum flashcard encontrado ainda</h4>
          <p className="text-xs leading-relaxed text-muted">
            Para criar um flashcard em qualquer nota do Gravitus, use o formato do Logseq:
          </p>
          <div className="space-y-2 rounded-lg bg-surface p-3 text-left font-mono text-xs text-foreground">
            <p>
              Qual a capital do Brasil? <span className="text-accent">#card</span>
              <br />
              <span className="text-muted">Brasília</span>
            </p>
            <p className="border-t border-separator pt-2">
              Ou lacuna: A água ferve a <span className="text-accent">{'{{cloze 100°C}}'}</span>.
            </p>
          </div>
        </div>
      ) : !currentCard ? (
        <div className="mx-auto my-auto max-w-md space-y-3 rounded-xl bg-surface-secondary p-6 text-center">
          <CheckCircle2 size={32} className="mx-auto text-success" />
          <h4 className="text-sm font-semibold text-foreground">Tudo revisado por hoje!</h4>
          <p className="text-xs text-muted">
            Você revisou todos os {filteredCards.length} cartão(ões) pendentes deste filtro.
          </p>
          {selectedSystemId !== 'all' && (
            <Button
              size="sm"
              variant="secondary"
              onPress={() => setSelectedSystemId('all')}
              className="gap-1.5 rounded-lg"
            >
              <RotateCcw size={13} />
              <span>Ver todos os sistemas</span>
            </Button>
          )}
        </div>
      ) : (
        <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center gap-4">
          <Card className="rounded-xl bg-surface-secondary p-5 sm:p-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
              <div className="flex flex-wrap items-center gap-1.5">
                <Chip size="sm" variant="soft" className="h-5 rounded-full bg-surface px-2 text-xs">
                  {sysById.get(currentCard.system)?.name ?? currentCard.system}
                </Chip>
                <Chip size="sm" variant="soft" className="h-5 rounded-full bg-surface px-2 text-xs">
                  {currentCard.kind === 'cloze' ? 'Lacuna (Cloze)' : 'Pergunta & Resposta'}
                </Chip>
              </div>
              <button
                type="button"
                onClick={() => onOpenNote(currentCard.noteId)}
                className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs text-muted transition-colors hover:bg-surface hover:text-foreground"
              >
                <span className="max-w-[160px] truncate">{currentCard.noteTitle}</span>
                <ExternalLink size={12} />
              </button>
            </div>

            <div className="min-h-[120px] space-y-4">
              <p className="whitespace-pre-wrap text-base font-semibold leading-relaxed text-foreground sm:text-lg">
                {currentCard.front}
              </p>

              {revealed && (
                <div className="border-t border-separator pt-4">
                  <p className="mb-1 text-[11px] font-medium uppercase tracking-wider text-muted">
                    Resposta
                  </p>
                  <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground sm:text-base">
                    {currentCard.back}
                  </p>
                </div>
              )}
            </div>
          </Card>

          {!revealed ? (
            <Button
              variant="primary"
              size="md"
              onPress={() => setRevealed(true)}
              className="mx-auto w-full max-w-xs rounded-lg font-semibold"
            >
              Mostrar resposta (Espaço)
            </Button>
          ) : (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {RATINGS.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => handleRate(r.id)}
                  className={cn(
                    'flex flex-col items-center gap-0.5 rounded-xl px-3 py-2.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-focus',
                    r.toneClass,
                  )}
                >
                  <span>
                    {r.label} ({r.keyHint})
                  </span>
                  <span className="text-[11px] font-normal opacity-80">
                    {formatNextIntervalLabel(r.id, progressByCard[currentCard.id])}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
