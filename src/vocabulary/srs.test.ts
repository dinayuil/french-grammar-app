import { describe, expect, it } from "vitest";
import { addDays, buildSrsQueue, cardStage, previewNextIntervals, reviewCard } from "./srs";
import type { VocabEntry } from "./types";

const sampleWords: VocabEntry[] = [
  {
    id: "n:maison",
    lemma: "maison",
    pos: "noun",
    tier: "tier1",
    freqRank: 10,
    glossZh: "房子",
    defFr: "Bâtiment destiné à l'habitation.",
    exampleFr: "La maison est grande.",
    exampleZh: "这座房子很大。",
    exampleHighlight: "maison",
    gender: "f",
    article: "la",
    plural: "maisons",
  },
  {
    id: "a:grand",
    lemma: "grand",
    pos: "adjective",
    tier: "tier1",
    freqRank: 5,
    glossZh: "大的",
    defFr: "Qui a une taille importante.",
    exampleFr: "C'est un grand jardin.",
    exampleZh: "这是一个大花园。",
    exampleHighlight: "grand",
    forms: { ms: "grand", fs: "grande", mp: "grands", fp: "grandes" },
  },
  {
    id: "v:parler",
    lemma: "parler",
    pos: "verb",
    tier: "tier2",
    freqRank: 20,
    glossZh: "说话",
    defFr: "S'exprimer au moyen de la parole.",
    exampleFr: "Je parle français.",
    exampleZh: "我说法语。",
    exampleHighlight: "parle",
    conjugationInfinitive: "parler",
  },
];

describe("SRS scheduling", () => {
  it("computes local calendar date offsets without UTC skew", () => {
    expect(addDays("2027-01-31", 1)).toBe("2027-02-01");
    expect(addDays("2027-01-02", 14)).toBe("2027-01-16");
    expect(addDays("2027-03-01", -1)).toBe("2027-02-28");
  });

  it("progresses SM-2 intervals on good/easy and resets on again", () => {
    const r1 = reviewCard(undefined, "good", "2027-01-02");
    expect(r1.reps).toBe(1);
    expect(r1.intervalDays).toBe(1);
    expect(r1.dueDate).toBe("2027-01-03");
    expect(cardStage(r1)).toBe("review");

    const r2 = reviewCard(r1, "good", "2027-01-03");
    expect(r2.reps).toBe(2);
    expect(r2.intervalDays).toBe(6);
    expect(r2.dueDate).toBe("2027-01-09");

    const r3 = reviewCard(r2, "good", "2027-01-09");
    expect(r3.reps).toBe(3);
    expect(r3.intervalDays).toBeGreaterThanOrEqual(14);
    expect(cardStage(r3)).toBe("mastered");

    const lapse = reviewCard(r3, "again", "2027-01-25");
    expect(lapse.reps).toBe(0);
    expect(lapse.intervalDays).toBe(0);
    expect(lapse.lapses).toBe(1);
    expect(lapse.dueDate).toBe("2027-01-25");
    expect(lapse.ease).toBeLessThan(r3.ease);
    expect(cardStage(lapse)).toBe("learning");
  });

  it("clamps ease within [1.3, 2.8] and previews all four ratings", () => {
    const low = { reps: 1, intervalDays: 1, ease: 1.35, lapses: 2, dueDate: "2027-01-02", lastReviewed: "2027-01-01" };
    expect(reviewCard(low, "again", "2027-01-02").ease).toBe(1.3);

    const high = { reps: 3, intervalDays: 20, ease: 2.75, lapses: 0, dueDate: "2027-01-02", lastReviewed: "2026-12-13" };
    expect(reviewCard(high, "easy", "2027-01-02").ease).toBe(2.8);

    const preview = previewNextIntervals(undefined, "2027-01-02");
    expect(preview).toEqual({ again: 0, hard: 1, good: 1, easy: 4 });
  });

  it("orders due cards before unseen cards and respects dailyNewLimit", () => {
    const cards = {
      "v:parler": { reps: 1, intervalDays: 1, ease: 2.5, lapses: 0, dueDate: "2027-01-01", lastReviewed: "2026-12-31" },
    };
    const { due, fresh, queue } = buildSrsQueue(sampleWords, {
      tier: "all",
      pos: "all",
      dailyNewLimit: 1,
      todayNewCount: 0,
      cards,
      today: "2027-01-02",
    });
    expect(due.map((w) => w.id)).toEqual(["v:parler"]);
    expect(fresh.map((w) => w.id)).toEqual(["a:grand"]);
    expect(queue.map((w) => w.id)).toEqual(["v:parler", "a:grand"]);
  });
});
