import { conjugateVerb, formatInfinitive, needsElision } from "./engine";
import { ALL_VERBS, CORE_VERBS, MODEL_BY_ID, MODEL_LIST, VERB_BY_INFINITIVE } from "./lexicon";
import { foldAccents, normalizeForSearch } from "./search";
import type { ConjugationState, PracticeCount, PracticeFormat, PracticeScope } from "./storage";
import { CORE_TENSE_KEYS, PRACTICABLE_TENSE_KEYS, STANDARD_TENSE_KEYS, TENSE_BY_KEY } from "./tenses";
import type { ConjugatedForm, ConjugatedTable, TenseKey, VerbEntry } from "./types";

export type PracticeGroupFilter = "aux" | "er-regular" | "er-ortho" | "ir-regular" | "group3";

export type PracticeTarget =
  | { kind: "verb"; infinitive: string; pronominal?: boolean; aux?: "avoir" | "etre" }
  | { kind: "core" }
  | { kind: "models" }
  | { kind: "group"; group: PracticeGroupFilter }
  | { kind: "bookmarks" }
  | { kind: "mistakes" };

export interface PracticeConfig {
  target: PracticeTarget;
  tenseScope: PracticeScope;
  customTenses?: TenseKey[];
  format: PracticeFormat;
  count: PracticeCount;
}

export interface ConjugationQuestion {
  id: string;
  infinitive: string;
  displayInfinitive: string;
  modelId: string;
  pronominal: boolean;
  aux: "avoir" | "etre";
  tenseKey: TenseKey;
  personIndex: number;
  /** Concrete subject pronoun shown in prompt (e.g. `il `, `elle `, `j'`, `que je `, `je me `). */
  promptPronoun: string;
  /** Highlighted target form. */
  targetForm: ConjugatedForm;
  /** Primary expected answer string (without subject pronoun). */
  answer: string;
  /** Alternative accepted strings (without subject pronoun, incl. reflexive clitic if pronominal). */
  alternatives: string[];
  /** Reflexive clitic required in pronominal typing answers (e.g. `me ` / `m'`). */
  reflexivePrefix: string;
  /** Gender tag shown when auxiliary is `être` to disambiguate agreement if needed. */
  genderHint?: "m" | "f";
  /** Display kind for this question. */
  format: "type" | "choice";
  /** Only populated when `format === "choice"`. */
  options?: string[];
}

export interface GradeResult {
  correct: boolean;
  accentNearMiss: boolean;
}

const REFLEXIVE_CLITICS = ["me", "te", "se", "nous", "vous", "se"] as const;

export function resolveActiveTenses(
  scope: PracticeScope,
  customTenses?: readonly TenseKey[]
): TenseKey[] {
  if (scope === "core") return [...CORE_TENSE_KEYS];
  if (scope === "standard") return [...STANDARD_TENSE_KEYS];
  if (scope === "all") return [...PRACTICABLE_TENSE_KEYS];
  const filtered = (customTenses ?? []).filter(
    (k) => k in TENSE_BY_KEY && k !== "inf.present"
  );
  return filtered.length > 0 ? filtered : [...CORE_TENSE_KEYS];
}

function shuffle<T>(arr: readonly T[], rng: () => number): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function resolveVerbPool(target: PracticeTarget): VerbEntry[] {
  switch (target.kind) {
    case "verb": {
      const entry = VERB_BY_INFINITIVE.get(target.infinitive);
      return entry ? [entry] : [];
    }
    case "core":
      return [...CORE_VERBS];
    case "models":
      return MODEL_LIST.map((m) => VERB_BY_INFINITIVE.get(m.infinitive)).filter(
        (e): e is VerbEntry => Boolean(e)
      );
    case "group": {
      return ALL_VERBS.filter((entry) => {
        const model = MODEL_BY_ID[entry.modelId];
        if (!model) return false;
        if (target.group === "aux") return entry.group === "aux";
        if (target.group === "er-regular") return model.family === "er-regular";
        if (target.group === "er-ortho") return model.family === "er-ortho";
        if (target.group === "ir-regular") return entry.group === 2;
        return entry.group === 3;
      });
    }
    case "bookmarks":
    case "mistakes":
      return [];
  }
}

