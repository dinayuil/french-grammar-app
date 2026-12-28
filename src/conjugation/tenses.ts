import type { MoodMeta, TenseKey, TenseMeta } from "./types";

export const CORE_TENSE_KEYS: readonly TenseKey[] = [
  "ind.present",
  "ind.imparfait",
  "ind.passeCompose",
  "ind.futurSimple",
  "part.present",
];

export const LITERARY_TENSE_KEYS: readonly TenseKey[] = [
  "ind.passeSimple",
  "ind.passeAnterieur",
  "subj.imparfait",
  "subj.plusQueParfait",
];

export const TENSES: readonly TenseMeta[] = [
  {
    key: "ind.present",
    mood: "indicatif",
    tier: "core",
    isCompound: false,
    labelKey: "conj.tense.ind.present",
    pairedWith: "ind.passeCompose",
  },
  {
    key: "ind.passeCompose",
    mood: "indicatif",
    tier: "core",
    isCompound: true,
    labelKey: "conj.tense.ind.passeCompose",
    pairedWith: "ind.present",
  },
  {
    key: "ind.imparfait",
    mood: "indicatif",
    tier: "core",
    isCompound: false,
    labelKey: "conj.tense.ind.imparfait",
    pairedWith: "ind.plusQueParfait",
  },
  {
    key: "ind.plusQueParfait",
    mood: "indicatif",
    tier: "standard",
    isCompound: true,
    labelKey: "conj.tense.ind.plusQueParfait",
    pairedWith: "ind.imparfait",
  },
  {
    key: "ind.passeSimple",
    mood: "indicatif",
    tier: "literary",
    isCompound: false,
    labelKey: "conj.tense.ind.passeSimple",
    pairedWith: "ind.passeAnterieur",
  },
  {
    key: "ind.passeAnterieur",
    mood: "indicatif",
    tier: "literary",
    isCompound: true,
    labelKey: "conj.tense.ind.passeAnterieur",
    pairedWith: "ind.passeSimple",
  },
  {
    key: "ind.futurSimple",
    mood: "indicatif",
    tier: "core",
    isCompound: false,
    labelKey: "conj.tense.ind.futurSimple",
    pairedWith: "ind.futurAnterieur",
  },
  {
    key: "ind.futurAnterieur",
    mood: "indicatif",
    tier: "standard",
    isCompound: true,
    labelKey: "conj.tense.ind.futurAnterieur",
    pairedWith: "ind.futurSimple",
  },
  {
    key: "cond.present",
    mood: "conditionnel",
    tier: "standard",
    isCompound: false,
    labelKey: "conj.tense.cond.present",
    pairedWith: "cond.passe",
  },
  {
    key: "cond.passe",
    mood: "conditionnel",
    tier: "standard",
    isCompound: true,
    labelKey: "conj.tense.cond.passe",
    pairedWith: "cond.present",
  },
  {
    key: "subj.present",
    mood: "subjonctif",
    tier: "standard",
    isCompound: false,
    labelKey: "conj.tense.subj.present",
    pairedWith: "subj.passe",
  },
  {
    key: "subj.passe",
    mood: "subjonctif",
    tier: "standard",
    isCompound: true,
    labelKey: "conj.tense.subj.passe",
    pairedWith: "subj.present",
  },
  {
    key: "subj.imparfait",
    mood: "subjonctif",
    tier: "literary",
    isCompound: false,
    labelKey: "conj.tense.subj.imparfait",
    pairedWith: "subj.plusQueParfait",
  },
  {
    key: "subj.plusQueParfait",
    mood: "subjonctif",
    tier: "literary",
    isCompound: true,
    labelKey: "conj.tense.subj.plusQueParfait",
    pairedWith: "subj.imparfait",
  },
  {
    key: "imp.present",
    mood: "imperatif",
    tier: "standard",
    isCompound: false,
    labelKey: "conj.tense.imp.present",
    pairedWith: "imp.passe",
  },
  {
    key: "imp.passe",
    mood: "imperatif",
    tier: "standard",
    isCompound: true,
    labelKey: "conj.tense.imp.passe",
    pairedWith: "imp.present",
  },
  {
    key: "inf.present",
    mood: "infinitif",
    tier: "standard",
    isCompound: false,
    labelKey: "conj.tense.inf.present",
    pairedWith: "inf.passe",
  },
  {
    key: "inf.passe",
    mood: "infinitif",
    tier: "standard",
    isCompound: true,
    labelKey: "conj.tense.inf.passe",
    pairedWith: "inf.present",
  },
  {
    key: "part.present",
    mood: "participe",
    tier: "core",
    isCompound: false,
    labelKey: "conj.tense.part.present",
    pairedWith: "part.passe",
  },
  {
    key: "part.passe",
    mood: "participe",
    tier: "standard",
    isCompound: false,
    labelKey: "conj.tense.part.passe",
    pairedWith: "part.present",
  },
];

export const TENSE_BY_KEY: Readonly<Record<TenseKey, TenseMeta>> = Object.fromEntries(
  TENSES.map((t) => [t.key, t])
) as Record<TenseKey, TenseMeta>;

export const PRACTICABLE_TENSE_KEYS: readonly TenseKey[] = TENSES.filter(
  (t) => t.key !== "inf.present"
).map((t) => t.key);

export const STANDARD_TENSE_KEYS: readonly TenseKey[] = TENSES.filter(
  (t) => t.tier !== "literary" && t.key !== "inf.present"
).map((t) => t.key);

export const MOODS: readonly MoodMeta[] = [
  {
    id: "indicatif",
    labelKey: "conj.mood.indicatif",
    tenses: [
      "ind.present",
      "ind.passeCompose",
      "ind.imparfait",
      "ind.plusQueParfait",
      "ind.passeSimple",
      "ind.passeAnterieur",
      "ind.futurSimple",
      "ind.futurAnterieur",
    ],
    pairs: [
      ["ind.present", "ind.passeCompose"],
      ["ind.imparfait", "ind.plusQueParfait"],
      ["ind.passeSimple", "ind.passeAnterieur"],
      ["ind.futurSimple", "ind.futurAnterieur"],
    ],
  },
  {
    id: "conditionnel",
    labelKey: "conj.mood.conditionnel",
    tenses: ["cond.present", "cond.passe"],
    pairs: [["cond.present", "cond.passe"]],
  },
  {
    id: "subjonctif",
    labelKey: "conj.mood.subjonctif",
    tenses: ["subj.present", "subj.passe", "subj.imparfait", "subj.plusQueParfait"],
    pairs: [
      ["subj.present", "subj.passe"],
      ["subj.imparfait", "subj.plusQueParfait"],
    ],
  },
  {
    id: "imperatif",
    labelKey: "conj.mood.imperatif",
    tenses: ["imp.present", "imp.passe"],
    pairs: [["imp.present", "imp.passe"]],
  },
  {
    id: "infinitif",
    labelKey: "conj.mood.infinitif",
    tenses: ["inf.present", "inf.passe"],
    pairs: [["inf.present", "inf.passe"]],
  },
  {
    id: "participe",
    labelKey: "conj.mood.participe",
    tenses: ["part.present", "part.passe"],
    pairs: [["part.present", "part.passe"]],
  },
];

export const CORE_TENSE_SET: ReadonlySet<TenseKey> = new Set(CORE_TENSE_KEYS);
export const LITERARY_TENSE_SET: ReadonlySet<TenseKey> = new Set(LITERARY_TENSE_KEYS);
