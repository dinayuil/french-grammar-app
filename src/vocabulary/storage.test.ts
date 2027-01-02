import { beforeEach, describe, expect, it } from "vitest";
import {
  VOCAB_STORAGE_KEY,
  clearVocabMistakes,
  createDefaultVocabState,
  loadVocabState,
  recordSrsReview,
  recordVocabQuizResult,
  saveVocabState,
  summarizeVocabProgress,
  toggleVocabBookmark,
  updateVocabPrefs,
} from "./storage";

describe("vocab storage", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("returns safe defaults on missing or corrupt storage", () => {
    expect(loadVocabState("2027-01-02")).toEqual(createDefaultVocabState("2027-01-02"));
    localStorage.setItem(VOCAB_STORAGE_KEY, "{broken json");
    expect(loadVocabState("2027-01-02")).toEqual(createDefaultVocabState("2027-01-02"));
  });

  it("records SRS reviews, bookmarks, mistakes, prefs, and persists", () => {
    let state = createDefaultVocabState("2027-01-02");
    state = recordSrsReview(state, "n:maison", "good", "2027-01-02");
    state = recordSrsReview(state, "a:grand", "again", "2027-01-02");
    state = toggleVocabBookmark(state, "n:maison");
    state = updateVocabPrefs(state, { dailyNewLimit: 20, autoSpeak: false });
    saveVocabState(state);

    const loaded = loadVocabState("2027-01-02");
    expect(loaded.bookmarks).toEqual(["n:maison"]);
    expect(loaded.prefs.dailyNewLimit).toBe(20);
    expect(loaded.prefs.autoSpeak).toBe(false);
    expect(loaded.dailyLog.newIds).toEqual(["n:maison", "a:grand"]);
    expect(loaded.mistakes["a:grand"]?.count).toBe(1);

    const summary = summarizeVocabProgress(loaded, "2027-01-02");
    expect(summary.todayNewCount).toBe(2);
    expect(summary.dueCount).toBe(1); // a:grand rated again is due today
    expect(summary.mistakeCount).toBe(1);

    const cleared = recordVocabQuizResult(loaded, "a:grand", true, "2027-01-02");
    expect(cleared.mistakes["a:grand"]).toBeUndefined();
    expect(clearVocabMistakes(recordVocabQuizResult(cleared, "n:maison", false, "2027-01-02")).mistakes).toEqual({});

    const afterSrsGood = recordSrsReview(loaded, "a:grand", "good", "2027-01-02");
    expect(afterSrsGood.mistakes["a:grand"]).toBeUndefined();
  });

  it("resets daily log counters when loaded on a new date", () => {
    const state = recordSrsReview(createDefaultVocabState("2027-01-02"), "n:maison", "good", "2027-01-02");
    saveVocabState(state);

    const nextDay = loadVocabState("2027-01-03");
    expect(nextDay.dailyLog.date).toBe("2027-01-03");
    expect(nextDay.dailyLog.newIds).toEqual([]);
    expect(nextDay.cards["n:maison"]?.dueDate).toBe("2027-01-03");
  });

  it("persists custom dailyNewLimit values and clamps out-of-range or invalid values", () => {
    const custom = updateVocabPrefs(createDefaultVocabState("2027-01-02"), { dailyNewLimit: 25 });
    expect(custom.prefs.dailyNewLimit).toBe(25);
    saveVocabState(custom);
    expect(loadVocabState("2027-01-02").prefs.dailyNewLimit).toBe(25);

    const tooLow = updateVocabPrefs(custom, { dailyNewLimit: 0 });
    expect(tooLow.prefs.dailyNewLimit).toBe(1);
    const tooHigh = updateVocabPrefs(custom, { dailyNewLimit: 999 });
    expect(tooHigh.prefs.dailyNewLimit).toBe(200);

    localStorage.setItem(
      VOCAB_STORAGE_KEY,
      JSON.stringify({ prefs: { dailyNewLimit: "invalid" } })
    );
    expect(loadVocabState("2027-01-02").prefs.dailyNewLimit).toBe(15);
  });
});
