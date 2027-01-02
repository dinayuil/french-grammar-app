import { cardStage, reviewCard, type SrsCardState, type SrsRating } from "./srs";
import type { VocabEntry, VocabPos, VocabTier } from "./types";

export const VOCAB_STORAGE_KEY: string =
  __FGE_EDITION__ === "internal" ? "fge.vocab.v1" : "fge.public.vocab.v1";

export type DailyNewLimit = number;
export const MIN_DAILY_NEW_LIMIT = 1;
export const MAX_DAILY_NEW_LIMIT = 200;

export function normalizeDailyNewLimit(
  value: unknown,
  fallback = DEFAULT_VOCAB_PREFS.dailyNewLimit
): number {
  const num = typeof value === "number" ? value : Number.NaN;
  if (!Number.isFinite(num)) return fallback;
  return Math.max(MIN_DAILY_NEW_LIMIT, Math.min(MAX_DAILY_NEW_LIMIT, Math.round(num)));
}
export type VocabQuizFormat = "mixed" | "meaning" | "spelling" | "cloze";
export type VocabQuizCount = 5 | 10 | 20;
export type VocabSpeechRate = 1 | 0.72;

export interface VocabPrefs {
  activeTier: VocabTier;
  posFilter: VocabPos | "all";
  dailyNewLimit: DailyNewLimit;
  autoSpeak: boolean;
  speechRate: VocabSpeechRate;
  quizFormat: VocabQuizFormat;
  quizCount: VocabQuizCount;
  showIpa: boolean;
}

export interface VocabDailyLog {
  date: string;
  newIds: string[];
  reviewedIds: string[];
}

export interface VocabMistake {
  id: string;
  lastWrong: string;
  count: number;
}

export interface VocabState {
  cards: Record<string, SrsCardState>;
  bookmarks: string[];
  mistakes: Record<string, VocabMistake>;
  dailyLog: VocabDailyLog;
  prefs: VocabPrefs;
}

export const DEFAULT_VOCAB_PREFS: VocabPrefs = {
  activeTier: "tier1",
  posFilter: "all",
  dailyNewLimit: 15,
  autoSpeak: true,
  speechRate: 1,
  quizFormat: "mixed",
  quizCount: 10,
  showIpa: true,
};

export function createDefaultVocabState(date = ""): VocabState {
  return {
    cards: {},
    bookmarks: [],
    mistakes: {},
    dailyLog: { date, newIds: [], reviewedIds: [] },
    prefs: { ...DEFAULT_VOCAB_PREFS },
  };
}

function isValidTier(value: unknown): value is VocabTier {
  return value === "tier1" || value === "tier2" || value === "tier3" || value === "tier4";
}

