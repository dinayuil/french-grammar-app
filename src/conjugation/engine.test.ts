import { describe, expect, it } from "vitest";
import { conjugateVerb, needsElision } from "./engine";
import { ALL_VERBS, MODEL_BY_ID, MODEL_LIST, VERB_BY_INFINITIVE, getVerbEntry } from "./lexicon";
import type { TenseKey } from "./types";

function formsOf(inf: string, tense: TenseKey, opts?: { aux?: "avoir" | "etre"; pronominal?: boolean }): Array<string | null> {
  const entry = getVerbEntry(inf);
  if (!entry) throw new Error(`Verb missing from lexicon: ${inf}`);
  return conjugateVerb(entry, opts).tenses[tense].rows.map((r) => r.form?.form ?? null);
}

describe("conjugation lexicon integrity", () => {
  it("contains ~96 models and >6,500 classified verbs with zero errors", () => {
    expect(MODEL_LIST.length).toBeGreaterThanOrEqual(90);
    expect(ALL_VERBS.length).toBeGreaterThan(6500);
    expect(VERB_BY_INFINITIVE.has("être")).toBe(true);
    expect(VERB_BY_INFINITIVE.has("avoir")).toBe(true);
    expect(VERB_BY_INFINITIVE.has("souvenir")).toBe(true);
    expect(VERB_BY_INFINITIVE.has("maudire")).toBe(true);
    expect(VERB_BY_INFINITIVE.has("fiche")).toBe(false);
    expect(VERB_BY_INFINITIVE.has("en approcher")).toBe(false);

    for (const entry of ALL_VERBS) {
      expect(MODEL_BY_ID[entry.modelId], `Invalid modelId for ${entry.infinitive}`).toBeDefined();
      const table = conjugateVerb(entry);
      const present = table.tenses["ind.present"].rows;
      expect(present).toHaveLength(6);
      if (entry.modelId !== "ouïr") {
        expect(present.some((r) => r.form !== null), `${entry.infinitive} has no present`).toBe(true);
      }
      if (!["gésir", "paître"].includes(entry.modelId)) {
        const pp = table.tenses["part.passe"].rows;
        expect(pp[0]?.form?.form, `${entry.infinitive} missing pp`).toBeTruthy();
      }
    }
  });

  it("classifies -exer verbs as regular aimer (not peser)", () => {
    expect(getVerbEntry("annexer")?.modelId).toBe("aimer");
    expect(getVerbEntry("vexer")?.modelId).toBe("aimer");
    expect(getVerbEntry("déléguer")?.modelId).toBe("céder");
    expect(formsOf("déléguer", "ind.present")[0]).toBe("délègue");
    expect(formsOf("déléguer", "ind.present")[3]).toBe("déléguons");
    expect(formsOf("déléguer", "ind.futurSimple")[0]).toBe("déléguerai");
    expect(conjugateVerb(getVerbEntry("déléguer")!).tenses["ind.futurSimple"].rows[0]?.form?.alternatives).toContain("délèguerai");
  });

  it("handles group 2 misclassifications correctly", () => {
    expect(getVerbEntry("désassortir")?.group).toBe(2);
    expect(getVerbEntry("impartir")?.group).toBe(2);
    expect(formsOf("désassortir", "ind.present")[3]).toBe("désassortissons");
  });
});

