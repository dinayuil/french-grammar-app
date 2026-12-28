import { conjugateSimpleForms, conjugateVerb } from "./engine";
import {
  ALL_VERBS,
  MODEL_BY_ID,
  VERB_BY_INFINITIVE,
  stripReflexivePrefix,
} from "./lexicon";
import type { ModelVerb, TenseKey, VerbEntry } from "./types";

export function normalizeForSearch(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[\u2018\u2019\u201B]/g, "'")
    .replace(/\s+/g, " ");
}

export function foldAccents(text: string): string {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

export interface VerbSearchResult {
  entry: VerbEntry;
  model: ModelVerb;
  preferPronominal: boolean;
}

export function searchVerbs(
  rawQuery: string,
  locale: "zh-CN" | "fr",
  limit = 20
): VerbSearchResult[] {
  const normalized = normalizeForSearch(rawQuery);
  if (!normalized) return [];

  const { base, pronominal } = stripReflexivePrefix(normalized);
  if (!base) return [];
  const folded = foldAccents(base);
  const rawFolded = foldAccents(normalized);
  const hasCjk = /[\u4e00-\u9fff]/.test(normalized);

  const scored: Array<{ score: number; entry: VerbEntry }> = [];

  for (const entry of ALL_VERBS) {
    const inf = entry.infinitive;
    const disp = entry.displayInfinitive;
    const infFolded = foldAccents(inf);
    const dispFolded = foldAccents(disp);
    const modelBoost = MODEL_BY_ID[entry.modelId]?.id === inf ? 20 : 0;
    const tierBoost = entry.tier === "core" ? 15 : entry.tier === "common" ? 8 : 0;
    let score = -1;

    if (inf === base || disp === normalized) {
      score = 1000 + modelBoost + tierBoost;
    } else if (infFolded === folded || dispFolded === rawFolded) {
      score = 920 + modelBoost + tierBoost;
    } else if (inf.startsWith(base) || disp.startsWith(normalized)) {
      score = 760 + modelBoost + tierBoost - Math.min(inf.length, 25);
    } else if (infFolded.startsWith(folded) || dispFolded.startsWith(rawFolded)) {
      score = 700 + modelBoost + tierBoost - Math.min(inf.length, 25);
    } else if (locale === "zh-CN" && hasCjk && entry.glossZh?.includes(normalized)) {
      score = 620 + tierBoost + (entry.glossZh.startsWith(normalized) ? 30 : 0);
    } else if (!hasCjk && base.length >= 2 && infFolded.includes(folded)) {
      score = 450 + modelBoost + tierBoost - Math.min(inf.length, 25);
    } else if (locale === "zh-CN" && !hasCjk && entry.glossZh?.includes(normalized)) {
      score = 300 + tierBoost;
    }

    if (score >= 0) {
      scored.push({ score, entry });
    }
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.entry.infinitive.localeCompare(b.entry.infinitive, "fr");
  });

  return scored.slice(0, limit).map(({ entry }) => ({
    entry,
    model: MODEL_BY_ID[entry.modelId],
    preferPronominal: entry.alwaysPronominal ? true : pronominal && entry.supportsPronominal,
  }));
}

// ---- Reverse Lookup ----

export interface ReverseMatch {
  entry: VerbEntry;
  model: ModelVerb;
  tenseKey: TenseKey;
  personIndex: number;
  form: string;
  pronominal: boolean;
  exactAccent: boolean;
}

interface Tier1Hit {
  infinitive: string;
  tenseKey: TenseKey;
  personIndex: number;
  exactForm: string;
}

type SimpleSixKey =
  | "ind.present"
  | "ind.imparfait"
  | "ind.passeSimple"
  | "ind.futurSimple"
  | "cond.present"
  | "subj.present"
  | "subj.imparfait";

const SIMPLE_SIX_KEYS: readonly SimpleSixKey[] = [
  "ind.present",
  "ind.imparfait",
  "ind.passeSimple",
  "ind.futurSimple",
  "cond.present",
  "subj.present",
  "subj.imparfait",
];

let tier1Index: Map<string, Tier1Hit[]> | null = null;
let tier1ParticipleIndex: Map<string, Tier1Hit[]> | null = null;

