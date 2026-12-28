import { describe, expect, it } from "vitest";
import { createBackup, parseBackup } from "../backup/progressBackup";
import { applyConjugationXp } from "../engine";
import { DEFAULT_PROGRESS } from "../storage";
import {
  generatePracticeSession,
  gradeConjugationAnswer,
  resolveActiveTenses,
} from "./practice";
import { DEFAULT_CONJUGATION_STATE } from "./storage";
import { CORE_TENSE_KEYS } from "./tenses";

function seededRng(seed = 42): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

describe("conjugation practice engine", () => {
  it("uses the exact 5 core tenses when scope is core", () => {
    expect(resolveActiveTenses("core")).toEqual([
      "ind.present",
      "ind.imparfait",
      "ind.passeCompose",
      "ind.futurSimple",
      "part.present",
    ]);

    const qs = generatePracticeSession(
      {
        target: { kind: "verb", infinitive: "parler" },
        tenseScope: "core",
        format: "mixed",
        count: 10,
      },
      DEFAULT_CONJUGATION_STATE,
      seededRng(7)
    );
    expect(qs).toHaveLength(10);
    for (const q of qs) {
      expect(CORE_TENSE_KEYS).toContain(q.tenseKey);
    }
    const coveredTenses = new Set(qs.map((q) => q.tenseKey));
    expect(coveredTenses.size).toBe(5);
  });

  it("generates choice questions with 4 unique options containing the answer", () => {
    const qs = generatePracticeSession(
      {
        target: { kind: "core" },
        tenseScope: "core",
        format: "choice",
        count: 10,
      },
      DEFAULT_CONJUGATION_STATE,
      seededRng(99)
    );
    expect(qs).toHaveLength(10);
    for (const q of qs) {
      expect(q.options).toHaveLength(4);
      expect(new Set(q.options).size).toBe(4);
      expect(q.options).toContain(q.answer);
    }
  });

  it("grades exact matches, alternatives, pronouns, and accent near-misses", () => {
    const payerQs = generatePracticeSession(
      {
        target: { kind: "verb", infinitive: "payer" },
        tenseScope: "custom",
        customTenses: ["ind.present"],
        format: "type",
        count: 20,
      },
      DEFAULT_CONJUGATION_STATE,
      seededRng(1)
    );
    const jePayer = payerQs.find((q) => q.personIndex === 0)!;
    expect(gradeConjugationAnswer(jePayer, "paie")).toEqual({
      correct: true,
      accentNearMiss: false,
    });
    expect(gradeConjugationAnswer(jePayer, "paye")).toEqual({
      correct: true,
      accentNearMiss: false,
    });
    expect(gradeConjugationAnswer(jePayer, "je paie")).toEqual({
      correct: true,
      accentNearMiss: false,
    });

    const cederQs = generatePracticeSession(
      {
        target: { kind: "verb", infinitive: "céder" },
        tenseScope: "custom",
        customTenses: ["ind.present"],
        format: "type",
        count: 20,
      },
      DEFAULT_CONJUGATION_STATE,
      seededRng(2)
    );
    const jeCeder = cederQs.find((q) => q.personIndex === 0)!;
    expect(gradeConjugationAnswer(jeCeder, "cede")).toEqual({
      correct: false,
      accentNearMiss: true,
    });
    expect(gradeConjugationAnswer(jeCeder, "cède")).toEqual({
      correct: true,
      accentNearMiss: false,
    });
  });

  it("enforces gender agreement on 3rd person être compound tenses", () => {
    const qs = generatePracticeSession(
      {
        target: { kind: "verb", infinitive: "aller" },
        tenseScope: "custom",
        customTenses: ["ind.passeCompose"],
        format: "type",
        count: 20,
      },
      DEFAULT_CONJUGATION_STATE,
      seededRng(11)
    );
    const fem = qs.find((q) => q.genderHint === "f" && q.personIndex === 2);
    expect(fem).toBeDefined();
    expect(fem!.answer).toBe("est allée");
    expect(gradeConjugationAnswer(fem!, "est allé")).toEqual({
      correct: false,
      accentNearMiss: false,
    });
    expect(gradeConjugationAnswer(fem!, "est allee")).toEqual({
      correct: false,
      accentNearMiss: true,
    });
    expect(gradeConjugationAnswer(fem!, "est allée").correct).toBe(true);
  });

  it("includes explicit person label in imperative prompts and strips it on grading", () => {
    const qs = generatePracticeSession(
      {
        target: { kind: "verb", infinitive: "parler" },
        tenseScope: "custom",
        customTenses: ["imp.present"],
        format: "type",
        count: 5,
      },
      DEFAULT_CONJUGATION_STATE,
      seededRng(5)
    );
    expect(qs.length).toBeGreaterThan(0);
    for (const q of qs) {
      expect(["(tu) ", "(nous) ", "(vous) "]).toContain(q.promptPronoun);
      expect(gradeConjugationAnswer(q, `${q.promptPronoun}${q.answer}`).correct).toBe(true);
      expect(gradeConjugationAnswer(q, q.answer).correct).toBe(true);
    }
  });

  it("awards deduplicated daily XP compatible with v1 progress backups", () => {
    const date = "2026-12-28";
    let p = applyConjugationXp(DEFAULT_PROGRESS, date, "aller:n:ind.present:0");
    expect(p.xp).toBe(2);
    expect(p.days[date]?.earnedQids).toEqual(["conj:aller:n:ind.present:0"]);
    // Repeat same slot on same day -> no extra XP
    p = applyConjugationXp(p, date, "aller:n:ind.present:0");
    expect(p.xp).toBe(2);

    const backup = createBackup(p);
    const restored = parseBackup(JSON.stringify(backup));
    expect(restored.progress.xp).toBe(2);
    expect(restored.progress.days[date]?.earnedQids).toEqual(["conj:aller:n:ind.present:0"]);
    expect(restored.progress.mistakes).toEqual({});
  });
});
