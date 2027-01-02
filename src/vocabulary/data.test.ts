import { describe, expect, it } from "vitest";
import { VERB_BY_INFINITIVE } from "../conjugation/lexicon";
import { VOCAB_TIER_IDS, VOCAB_TIER_META, VOCAB_TOTAL_COUNT, loadAllVocabTiers } from "./data";

const CJK_RE = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/;

describe("generated vocabulary dataset", () => {
  it("loads all 4 balanced tiers with valid fields and zero CJK in French text", async () => {
    const all = await loadAllVocabTiers();
    expect(all.length).toBe(VOCAB_TOTAL_COUNT);
    expect(all.length).toBeGreaterThanOrEqual(2000);

    const seenIds = new Set<string>();
    for (const tierId of VOCAB_TIER_IDS) {
      const meta = VOCAB_TIER_META.find((m) => m.id === tierId);
      expect(meta).toBeDefined();
      const slice = all.filter((w) => w.tier === tierId);
      expect(slice.length).toBe(meta!.total);
      expect(slice.filter((w) => w.pos === "noun").length).toBe(meta!.noun);
      expect(slice.filter((w) => w.pos === "adjective").length).toBe(meta!.adjective);
      expect(slice.filter((w) => w.pos === "verb").length).toBe(meta!.verb);
      expect(meta!.noun).toBeGreaterThanOrEqual(80);
      expect(meta!.adjective).toBeGreaterThanOrEqual(80);
      expect(meta!.verb).toBeGreaterThanOrEqual(80);
    }

    for (const entry of all) {
      expect(seenIds.has(entry.id)).toBe(false);
      seenIds.add(entry.id);

      expect(entry.lemma.length).toBeGreaterThanOrEqual(2);
      expect(entry.glossZh.trim().length).toBeGreaterThan(0);
      expect(CJK_RE.test(entry.glossZh)).toBe(true);
      expect(entry.defFr.trim().length).toBeGreaterThan(0);
      expect(CJK_RE.test(entry.defFr)).toBe(false);
      expect(entry.exampleFr.trim().length).toBeGreaterThan(0);
      expect(CJK_RE.test(entry.exampleFr)).toBe(false);
      expect(entry.exampleZh.trim().length).toBeGreaterThan(0);
      expect(entry.exampleFr).toContain(entry.exampleHighlight);

      if (entry.pos === "noun") {
        expect(["le", "la", "l'", "les"]).toContain(entry.article);
        expect(["m", "f", "mf"]).toContain(entry.gender);
        expect(entry.plural.length).toBeGreaterThan(0);
      } else if (entry.pos === "adjective") {
        expect(entry.forms.ms.length).toBeGreaterThan(0);
        expect(entry.forms.fs.length).toBeGreaterThan(0);
        expect(entry.forms.mp.length).toBeGreaterThan(0);
        expect(entry.forms.fp.length).toBeGreaterThan(0);
      } else if (entry.conjugationInfinitive) {
        expect(VERB_BY_INFINITIVE.has(entry.conjugationInfinitive)).toBe(true);
      }
    }
  });
});