function pushHit(map: Map<string, Tier1Hit[]>, key: string, hit: Tier1Hit): void {
  const existing = map.get(key);
  if (existing) {
    // Avoid exact duplicate (infinitive, tenseKey, personIndex)
    if (
      existing.some(
        (h) =>
          h.infinitive === hit.infinitive &&
          h.tenseKey === hit.tenseKey &&
          h.personIndex === hit.personIndex
      )
    ) {
      return;
    }
    existing.push(hit);
  } else {
    map.set(key, [hit]);
  }
}

function ensureTier1Index(): {
  forms: Map<string, Tier1Hit[]>;
  participles: Map<string, Tier1Hit[]>;
} {
  if (tier1Index && tier1ParticipleIndex) {
    return { forms: tier1Index, participles: tier1ParticipleIndex };
  }
  const forms = new Map<string, Tier1Hit[]>();
  const participles = new Map<string, Tier1Hit[]>();

  const modelIds = new Set(Object.keys(MODEL_BY_ID));
  for (const entry of ALL_VERBS) {
    if (entry.group !== "aux" && entry.group !== 3 && entry.tier !== "core" && !modelIds.has(entry.infinitive)) {
      continue;
    }
    const simple = conjugateSimpleForms(entry);
    for (const key of SIMPLE_SIX_KEYS) {
      const slots = simple[key];
      for (let i = 0; i < slots.length; i++) {
        const slot = slots[i];
        if (!slot) continue;
        const candidates = [slot.form, ...(slot.alternatives ?? [])];
        for (const form of candidates) {
          pushHit(forms, foldAccents(form), {
            infinitive: entry.infinitive,
            tenseKey: key,
            personIndex: i,
            exactForm: form,
          });
        }
      }
    }
    const imp = simple["imp.present"];
    for (let i = 0; i < imp.length; i++) {
      const slot = imp[i];
      if (!slot) continue;
      for (const form of [slot.form, ...(slot.alternatives ?? [])]) {
        pushHit(forms, foldAccents(form), {
          infinitive: entry.infinitive,
          tenseKey: "imp.present",
          personIndex: i,
          exactForm: form,
        });
      }
    }
    const partPres = simple["part.present"];
    if (partPres) {
      pushHit(forms, foldAccents(partPres.form), {
        infinitive: entry.infinitive,
        tenseKey: "part.present",
        personIndex: 0,
        exactForm: partPres.form,
      });
    }
    const pp = simple["part.passe"];
    if (pp) {
      const variants = pp.invariable ? [pp.ms.form] : [pp.ms.form, pp.fs, pp.mp, pp.fp];
      for (const form of new Set(variants)) {
        const hit: Tier1Hit = {
          infinitive: entry.infinitive,
          tenseKey: "part.passe",
          personIndex: 0,
          exactForm: form,
        };
        pushHit(forms, foldAccents(form), hit);
        pushHit(participles, foldAccents(form), hit);
      }
    }
  }

  tier1Index = forms;
  tier1ParticipleIndex = participles;
  return { forms, participles };
}

interface AuxMatch {
  aux: "avoir" | "etre";
  tenseKey: TenseKey;
  personIndex: number;
}