describe("gold-standard conjugations across model families", () => {
  it("auxiliaries: être & avoir", () => {
    expect(formsOf("être", "ind.present")).toEqual(["suis", "es", "est", "sommes", "êtes", "sont"]);
    expect(formsOf("être", "ind.passeSimple")).toEqual(["fus", "fus", "fut", "fûmes", "fûtes", "furent"]);
    expect(formsOf("être", "ind.futurSimple")[0]).toBe("serai");
    expect(formsOf("être", "subj.present")).toEqual(["sois", "sois", "soit", "soyons", "soyez", "soient"]);
    expect(formsOf("être", "ind.passeCompose")[0]).toBe("ai été");
    expect(formsOf("avoir", "ind.present")).toEqual(["ai", "as", "a", "avons", "avez", "ont"]);
    expect(formsOf("avoir", "subj.present")).toEqual(["aie", "aies", "ait", "ayons", "ayez", "aient"]);
    expect(formsOf("avoir", "ind.passeSimple")).toEqual(["eus", "eus", "eut", "eûmes", "eûtes", "eurent"]);
    expect(formsOf("avoir", "part.present")).toEqual(["ayant"]);
  });

  it("1st group regular & orthographic models", () => {
    expect(formsOf("aimer", "ind.present")).toEqual(["aime", "aimes", "aime", "aimons", "aimez", "aiment"]);
    expect(formsOf("aimer", "imp.present")).toEqual(["aime", "aimons", "aimez"]);
    expect(formsOf("placer", "ind.present")[3]).toBe("plaçons");
    expect(formsOf("placer", "ind.imparfait")[0]).toBe("plaçais");
    expect(formsOf("manger", "ind.present")[3]).toBe("mangeons");
    expect(formsOf("manger", "ind.imparfait")[2]).toBe("mangeait");
    expect(formsOf("peser", "ind.present")[0]).toBe("pèse");
    expect(formsOf("peser", "ind.futurSimple")[0]).toBe("pèserai");
    expect(formsOf("céder", "ind.present")[0]).toBe("cède");
    expect(formsOf("céder", "ind.futurSimple")[0]).toBe("céderai");
    expect(formsOf("assiéger", "ind.present")[0]).toBe("assiège");
    expect(formsOf("assiéger", "ind.present")[3]).toBe("assiégeons");
    expect(formsOf("dépecer", "ind.present")[0]).toBe("dépèce");
    expect(formsOf("dépecer", "ind.present")[3]).toBe("dépeçons");
    expect(formsOf("appeler", "ind.present")[0]).toBe("appelle");
    expect(formsOf("appeler", "ind.futurSimple")[0]).toBe("appellerai");
    expect(formsOf("peler", "ind.present")[0]).toBe("pèle");
    expect(formsOf("peler", "ind.futurSimple")[0]).toBe("pèlerai");
    expect(formsOf("jeter", "ind.present")[0]).toBe("jette");
    expect(formsOf("jeter", "ind.futurSimple")[0]).toBe("jetterai");
    expect(formsOf("acheter", "ind.present")[0]).toBe("achète");
    expect(formsOf("acheter", "ind.futurSimple")[0]).toBe("achèterai");
    expect(formsOf("broyer", "ind.present")[0]).toBe("broie");
    expect(formsOf("broyer", "ind.futurSimple")[0]).toBe("broierai");
    expect(formsOf("payer", "ind.present")[0]).toBe("paie");
    expect(conjugateVerb(getVerbEntry("payer")!).tenses["ind.present"].rows[0]?.form?.alternatives).toEqual(["paye"]);
    expect(formsOf("envoyer", "ind.futurSimple")[0]).toBe("enverrai");
    expect(formsOf("crier", "ind.imparfait")[3]).toBe("criions");
    expect(formsOf("créer", "part.passe")).toEqual(["créé", "créée", "créés", "créées"]);
  });

  it("2nd group & aller", () => {
    expect(formsOf("finir", "ind.present")).toEqual(["finis", "finis", "finit", "finissons", "finissez", "finissent"]);
    expect(formsOf("finir", "part.present")).toEqual(["finissant"]);
    expect(formsOf("haïr", "ind.present")).toEqual(["hais", "hais", "hait", "haïssons", "haïssez", "haïssent"]);
    expect(formsOf("haïr", "ind.passeSimple")[3]).toBe("haïmes");
    expect(formsOf("aller", "ind.present")).toEqual(["vais", "vas", "va", "allons", "allez", "vont"]);
    expect(formsOf("aller", "ind.futurSimple")[0]).toBe("irai");
    expect(formsOf("aller", "subj.present")[0]).toBe("aille");
    expect(formsOf("aller", "ind.passeCompose")[0]).toBe("suis allé");
  });

  it("3rd group -ir & -oir models", () => {
    expect(formsOf("tenir", "ind.present")).toEqual(["tiens", "tiens", "tient", "tenons", "tenez", "tiennent"]);
    expect(formsOf("venir", "ind.passeCompose")[0]).toBe("suis venu");
    expect(formsOf("prévenir", "ind.passeSimple")[0]).toBe("prévins");
    expect(formsOf("acquérir", "ind.futurSimple")[0]).toBe("acquerrai");
    expect(formsOf("acquérir", "part.passe")[0]).toBe("acquis");
    expect(formsOf("sentir", "ind.present")[0]).toBe("sens");
    expect(formsOf("partir", "ind.passeCompose")[0]).toBe("suis parti");
    expect(formsOf("dormir", "ind.present")[2]).toBe("dort");
    expect(formsOf("servir", "ind.present")[0]).toBe("sers");
    expect(formsOf("vêtir", "ind.present")[2]).toBe("vêt");
    expect(formsOf("ouvrir", "part.passe")[0]).toBe("ouvert");
    expect(formsOf("cueillir", "ind.futurSimple")[0]).toBe("cueillerai");
    expect(formsOf("assaillir", "ind.present")[0]).toBe("assaille");
    expect(formsOf("bouillir", "ind.present")[2]).toBe("bout");
    expect(formsOf("courir", "ind.futurSimple")[0]).toBe("courrai");
    expect(formsOf("mourir", "ind.passeCompose")[0]).toBe("suis mort");
    expect(formsOf("fuir", "ind.present")[3]).toBe("fuyons");

    expect(formsOf("recevoir", "ind.present")[0]).toBe("reçois");
    expect(formsOf("devoir", "part.passe")).toEqual(["dû", "due", "dus", "dues"]);
    expect(formsOf("voir", "ind.futurSimple")[0]).toBe("verrai");
    expect(formsOf("prévoir", "ind.futurSimple")[0]).toBe("prévoirai");
    expect(formsOf("pourvoir", "ind.passeSimple")[0]).toBe("pourvus");
    expect(formsOf("savoir", "subj.present")[0]).toBe("sache");
    expect(formsOf("pouvoir", "imp.present")).toEqual([null, null, null]);
    expect(conjugateVerb(getVerbEntry("pouvoir")!).tenses["ind.present"].rows[0]?.form?.alternatives).toEqual(["puis"]);
    expect(formsOf("vouloir", "ind.futurSimple")[0]).toBe("voudrai");
    expect(formsOf("valoir", "subj.present")[0]).toBe("vaille");
    expect(formsOf("prévaloir", "subj.present")[0]).toBe("prévale");
    expect(formsOf("falloir", "ind.present")).toEqual([null, null, "faut", null, null, null]);
    expect(formsOf("pleuvoir", "ind.present")[2]).toBe("pleut");
    expect(formsOf("mouvoir", "part.passe")).toEqual(["mû", "mue", "mus", "mues"]);
    expect(formsOf("émouvoir", "part.passe")[0]).toBe("ému");
    expect(formsOf("asseoir", "ind.present")[0]).toBe("assieds");
    expect(conjugateVerb(getVerbEntry("asseoir")!).tenses["ind.present"].rows[0]?.form?.alternatives).toEqual(["assois"]);
  });

  it("3rd group -re models", () => {
    expect(formsOf("rendre", "ind.present")[2]).toBe("rend");
    expect(formsOf("rompre", "ind.present")[2]).toBe("rompt");
    expect(formsOf("prendre", "ind.present")[5]).toBe("prennent");
    expect(formsOf("comprendre", "part.passe")[0]).toBe("compris");
    expect(formsOf("battre", "ind.present")[2]).toBe("bat");
    expect(formsOf("mettre", "ind.present")[0]).toBe("mets");
    expect(formsOf("peindre", "ind.present")[3]).toBe("peignons");
    expect(formsOf("craindre", "part.passe")[0]).toBe("craint");
    expect(formsOf("joindre", "ind.present")[3]).toBe("joignons");
    expect(formsOf("conduire", "part.passe")[0]).toBe("conduit");
    expect(formsOf("nuire", "part.passe")).toEqual(["nui"]);
    expect(formsOf("dire", "ind.present")[4]).toBe("dites");
    expect(formsOf("interdire", "ind.present")[4]).toBe("interdisez");
    expect(formsOf("maudire", "ind.present")[3]).toBe("maudissons");
    expect(formsOf("faire", "ind.present")).toEqual(["fais", "fais", "fait", "faisons", "faites", "font"]);
    expect(formsOf("écrire", "ind.present")[3]).toBe("écrivons");
    expect(formsOf("lire", "ind.passeSimple")[0]).toBe("lus");
    expect(formsOf("boire", "ind.present")).toEqual(["bois", "bois", "boit", "buvons", "buvez", "boivent"]);
    expect(formsOf("croire", "part.passe")[0]).toBe("cru");
    expect(formsOf("connaître", "ind.present")[2]).toBe("connaît");
    expect(formsOf("naître", "ind.passeCompose")[0]).toBe("suis né");
    expect(formsOf("croître", "part.passe")).toEqual(["crû", "crue", "crus", "crues"]);
    expect(formsOf("accroître", "part.passe")[0]).toBe("accru");
    expect(formsOf("plaire", "ind.present")[2]).toBe("plaît");
    expect(formsOf("taire", "ind.present")[2]).toBe("tait");
    expect(formsOf("vivre", "part.passe")[0]).toBe("vécu");
    expect(formsOf("suivre", "ind.present")[0]).toBe("suis");
    expect(formsOf("rire", "ind.imparfait")[3]).toBe("riions");
    expect(formsOf("suffire", "part.passe")).toEqual(["suffi"]);
    expect(formsOf("confire", "part.passe")[0]).toBe("confit");
    expect(formsOf("circoncire", "part.passe")[0]).toBe("circoncis");
    expect(formsOf("conclure", "part.passe")[0]).toBe("conclu");
    expect(formsOf("inclure", "part.passe")[0]).toBe("inclus");
    expect(formsOf("coudre", "ind.present")[3]).toBe("cousons");
    expect(formsOf("moudre", "ind.present")[3]).toBe("moulons");
    expect(formsOf("résoudre", "part.passe")[0]).toBe("résolu");
    expect(formsOf("absoudre", "part.passe")).toEqual(["absous", "absoute", "absous", "absoutes"]);
    expect(formsOf("absoudre", "ind.passeSimple")).toEqual([null, null, null, null, null, null]);
    expect(formsOf("vaincre", "ind.present")[2]).toBe("vainc");
    expect(formsOf("vaincre", "ind.present")[3]).toBe("vainquons");
    expect(formsOf("traire", "ind.passeSimple")).toEqual([null, null, null, null, null, null]);
    expect(formsOf("clore", "part.passe")[0]).toBe("clos");
    expect(formsOf("frire", "ind.present")).toEqual(["fris", "fris", "frit", null, null, null]);
    expect(formsOf("paître", "ind.present")[2]).toBe("paît");
    expect(formsOf("bruire", "ind.present")[5]).toBe("bruissent");
  });

  it("handles elision, h aspiré, pronominal, and double-auxiliary toggles", () => {
    expect(needsElision("habiter", false)).toBe(true);
    expect(needsElision("haïr", true)).toBe(false);
    expect(needsElision("heurter", true)).toBe(false);
    expect(needsElision("hurler", true)).toBe(false);

    const habiter = conjugateVerb(getVerbEntry("habiter")!);
    expect(habiter.tenses["ind.present"].rows[0]?.pronounDisplay).toBe("j'");

    const hair = conjugateVerb(getVerbEntry("haïr")!);
    expect(hair.tenses["ind.present"].rows[0]?.pronounDisplay).toBe("je ");

    const seLever = conjugateVerb(getVerbEntry("lever")!, { pronominal: true });
    expect(seLever.tenses["ind.present"].rows[0]?.pronounDisplay).toBe("je me ");
    expect(seLever.tenses["ind.passeCompose"].rows[0]?.pronounDisplay).toBe("je me ");
    expect(seLever.tenses["ind.passeCompose"].rows[0]?.form?.form).toBe("suis levé");
    expect(seLever.tenses["imp.present"].rows[0]?.form?.form).toBe("lève-toi");

    const sAppeler = conjugateVerb(getVerbEntry("appeler")!, { pronominal: true });
    expect(sAppeler.tenses["ind.present"].rows[0]?.pronounDisplay).toBe("je m'");
    expect(sAppeler.tenses["subj.present"].rows[0]?.pronounDisplay).toBe("que je m'");

    const seSouvenir = conjugateVerb(getVerbEntry("souvenir")!);
    expect(seSouvenir.pronominal).toBe(true);
    expect(seSouvenir.activeAux).toBe("etre");

    const monterEtre = conjugateVerb(getVerbEntry("monter")!, { aux: "etre" });
    const monterAvoir = conjugateVerb(getVerbEntry("monter")!, { aux: "avoir" });
    expect(monterEtre.tenses["ind.passeCompose"].rows[0]?.form?.form).toBe("suis monté");
    expect(monterAvoir.tenses["ind.passeCompose"].rows[0]?.form?.form).toBe("ai monté");
  });
});
