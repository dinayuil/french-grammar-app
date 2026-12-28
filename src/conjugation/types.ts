export type MoodId =
  | "indicatif"
  | "conditionnel"
  | "subjonctif"
  | "imperatif"
  | "infinitif"
  | "participe";

export type TenseKey =
  | "ind.present"
  | "ind.imparfait"
  | "ind.passeCompose"
  | "ind.futurSimple"
  | "ind.plusQueParfait"
  | "ind.futurAnterieur"
  | "ind.passeSimple"
  | "ind.passeAnterieur"
  | "cond.present"
  | "cond.passe"
  | "subj.present"
  | "subj.passe"
  | "subj.imparfait"
  | "subj.plusQueParfait"
  | "imp.present"
  | "imp.passe"
  | "inf.present"
  | "inf.passe"
  | "part.present"
  | "part.passe";

export type SimpleTenseKey =
  | "ind.present"
  | "ind.imparfait"
  | "ind.passeSimple"
  | "ind.futurSimple"
  | "cond.present"
  | "subj.present"
  | "subj.imparfait"
  | "imp.present"
  | "inf.present"
  | "part.present"
  | "part.passe";

export type TenseTier = "core" | "standard" | "literary";

export type VerbGroup = "aux" | 1 | 2 | 3;

export type ModelFamily =
  | "aux"
  | "er-regular"
  | "er-ortho"
  | "ir-regular"
  | "ir-irregular"
  | "oir"
  | "re";

export type Auxiliary = "avoir" | "etre" | "both";

export type VerbTier = "core" | "common" | "standard";

/** A single conjugated form split for visual stem/shift/ending highlighting. */
export interface ConjugatedForm {
  radical: string;
  stemShift: string;
  ending: string;
  form: string;
  alternatives?: string[];
}

export interface ParticipleForms {
  ms: ConjugatedForm;
  fs: string;
  mp: string;
  fp: string;
  invariable?: boolean;
}

export type PersonSlot = ConjugatedForm | null;

export type SixPersonSlots = [
  PersonSlot,
  PersonSlot,
  PersonSlot,
  PersonSlot,
  PersonSlot,
  PersonSlot,
];

export interface ModelSimpleForms {
  "ind.present": SixPersonSlots;
  "ind.imparfait": SixPersonSlots;
  "ind.passeSimple": SixPersonSlots;
  "ind.futurSimple": SixPersonSlots;
  "cond.present": SixPersonSlots;
  "subj.present": SixPersonSlots;
  "subj.imparfait": SixPersonSlots;
  /** [tu, nous, vous] */
  "imp.present": [PersonSlot, PersonSlot, PersonSlot];
  "part.present": PersonSlot;
  "part.passe": ParticipleForms | null;
}

export interface ModelDef {
  id: string;
  infinitive: string;
  group: VerbGroup;
  family: ModelFamily;
  defaultAux: Auxiliary;
  /** How many trailing chars of the infinitive belong to the model suffix. */
  suffix: string;
  summaryZh: string;
  summaryFr: string;
  noteZh: string;
  noteFr: string;
  exampleFr: string;
  exampleZh: string;
  defective?: boolean;
  impersonal?: boolean;
  build: (prefix: string) => ModelSimpleForms;
}

export interface ModelVerb {
  id: string;
  number: number;
  infinitive: string;
  group: VerbGroup;
  family: ModelFamily;
  defaultAux: Auxiliary;
  suffix: string;
  summaryZh: string;
  summaryFr: string;
  noteZh: string;
  noteFr: string;
  exampleFr: string;
  exampleZh: string;
  defective?: boolean;
  impersonal?: boolean;
  build: (prefix: string) => ModelSimpleForms;
}

export interface VerbEntry {
  /** Base infinitive without reflexive pronoun, e.g. "lever" or "souvenir". */
  infinitive: string;
  /** Display form, e.g. "se souvenir" for always-pronominal verbs. */
  displayInfinitive: string;
  group: VerbGroup;
  modelId: string;
  aux: Auxiliary;
  hAspire?: boolean;
  alwaysPronominal?: boolean;
  supportsPronominal: boolean;
  impersonal?: boolean;
  tier: VerbTier;
  glossZh?: string;
}

export interface TenseMeta {
  key: TenseKey;
  mood: MoodId;
  tier: TenseTier;
  isCompound: boolean;
  labelKey:
    | "conj.tense.ind.present"
    | "conj.tense.ind.imparfait"
    | "conj.tense.ind.passeCompose"
    | "conj.tense.ind.futurSimple"
    | "conj.tense.ind.plusQueParfait"
    | "conj.tense.ind.futurAnterieur"
    | "conj.tense.ind.passeSimple"
    | "conj.tense.ind.passeAnterieur"
    | "conj.tense.cond.present"
    | "conj.tense.cond.passe"
    | "conj.tense.subj.present"
    | "conj.tense.subj.passe"
    | "conj.tense.subj.imparfait"
    | "conj.tense.subj.plusQueParfait"
    | "conj.tense.imp.present"
    | "conj.tense.imp.passe"
    | "conj.tense.inf.present"
    | "conj.tense.inf.passe"
    | "conj.tense.part.present"
    | "conj.tense.part.passe";
  pairedWith?: TenseKey;
}

export interface MoodMeta {
  id: MoodId;
  labelKey:
    | "conj.mood.indicatif"
    | "conj.mood.conditionnel"
    | "conj.mood.subjonctif"
    | "conj.mood.imperatif"
    | "conj.mood.infinitif"
    | "conj.mood.participe";
  tenses: TenseKey[];
  /** Paired rows for Bescherelle-style two-column layout: [simple, compound?]. */
  pairs: ReadonlyArray<readonly [TenseKey] | readonly [TenseKey, TenseKey]>;
}

export interface ConjugatedRow {
  /** 0..5 for finite 6-person tenses; 0..2 for impératif (tu, nous, vous); 0 for non-finite. */
  personIndex: number;
  pronounDisplay: string;
  /** Non-null when form exists. */
  form: ConjugatedForm | null;
  /** Optional display split for compound tenses. */
  compoundAux?: string;
  participleText?: string;
  /** Optional agreement hint like "(e)", "(s)", "(e)s" for être/pronominal compound tenses. */
  agreementNote?: string;
  /** Extra label for participles/infinitives (e.g. "m.s.", "f.s."). */
  slotTag?: string;
}

export interface ConjugatedTenseBlock {
  key: TenseKey;
  mood: MoodId;
  tier: TenseTier;
  isCompound: boolean;
  rows: ConjugatedRow[];
  /** Present when tense is `part.passe` for showing the 4 agreement forms. */
  participleForms?: ParticipleForms | null;
}

export interface ConjugatedTable {
  entry: VerbEntry;
  model: ModelVerb;
  activeAux: "avoir" | "etre";
  pronominal: boolean;
  tenses: Record<TenseKey, ConjugatedTenseBlock>;
}
