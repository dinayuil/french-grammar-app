import { describe, expect, it } from "vitest";
import { generateVocabQuiz, gradeVocabAnswer } from "./quiz";
import type { VocabEntry } from "./types";

const pool: VocabEntry[] = [
  {
    id: "n:maison",
    lemma: "maison",
    pos: "noun",
    tier: "tier1",
    freqRank: 1,
    glossZh: "房子",
    defFr: "Bâtiment destiné à l'habitation.",
    exampleFr: "La maison est belle.",
    exampleZh: "这座房子很漂亮。",
    exampleHighlight: "maison",
    gender: "f",
    article: "la",
    plural: "maisons",
  },
  {
    id: "n:école",
    lemma: "école",
    pos: "noun",
    tier: "tier1",
    freqRank: 2,
    glossZh: "学校",
    defFr: "Établissement d'enseignement.",
    exampleFr: "L'école ouvre à huit heures.",
    exampleZh: "学校八点开门。",
    exampleHighlight: "école",
    gender: "f",
    article: "l'",
    plural: "écoles",
  },
  {
    id: "n:livre",
    lemma: "livre",
    pos: "noun",
    tier: "tier1",
    freqRank: 3,
    glossZh: "书",
    defFr: "Ensemble de pages imprimées.",
    exampleFr: "Je lis un livre.",
    exampleZh: "我在读一本书。",
    exampleHighlight: "livre",
    gender: "m",
    article: "le",
    plural: "livres",
  },
  {
    id: "n:table",
    lemma: "table",
    pos: "noun",
    tier: "tier1",
    freqRank: 4,
    glossZh: "桌子",
    defFr: "Meuble formé d'un plateau horizontal.",
    exampleFr: "Le vase est sur la table.",
    exampleZh: "花瓶在桌子上。",
    exampleHighlight: "table",
    gender: "f",
    article: "la",
    plural: "tables",
  },
];

describe("vocab quiz", () => {
  it("generates meaning, cloze, and spelling questions with deterministic rng", () => {
    const questions = generateVocabQuiz(
      pool,
      pool,
      { target: { kind: "filtered", tier: "tier1", pos: "noun" }, format: "mixed", count: 4 },
      "zh-CN",
      () => 0.25
    );
    expect(questions).toHaveLength(4);
    expect(questions.map((q) => q.kind)).toEqual(["meaning", "cloze", "spelling", "meaning"]);
    for (const q of questions) {
      if (q.kind === "meaning" || q.kind === "cloze") {
        expect(q.options).toHaveLength(4);
        expect(gradeVocabAnswer(q, q.answerIndex!).correct).toBe(true);
      }
      if (q.kind === "cloze") {
        expect(q.clozeSentence).toContain("____");
      }
    }
  });

  it("accepts noun spelling with or without article and flags accent-only mismatches", () => {
    const [q] = generateVocabQuiz(
      [pool[1]!],
      pool,
      { target: { kind: "filtered", tier: "tier1", pos: "noun" }, format: "spelling", count: 1 },
      "zh-CN",
      () => 0
    );
    expect(gradeVocabAnswer(q!, "école").correct).toBe(true);
    expect(gradeVocabAnswer(q!, "l'école").correct).toBe(true);

    const accentMiss = gradeVocabAnswer(q!, "ecole");
    expect(accentMiss.correct).toBe(false);
    expect(accentMiss.accentWarning).toBe(true);
  });

  it("uses French definitions as options in fr locale", () => {
    const [q] = generateVocabQuiz(
      pool,
      pool,
      { target: { kind: "filtered", tier: "tier1", pos: "noun" }, format: "meaning", count: 1 },
      "fr",
      () => 0
    );
    expect(q!.options!.join(" ")).not.toMatch(/[\u4e00-\u9fff]/);
  });
});
