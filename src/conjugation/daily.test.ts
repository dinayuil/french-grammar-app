import { beforeEach, describe, expect, it } from "vitest";
import {
  DAILY_ALL_VERBS,
  DAILY_CURATED_VERBS,
  DAILY_MODEL_VERBS,
  getDailyVerbTeaser,
  pickDeterministicDailyVerb,
  pickRerolledDailyVerb,
} from "./daily";
import { MODEL_BY_ID, getVerbEntry } from "./lexicon";
import {
  CONJUGATION_STORAGE_KEY,
  DEFAULT_CONJUGATION_STATE,
  loadConjugationState,
  markDailyPracticed,
  markDailyStudied,
  rerollDailyVerb,
  resolveDailyVerb,
  saveConjugationState,
  setDailyPool,
} from "./storage";

function seededRng(seed = 123): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

beforeEach(() => {
  localStorage.clear();
});

describe("daily random verb engine", () => {
  it("model, curated, and all pools exclude defective and impersonal verbs", () => {
    expect(DAILY_MODEL_VERBS.length).toBeGreaterThanOrEqual(80);
    expect(DAILY_CURATED_VERBS.length).toBeGreaterThan(200);
    expect(DAILY_ALL_VERBS.length).toBeGreaterThan(6500);

    for (const entry of DAILY_MODEL_VERBS) {
      expect(entry.impersonal).not.toBe(true);
      expect(MODEL_BY_ID[entry.modelId]?.defective).not.toBe(true);
      expect(entry.glossZh, `missing glossZh on ${entry.infinitive}`).toBeTruthy();
    }
    for (const entry of DAILY_CURATED_VERBS) {
      expect(entry.impersonal).not.toBe(true);
      expect(MODEL_BY_ID[entry.modelId]?.defective).not.toBe(true);
      expect(entry.glossZh, `missing glossZh on ${entry.infinitive}`).toBeTruthy();
    }
    for (const entry of DAILY_ALL_VERBS) {
      expect(entry.impersonal).not.toBe(true);
      expect(MODEL_BY_ID[entry.modelId]?.defective).not.toBe(true);
    }
  });

  it("picks deterministically for the same date and varies across dates", () => {
    const a1 = pickDeterministicDailyVerb("2026-12-29", "curated");
    const a2 = pickDeterministicDailyVerb("2026-12-29", "curated");
    expect(a1.infinitive).toBe(a2.infinitive);

    const picks = new Set(
      Array.from({ length: 10 }, (_, i) =>
        pickDeterministicDailyVerb(`2026-12-${String(10 + i).padStart(2, "0")}`, "curated")
          .infinitive
      )
    );
    expect(picks.size).toBeGreaterThan(5);
  });

  it("avoids recent history and excluded verbs on reroll", () => {
    const first = pickDeterministicDailyVerb("2026-12-29", "curated");
    const avoided = pickDeterministicDailyVerb("2026-12-29", "curated", [first.infinitive]);
    expect(avoided.infinitive).not.toBe(first.infinitive);

    const rerolled = pickRerolledDailyVerb("curated", [first.infinitive, avoided.infinitive], seededRng(7));
    expect(rerolled.infinitive).not.toBe(first.infinitive);
    expect(rerolled.infinitive).not.toBe(avoided.infinitive);
  });

  it("formats compact present teaser snippets and past participle cleanly", () => {
    const prendre = getDailyVerbTeaser(getVerbEntry("prendre")!);
    expect(prendre.presentSnippets).toEqual(["je prends", "nous prenons", "ils prennent"]);
    expect(prendre.participle).toBe("pris");

    const aimer = getDailyVerbTeaser(getVerbEntry("aimer")!);
    expect(aimer.presentSnippets).toEqual(["j'aime", "nous aimons", "ils aiment"]);
    expect(aimer.participle).toBe("aimé");

    const souvenir = getDailyVerbTeaser(getVerbEntry("souvenir")!);
    expect(souvenir.presentSnippets).toEqual([
      "je me souviens",
      "nous nous souvenons",
      "ils se souviennent",
    ]);
    expect(souvenir.participle).toBe("souvenu");
  });
});

describe("daily verb storage lifecycle", () => {
  it("loads legacy stored state without daily fields cleanly", () => {
    localStorage.setItem(
      CONJUGATION_STORAGE_KEY,
      JSON.stringify({
        bookmarks: ["aller"],
        recent: [],
        prefs: { tableScope: "all" },
        mastery: {},
        mistakes: {},
      })
    );
    const loaded = loadConjugationState();
    expect(loaded.prefs.dailyPool).toBe("models");
    expect(loaded.daily).toBeUndefined();
    expect(loaded.dailyHistory).toEqual([]);
  });

  it("resolves, rolls over history, rerolls, switches pool, and tracks studied/practiced", () => {
    const day1 = resolveDailyVerb(DEFAULT_CONJUGATION_STATE, "2026-12-28");
    expect(day1.changed).toBe(true);
    expect(day1.record.date).toBe("2026-12-28");
    expect(day1.record.studied).toBe(false);
    expect(day1.record.practiced).toBe(false);

    const sameDay = resolveDailyVerb(day1.state, "2026-12-28");
    expect(sameDay.changed).toBe(false);
    expect(sameDay.entry.infinitive).toBe(day1.entry.infinitive);

    const studied = markDailyStudied(day1.state, "2026-12-28", day1.entry.infinitive);
    expect(studied.daily?.studied).toBe(true);
    const practiced = markDailyPracticed(studied, "2026-12-28", day1.entry.infinitive);
    expect(practiced.daily?.practiced).toBe(true);

    const rerolled = rerollDailyVerb(practiced, "2026-12-28", seededRng(19));
    expect(rerolled.daily?.infinitive).not.toBe(day1.entry.infinitive);
    expect(rerolled.daily?.studied).toBe(false);
    expect(rerolled.daily?.practiced).toBe(false);
    expect(rerolled.daily?.rerolledFrom).toContain(day1.entry.infinitive);

    saveConjugationState(rerolled);
    const reloaded = loadConjugationState();
    expect(reloaded.daily?.infinitive).toBe(rerolled.daily?.infinitive);

    const switched = setDailyPool(reloaded, "2026-12-28", "all", seededRng(29));
    expect(switched.prefs.dailyPool).toBe("all");
    expect(switched.daily?.infinitive).not.toBe(rerolled.daily?.infinitive);

    const day2 = resolveDailyVerb(switched, "2026-12-29");
    expect(day2.changed).toBe(true);
    expect(day2.state.dailyHistory).toContain(switched.daily!.infinitive);
  });
});
