import {
  pickDeterministicDailyVerb,
  pickRerolledDailyVerb,
  type DailyVerbPool,
} from "./daily";
import { VERB_BY_INFINITIVE } from "./lexicon";
import type { TenseKey, VerbEntry } from "./types";

export type { DailyVerbPool };

export const CONJUGATION_STORAGE_KEY: string =
  __FGE_EDITION__ === "internal"
    ? "fge.conjugation.v1"
    : "fge.public.conjugation.v1";

export type TableScope = "core" | "all";
export type PracticeScope = "core" | "standard" | "all" | "custom";
export type PracticeFormat = "mixed" | "type" | "choice";
export type PracticeCount = 5 | 10 | 20;

export interface ConjugationPrefs {
  tableScope: TableScope;
  showLiterary: boolean;
  highlightEndings: boolean;
  practiceScope: PracticeScope;
  practiceCustomTenses: TenseKey[];
  practiceFormat: PracticeFormat;
  practiceCount: PracticeCount;
  dailyPool: DailyVerbPool;
}

export interface DailyVerbRecord {
  date: string;
  infinitive: string;
  rerolledFrom?: string[];
  studied: boolean;
  practiced: boolean;
}

export interface VerbMastery {
  attempts: number;
  correct: number;
  lastPracticed: string;
}

export interface ConjugationMistake {
  key: string;
  infinitive: string;
  pronominal: boolean;
  aux?: "avoir" | "etre";
  tenseKey: TenseKey;
  personIndex: number;
  lastWrong: string;
  count: number;
}

export interface ConjugationState {
  bookmarks: string[];
  recent: string[];
  prefs: ConjugationPrefs;
  mastery: Record<string, VerbMastery>;
  mistakes: Record<string, ConjugationMistake>;
  daily?: DailyVerbRecord;
  dailyHistory: string[];
}

export const DEFAULT_CONJUGATION_PREFS: ConjugationPrefs = {
  tableScope: "core",
  showLiterary: false,
  highlightEndings: true,
  practiceScope: "core",
  practiceCustomTenses: [
    "ind.present",
    "ind.imparfait",
    "ind.passeCompose",
    "ind.futurSimple",
    "part.present",
  ],
  practiceFormat: "mixed",
  practiceCount: 10,
  dailyPool: "models",
};

export const DEFAULT_CONJUGATION_STATE: ConjugationState = {
  bookmarks: [],
  recent: [],
  prefs: { ...DEFAULT_CONJUGATION_PREFS },
  mastery: {},
  mistakes: {},
  dailyHistory: [],
};

const MAX_RECENT = 20;
const MAX_DAILY_HISTORY = 30;

export function mistakeKeyFor(
  infinitive: string,
  tenseKey: TenseKey,
  personIndex: number,
  pronominal: boolean
): string {
  return `${infinitive}|${pronominal ? "p" : "n"}|${tenseKey}|${personIndex}`;
}

