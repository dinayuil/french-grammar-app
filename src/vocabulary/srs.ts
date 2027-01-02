import type { VocabEntry, VocabPos, VocabTier } from "./types";

export type SrsRating = "again" | "hard" | "good" | "easy";

export type CardStage = "new" | "learning" | "review" | "mastered";

export interface SrsCardState {
  reps: number;
  intervalDays: number;
  ease: number;
  lapses: number;
  dueDate: string;
  lastReviewed: string;
  tier?: VocabTier;
}

export const DEFAULT_EASE = 2.5;
export const MIN_EASE = 1.3;
export const MAX_EASE = 2.8;
export const MASTERED_MIN_REPS = 3;
export const MASTERED_MIN_INTERVAL = 14;

/** Pure local YYYY-MM-DD date arithmetic (avoids UTC midnight skew). */
export function addDays(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(y, (m || 1) - 1, (d || 1) + days);
  return (
    String(dt.getFullYear()) +
    "-" +
    String(dt.getMonth() + 1).padStart(2, "0") +
    "-" +
    String(dt.getDate()).padStart(2, "0")
  );
}

function clampEase(value: number): number {
  return Math.max(MIN_EASE, Math.min(MAX_EASE, Math.round(value * 100) / 100));
}

/**
 * SM-2 variant scheduling:
 * - again: reset reps, interval=0, lapses+1, re-due today
 * - hard: small growth (1d on new/learning, ~1.2x otherwise)
 * - good: standard SM-2 progression (1d -> 6d -> interval * ease)
 * - easy: accelerated progression (4d -> 10d -> interval * ease * 1.3)
 */
export function reviewCard(
  prev: SrsCardState | undefined,
  rating: SrsRating,
  today: string
): SrsCardState {
  const base: SrsCardState = prev ?? {
    reps: 0,
    intervalDays: 0,
    ease: DEFAULT_EASE,
    lapses: 0,
    dueDate: today,
    lastReviewed: today,
  };

  if (rating === "again") {
    return {
      reps: 0,
      intervalDays: 0,
      ease: clampEase(base.ease - 0.2),
      lapses: base.lapses + 1,
      dueDate: today,
      lastReviewed: today,
      ...(base.tier ? { tier: base.tier } : {}),
    };
  }

  if (rating === "hard") {
    const intervalDays =
      base.reps === 0 ? 1 : Math.max(base.intervalDays + 1, Math.round(base.intervalDays * 1.2));
    return {
      reps: base.reps + 1,
      intervalDays,
      ease: clampEase(base.ease - 0.12),
      lapses: base.lapses,
      dueDate: addDays(today, intervalDays),
      lastReviewed: today,
      ...(base.tier ? { tier: base.tier } : {}),
    };
  }

  if (rating === "good") {
    let intervalDays: number;
    if (base.reps === 0) intervalDays = 1;
    else if (base.reps === 1) intervalDays = 6;
    else intervalDays = Math.max(base.intervalDays + 1, Math.round(base.intervalDays * base.ease));
    return {
      reps: base.reps + 1,
      intervalDays,
      ease: base.ease,
      lapses: base.lapses,
      dueDate: addDays(today, intervalDays),
      lastReviewed: today,
      ...(base.tier ? { tier: base.tier } : {}),
    };
  }

  // easy
  let intervalDays: number;
  if (base.reps === 0) intervalDays = 4;
  else if (base.reps === 1) intervalDays = 10;
  else {
    intervalDays = Math.max(
      base.intervalDays + 2,
      Math.round(base.intervalDays * base.ease * 1.3)
    );
  }
  return {
    reps: base.reps + 1,
    intervalDays,
    ease: clampEase(base.ease + 0.15),
    lapses: base.lapses,
    dueDate: addDays(today, intervalDays),
    lastReviewed: today,
    ...(base.tier ? { tier: base.tier } : {}),
  };
}

export function previewNextIntervals(
  prev: SrsCardState | undefined,
  today: string
): Record<SrsRating, number> {
  return {
    again: reviewCard(prev, "again", today).intervalDays,
    hard: reviewCard(prev, "hard", today).intervalDays,
    good: reviewCard(prev, "good", today).intervalDays,
    easy: reviewCard(prev, "easy", today).intervalDays,
  };
}

export function cardStage(card: SrsCardState | undefined): CardStage {
  if (!card) return "new";
  if (card.reps >= MASTERED_MIN_REPS && card.intervalDays >= MASTERED_MIN_INTERVAL) {
    return "mastered";
  }
  if (card.reps === 0 || card.intervalDays < 1) {
    return "learning";
  }
  return "review";
}

export interface QueueFilterOptions {
  tier?: VocabTier | "all";
  pos?: VocabPos | "all";
  dailyNewLimit: number;
  todayNewCount: number;
  cards: Record<string, SrsCardState>;
  today: string;
}

/**
 * Build today's flashcard queue:
 * 1. All due cards matching filters, oldest overdue first.
 * 2. New unseen cards ordered by freqRank up to remaining daily new quota.
 */
export function buildSrsQueue(
  words: readonly VocabEntry[],
  opts: QueueFilterOptions
): { due: VocabEntry[]; fresh: VocabEntry[]; queue: VocabEntry[] } {
  const filtered = words.filter((w) => {
    if (opts.tier && opts.tier !== "all" && w.tier !== opts.tier) return false;
    if (opts.pos && opts.pos !== "all" && w.pos !== opts.pos) return false;
    return true;
  });

  const due: VocabEntry[] = [];
  const unseen: VocabEntry[] = [];

  for (const w of filtered) {
    const card = opts.cards[w.id];
    if (!card) {
      unseen.push(w);
    } else if (card.dueDate <= opts.today) {
      due.push(w);
    }
  }

  due.sort((a, b) => {
    const da = opts.cards[a.id]?.dueDate ?? opts.today;
    const db = opts.cards[b.id]?.dueDate ?? opts.today;
    if (da !== db) return da < db ? -1 : 1;
    return a.freqRank - b.freqRank;
  });

  unseen.sort((a, b) => a.freqRank - b.freqRank);
  const remainingNew = Math.max(0, opts.dailyNewLimit - opts.todayNewCount);
  const fresh = unseen.slice(0, remainingNew);

  return {
    due,
    fresh,
    queue: [...due, ...fresh],
  };
}
