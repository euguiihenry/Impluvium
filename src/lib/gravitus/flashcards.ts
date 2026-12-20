import type { GravitusNote } from './types';

export type FlashcardRating = 'again' | 'hard' | 'good' | 'easy';

export interface GravitusFlashcardProgress {
  cardId: string;
  intervalDays: number;
  ease: number;
  reps: number;
  dueAt: number;
  lastReviewedAt: number;
}

export interface GravitusFlashcard {
  id: string;
  noteId: string;
  noteTitle: string;
  system: string;
  kind: 'qa' | 'cloze';
  front: string;
  back: string;
  lineIndex: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const AGAIN_MS = 10 * 60 * 1000;
const CARD_TAG_RE = /(^|\s)#card\b/i;
const CLOZE_RE = /\{\{(?:cloze\s+|c\d+::)([^}]+)\}\}/gi;

function hashShort(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

/**
 * Extracts Logseq-style flashcards from a list of Gravitus notes:
 * - `#card` syntax: question line + following indented lines (or non-empty lines until blank / next `#card`)
 * - `{{cloze answer}}` / `{{c1::answer}}` syntax anywhere in a line (outside code fences)
 */
export function extractFlashcardsFromNotes(notes: GravitusNote[]): GravitusFlashcard[] {
  const cards: GravitusFlashcard[] = [];

  for (const note of notes) {
    if (note.deletedAt) continue;
    const lines = (note.body || '').split(/\r?\n/);
    let inCodeFence = false;

    for (let i = 0; i < lines.length; i++) {
      const rawLine = lines[i];
      const trimmed = rawLine.trim();
      if (/^```/.test(trimmed)) {
        inCodeFence = !inCodeFence;
        continue;
      }
      if (inCodeFence || !trimmed) continue;

      // 1) `#card` Q&A card
      if (CARD_TAG_RE.test(trimmed)) {
        const front = trimmed
          .replace(CARD_TAG_RE, ' ')
          .replace(/^[-*+]\s+/, '')
          .replace(/\s+/g, ' ')
          .trim();

        const backLines: string[] = [];
        let j = i + 1;
        while (j < lines.length) {
          const nextRaw = lines[j];
          const nextTrimmed = nextRaw.trim();
          if (!nextTrimmed) break;
          if (/^```/.test(nextTrimmed)) break;
          if (CARD_TAG_RE.test(nextTrimmed)) break;
          // Stop at next top-level heading
          if (/^#{1,6}\s+/.test(nextTrimmed)) break;
          backLines.push(nextTrimmed.replace(/^[-*+]\s+/, ''));
          j++;
        }

        const back = backLines.join('\n').trim();
        if (front && back) {
          cards.push({
            id: `${note.id}:qa:${hashShort(front.toLowerCase())}`,
            noteId: note.id,
            noteTitle: note.title || 'Sem título',
            system: note.system,
            kind: 'qa',
            front,
            back,
            lineIndex: i,
          });
        }
        i = j - 1;
        continue;
      }

      // 2) `{{cloze ...}}` / `{{c1::...}}` card
      CLOZE_RE.lastIndex = 0;
      if (CLOZE_RE.test(trimmed)) {
        CLOZE_RE.lastIndex = 0;
        const answers: string[] = [];
        const front = trimmed
          .replace(/^[-*+]\s+/, '')
          .replace(CLOZE_RE, (_, ans: string) => {
            answers.push(ans.trim());
            return '[...]';
          })
          .trim();
        const back = trimmed
          .replace(/^[-*+]\s+/, '')
          .replace(CLOZE_RE, (_, ans: string) => ans.trim())
          .trim();

        if (answers.length > 0) {
          cards.push({
            id: `${note.id}:cloze:${hashShort(back.toLowerCase())}`,
            noteId: note.id,
            noteTitle: note.title || 'Sem título',
            system: note.system,
            kind: 'cloze',
            front,
            back,
            lineIndex: i,
          });
        }
      }
    }
  }

  return cards;
}

/**
 * SM-2 spaced repetition scheduler (injectable `now` for deterministic tests).
 */
export function reviewFlashcard(
  cardId: string,
  rating: FlashcardRating,
  prev?: GravitusFlashcardProgress,
  now = Date.now(),
): GravitusFlashcardProgress {
  const prevEase = prev?.ease ?? 2.5;
  const prevReps = prev?.reps ?? 0;
  const prevInterval = prev?.intervalDays ?? 0;

  if (rating === 'again') {
    return {
      cardId,
      intervalDays: 0,
      ease: Math.max(1.3, Number((prevEase - 0.2).toFixed(2))),
      reps: 0,
      dueAt: now + AGAIN_MS,
      lastReviewedAt: now,
    };
  }

  if (rating === 'hard') {
    const nextInterval = prevReps === 0 ? 1 : Math.max(1, Math.round(prevInterval * 1.2));
    return {
      cardId,
      intervalDays: nextInterval,
      ease: Math.max(1.3, Number((prevEase - 0.15).toFixed(2))),
      reps: prevReps + 1,
      dueAt: now + nextInterval * DAY_MS,
      lastReviewedAt: now,
    };
  }

  if (rating === 'easy') {
    const nextInterval =
      prevReps === 0 ? 4 : Math.max(4, Math.round(prevInterval * prevEase * 1.3));
    return {
      cardId,
      intervalDays: nextInterval,
      ease: Number((prevEase + 0.15).toFixed(2)),
      reps: prevReps + 1,
      dueAt: now + nextInterval * DAY_MS,
      lastReviewedAt: now,
    };
  }

  // 'good'
  const nextInterval =
    prevReps === 0 ? 1 : prevReps === 1 ? 6 : Math.max(1, Math.round(prevInterval * prevEase));
  return {
    cardId,
    intervalDays: nextInterval,
    ease: prevEase,
    reps: prevReps + 1,
    dueAt: now + nextInterval * DAY_MS,
    lastReviewedAt: now,
  };
}

/** Human-readable preview label for a rating button (pt-BR). */
export function formatNextIntervalLabel(
  rating: FlashcardRating,
  prev?: GravitusFlashcardProgress,
  now = Date.now(),
): string {
  const next = reviewFlashcard('preview', rating, prev, now);
  if (next.intervalDays === 0) return '10 min';
  if (next.intervalDays === 1) return '1 dia';
  return `${next.intervalDays} dias`;
}

/** Returns cards due for review right now (new cards + due cards), sorted oldest due first. */
export function getDueFlashcards(
  cards: GravitusFlashcard[],
  progressByCard: Record<string, GravitusFlashcardProgress | undefined>,
  now = Date.now(),
): GravitusFlashcard[] {
  return cards
    .filter((c) => {
      const p = progressByCard[c.id];
      return !p || p.dueAt <= now;
    })
    .sort((a, b) => {
      const da = progressByCard[a.id]?.dueAt ?? 0;
      const db = progressByCard[b.id]?.dueAt ?? 0;
      return da - db;
    });
}
