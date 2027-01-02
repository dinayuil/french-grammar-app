import type { VocabEntry, VocabTier } from "../types";

export type RawNounTuple = readonly [
  "n",
  string,
  number,
  string,
  string,
  string,
  string,
  string,
  string,
  "m" | "f" | "mf",
  "le" | "la" | "l'" | "les",
  string,
  0 | 1,
];

export type RawAdjTuple = readonly [
  "a",
  string,
  number,
  string,
  string,
  string,
  string,
  string,
  string,
  string,
  string,
  string,
  string,
];

export type RawVerbTuple = readonly [
  "v",
  string,
  number,
  string,
  string,
  string,
  string,
  string,
  string,
  string,
];

export type RawVocabTuple = RawNounTuple | RawAdjTuple | RawVerbTuple;

export function decodeVocabTuple(row: RawVocabTuple, tier: VocabTier): VocabEntry {
  const [kind, lemma, freqRank, glossZh, defFr, ipa, exampleFr, exampleZh, exampleHighlight] = row;
  if (kind === "n") {
    const [, , , , , , , , , gender, article, plural, hAspireFlag] = row;
    return {
      id: `n:${lemma}`,
      lemma,
      pos: "noun",
      tier,
      freqRank,
      glossZh,
      defFr,
      ...(ipa ? { ipa } : {}),
      exampleFr,
      exampleZh,
      exampleHighlight,
      gender,
      article,
      plural,
      ...(hAspireFlag === 1 ? { hAspire: true } : {}),
    };
  }
  if (kind === "a") {
    const [, , , , , , , , , ms, fs, mp, fp] = row;
    return {
      id: `a:${lemma}`,
      lemma,
      pos: "adjective",
      tier,
      freqRank,
      glossZh,
      defFr,
      ...(ipa ? { ipa } : {}),
      exampleFr,
      exampleZh,
      exampleHighlight,
      forms: { ms, fs, mp, fp },
    };
  }
  const conjInf = row[9];
  return {
    id: `v:${lemma}`,
    lemma,
    pos: "verb",
    tier,
    freqRank,
    glossZh,
    defFr,
    ...(ipa ? { ipa } : {}),
    exampleFr,
    exampleZh,
    exampleHighlight,
    ...(conjInf ? { conjugationInfinitive: conjInf } : {}),
  };
}