function isValidPosFilter(value: unknown): value is VocabPos | "all" {
  return value === "all" || value === "noun" || value === "adjective" || value === "verb";
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function loadVocabState(today = ""): VocabState {
  const fallback = createDefaultVocabState(today);
  try {
    const raw = localStorage.getItem(VOCAB_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as unknown;
    if (!isPlainRecord(parsed)) return fallback;

    const rawPrefs = isPlainRecord(parsed.prefs) ? parsed.prefs : {};
    const prefs: VocabPrefs = {
      activeTier: isValidTier(rawPrefs.activeTier) ? rawPrefs.activeTier : DEFAULT_VOCAB_PREFS.activeTier,
      posFilter: isValidPosFilter(rawPrefs.posFilter) ? rawPrefs.posFilter : DEFAULT_VOCAB_PREFS.posFilter,
      dailyNewLimit: normalizeDailyNewLimit(
        rawPrefs.dailyNewLimit,
        DEFAULT_VOCAB_PREFS.dailyNewLimit
      ),
      autoSpeak: typeof rawPrefs.autoSpeak === "boolean" ? rawPrefs.autoSpeak : DEFAULT_VOCAB_PREFS.autoSpeak,
      speechRate: rawPrefs.speechRate === 0.72 ? 0.72 : 1,
      quizFormat:
        rawPrefs.quizFormat === "meaning" ||
        rawPrefs.quizFormat === "spelling" ||
        rawPrefs.quizFormat === "cloze"
          ? rawPrefs.quizFormat
          : "mixed",
      quizCount:
        rawPrefs.quizCount === 5 || rawPrefs.quizCount === 20 ? rawPrefs.quizCount : 10,
      showIpa: typeof rawPrefs.showIpa === "boolean" ? rawPrefs.showIpa : true,
    };

    const cards: Record<string, SrsCardState> = {};
    if (isPlainRecord(parsed.cards)) {
      for (const [id, entry] of Object.entries(parsed.cards)) {
        if (!isPlainRecord(entry)) continue;
        if (
          typeof entry.reps === "number" &&
          typeof entry.intervalDays === "number" &&
          typeof entry.ease === "number" &&
          typeof entry.lapses === "number" &&
          typeof entry.dueDate === "string" &&
          typeof entry.lastReviewed === "string"
        ) {
          cards[id] = {
            reps: Math.max(0, Math.floor(entry.reps)),
            intervalDays: Math.max(0, Math.floor(entry.intervalDays)),
            ease: entry.ease,
            lapses: Math.max(0, Math.floor(entry.lapses)),
            dueDate: entry.dueDate,
            lastReviewed: entry.lastReviewed,
            ...(isValidTier(entry.tier) ? { tier: entry.tier } : {}),
          };
        }
      }
    }

    const mistakes: Record<string, VocabMistake> = {};
    if (isPlainRecord(parsed.mistakes)) {
      for (const [id, entry] of Object.entries(parsed.mistakes)) {
        if (!isPlainRecord(entry)) continue;
        if (typeof entry.lastWrong === "string" && typeof entry.count === "number") {
          mistakes[id] = { id, lastWrong: entry.lastWrong, count: Math.max(1, Math.floor(entry.count)) };
        }
      }
    }

    const rawLog = isPlainRecord(parsed.dailyLog) ? parsed.dailyLog : null;
    const dailyLog: VocabDailyLog =
      rawLog && typeof rawLog.date === "string" && (!today || rawLog.date === today)
        ? {
            date: rawLog.date,
            newIds: Array.isArray(rawLog.newIds)
              ? rawLog.newIds.filter((x): x is string => typeof x === "string")
              : [],
            reviewedIds: Array.isArray(rawLog.reviewedIds)
              ? rawLog.reviewedIds.filter((x): x is string => typeof x === "string")
              : [],
          }
        : { date: today, newIds: [], reviewedIds: [] };

    return {
      cards,
      bookmarks: Array.isArray(parsed.bookmarks)
        ? parsed.bookmarks.filter((x): x is string => typeof x === "string")
        : [],
      mistakes,
      dailyLog,
      prefs,
    };
  } catch {
    return fallback;
  }
}

export function saveVocabState(state: VocabState): void {
  try {
    localStorage.setItem(VOCAB_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore quota/privacy storage errors cleanly so learning UI stays responsive.
  }
}

function normalizeLog(log: VocabDailyLog, today: string): VocabDailyLog {
  return log.date === today ? log : { date: today, newIds: [], reviewedIds: [] };
}

export function getTodayNewCount(state: VocabState, today: string): number {
  return state.dailyLog.date === today ? state.dailyLog.newIds.length : 0;
}

export function recordSrsReview(
  state: VocabState,
  wordId: string,
  rating: SrsRating,
  today: string,
  tier?: VocabTier
): VocabState {
  const prevCard = state.cards[wordId];
  const wasNew = !prevCard;
  const resolvedTier = tier ?? prevCard?.tier;
  const reviewed = reviewCard(prevCard, rating, today);
  const nextCard: SrsCardState = resolvedTier
    ? { ...reviewed, tier: resolvedTier }
    : reviewed;
  const log = normalizeLog(state.dailyLog, today);
  const newIds =
    wasNew && !log.newIds.includes(wordId) ? [...log.newIds, wordId] : log.newIds;
  const reviewedIds = log.reviewedIds.includes(wordId)
    ? log.reviewedIds
    : [...log.reviewedIds, wordId];

  let mistakes = state.mistakes;
  if (rating === "again") {
    const prevM = mistakes[wordId];
    mistakes = {
      ...mistakes,
      [wordId]: { id: wordId, lastWrong: today, count: (prevM?.count ?? 0) + 1 },
    };
  } else if ((rating === "good" || rating === "easy") && mistakes[wordId]) {
    mistakes = { ...mistakes };
    delete mistakes[wordId];
  }

  return {
    ...state,
    cards: { ...state.cards, [wordId]: nextCard },
    mistakes,
    dailyLog: { date: today, newIds, reviewedIds },
  };
}

export function recordVocabQuizResult(
  state: VocabState,
  wordId: string,
  correct: boolean,
  today: string
): VocabState {
  let mistakes = state.mistakes;
  if (correct) {
    if (mistakes[wordId]) {
      mistakes = { ...mistakes };
      delete mistakes[wordId];
    }
  } else {
    const prevM = mistakes[wordId];
    mistakes = {
      ...mistakes,
      [wordId]: { id: wordId, lastWrong: today, count: (prevM?.count ?? 0) + 1 },
    };
  }
  return { ...state, mistakes };
}

export function toggleVocabBookmark(state: VocabState, wordId: string): VocabState {
  const exists = state.bookmarks.includes(wordId);
  const bookmarks = exists
    ? state.bookmarks.filter((id) => id !== wordId)
    : [wordId, ...state.bookmarks];
  return { ...state, bookmarks };
}

export function clearVocabMistakes(state: VocabState): VocabState {
  if (Object.keys(state.mistakes).length === 0) return state;
  return { ...state, mistakes: {} };
}

export function updateVocabPrefs(
  state: VocabState,
  patch: Partial<VocabPrefs>
): VocabState {
  const nextPrefs: VocabPrefs = { ...state.prefs, ...patch };
  if (patch.dailyNewLimit !== undefined) {
    nextPrefs.dailyNewLimit = normalizeDailyNewLimit(
      patch.dailyNewLimit,
      state.prefs.dailyNewLimit
    );
  }
  return { ...state, prefs: nextPrefs };
}

export interface VocabProgressSummary {
  dueCount: number;
  todayNewCount: number;
  todayReviewedCount: number;
  masteredCount: number;
  learningCount: number;
  mistakeCount: number;
  bookmarkCount: number;
  byTier: Record<VocabTier, { mastered: number; seen: number }>;
}

function tierFromWordId(id: string, tierLookup?: ReadonlyMap<string, VocabTier>): VocabTier | null {
  return tierLookup?.get(id) ?? null;
}

export function summarizeVocabProgress(
  state: VocabState,
  today: string,
  words?: readonly VocabEntry[]
): VocabProgressSummary {
  const lookup = words ? new Map(words.map((w) => [w.id, w.tier])) : undefined;
  const byTier: Record<VocabTier, { mastered: number; seen: number }> = {
    tier1: { mastered: 0, seen: 0 },
    tier2: { mastered: 0, seen: 0 },
    tier3: { mastered: 0, seen: 0 },
    tier4: { mastered: 0, seen: 0 },
  };
  let dueCount = 0;
  let masteredCount = 0;
  let learningCount = 0;

  for (const [id, card] of Object.entries(state.cards)) {
    const stage = cardStage(card);
    if (card.dueDate <= today) dueCount += 1;
    if (stage === "mastered") masteredCount += 1;
    else learningCount += 1;

    const tier = card.tier ?? tierFromWordId(id, lookup);
    if (tier) {
      byTier[tier].seen += 1;
      if (stage === "mastered") byTier[tier].mastered += 1;
    }
  }

  return {
    dueCount,
    todayNewCount: state.dailyLog.date === today ? state.dailyLog.newIds.length : 0,
    todayReviewedCount: state.dailyLog.date === today ? state.dailyLog.reviewedIds.length : 0,
    masteredCount,
    learningCount,
    mistakeCount: Object.keys(state.mistakes).length,
    bookmarkCount: state.bookmarks.length,
    byTier,
  };
}