function buildConcretePronoun(
  tenseKey: TenseKey,
  personIndex: number,
  verbStart: string,
  options: { pronominal: boolean; hAspire: boolean; gender: "m" | "f" }
): { promptPronoun: string; reflexivePrefix: string } {
  const meta = TENSE_BY_KEY[tenseKey];
  if (meta.mood === "imperatif" || meta.mood === "infinitif" || meta.mood === "participe") {
    if (meta.mood === "imperatif") {
      const impLabel = (["(tu) ", "(nous) ", "(vous) "] as const)[personIndex] ?? "";
      return { promptPronoun: impLabel, reflexivePrefix: "" };
    }
    if (meta.key === "part.present" && options.pronominal) {
      const ref = needsElision(verbStart, options.hAspire) ? "s'" : "se ";
      return { promptPronoun: "", reflexivePrefix: ref };
    }
    if (meta.key === "inf.passe" && options.pronominal) {
      return { promptPronoun: "", reflexivePrefix: "s'" };
    }
    return { promptPronoun: "", reflexivePrefix: "" };
  }

  const isSubj = meta.mood === "subjonctif";
  const thirdSubject = options.gender === "f" ? "elle" : "il";
  const thirdPlSubject = options.gender === "f" ? "elles" : "ils";
  const subjects = ["je", "tu", thirdSubject, "nous", "vous", thirdPlSubject];
  const elide = needsElision(verbStart, options.hAspire);

  if (options.pronominal) {
    const clitic = REFLEXIVE_CLITICS[personIndex] ?? "se";
    const reflexive =
      (personIndex === 0 || personIndex === 1 || personIndex === 2 || personIndex === 5) && elide
        ? `${clitic[0]}'`
        : `${clitic} `;
    const subjPrefix = isSubj
      ? personIndex === 2 || personIndex === 5
        ? `qu'${subjects[personIndex]} `
        : `que ${subjects[personIndex]} `
      : `${subjects[personIndex]} `;
    return { promptPronoun: `${subjPrefix}${reflexive}`, reflexivePrefix: reflexive };
  }

  if (isSubj) {
    if (personIndex === 0) return { promptPronoun: elide ? "que j'" : "que je ", reflexivePrefix: "" };
    if (personIndex === 2) return { promptPronoun: `qu'${thirdSubject} `, reflexivePrefix: "" };
    if (personIndex === 5) return { promptPronoun: `qu'${thirdPlSubject} `, reflexivePrefix: "" };
    return { promptPronoun: `que ${subjects[personIndex]} `, reflexivePrefix: "" };
  }

  if (personIndex === 0) return { promptPronoun: elide ? "j'" : "je ", reflexivePrefix: "" };
  return { promptPronoun: `${subjects[personIndex]} `, reflexivePrefix: "" };
}