export function loadConjugationState(): ConjugationState {
  try {
    const raw = localStorage.getItem(CONJUGATION_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_CONJUGATION_STATE, prefs: { ...DEFAULT_CONJUGATION_PREFS } };
    const parsed = JSON.parse(raw) as Partial<ConjugationState>;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { ...DEFAULT_CONJUGATION_STATE, prefs: { ...DEFAULT_CONJUGATION_PREFS } };
    }
    const rawPrefs = (parsed.prefs ?? {}) as Partial<ConjugationPrefs>;
    const prefs: ConjugationPrefs = {
      tableScope: rawPrefs.tableScope === "all" ? "all" : "core",
      showLiterary: typeof rawPrefs.showLiterary === "boolean" ? rawPrefs.showLiterary : false,
      highlightEndings:
        typeof rawPrefs.highlightEndings === "boolean" ? rawPrefs.highlightEndings : true,
      practiceScope:
        rawPrefs.practiceScope === "standard" ||
        rawPrefs.practiceScope === "all" ||
        rawPrefs.practiceScope === "custom"
          ? rawPrefs.practiceScope
          : "core",
      practiceCustomTenses:
        Array.isArray(rawPrefs.practiceCustomTenses) && rawPrefs.practiceCustomTenses.length > 0
          ? rawPrefs.practiceCustomTenses.filter((k): k is TenseKey => typeof k === "string")
          : [...DEFAULT_CONJUGATION_PREFS.practiceCustomTenses],
      practiceFormat:
        rawPrefs.practiceFormat === "type" || rawPrefs.practiceFormat === "choice"
          ? rawPrefs.practiceFormat
          : "mixed",
      practiceCount:
        rawPrefs.practiceCount === 5 || rawPrefs.practiceCount === 20
          ? rawPrefs.practiceCount
          : 10,
      dailyPool:
        rawPrefs.dailyPool === "curated" || rawPrefs.dailyPool === "all"
          ? rawPrefs.dailyPool
          : "models",
    };
    const rawDaily = parsed.daily as Partial<DailyVerbRecord> | undefined;
    const daily: DailyVerbRecord | undefined =
      rawDaily &&
      typeof rawDaily === "object" &&
      typeof rawDaily.date === "string" &&
      typeof rawDaily.infinitive === "string"
        ? {
            date: rawDaily.date,
            infinitive: rawDaily.infinitive,
            ...(Array.isArray(rawDaily.rerolledFrom)
              ? {
                  rerolledFrom: rawDaily.rerolledFrom
                    .filter((x): x is string => typeof x === "string")
                    .slice(0, MAX_DAILY_HISTORY),
                }
              : {}),
            studied: Boolean(rawDaily.studied),
            practiced: Boolean(rawDaily.practiced),
          }
        : undefined;
    const dailyHistory = Array.isArray(parsed.dailyHistory)
      ? parsed.dailyHistory
          .filter((x): x is string => typeof x === "string")
          .slice(0, MAX_DAILY_HISTORY)
      : [];
    return {
      bookmarks: Array.isArray(parsed.bookmarks)
        ? parsed.bookmarks.filter((x): x is string => typeof x === "string")
        : [],
      recent: Array.isArray(parsed.recent)
        ? parsed.recent.filter((x): x is string => typeof x === "string").slice(0, MAX_RECENT)
        : [],
      prefs,
      mastery:
        parsed.mastery && typeof parsed.mastery === "object" && !Array.isArray(parsed.mastery)
          ? parsed.mastery
          : {},
      mistakes:
        parsed.mistakes && typeof parsed.mistakes === "object" && !Array.isArray(parsed.mistakes)
          ? parsed.mistakes
          : {},
      ...(daily ? { daily } : {}),
      dailyHistory,
    };
  } catch {
    return { ...DEFAULT_CONJUGATION_STATE, prefs: { ...DEFAULT_CONJUGATION_PREFS } };
  }
}

