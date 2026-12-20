import { useEffect, useMemo, useState } from 'react';
import { Button, Card, Chip, ProgressBar } from '@heroui/react';
import {
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  Check,
  CheckCircle2,
  ExternalLink,
  Layers,
  Plus,
  RotateCcw,
  Shuffle,
  Trash2,
  X,
} from 'lucide-react';
import {
  extractFlashcardsFromNotes,
  getDueFlashcards,
  type FlashcardRating,
  type GravitusFlashcard,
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
  onCreateCards?: (targetNoteId: string, cards: Array<{ front: string; back: string }>) => void;
}

interface DraftCardRow {
  id: string;
  front: string;
  back: string;
}

function makeDraftRow(): DraftCardRow {
  return { id: `row-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, front: '', back: '' };
}

export function GravitusFlashcardsView({
  notes,
  systems,
  progressByCard,
  onReviewCard,
  onOpenNote,
  onCreateCards,
}: GravitusFlashcardsViewProps) {
  const [selectedSystemId, setSelectedSystemId] = useState<string>('all');
  const [mode, setMode] = useState<'study' | 'create'>('study');
  const [deckMode, setDeckMode] = useState<'all' | 'due'>('all');
  const [flipped, setFlipped] = useState(false);
  const [swapSides, setSwapSides] = useState(false);
  const [shuffledOrder, setShuffledOrder] = useState<string[] | null>(null);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [knownIds, setKnownIds] = useState<Set<string>>(new Set());
  const [learningIds, setLearningIds] = useState<Set<string>>(new Set());

  // Quizlet-style quick creator state
  const [targetNoteId, setTargetNoteId] = useState<string>(() => notes[0]?.id ?? '');
  const [draftRows, setDraftRows] = useState<DraftCardRow[]>(() => [makeDraftRow(), makeDraftRow()]);

  useEffect(() => {
    if (notes.length > 0 && !notes.some((n) => n.id === targetNoteId)) {
      setTargetNoteId(notes[0].id);
    }
  }, [notes, targetNoteId]);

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

  const baseDeck = deckMode === 'due' ? dueCards : filteredCards;

  const deck: GravitusFlashcard[] = useMemo(() => {
    if (!shuffledOrder) return baseDeck;
    const byId = new Map(baseDeck.map((c) => [c.id, c]));
    const ordered: GravitusFlashcard[] = [];
    for (const id of shuffledOrder) {
      const c = byId.get(id);
      if (c) ordered.push(c);
    }
    for (const c of baseDeck) {
      if (!shuffledOrder.includes(c.id)) ordered.push(c);
    }
    return ordered;
  }, [baseDeck, shuffledOrder]);

  const safeIdx = deck.length > 0 ? Math.min(currentIdx, deck.length - 1) : 0;
  const currentCard = deck[safeIdx] ?? null;
  const sysById = useMemo(() => new Map(systems.map((s) => [s.id, s])), [systems]);

  const isSessionFinished = deck.length > 0 && knownIds.size + learningIds.size >= deck.length && currentIdx >= deck.length;

  useEffect(() => {
    setFlipped(false);
  }, [currentCard?.id, safeIdx]);

  const handleResetSession = () => {
    setCurrentIdx(0);
    setFlipped(false);
    setKnownIds(new Set());
    setLearningIds(new Set());
  };

  const handleShuffle = () => {
    const ids = baseDeck.map((c) => c.id);
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [ids[i], ids[j]] = [ids[j], ids[i]];
    }
    setShuffledOrder(ids);
    handleResetSession();
  };

  const handleMark = (status: 'learning' | 'known') => {
    if (!currentCard) return;
    if (status === 'known') {
      setKnownIds((prev) => new Set(prev).add(currentCard.id));
      setLearningIds((prev) => {
        const next = new Set(prev);
        next.delete(currentCard.id);
        return next;
      });
      onReviewCard(currentCard.id, 'good');
    } else {
      setLearningIds((prev) => new Set(prev).add(currentCard.id));
      setKnownIds((prev) => {
        const next = new Set(prev);
        next.delete(currentCard.id);
        return next;
      });
      onReviewCard(currentCard.id, 'again');
    }
    setFlipped(false);
    setCurrentIdx((i) => i + 1);
  };

  // Keyboard shortcuts (Quizlet-style): Space = flip, Left = Ainda aprendendo, Right = Sei
  useEffect(() => {
    if (mode !== 'study' || !currentCard || isSessionFinished) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if (e.code === 'Space') {
        e.preventDefault();
        setFlipped((v) => !v);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleMark('known');
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handleMark('learning');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const handleSaveDraftCards = () => {
    if (!onCreateCards || !targetNoteId) return;
    const valid = draftRows
      .map((r) => ({ front: r.front.trim(), back: r.back.trim() }))
      .filter((r) => r.front && r.back);
    if (valid.length === 0) return;
    onCreateCards(targetNoteId, valid);
    setDraftRows([makeDraftRow(), makeDraftRow()]);
    setMode('study');
    handleResetSession();
  };

  const validDraftCount = draftRows.filter((r) => r.front.trim() && r.back.trim()).length;
  const frontText = currentCard ? (swapSides ? currentCard.back : currentCard.front) : '';
  const backText = currentCard ? (swapSides ? currentCard.front : currentCard.back) : '';
  const progressPct = deck.length > 0 ? Math.min(100, Math.round((Math.min(currentIdx, deck.length) / deck.length) * 100)) : 0;

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col gap-4 overflow-y-auto rounded-xl bg-surface p-4 md:p-6">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-separator pb-3">
        <div className="flex items-center gap-2.5">
          <Layers size={18} className="text-accent" />
          <div>
            <h3 className="text-sm font-semibold text-foreground">Flashcards</h3>
            <p className="text-xs text-muted tabular-nums">
              {filteredCards.length} cartão(ões) · {dueCards.length} para revisar
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filtrar flashcards por sistema"
            value={selectedSystemId}
            onChange={(e) => {
              setSelectedSystemId(e.target.value);
              setShuffledOrder(null);
              handleResetSession();
            }}
            className="h-9 rounded-lg border border-field-border bg-field px-2.5 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-accent sm:h-8"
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

          {onCreateCards && (
            <Button
              size="sm"
              variant={mode === 'create' ? 'secondary' : 'primary'}
              onPress={() => setMode((m) => (m === 'create' ? 'study' : 'create'))}
              className="min-h-[36px] gap-1.5 rounded-lg font-semibold sm:min-h-0 sm:h-8"
            >
              {mode === 'create' ? (
                <>
                  <ArrowLeft size={14} />
                  <span>Voltar aos cartões</span>
                </>
              ) : (
                <>
                  <Plus size={14} />
                  <span>Criar cartões</span>
                </>
              )}
            </Button>
          )}
        </div>
      </div>

      {/* Quizlet-style Set Creator */}
      {mode === 'create' ? (
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-surface-secondary p-4">
            <div className="space-y-0.5">
              <h4 className="text-sm font-semibold text-foreground">Criar novos flashcards</h4>
              <p className="text-xs text-muted">
                Preencha Termo e Definição — eles serão salvos na nota escolhida como <code className="rounded bg-surface px-1">#card</code>.
              </p>
            </div>
            <select
              aria-label="Nota de destino dos flashcards"
              value={targetNoteId}
              onChange={(e) => setTargetNoteId(e.target.value)}
              className="h-9 min-w-[200px] rounded-lg border border-field-border bg-field px-2.5 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-accent"
            >
              {notes.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.title || 'Sem título'} ({sysById.get(n.system)?.name ?? n.system})
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-3">
            {draftRows.map((row, idx) => (
              <div key={row.id} className="rounded-xl bg-surface-secondary p-4">
                <div className="mb-2.5 flex items-center justify-between">
                  <span className="text-xs font-semibold text-muted tabular-nums">{idx + 1}</span>
                  {draftRows.length > 1 && (
                    <Button
                      isIconOnly
                      size="sm"
                      variant="ghost"
                      aria-label={`Remover cartão ${idx + 1}`}
                      onPress={() => setDraftRows((prev) => prev.filter((r) => r.id !== row.id))}
                      className="h-7 w-7 rounded-lg text-muted hover:text-danger"
                    >
                      <Trash2 size={14} />
                    </Button>
                  )}
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-muted">
                      Termo (Frente)
                    </label>
                    <input
                      type="text"
                      value={row.front}
                      onChange={(e) =>
                        setDraftRows((prev) =>
                          prev.map((r) => (r.id === row.id ? { ...r, front: e.target.value } : r)),
                        )
                      }
                      placeholder="Digite o termo ou pergunta…"
                      className="h-10 w-full rounded-lg border border-field-border bg-field px-3 text-sm text-foreground placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-muted">
                      Definição (Verso)
                    </label>
                    <input
                      type="text"
                      value={row.back}
                      onChange={(e) =>
                        setDraftRows((prev) =>
                          prev.map((r) => (r.id === row.id ? { ...r, back: e.target.value } : r)),
                        )
                      }
                      placeholder="Digite a definição ou resposta…"
                      className="h-10 w-full rounded-lg border border-field-border bg-field px-3 text-sm text-foreground placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent"
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <Button
              size="sm"
              variant="secondary"
              onPress={() => setDraftRows((prev) => [...prev, makeDraftRow()])}
              className="min-h-[40px] gap-1.5 rounded-lg sm:min-h-0"
            >
              <Plus size={14} />
              <span>Adicionar cartão</span>
            </Button>

            <Button
              size="sm"
              variant="primary"
              isDisabled={validDraftCount === 0 || !targetNoteId}
              onPress={handleSaveDraftCards}
              className="min-h-[40px] rounded-lg px-4 font-semibold sm:min-h-0"
            >
              Salvar {validDraftCount > 0 ? `${validDraftCount} cartão(ões)` : 'cartões'}
            </Button>
          </div>
        </div>
      ) : allCards.length === 0 ? (
        /* Empty state */
        <div className="mx-auto my-auto max-w-md space-y-4 rounded-xl bg-surface-secondary p-6 text-center">
          <Layers size={30} className="mx-auto text-accent" />
          <div className="space-y-1">
            <h4 className="text-base font-semibold text-foreground">Nenhum flashcard ainda</h4>
            <p className="text-xs leading-relaxed text-muted">
              Crie cartões rapidamente no estilo Quizlet clicando em <strong>Criar cartões</strong>, ou digite <code className="rounded bg-surface px-1">/flashcard</code> no meio de qualquer nota.
            </p>
          </div>
          {onCreateCards && (
            <Button
              size="sm"
              variant="primary"
              onPress={() => setMode('create')}
              className="gap-1.5 rounded-lg font-semibold"
            >
              <Plus size={14} />
              <span>Criar primeiros cartões</span>
            </Button>
          )}
        </div>
      ) : (
        /* Quizlet-style Study View */
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
          {/* Deck mode + counters + progress */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="inline-flex rounded-lg bg-surface-secondary p-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setDeckMode('all');
                    handleResetSession();
                  }}
                  className={cn(
                    'rounded-md px-2.5 py-1 font-medium transition-colors',
                    deckMode === 'all' ? 'bg-surface text-foreground shadow-xs' : 'text-muted',
                  )}
                >
                  Todos ({filteredCards.length})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDeckMode('due');
                    handleResetSession();
                  }}
                  className={cn(
                    'rounded-md px-2.5 py-1 font-medium transition-colors',
                    deckMode === 'due' ? 'bg-surface text-foreground shadow-xs' : 'text-muted',
                  )}
                >
                  Para revisar ({dueCards.length})
                </button>
              </div>

              <div className="flex items-center gap-2 tabular-nums">
                <Chip size="sm" variant="soft" className="h-6 rounded-full bg-warning/15 text-warning font-semibold">
                  Ainda aprendendo: {learningIds.size}
                </Chip>
                <Chip size="sm" variant="soft" className="h-6 rounded-full bg-success/15 text-success font-semibold">
                  Sei: {knownIds.size}
                </Chip>
              </div>
            </div>

            <ProgressBar
              aria-label="Progresso da sessão de flashcards"
              value={progressPct}
              className="w-full"
            />
          </div>

          {/* Main Interactive Flip Card or Summary */}
          {deck.length === 0 || isSessionFinished ? (
            <Card className="rounded-xl bg-surface-secondary p-8 text-center">
              <CheckCircle2 size={36} className="mx-auto text-success" />
              <h4 className="mt-3 text-base font-semibold text-foreground">
                {deck.length === 0 ? 'Tudo revisado por hoje!' : 'Rodada concluída!'}
              </h4>
              <p className="mt-1 text-xs text-muted">
                {deck.length === 0
                  ? 'Não há cartões pendentes neste filtro.'
                  : `Você marcou ${knownIds.size} como "Sei" e ${learningIds.size} como "Ainda aprendendo".`}
              </p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                {deck.length > 0 && (
                  <Button size="sm" variant="primary" onPress={handleResetSession} className="gap-1.5 rounded-lg font-semibold">
                    <RotateCcw size={14} />
                    <span>Estudar novamente</span>
                  </Button>
                )}
                {deckMode === 'due' && filteredCards.length > 0 && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onPress={() => {
                      setDeckMode('all');
                      handleResetSession();
                    }}
                    className="rounded-lg"
                  >
                    Ver todos os cartões ({filteredCards.length})
                  </Button>
                )}
              </div>
            </Card>
          ) : currentCard ? (
            <div className="space-y-4">
              {/* Large clickable Quizlet-style card */}
              <button
                type="button"
                onClick={() => setFlipped((v) => !v)}
                aria-label={flipped ? 'Mostrar frente do cartão' : 'Virar cartão para ver a definição'}
                className={cn(
                  'group relative flex min-h-[260px] w-full flex-col justify-between rounded-xl p-6 text-left transition-colors focus-visible:outline-2 focus-visible:outline-focus sm:min-h-[300px] sm:p-8',
                  flipped ? 'bg-accent/10' : 'bg-surface-secondary hover:bg-surface-tertiary/70',
                )}
              >
                <div className="flex w-full items-center justify-between gap-2 text-xs text-muted">
                  <span className="font-semibold uppercase tracking-wider">
                    {flipped ? (swapSides ? 'Termo' : 'Definição') : swapSides ? 'Definição' : 'Termo'}
                  </span>
                  <span className="tabular-nums">
                    {safeIdx + 1} / {deck.length}
                  </span>
                </div>

                <div className="my-auto py-6 text-center">
                  <p className="whitespace-pre-wrap text-lg font-semibold leading-relaxed text-foreground sm:text-2xl">
                    {flipped ? backText : frontText}
                  </p>
                </div>

                <div className="flex w-full items-center justify-between gap-2 text-xs text-muted">
                  <span className="truncate">
                    {sysById.get(currentCard.system)?.name ?? currentCard.system} · {currentCard.noteTitle}
                  </span>
                  <span className="shrink-0 opacity-80">
                    {flipped ? 'Clique para voltar' : 'Clique ou Espaço para virar'}
                  </span>
                </div>
              </button>

              {/* Quizlet-style Action Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Button
                    isIconOnly
                    size="sm"
                    variant="ghost"
                    aria-label="Embaralhar cartões"
                    onPress={handleShuffle}
                    className="min-h-[40px] min-w-[40px] rounded-lg sm:min-h-0 sm:min-w-0 sm:h-9 sm:w-9"
                  >
                    <Shuffle size={16} />
                  </Button>
                  <Button
                    isIconOnly
                    size="sm"
                    variant="ghost"
                    aria-label="Inverter Frente e Verso"
                    onPress={() => {
                      setSwapSides((v) => !v);
                      setFlipped(false);
                    }}
                    className={cn(
                      'min-h-[40px] min-w-[40px] rounded-lg sm:min-h-0 sm:min-w-0 sm:h-9 sm:w-9',
                      swapSides && 'text-accent',
                    )}
                  >
                    <ArrowLeftRight size={16} />
                  </Button>
                  <Button
                    isIconOnly
                    size="sm"
                    variant="ghost"
                    aria-label="Abrir nota de origem"
                    onPress={() => onOpenNote(currentCard.noteId)}
                    className="min-h-[40px] min-w-[40px] rounded-lg sm:min-h-0 sm:min-w-0 sm:h-9 sm:w-9"
                  >
                    <ExternalLink size={16} />
                  </Button>
                </div>

                <div className="flex flex-1 items-center justify-center gap-2.5 sm:flex-none">
                  <Button
                    variant="secondary"
                    onPress={() => handleMark('learning')}
                    className="min-h-[44px] flex-1 gap-1.5 rounded-xl bg-warning/15 text-warning hover:bg-warning/25 sm:flex-none sm:px-5"
                  >
                    <X size={16} />
                    <span>Ainda aprendendo</span>
                  </Button>
                  <Button
                    variant="secondary"
                    onPress={() => handleMark('known')}
                    className="min-h-[44px] flex-1 gap-1.5 rounded-xl bg-success/15 text-success hover:bg-success/25 sm:flex-none sm:px-5"
                  >
                    <Check size={16} />
                    <span>Sei</span>
                  </Button>
                </div>

                <div className="hidden items-center gap-1 sm:flex">
                  <Button
                    isIconOnly
                    size="sm"
                    variant="ghost"
                    aria-label="Cartão anterior"
                    isDisabled={safeIdx === 0}
                    onPress={() => setCurrentIdx((i) => Math.max(0, i - 1))}
                    className="h-9 w-9 rounded-lg"
                  >
                    <ArrowLeft size={16} />
                  </Button>
                  <Button
                    isIconOnly
                    size="sm"
                    variant="ghost"
                    aria-label="Próximo cartão"
                    isDisabled={safeIdx >= deck.length - 1}
                    onPress={() => setCurrentIdx((i) => Math.min(deck.length - 1, i + 1))}
                    className="h-9 w-9 rounded-lg"
                  >
                    <ArrowRight size={16} />
                  </Button>
                </div>
              </div>
            </div>
          ) : null}

          {/* Quizlet-style "Termos deste conjunto" list below */}
          {filteredCards.length > 0 && (
            <div className="mt-2 space-y-2.5 border-t border-separator pt-4">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-muted">
                Termos deste conjunto ({filteredCards.length})
              </h4>
              <ul className="divide-y divide-separator rounded-xl bg-surface-secondary">
                {filteredCards.map((card) => (
                  <li
                    key={card.id}
                    className="grid grid-cols-1 gap-2 px-4 py-3 text-xs sm:grid-cols-12 sm:items-center"
                  >
                    <span className="font-semibold text-foreground sm:col-span-4">
                      {card.front}
                    </span>
                    <span className="text-muted sm:col-span-6">{card.back}</span>
                    <div className="flex justify-end sm:col-span-2">
                      <button
                        type="button"
                        onClick={() => onOpenNote(card.noteId)}
                        className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] text-muted hover:bg-surface hover:text-foreground"
                      >
                        <span className="max-w-[100px] truncate">{card.noteTitle}</span>
                        <ExternalLink size={11} />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
