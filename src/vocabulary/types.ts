export type VocabPos = "noun" | "adjective" | "verb";

export type VocabTier = "tier1" | "tier2" | "tier3" | "tier4";

export type NounGender = "m" | "f" | "mf";

export type NounArticle = "le" | "la" | "l'" | "les";

export interface AdjectiveForms {
  ms: string;
  fs: string;
  mp: string;
  fp: string;
}

interface VocabEntryBase {
  id: string;
  lemma: string;
  pos: VocabPos;
  tier: VocabTier;
  freqRank: number;
  glossZh: string;
  defFr: string;
  ipa?: string;
  exampleFr: string;
  exampleZh: string;
  exampleHighlight: string;
}

export interface NounEntry extends VocabEntryBase {
  pos: "noun";
  gender: NounGender;
  article: NounArticle;
  plural: string;
  hAspire?: boolean;
}

export interface AdjectiveEntry extends VocabEntryBase {
  pos: "adjective";
  forms: AdjectiveForms;
}

export interface VerbVocabEntry extends VocabEntryBase {
  pos: "verb";
  conjugationInfinitive?: string;
}

export type VocabEntry = NounEntry | AdjectiveEntry | VerbVocabEntry;

export interface VocabTierMeta {
  id: VocabTier;
  total: number;
  noun: number;
  adjective: number;
  verb: number;
  freqRange: readonly [number, number];
}

export function formatVocabHeadword(entry: VocabEntry): string {
  if (entry.pos === "noun") {
    return entry.article === "l'"
      ? `l'${entry.lemma}`
      : `${entry.article} ${entry.lemma}`;
  }
  return entry.lemma;
}

export function formatPosShort(entry: VocabEntry): string {
  if (entry.pos === "noun") {
    if (entry.gender === "f") return "n.f.";
    if (entry.gender === "mf") return "n.m./f.";
    return "n.m.";
  }
  if (entry.pos === "adjective") return "adj.";
  return "v.";
}

export function posBadgeClass(entry: VocabEntry): string {
  if (entry.pos === "noun") {
    if (entry.gender === "f") return "is-pos-nf";
    if (entry.gender === "mf") return "is-pos-nmf";
    return "is-pos-nm";
  }
  if (entry.pos === "adjective") return "is-pos-adj";
  return "is-pos-verb";
}