export function saveConjugationState(state: ConjugationState): void {
  try {
    localStorage.setItem(CONJUGATION_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore quota/privacy storage errors cleanly so learning UI stays responsive.
  }
}

export function toggleBookmark(state: ConjugationState, infinitive: string): ConjugationState {
  const exists = state.bookmarks.includes(infinitive);
  const bookmarks = exists
    ? state.bookmarks.filter((v) => v !== infinitive)
    : [infinitive, ...state.bookmarks];
  return { ...state, bookmarks };
}

export function recordRecentVerb(state: ConjugationState, infinitive: string): ConjugationState {
  const next = [infinitive, ...state.recent.filter((v) => v !== infinitive)].slice(0, MAX_RECENT);
  return { ...state, recent: next };
}

export function updateConjugationPrefs(
  state: ConjugationState,
  patch: Partial<ConjugationPrefs>
): ConjugationState {
  return { ...state, prefs: { ...state.prefs, ...patch } };
}

export function recordConjugationResult(
  state: ConjugationState,
  item: {
    infinitive: string;
    pronominal: boolean;
    aux?: "avoir" | "etre";
    tenseKey: TenseKey;
    personIndex: number;
  },
  correct: boolean,
  date: string
): ConjugationState {
  const prevMastery = state.mastery[item.infinitive] ?? {
    attempts: 0,
    correct: 0,
    lastPracticed: date,
  };
  const mastery: Record<string, VerbMastery> = {
    ...state.mastery,
    [item.infinitive]: {
      attempts: prevMastery.attempts + 1,
      correct: prevMastery.correct + (correct ? 1 : 0),
      lastPracticed: date,
    },
  };

  const key = mistakeKeyFor(item.infinitive, item.tenseKey, item.personIndex, item.pronominal);
  let mistakes = state.mistakes;
  if (correct) {
    if (mistakes[key]) {
      mistakes = { ...mistakes };
      delete mistakes[key];
    }
  } else {
    const prev = mistakes[key];
    mistakes = {
      ...mistakes,
      [key]: {
        key,
        infinitive: item.infinitive,
        pronominal: item.pronominal,
        ...(item.aux ? { aux: item.aux } : {}),
        tenseKey: item.tenseKey,
        personIndex: item.personIndex,
        lastWrong: date,
        count: (prev?.count ?? 0) + 1,
      },
    };
  }

  return { ...state, mastery, mistakes };
}

export function clearConjugationMistakes(state: ConjugationState): ConjugationState {
  if (Object.keys(state.mistakes).length === 0) return state;
  return { ...state, mistakes: {} };
}

export function resolveDailyVerb(
  state: ConjugationState,
  date: string
): { state: ConjugationState; entry: VerbEntry; record: DailyVerbRecord; changed: boolean } {
  const existing = state.daily;
  if (existing && existing.date === date) {
    const entry = VERB_BY_INFINITIVE.get(existing.infinitive);
    if (entry) {
      return { state, entry, record: existing, changed: false };
    }
  }

  const prevHistory = state.dailyHistory ?? [];
  const nextHistory =
    existing?.infinitive && existing.date !== date
      ? [existing.infinitive, ...prevHistory.filter((v) => v !== existing.infinitive)].slice(
          0,
          MAX_DAILY_HISTORY
        )
      : prevHistory;

  const entry = pickDeterministicDailyVerb(date, state.prefs.dailyPool, nextHistory);
  const record: DailyVerbRecord = {
    date,
    infinitive: entry.infinitive,
    studied: false,
    practiced: false,
  };
  return {
    state: {
      ...state,
      daily: record,
      dailyHistory: nextHistory,
    },
    entry,
    record,
    changed: true,
  };
}

export function rerollDailyVerb(
  state: ConjugationState,
  date: string,
  rng: () => number = Math.random
): ConjugationState {
  const resolved = resolveDailyVerb(state, date);
  const current = resolved.record;
  const rerolledFrom = [
    current.infinitive,
    ...(current.rerolledFrom ?? []).filter((v) => v !== current.infinitive),
  ].slice(0, MAX_DAILY_HISTORY);
  const nextEntry = pickRerolledDailyVerb(
    resolved.state.prefs.dailyPool,
    [...rerolledFrom, ...resolved.state.dailyHistory],
    rng
  );
  const nextRecord: DailyVerbRecord = {
    date,
    infinitive: nextEntry.infinitive,
    rerolledFrom,
    studied: false,
    practiced: false,
  };
  return {
    ...resolved.state,
    daily: nextRecord,
  };
}

export function setDailyPool(
  state: ConjugationState,
  date: string,
  pool: DailyVerbPool,
  rng: () => number = Math.random
): ConjugationState {
  if (state.prefs.dailyPool === pool) return state;
  const resolved = resolveDailyVerb(state, date);
  const current = resolved.record;
  const nextEntry = pickRerolledDailyVerb(
    pool,
    [current.infinitive, ...resolved.state.dailyHistory],
    rng
  );
  return {
    ...resolved.state,
    prefs: { ...resolved.state.prefs, dailyPool: pool },
    daily: {
      date,
      infinitive: nextEntry.infinitive,
      studied: false,
      practiced: false,
    },
  };
}

export function markDailyStudied(
  state: ConjugationState,
  date: string,
  infinitive: string
): ConjugationState {
  const resolved = resolveDailyVerb(state, date);
  if (resolved.record.infinitive !== infinitive || resolved.record.studied) {
    return resolved.changed ? resolved.state : state;
  }
  return {
    ...resolved.state,
    daily: { ...resolved.record, studied: true },
  };
}

export function markDailyPracticed(
  state: ConjugationState,
  date: string,
  infinitive: string
): ConjugationState {
  const resolved = resolveDailyVerb(state, date);
  if (resolved.record.infinitive !== infinitive || resolved.record.practiced) {
    return resolved.changed ? resolved.state : state;
  }
  return {
    ...resolved.state,
    daily: { ...resolved.record, practiced: true },
  };
}