function buildQuestionFromSlot(
  table: ConjugatedTable,
  tenseKey: TenseKey,
  personIndex: number,
  format: "type" | "choice",
  rng: () => number,
  idx: number
): ConjugationQuestion | null {
  const block = table.tenses[tenseKey];
  const row = block.rows.find((r) => r.personIndex === personIndex);
  if (!row?.form) return null;

  const meta = TENSE_BY_KEY[tenseKey];
  const pp = table.tenses["part.passe"].participleForms;
  const agreeWithSubject = table.activeAux === "etre" && meta.isCompound && pp && !pp.invariable;
  const isPlural = meta.mood === "imperatif" ? personIndex >= 1 : personIndex >= 3;
  const isThirdPerson =
    (meta.mood === "indicatif" || meta.mood === "conditionnel" || meta.mood === "subjonctif") &&
    (personIndex === 2 || personIndex === 5);

  // Pick gender unambiguously for `être` compound tenses
  let gender: "m" | "f" = "m";
  let genderHint: "m" | "f" | undefined;
  if (agreeWithSubject) {
    if (isThirdPerson) {
      gender = rng() < 0.5 ? "m" : "f";
    } else if (meta.mood !== "imperatif" && meta.mood !== "infinitif") {
      gender = "m";
      genderHint = undefined; // accept both masculine and feminine for je/tu/nous/vous
    }
  }

  let primaryAnswer = row.form.form;
  const alternatives = new Set<string>(row.form.alternatives ?? []);
  let targetForm: ConjugatedForm = row.form;

  if (agreeWithSubject && pp) {
    const auxText = row.compoundAux ?? "";
    const pickParticiple = (fem: boolean) =>
      isPlural ? (fem ? pp.fp : pp.mp) : fem ? pp.fs : pp.ms.form;

    if (isThirdPerson) {
      const chosenPp = pickParticiple(gender === "f");
      primaryAnswer = auxText ? `${auxText} ${chosenPp}` : chosenPp;
      targetForm = {
        radical: auxText,
        stemShift: auxText ? " " : "",
        ending: chosenPp,
        form: primaryAnswer,
      };
      genderHint = gender;
    } else if (meta.mood !== "infinitif") {
      const mascPp = pickParticiple(false);
      const femPp = pickParticiple(true);
      primaryAnswer = auxText ? `${auxText} ${mascPp}` : mascPp;
      if (femPp !== mascPp) {
        alternatives.add(auxText ? `${auxText} ${femPp}` : femPp);
      }
      targetForm = {
        radical: auxText,
        stemShift: auxText ? " " : "",
        ending: mascPp,
        form: primaryAnswer,
      };
    }
  }

  // `part.passe`: show masculine singular as primary answer
  if (tenseKey === "part.passe" && pp) {
    primaryAnswer = pp.ms.form;
    targetForm = pp.ms;
  }

  const verbStart = row.compoundAux ?? row.form.form;
  const { promptPronoun, reflexivePrefix } = buildConcretePronoun(
    tenseKey,
    personIndex,
    verbStart,
    { pronominal: table.pronominal, hAspire: Boolean(table.entry.hAspire), gender }
  );

  // Build choice options with smart pedagogical distractors
  let options: string[] | undefined;
  if (format === "choice") {
    const pool = new Set<string>();
    const addDistractor = (cand: string | undefined | null) => {
      if (!cand) return;
      const clean = cand.trim();
      if (!clean) return;
      if (clean === primaryAnswer || alternatives.has(clean)) return;
      pool.add(clean);
    };

    // 1. Other persons from the same tense
    for (const r of block.rows) {
      if (r.personIndex !== personIndex && r.form) addDistractor(r.form.form);
    }

    // 2. Same person from another tense (prefer core/adjacent tenses)
    const otherTenses: TenseKey[] = [
      "ind.present",
      "ind.imparfait",
      "ind.futurSimple",
      "cond.present",
      "subj.present",
      "ind.passeCompose",
    ];
    for (const tk of otherTenses) {
      if (tk === tenseKey) continue;
      const otherRow = table.tenses[tk].rows.find((r) => r.personIndex === personIndex);
      if (otherRow?.form) addDistractor(otherRow.form.form);
    }

    // 3. Common orthographic trap distractors
    if (primaryAnswer.includes("ç")) addDistractor(primaryAnswer.replace("ç", "c"));
    if (primaryAnswer.includes("ge")) addDistractor(primaryAnswer.replace("ge", "g"));
    if (primaryAnswer.includes("ll")) addDistractor(primaryAnswer.replace("ll", "l"));
    if (primaryAnswer.includes("tt")) addDistractor(primaryAnswer.replace("tt", "t"));
    if (primaryAnswer.includes("è")) addDistractor(primaryAnswer.replace("è", "e"));
    if (meta.isCompound && row.compoundAux && row.participleText) {
      const wrongAux = table.activeAux === "etre" ? "avoir" : "être";
      const wrongAuxTable = conjugateVerb(
        VERB_BY_INFINITIVE.get(wrongAux)!,
        {}
      );
      const auxTenseMap: Partial<Record<TenseKey, TenseKey>> = {
        "ind.passeCompose": "ind.present",
        "ind.plusQueParfait": "ind.imparfait",
        "ind.passeAnterieur": "ind.passeSimple",
        "ind.futurAnterieur": "ind.futurSimple",
        "cond.passe": "cond.present",
        "subj.passe": "subj.present",
        "subj.plusQueParfait": "subj.imparfait",
      };
      const auxTk = auxTenseMap[tenseKey];
      if (auxTk) {
        const wAux = wrongAuxTable.tenses[auxTk].rows.find((r) => r.personIndex === personIndex)?.form?.form;
        if (wAux) addDistractor(`${wAux} ${row.participleText}`);
      }
    }

    // 4. Fallback synthetic variations if fewer than 3 distractors (e.g. impersonal/defective)
    const fallbackSuffixes = ["e", "es", "s", "t", "nt", "ait", "a", "é", "i", "u"];
    for (const suf of fallbackSuffixes) {
      if (pool.size >= 6) break;
      const base = primaryAnswer.replace(/(?:e|es|s|t|nt|ait|a|é|i|u)$/, "");
      addDistractor(`${base}${suf}`);
    }

    const picked = shuffle([...pool], rng).slice(0, 3);
    options = shuffle([primaryAnswer, ...picked], rng);
  }

  return {
    id: `${table.entry.infinitive}|${table.pronominal ? "p" : "n"}|${tenseKey}|${personIndex}|${idx}`,
    infinitive: table.entry.infinitive,
    displayInfinitive: formatInfinitive(
      table.entry.infinitive,
      table.pronominal,
      Boolean(table.entry.hAspire)
    ),
    modelId: table.model.id,
    pronominal: table.pronominal,
    aux: table.activeAux,
    tenseKey,
    personIndex,
    promptPronoun,
    targetForm,
    answer: primaryAnswer,
    alternatives: [...alternatives],
    reflexivePrefix,
    genderHint,
    format,
    options,
  };
}