const COMPOUND_AUX_FORMS: ReadonlyArray<readonly [string, AuxMatch]> = [
  // Avoir
  ["ai", { aux: "avoir", tenseKey: "ind.passeCompose", personIndex: 0 }],
  ["as", { aux: "avoir", tenseKey: "ind.passeCompose", personIndex: 1 }],
  ["a", { aux: "avoir", tenseKey: "ind.passeCompose", personIndex: 2 }],
  ["avons", { aux: "avoir", tenseKey: "ind.passeCompose", personIndex: 3 }],
  ["avez", { aux: "avoir", tenseKey: "ind.passeCompose", personIndex: 4 }],
  ["ont", { aux: "avoir", tenseKey: "ind.passeCompose", personIndex: 5 }],
  ["avais", { aux: "avoir", tenseKey: "ind.plusQueParfait", personIndex: 0 }],
  ["avait", { aux: "avoir", tenseKey: "ind.plusQueParfait", personIndex: 2 }],
  ["avions", { aux: "avoir", tenseKey: "ind.plusQueParfait", personIndex: 3 }],
  ["aviez", { aux: "avoir", tenseKey: "ind.plusQueParfait", personIndex: 4 }],
  ["avaient", { aux: "avoir", tenseKey: "ind.plusQueParfait", personIndex: 5 }],
  ["eus", { aux: "avoir", tenseKey: "ind.passeAnterieur", personIndex: 0 }],
  ["eut", { aux: "avoir", tenseKey: "ind.passeAnterieur", personIndex: 2 }],
  ["eumes", { aux: "avoir", tenseKey: "ind.passeAnterieur", personIndex: 3 }],
  ["eutes", { aux: "avoir", tenseKey: "ind.passeAnterieur", personIndex: 4 }],
  ["eurent", { aux: "avoir", tenseKey: "ind.passeAnterieur", personIndex: 5 }],
  ["aurai", { aux: "avoir", tenseKey: "ind.futurAnterieur", personIndex: 0 }],
  ["auras", { aux: "avoir", tenseKey: "ind.futurAnterieur", personIndex: 1 }],
  ["aura", { aux: "avoir", tenseKey: "ind.futurAnterieur", personIndex: 2 }],
  ["aurons", { aux: "avoir", tenseKey: "ind.futurAnterieur", personIndex: 3 }],
  ["aurez", { aux: "avoir", tenseKey: "ind.futurAnterieur", personIndex: 4 }],
  ["auront", { aux: "avoir", tenseKey: "ind.futurAnterieur", personIndex: 5 }],
  ["aurais", { aux: "avoir", tenseKey: "cond.passe", personIndex: 0 }],
  ["aurait", { aux: "avoir", tenseKey: "cond.passe", personIndex: 2 }],
  ["aurions", { aux: "avoir", tenseKey: "cond.passe", personIndex: 3 }],
  ["auriez", { aux: "avoir", tenseKey: "cond.passe", personIndex: 4 }],
  ["auraient", { aux: "avoir", tenseKey: "cond.passe", personIndex: 5 }],
  ["aie", { aux: "avoir", tenseKey: "subj.passe", personIndex: 0 }],
  ["aies", { aux: "avoir", tenseKey: "subj.passe", personIndex: 1 }],
  ["ait", { aux: "avoir", tenseKey: "subj.passe", personIndex: 2 }],
  ["ayons", { aux: "avoir", tenseKey: "subj.passe", personIndex: 3 }],
  ["ayez", { aux: "avoir", tenseKey: "subj.passe", personIndex: 4 }],
  ["aient", { aux: "avoir", tenseKey: "subj.passe", personIndex: 5 }],
  ["eusse", { aux: "avoir", tenseKey: "subj.plusQueParfait", personIndex: 0 }],
  ["eusses", { aux: "avoir", tenseKey: "subj.plusQueParfait", personIndex: 1 }],
  ["eussions", { aux: "avoir", tenseKey: "subj.plusQueParfait", personIndex: 3 }],
  ["eussiez", { aux: "avoir", tenseKey: "subj.plusQueParfait", personIndex: 4 }],
  ["eussent", { aux: "avoir", tenseKey: "subj.plusQueParfait", personIndex: 5 }],
  // Être
  ["suis", { aux: "etre", tenseKey: "ind.passeCompose", personIndex: 0 }],
  ["es", { aux: "etre", tenseKey: "ind.passeCompose", personIndex: 1 }],
  ["est", { aux: "etre", tenseKey: "ind.passeCompose", personIndex: 2 }],
  ["sommes", { aux: "etre", tenseKey: "ind.passeCompose", personIndex: 3 }],
  ["etes", { aux: "etre", tenseKey: "ind.passeCompose", personIndex: 4 }],
  ["sont", { aux: "etre", tenseKey: "ind.passeCompose", personIndex: 5 }],
  ["etais", { aux: "etre", tenseKey: "ind.plusQueParfait", personIndex: 0 }],
  ["etait", { aux: "etre", tenseKey: "ind.plusQueParfait", personIndex: 2 }],
  ["etions", { aux: "etre", tenseKey: "ind.plusQueParfait", personIndex: 3 }],
  ["etiez", { aux: "etre", tenseKey: "ind.plusQueParfait", personIndex: 4 }],
  ["etaient", { aux: "etre", tenseKey: "ind.plusQueParfait", personIndex: 5 }],
  ["fus", { aux: "etre", tenseKey: "ind.passeAnterieur", personIndex: 0 }],
  ["fut", { aux: "etre", tenseKey: "ind.passeAnterieur", personIndex: 2 }],
  ["fumes", { aux: "etre", tenseKey: "ind.passeAnterieur", personIndex: 3 }],
  ["futes", { aux: "etre", tenseKey: "ind.passeAnterieur", personIndex: 4 }],
  ["furent", { aux: "etre", tenseKey: "ind.passeAnterieur", personIndex: 5 }],
  ["serai", { aux: "etre", tenseKey: "ind.futurAnterieur", personIndex: 0 }],
  ["seras", { aux: "etre", tenseKey: "ind.futurAnterieur", personIndex: 1 }],
  ["sera", { aux: "etre", tenseKey: "ind.futurAnterieur", personIndex: 2 }],
  ["serons", { aux: "etre", tenseKey: "ind.futurAnterieur", personIndex: 3 }],
  ["serez", { aux: "etre", tenseKey: "ind.futurAnterieur", personIndex: 4 }],
  ["seront", { aux: "etre", tenseKey: "ind.futurAnterieur", personIndex: 5 }],
  ["serais", { aux: "etre", tenseKey: "cond.passe", personIndex: 0 }],
  ["serait", { aux: "etre", tenseKey: "cond.passe", personIndex: 2 }],
  ["serions", { aux: "etre", tenseKey: "cond.passe", personIndex: 3 }],
  ["seriez", { aux: "etre", tenseKey: "cond.passe", personIndex: 4 }],
  ["seraient", { aux: "etre", tenseKey: "cond.passe", personIndex: 5 }],
  ["sois", { aux: "etre", tenseKey: "subj.passe", personIndex: 0 }],
  ["soit", { aux: "etre", tenseKey: "subj.passe", personIndex: 2 }],
  ["soyons", { aux: "etre", tenseKey: "subj.passe", personIndex: 3 }],
  ["soyez", { aux: "etre", tenseKey: "subj.passe", personIndex: 4 }],
  ["soient", { aux: "etre", tenseKey: "subj.passe", personIndex: 5 }],
  ["fusse", { aux: "etre", tenseKey: "subj.plusQueParfait", personIndex: 0 }],
  ["fusses", { aux: "etre", tenseKey: "subj.plusQueParfait", personIndex: 1 }],
  ["fussions", { aux: "etre", tenseKey: "subj.plusQueParfait", personIndex: 3 }],
  ["fussiez", { aux: "etre", tenseKey: "subj.plusQueParfait", personIndex: 4 }],
  ["fussent", { aux: "etre", tenseKey: "subj.plusQueParfait", personIndex: 5 }],
];

