import type { TenseKey } from "./types";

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
};

export const DEFAULT_CONJUGATION_STATE: ConjugationState = {
  bookmarks: [],
  recent: [],
  prefs: { ...DEFAULT_CONJUGATION_PREFS },
  mastery: {},
  mistakes: {},
};

const MAX_RECENT = 20;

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
    };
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