function collectValidSlots(
  table: ConjugatedTable,
  activeTenses: readonly TenseKey[]
): Array<{ tenseKey: TenseKey; personIndex: number }> {
  const slots: Array<{ tenseKey: TenseKey; personIndex: number }> = [];
  for (const tenseKey of activeTenses) {
    const block = table.tenses[tenseKey];
    for (const row of block.rows) {
      if (tenseKey === "part.passe" && row.personIndex !== 0) continue;
      if (row.form !== null) {
        slots.push({ tenseKey, personIndex: row.personIndex });
      }
    }
  }
  return slots;
}

export function generatePracticeSession(
  config: PracticeConfig,
  state: ConjugationState,
  rng: () => number = Math.random
): ConjugationQuestion[] {
  const pickFormat = (idx: number): "type" | "choice" => {
    if (config.format === "type") return "type";
    if (config.format === "choice") return "choice";
    return idx % 2 === 0 ? "choice" : "type";
  };

  if (config.target.kind === "mistakes") {
    const items = Object.values(state.mistakes).sort((a, b) =>
      a.lastWrong < b.lastWrong ? -1 : a.lastWrong > b.lastWrong ? 1 : b.count - a.count
    );
    const chosen = shuffle(items.slice(0, Math.max(config.count, items.length)), rng).slice(
      0,
      config.count
    );
    const questions: ConjugationQuestion[] = [];
    chosen.forEach((m, i) => {
      const entry = VERB_BY_INFINITIVE.get(m.infinitive);
      if (!entry) return;
      const table = conjugateVerb(entry, { aux: m.aux, pronominal: m.pronominal });
      const q = buildQuestionFromSlot(table, m.tenseKey, m.personIndex, pickFormat(i), rng, i);
      if (q) questions.push(q);
    });
    return questions;
  }

  const activeTenses = resolveActiveTenses(config.tenseScope, config.customTenses);

  if (config.target.kind === "verb") {
    const entry = VERB_BY_INFINITIVE.get(config.target.infinitive);
    if (!entry) return [];
    const table = conjugateVerb(entry, {
      aux: config.target.aux,
      pronominal: config.target.pronominal,
    });
    const byTense = activeTenses
      .map((tk) => ({
        tk,
        persons: shuffle(
          collectValidSlots(table, [tk]).map((s) => s.personIndex),
          rng
        ),
      }))
      .filter((item) => item.persons.length > 0);
    if (byTense.length === 0) return [];

    // Round-robin across tenses so core 5 tenses are evenly represented.
    const questions: ConjugationQuestion[] = [];
    let round = 0;
    const maxRounds = 12;
    while (questions.length < config.count && round < maxRounds) {
      const ordered = shuffle(byTense, rng);
      for (const item of ordered) {
        if (questions.length >= config.count) break;
        const personIndex = item.persons[round % item.persons.length];
        const q = buildQuestionFromSlot(
          table,
          item.tk,
          personIndex,
          pickFormat(questions.length),
          rng,
          questions.length
        );
        if (q) questions.push(q);
      }
      round++;
    }
    return questions;
  }

  // Multi-verb pool
  let pool: VerbEntry[];
  if (config.target.kind === "bookmarks") {
    pool = state.bookmarks
      .map((inf) => VERB_BY_INFINITIVE.get(inf))
      .filter((e): e is VerbEntry => Boolean(e));
  } else {
    pool = resolveVerbPool(config.target);
  }
  if (pool.length === 0) return [];

  const shuffledPool = shuffle(pool, rng);
  const questions: ConjugationQuestion[] = [];
  const usedPairs = new Set<string>();
  let cursor = 0;
  let attempts = 0;
  const maxAttempts = config.count * 10;

  while (questions.length < config.count && attempts < maxAttempts) {
    attempts++;
    const entry = shuffledPool[cursor % shuffledPool.length];
    cursor++;
    const table = conjugateVerb(entry, {});
    const slots = collectValidSlots(table, activeTenses);
    if (slots.length === 0) continue;
    const picked = slots[Math.floor(rng() * slots.length)];
    const pairKey = `${entry.infinitive}|${picked.tenseKey}|${picked.personIndex}`;
    if (usedPairs.has(pairKey) && attempts < config.count * 6) continue;
    usedPairs.add(pairKey);
    const q = buildQuestionFromSlot(
      table,
      picked.tenseKey,
      picked.personIndex,
      pickFormat(questions.length),
      rng,
      questions.length
    );
    if (q) questions.push(q);
  }

  return questions;
}

