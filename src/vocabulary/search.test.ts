import { describe, expect, it } from "vitest";
import { searchVocab } from "./search";
import type { VocabEntry } from "./types";

const words: VocabEntry[] = [
  {
    id: "n:école",
    lemma: "école",
    pos: "noun",
    tier: "tier1",
    freqRank: 1,
    glossZh: "学校",
    defFr: "Établissement où l'on enseigne.",
    exampleFr: "L'école est fermée.",
    exampleZh: "学校关门了。",
    exampleHighlight: "école",
    gender: "f",
    article: "l'",
    plural: "écoles",
  },
  {
    id: "a:heureux",
    lemma: "heureux",
    pos: "adjective",
    tier: "tier1",
    freqRank: 2,
    glossZh: "快乐的，幸福的",
    defFr: "Qui éprouve de la joie.",
    exampleFr: "Elle est heureuse.",
    exampleZh: "她很开心。",
    exampleHighlight: "heureuse",
    forms: { ms: "heureux", fs: "heureuse", mp: "heureux", fp: "heureuses" },
  },
];

describe("searchVocab", () => {
  it("matches French accent-insensitively and inflected forms", () => {
    expect(searchVocab(words, "ecole", "zh-CN").map((w) => w.id)).toEqual(["n:école"]);
    expect(searchVocab(words, "heureuse", "fr").map((w) => w.id)).toEqual(["a:heureux"]);
  });

  it("matches Chinese gloss only in zh-CN locale", () => {
    expect(searchVocab(words, "学校", "zh-CN").map((w) => w.id)).toEqual(["n:école"]);
    expect(searchVocab(words, "学校", "fr")).toEqual([]);
  });

  it("matches French definition in fr locale and honors pos filter", () => {
    expect(searchVocab(words, "joie", "fr").map((w) => w.id)).toEqual(["a:heureux"]);
    expect(searchVocab(words, "e", "zh-CN", "adjective").map((w) => w.id)).toEqual(["a:heureux"]);
  });
});