const COMPOUND_AUX_MAP: ReadonlyMap<string, AuxMatch> = new Map(COMPOUND_AUX_FORMS);

/** Strip optional leading subject/que/reflexive pronouns from a conjugated phrase. */
function stripPronouns(raw: string): {
  core: string;
  pronominal: boolean;
  personHint: number | null;
} {
  let s = normalizeForSearch(raw);
  let pronominal = false;
  let personHint: number | null = null;

  // Optional `que ` / `qu'`
  if (s.startsWith("que ")) s = s.slice(4).trim();
  else if (s.startsWith("qu'")) s = s.slice(3).trim();

  // Optional subject pronoun
  const subjectRules: ReadonlyArray<readonly [RegExp, number]> = [
    [/^j'\s*/, 0],
    [/^je\s+/, 0],
    [/^tu\s+/, 1],
    [/^(?:il|elle|on)\s+/, 2],
    [/^nous\s+/, 3],
    [/^vous\s+/, 4],
    [/^(?:ils|elles)\s+/, 5],
  ];
  for (const [re, idx] of subjectRules) {
    if (re.test(s)) {
      s = s.replace(re, "").trim();
      personHint = idx;
      break;
    }
  }

  // Optional reflexive pronoun
  const reflRules: ReadonlyArray<RegExp> = [
    /^(?:me|te|se)\s+/,
    /^(?:m'|t'|s')\s*/,
    /^nous\s+/,
    /^vous\s+/,
  ];
  for (const re of reflRules) {
    if (re.test(s) && s.split(/\s+/).length >= 2) {
      // Only strip `nous`/`vous` if there's another word after it.
      s = s.replace(re, "").trim();
      pronominal = true;
      break;
    } else if (/^(?:m'|t'|s')/.test(s) && re.test(s)) {
      s = s.replace(re, "").trim();
      pronominal = true;
      break;
    }
  }

  return { core: s, pronominal, personHint };
}

/** Generate candidate Group 1 & 2 infinitives from a conjugated French word. */
function generateRegularCandidates(word: string): string[] {
  const candidates = new Set<string>();
  const add = (inf: string) => {
    if (inf.length >= 3 && VERB_BY_INFINITIVE.has(inf)) {
      candidates.add(inf);
    }
  };
  const addErStem = (stem: string) => {
    if (!stem) return;
    add(`${stem}er`);
    if (stem.endsWith("ç")) add(`${stem.slice(0, -1)}cer`);
    if (stem.endsWith("ge")) add(`${stem.slice(0, -1)}er`);
    if (stem.endsWith("i")) add(`${stem.slice(0, -1)}yer`);
    if (stem.endsWith("ll")) add(`${stem.slice(0, -1)}er`);
    if (stem.endsWith("tt")) add(`${stem.slice(0, -1)}er`);
    if (stem.includes("è")) {
      const idx = stem.lastIndexOf("è");
      const withE = `${stem.slice(0, idx)}e${stem.slice(idx + 1)}`;
      const withAcute = `${stem.slice(0, idx)}é${stem.slice(idx + 1)}`;
      add(`${withE}er`);
      add(`${withAcute}er`);
      if (withAcute.endsWith("c")) add(`${withAcute}er`);
      if (withAcute.endsWith("g")) add(`${withAcute}er`);
    }
  };
  const addIrStem = (stem: string) => {
    if (!stem) return;
    add(`${stem}ir`);
    if (stem.endsWith("ïss")) add(`${stem.slice(0, -3)}ïr`);
    if (stem.endsWith("iss")) add(`${stem.slice(0, -3)}ir`);
  };

  // Group 1 endings
  const erEndings = [
    "aient",
    "assions",
    "assiez",
    "assent",
    "asses",
    "asse",
    "èrent",
    "ions",
    "iez",
    "ais",
    "ait",
    "âmes",
    "âtes",
    "ant",
    "ons",
    "ent",
    "ez",
    "es",
    "ai",
    "as",
    "ât",
    "ées",
    "ée",
    "és",
    "é",
    "e",
    "a",
  ];
  for (const end of erEndings) {
    if (word.endsWith(end) && word.length > end.length) {
      addErStem(word.slice(0, -end.length));
    }
  }

  // Group 1 futur / conditionnel endings
  const futEndings = ["erions", "eriez", "eraient", "erais", "erait", "erons", "erez", "eront", "erai", "eras", "era"];
  for (const end of futEndings) {
    if (word.endsWith(end) && word.length > end.length) {
      const stem = word.slice(0, -end.length);
      addErStem(stem);
      if (stem.endsWith("i")) add(`${stem.slice(0, -1)}yer`);
    }
  }

  // Group 2 endings
  const irEndings = [
    "issaient",
    "issions",
    "issiez",
    "issent",
    "issons",
    "issez",
    "issais",
    "issait",
    "issant",
    "isse",
    "isses",
    "irions",
    "iriez",
    "iraient",
    "irais",
    "irait",
    "irons",
    "irez",
    "iront",
    "irai",
    "iras",
    "ira",
    "îmes",
    "îtes",
    "irent",
    "is",
    "it",
    "ît",
    "ies",
    "ie",
    "i",
  ];
  for (const end of irEndings) {
    if (word.endsWith(end) && word.length > end.length) {
      const stem = word.slice(0, -end.length);
      addIrStem(stem);
      if (word.endsWith("ï") || word.endsWith("ïs") || word.endsWith("ït")) {
        add(`${stem}ïr`);
      }
    }
  }

  return [...candidates];
}

function generateParticipleCandidates(word: string): string[] {
  const candidates = new Set<string>();
  const add = (inf: string) => {
    if (VERB_BY_INFINITIVE.has(inf)) candidates.add(inf);
  };
  for (const end of ["ées", "ée", "és", "é"]) {
    if (word.endsWith(end) && word.length > end.length) {
      add(`${word.slice(0, -end.length)}er`);
    }
  }
  for (const end of ["ies", "ie", "is", "i"]) {
    if (word.endsWith(end) && word.length > end.length) {
      add(`${word.slice(0, -end.length)}ir`);
    }
  }
  for (const end of ["ïes", "ïe", "ïs", "ï"]) {
    if (word.endsWith(end) && word.length > end.length) {
      add(`${word.slice(0, -end.length)}ïr`);
    }
  }
  return [...candidates];
}

function verifySimpleCandidate(
  entry: VerbEntry,
  targetWord: string,
  targetFolded: string,
  out: ReverseMatch[]
): void {
  const simple = conjugateSimpleForms(entry);
  for (const key of SIMPLE_SIX_KEYS) {
    const slots = simple[key];
    for (let i = 0; i < slots.length; i++) {
      const slot = slots[i];
      if (!slot) continue;
      for (const form of [slot.form, ...(slot.alternatives ?? [])]) {
        if (foldAccents(form) === targetFolded) {
          out.push({
            entry,
            model: MODEL_BY_ID[entry.modelId],
            tenseKey: key,
            personIndex: i,
            form,
            pronominal: Boolean(entry.alwaysPronominal),
            exactAccent: form === targetWord,
          });
          break;
        }
      }
    }
  }
  const partPres = simple["part.present"];
  if (partPres && foldAccents(partPres.form) === targetFolded) {
    out.push({
      entry,
      model: MODEL_BY_ID[entry.modelId],
      tenseKey: "part.present",
      personIndex: 0,
      form: partPres.form,
      pronominal: Boolean(entry.alwaysPronominal),
      exactAccent: partPres.form === targetWord,
    });
  }
  const pp = simple["part.passe"];
  if (pp) {
    const variants = pp.invariable ? [pp.ms.form] : [pp.ms.form, pp.fs, pp.mp, pp.fp];
    for (const form of new Set(variants)) {
      if (foldAccents(form) === targetFolded) {
        out.push({
          entry,
          model: MODEL_BY_ID[entry.modelId],
          tenseKey: "part.passe",
          personIndex: 0,
          form,
          pronominal: Boolean(entry.alwaysPronominal),
          exactAccent: form === targetWord,
        });
        break;
      }
    }
  }
}

export function reverseLookup(rawQuery: string, limit = 20): ReverseMatch[] {
  const normalized = normalizeForSearch(rawQuery);
  if (!normalized || normalized.length < 2 || /[\u4e00-\u9fff]/.test(normalized)) {
    return [];
  }

  const { core, pronominal, personHint } = stripPronouns(normalized);
  if (!core) return [];

  const { forms, participles } = ensureTier1Index();
  const matches: ReverseMatch[] = [];
  const seen = new Set<string>();
  const addMatch = (m: ReverseMatch) => {
    const key = `${m.entry.infinitive}|${m.tenseKey}|${m.personIndex}`;
    if (seen.has(key)) return;
    seen.add(key);
    matches.push(m);
  };

  const parts = core.split(/\s+/);

  // Compound tense phrase: "<aux> <participe passé>"
  if (parts.length === 2) {
    const auxFolded = foldAccents(parts[0]);
    const ppWord = parts[1];
    const ppFolded = foldAccents(ppWord);
    const auxMatch = COMPOUND_AUX_MAP.get(auxFolded);
    if (auxMatch) {
      const ppCandidates = new Set<string>();
      for (const hit of participles.get(ppFolded) ?? []) {
        ppCandidates.add(hit.infinitive);
      }
      for (const inf of generateParticipleCandidates(ppWord)) {
        ppCandidates.add(inf);
      }
      // Also handle accent-stripped query for regular -e -> -er participles
      if (ppWord === ppFolded && /[es]$/.test(ppFolded)) {
        for (const end of ["ees", "ee", "es", "e"]) {
          if (ppFolded.endsWith(end) && ppFolded.length > end.length) {
            const guess = `${ppFolded.slice(0, -end.length)}er`;
            if (VERB_BY_INFINITIVE.has(guess)) ppCandidates.add(guess);
          }
        }
      }
      for (const inf of ppCandidates) {
        const entry = VERB_BY_INFINITIVE.get(inf);
        if (!entry) continue;
        const usePronominal = pronominal || Boolean(entry.alwaysPronominal);
        if (usePronominal && !entry.supportsPronominal && !entry.alwaysPronominal) continue;
        const effectiveAux = usePronominal ? "etre" : entry.aux === "both" ? auxMatch.aux : entry.aux;
        if (effectiveAux !== auxMatch.aux) continue;

        const table = conjugateVerb(entry, { aux: auxMatch.aux, pronominal: usePronominal });
        const pp = table.tenses["part.passe"].participleForms;
        if (!pp) continue;
        const validPp = pp.invariable ? [pp.ms.form] : [pp.ms.form, pp.fs, pp.mp, pp.fp];
        const exactPp = validPp.find((v) => v === ppWord);
        const foldedPp = validPp.find((v) => foldAccents(v) === ppFolded);
        if (!foldedPp) continue;

        const resolvedPerson = personHint ?? auxMatch.personIndex;
        const row = table.tenses[auxMatch.tenseKey].rows[resolvedPerson];
        if (!row?.form) continue;
        addMatch({
          entry,
          model: MODEL_BY_ID[entry.modelId],
          tenseKey: auxMatch.tenseKey,
          personIndex: resolvedPerson,
          form: `${parts[0]} ${exactPp ?? foldedPp}`,
          pronominal: usePronominal,
          exactAccent: Boolean(exactPp),
        });
      }
    }
  } else if (parts.length === 1) {
    const word = parts[0];
    const folded = foldAccents(word);

    // Tier 1: exact cached irregular / model / core index
    for (const hit of forms.get(folded) ?? []) {
      const entry = VERB_BY_INFINITIVE.get(hit.infinitive);
      if (!entry) continue;
      if (pronominal && !entry.supportsPronominal && !entry.alwaysPronominal) continue;
      addMatch({
        entry,
        model: MODEL_BY_ID[entry.modelId],
        tenseKey: hit.tenseKey,
        personIndex: hit.personIndex,
        form: hit.exactForm,
        pronominal: pronominal || Boolean(entry.alwaysPronominal),
        exactAccent: hit.exactForm === word,
      });
    }

    // Tier 2: verified candidate generation across ALL 7,000+ Group 1 & 2 verbs
    const verifiedOut: ReverseMatch[] = [];
    for (const inf of generateRegularCandidates(word)) {
      const entry = VERB_BY_INFINITIVE.get(inf);
      if (!entry) continue;
      if (pronominal && !entry.supportsPronominal && !entry.alwaysPronominal) continue;
      verifySimpleCandidate(entry, word, folded, verifiedOut);
    }
    // Also try accent-folded candidate endings when user omitted accents (e.g. `placais`, `achetent`, `mangees`)
    if (word === folded) {
      const extraGuesses = new Set<string>();
      for (const end of ["ais", "ait", "aient", "ons", "ez", "ent", "ant", "e", "es", "a", "as", "ai", "ees", "ee", "er", "ions", "iez"]) {
        if (folded.endsWith(end) && folded.length > end.length) {
          const stem = folded.slice(0, -end.length);
          extraGuesses.add(`${stem}er`);
          if (stem.endsWith("c")) extraGuesses.add(`${stem}er`);
          if (stem.endsWith("ge")) extraGuesses.add(`${stem.slice(0, -1)}er`);
          if (stem.endsWith("i")) extraGuesses.add(`${stem.slice(0, -1)}yer`);
          if (stem.endsWith("ll") || stem.endsWith("tt")) extraGuesses.add(`${stem.slice(0, -1)}er`);
        }
      }
      for (const inf of extraGuesses) {
        const entry = VERB_BY_INFINITIVE.get(inf);
        if (!entry) continue;
        verifySimpleCandidate(entry, word, folded, verifiedOut);
      }
    }

    for (const m of verifiedOut) {
      addMatch({
        ...m,
        pronominal: pronominal || Boolean(m.entry.alwaysPronominal),
      });
    }
  }

  // Rank matches: exact accent > personHint match > core/common tier > indicative present > infinitive alpha
  matches.sort((a, b) => {
    if (a.exactAccent !== b.exactAccent) return a.exactAccent ? -1 : 1;
    if (personHint !== null) {
      const aMatch = a.personIndex === personHint;
      const bMatch = b.personIndex === personHint;
      if (aMatch !== bMatch) return aMatch ? -1 : 1;
    }
    const tierRank = (e: VerbEntry) => (e.tier === "core" ? 0 : e.tier === "common" ? 1 : 2);
    const td = tierRank(a.entry) - tierRank(b.entry);
    if (td !== 0) return td;
    const tRank = (k: TenseKey) => (k === "ind.present" ? 0 : k.startsWith("ind.") ? 1 : 2);
    const kDiff = tRank(a.tenseKey) - tRank(b.tenseKey);
    if (kDiff !== 0) return kDiff;
    return a.entry.infinitive.localeCompare(b.entry.infinitive, "fr");
  });

  return matches.slice(0, limit);
}
