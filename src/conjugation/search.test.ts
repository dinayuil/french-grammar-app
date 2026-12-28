import { describe, expect, it } from "vitest";
import { reverseLookup, searchVerbs } from "./search";

describe("forward verb search", () => {
  it("finds exact, accent-folded, and reflexive queries", () => {
    const exact = searchVerbs("être", "zh-CN");
    expect(exact[0]?.entry.infinitive).toBe("être");

    const folded = searchVerbs("etre", "fr");
    expect(folded[0]?.entry.infinitive).toBe("être");

    const refl = searchVerbs("se lever", "zh-CN");
    expect(refl[0]?.entry.infinitive).toBe("lever");
    expect(refl[0]?.preferPronominal).toBe(true);

    const sAppeler = searchVerbs("s'appeler", "fr");
    expect(sAppeler[0]?.entry.infinitive).toBe("appeler");
    expect(sAppeler[0]?.preferPronominal).toBe(true);
  });

  it("matches Chinese glosses only in zh-CN locale", () => {
    const zhHits = searchVerbs("喝", "zh-CN");
    expect(zhHits.some((h) => h.entry.infinitive === "boire")).toBe(true);

    const frHits = searchVerbs("喝", "fr");
    expect(frHits).toHaveLength(0);
  });
});

describe("reverse conjugation lookup", () => {
  it("identifies irregular forms accurately", () => {
    const cases: Array<[string, string, string]> = [
      ["voulut", "vouloir", "ind.passeSimple"],
      ["fus", "être", "ind.passeSimple"],
      ["eûmes", "avoir", "ind.passeSimple"],
      ["sois", "être", "subj.present"],
      ["va", "aller", "ind.present"],
      ["irai", "aller", "ind.futurSimple"],
      ["prennent", "prendre", "ind.present"],
      ["sache", "savoir", "subj.present"],
      ["puisse", "pouvoir", "subj.present"],
    ];
    for (const [form, expectedInf, expectedTense] of cases) {
      const hits = reverseLookup(form, 30);
      expect(
        hits.some((h) => h.entry.infinitive === expectedInf && h.tenseKey === expectedTense),
        `Expected ${form} -> ${expectedInf} (${expectedTense}), got ${JSON.stringify(
          hits.slice(0, 5).map((h) => [h.entry.infinitive, h.tenseKey])
        )}`
      ).toBe(true);
    }
  });

  it("identifies regular and orthographic group 1/2 forms", () => {
    expect(reverseLookup("mangeons").some((h) => h.entry.infinitive === "manger")).toBe(true);
    expect(reverseLookup("plaçais").some((h) => h.entry.infinitive === "placer")).toBe(true);
    expect(reverseLookup("finissions").some((h) => h.entry.infinitive === "finir")).toBe(true);
    expect(reverseLookup("achèteront").some((h) => h.entry.infinitive === "acheter")).toBe(true);
    expect(reverseLookup("nettoient").some((h) => h.entry.infinitive === "nettoyer")).toBe(true);
  });

  it("identifies compound tense phrases", () => {
    const allee = reverseLookup("suis allée");
    expect(
      allee.some((h) => h.entry.infinitive === "aller" && h.tenseKey === "ind.passeCompose")
    ).toBe(true);

    const fini = reverseLookup("avons fini");
    expect(
      fini.some((h) => h.entry.infinitive === "finir" && h.tenseKey === "ind.passeCompose")
    ).toBe(true);

    const leve = reverseLookup("me suis levé");
    expect(
      leve.some(
        (h) =>
          h.entry.infinitive === "lever" &&
          h.tenseKey === "ind.passeCompose" &&
          h.pronominal
      )
    ).toBe(true);
  });

  it("returns zero false positives on nonsense strings", () => {
    expect(reverseLookup("zxqwertyui")).toHaveLength(0);
    expect(reverseLookup("florbule")).toHaveLength(0);
  });
});