function stripLeadingSubjectIfTyped(input: string, q: ConjugationQuestion): string {
  let s = input;
  const promptNorm = normalizeForSearch(q.promptPronoun);
  if (promptNorm && s.startsWith(promptNorm)) {
    return s.slice(promptNorm.length).trim();
  }
  // Strip common `que ` / subject pronoun / imperative tag variants if user typed them
  s = s.replace(/^\((?:tu|nous|vous)\)\s*/, "");
  s = s.replace(/^(?:que\s+|qu'\s*)/, "");
  s = s.replace(/^(?:j'\s*|je\s+|tu\s+|il\s+|elle\s+|on\s+|nous\s+|vous\s+|ils\s+|elles\s+)/, "");
  if (q.pronominal && q.reflexivePrefix) {
    const refNorm = normalizeForSearch(q.reflexivePrefix);
    if (refNorm && s.startsWith(refNorm)) {
      s = s.slice(refNorm.length).trim();
    }
  }
  return s.trim();
}

export function gradeConjugationAnswer(
  q: ConjugationQuestion,
  rawInput: string
): GradeResult {
  const normalized = normalizeForSearch(rawInput);
  if (!normalized) return { correct: false, accentNearMiss: false };

  const candidates = [q.answer, ...q.alternatives].map((a) => normalizeForSearch(a));
  const stripped = stripLeadingSubjectIfTyped(normalized, q);
  const inputsToCheck = stripped !== normalized ? [normalized, stripped] : [normalized];

  for (const input of inputsToCheck) {
    if (candidates.includes(input)) {
      return { correct: true, accentNearMiss: false };
    }
    // Also allow typing reflexive clitic + verb for pronominal prompts
    if (q.pronominal && q.reflexivePrefix) {
      const refNorm = normalizeForSearch(q.reflexivePrefix);
      if (candidates.some((c) => input === `${refNorm}${c}` || input === `${refNorm} ${c}`)) {
        return { correct: true, accentNearMiss: false };
      }
    }
  }

  const foldedCandidates = candidates.map((c) => foldAccents(c));
  const isNearMiss = inputsToCheck.some((input) => foldedCandidates.includes(foldAccents(input)));
  return { correct: false, accentNearMiss: isNearMiss };
}
