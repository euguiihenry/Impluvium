import { describe, expect, it } from 'vitest';
import {
  extractFlashcardsFromNotes,
  formatNextIntervalLabel,
  getDueFlashcards,
  reviewFlashcard,
} from '../src/lib/gravitus/flashcards';
import type { GravitusNote } from '../src/lib/gravitus/types';

const makeNote = (id: string, title: string, body: string, system = 'estudos'): GravitusNote => ({
  id,
  title,
  body,
  system,
  tags: [],
  createdAt: 1000,
  updatedAt: 1000,
  lastUsedAt: 1000,
  accessScore: 0,
});

describe('gravitus flashcards (Logseq-style)', () => {
  it('extracts #card Q&A and {{cloze}} cards while ignoring code blocks', () => {
    const notes = [
      makeNote(
        'n1',
        'Física',
        [
          'O que é gravidade informacional? #card',
          'É o peso calculado por backlinks, acesso e recência.',
          '',
          'O Princípio de Pareto diz que {{cloze 80%}} dos resultados vem de {{c1::20%}} das causas.',
          '',
          '```md',
          'Não virar card #card',
          'Resposta ignorada',
          '```',
        ].join('\n'),
      ),
    ];

    const cards = extractFlashcardsFromNotes(notes);
    expect(cards).toHaveLength(2);
    expect(cards[0]).toMatchObject({
      kind: 'qa',
      front: 'O que é gravidade informacional?',
      back: 'É o peso calculado por backlinks, acesso e recência.',
    });
    expect(cards[1]).toMatchObject({
      kind: 'cloze',
      front: 'O Princípio de Pareto diz que [...] dos resultados vem de [...] das causas.',
      back: 'O Princípio de Pareto diz que 80% dos resultados vem de 20% das causas.',
    });
  });

  it('schedules reviews using SM-2 intervals', () => {
    const now = 1_700_000_000_000;
    const good1 = reviewFlashcard('c1', 'good', undefined, now);
    expect(good1.intervalDays).toBe(1);
    expect(good1.reps).toBe(1);

    const good2 = reviewFlashcard('c1', 'good', good1, now);
    expect(good2.intervalDays).toBe(6);
    expect(good2.reps).toBe(2);

    const again = reviewFlashcard('c1', 'again', good2, now);
    expect(again.intervalDays).toBe(0);
    expect(again.reps).toBe(0);
    expect(again.dueAt).toBe(now + 10 * 60 * 1000);

    expect(formatNextIntervalLabel('easy', undefined, now)).toBe('4 dias');
    expect(formatNextIntervalLabel('again', undefined, now)).toBe('10 min');
  });

  it('filters due flashcards correctly', () => {
    const now = 1_700_000_000_000;
    const cards = extractFlashcardsFromNotes([
      makeNote('n1', 'A', 'Q1 #card\nA1\n\nQ2 #card\nA2'),
    ]);
    const future = reviewFlashcard(cards[0].id, 'good', undefined, now);
    const due = getDueFlashcards(cards, { [cards[0].id]: future }, now);
    expect(due).toHaveLength(1);
    expect(due[0].id).toBe(cards[1].id);
  });
});
