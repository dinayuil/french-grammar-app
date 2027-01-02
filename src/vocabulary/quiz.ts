import type { UiLocale } from "../i18n/types";
import type { VocabEntry, VocabPos, VocabTier } from "./types";

export type VocabQuizQuestionKind = "meaning" | "spelling" | "cloze";

export type VocabQuizTarget =
  | { kind: "filtered"; tier: VocabTier | "all"; pos: VocabPos | "all" }
  | { kind: "due" }
  | { kind: "bookmarks" }
  | { kind: "mistakes" };

export interface VocabQuizConfig {
  target: VocabQuizTarget;
  format: "mixed" | VocabQuizQuestionKind;
  count: number;
}

export interface VocabQuizQuestion {
  id: string;
  wordId: string;
  entry: VocabEntry;
  kind: VocabQuizQuestionKind;
  /** Prompt shown to user. For cloze, `exampleFr` with the hit word blanked out. */
  clozeSentence?: string;
  /** Multiple choice options (used by `meaning` and `cloze`). */
  options?: string[];
  /** Index of the correct option for choice questions. */
  answerIndex?: number;
  /** Expected string(s) for spelling questions. */
  acceptedAnswers?: string[];
}

export interface VocabGradeResult {
  correct: boolean;
  accentWarning: boolean;
  expectedDisplay: string;
}

function foldAccents(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/œ/g, "oe")
    .replace(/æ/g, "ae");
}

function normalizeAnswer(s: string): string {
  return s
    .replace(/[\u2018\u2019\u201B]/g, "'")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

function shuffle<T>(items: T[], rng: () => number): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j]!, arr[i]!];
  }
  return arr;
}

function meaningText(entry: VocabEntry, locale: UiLocale): string {
  return locale === "fr" ? entry.defFr : entry.glossZh;
}

function blankExample(entry: VocabEntry): string {
  const idx = entry.exampleFr.indexOf(entry.exampleHighlight);
  if (idx === -1) return `${entry.exampleFr} (____)`;
  return (
    entry.exampleFr.slice(0, idx) +
    "____" +
    entry.exampleFr.slice(idx + entry.exampleHighlight.length)
  );
}

function pickDistractors(
  target: VocabEntry,
  pool: readonly VocabEntry[],
  allWords: readonly VocabEntry[],
  count: number,
  labelFn: (entry: VocabEntry) => string,
  rng: () => number
): string[] {
  const correctLabel = labelFn(target).trim().toLowerCase();
  const seen = new Set<string>([correctLabel]);
  const out: string[] = [];

  const tryAdd = (candidates: readonly VocabEntry[]) => {
    for (const c of shuffle([...candidates], rng)) {
      if (out.length >= count) break;
      if (c.id === target.id) continue;
      const label = labelFn(c).trim();
      const key = label.toLowerCase();
      if (!label || seen.has(key)) continue;
      seen.add(key);
      out.push(label);
    }
  };

  // Priority: same POS + same tier -> same POS -> any pool -> allWords
  tryAdd(pool.filter((w) => w.pos === target.pos && w.tier === target.tier));
  if (out.length < count) tryAdd(allWords.filter((w) => w.pos === target.pos && w.tier === target.tier));
  if (out.length < count) tryAdd(allWords.filter((w) => w.pos === target.pos));
  if (out.length < count) tryAdd(allWords);
  return out;
}

function buildMeaningQuestion(
  entry: VocabEntry,
  pool: readonly VocabEntry[],
  allWords: readonly VocabEntry[],
  locale: UiLocale,
  idx: number,
  rng: () => number
): VocabQuizQuestion {
  const labelFn = (e: VocabEntry) => meaningText(e, locale);
  const correct = labelFn(entry);
  const distractors = pickDistractors(entry, pool, allWords, 3, labelFn, rng);
  const options = shuffle([correct, ...distractors], rng);
  return {
    id: `vq:${idx}:${entry.id}:meaning`,
    wordId: entry.id,
    entry,
    kind: "meaning",
    options,
    answerIndex: options.indexOf(correct),
  };
}

function buildClozeQuestion(
  entry: VocabEntry,
  pool: readonly VocabEntry[],
  allWords: readonly VocabEntry[],
  idx: number,
  rng: () => number
): VocabQuizQuestion {
  const targetForm = entry.exampleHighlight;
  const labelFn = (e: VocabEntry) =>
    e.id === entry.id ? targetForm : e.exampleHighlight || e.lemma;
  const distractors = pickDistractors(entry, pool, allWords, 3, labelFn, rng);
  const options = shuffle([targetForm, ...distractors], rng);
  return {
    id: `vq:${idx}:${entry.id}:cloze`,
    wordId: entry.id,
    entry,
    kind: "cloze",
    clozeSentence: blankExample(entry),
    options,
    answerIndex: options.indexOf(targetForm),
  };
}

function buildSpellingQuestion(entry: VocabEntry, idx: number): VocabQuizQuestion {
  const accepted = [entry.lemma];
  if (entry.pos === "noun") {
    const withArticle =
      entry.article === "l'" ? `l'${entry.lemma}` : `${entry.article} ${entry.lemma}`;
    accepted.push(withArticle);
  }
  return {
    id: `vq:${idx}:${entry.id}:spelling`,
    wordId: entry.id,
    entry,
    kind: "spelling",
    acceptedAnswers: accepted,
  };
}

export function generateVocabQuiz(
  pool: readonly VocabEntry[],
  allWords: readonly VocabEntry[],
  config: VocabQuizConfig,
  locale: UiLocale,
  rng: () => number = Math.random
): VocabQuizQuestion[] {
  if (pool.length === 0) return [];
  const selected = shuffle([...pool], rng).slice(0, Math.min(config.count, pool.length));
  const mixedKinds: VocabQuizQuestionKind[] = ["meaning", "cloze", "spelling"];

  return selected.map((entry, idx) => {
    const kind: VocabQuizQuestionKind =
      config.format === "mixed" ? mixedKinds[idx % mixedKinds.length]! : config.format;
    if (kind === "meaning") return buildMeaningQuestion(entry, pool, allWords, locale, idx, rng);
    if (kind === "cloze") return buildClozeQuestion(entry, pool, allWords, idx, rng);
    return buildSpellingQuestion(entry, idx);
  });
}

export function gradeVocabAnswer(
  q: VocabQuizQuestion,
  response: number | string
): VocabGradeResult {
  if (q.kind === "meaning" || q.kind === "cloze") {
    const correct = typeof response === "number" && response === q.answerIndex;
    const expectedDisplay =
      q.options && q.answerIndex !== undefined ? q.options[q.answerIndex] ?? "" : "";
    return { correct, accentWarning: false, expectedDisplay };
  }

  const expected = q.entry.lemma;
  if (typeof response !== "string") {
    return { correct: false, accentWarning: false, expectedDisplay: expected };
  }
  const norm = normalizeAnswer(response);
  const accepted = (q.acceptedAnswers ?? [expected]).map(normalizeAnswer);
  if (accepted.includes(norm)) {
    return { correct: true, accentWarning: false, expectedDisplay: expected };
  }
  const foldedNorm = foldAccents(norm);
  const accentWarning = accepted.some((a) => foldAccents(a) === foldedNorm);
  return { correct: false, accentWarning, expectedDisplay: expected };
}
