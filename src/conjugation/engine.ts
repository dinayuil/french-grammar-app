import { getModel } from "./data/models";
import { TENSE_BY_KEY } from "./tenses";
import type {
  ConjugatedForm,
  ConjugatedRow,
  ConjugatedTable,
  ConjugatedTenseBlock,
  ModelSimpleForms,
  ParticipleForms,
  PersonSlot,
  SixPersonSlots,
  TenseKey,
  VerbEntry,
} from "./types";

const BASE_PRONOUNS = ["je", "tu", "il/elle/on", "nous", "vous", "ils/elles"] as const;
const REFLEXIVE_CLITICS = ["me", "te", "se", "nous", "vous", "se"] as const;
const IMP_TONIC = ["toi", "nous", "vous"] as const;

const VOWEL_START_RE = /^[aeiouyàâäéèêëîïôöùûüœæ]/i;

/** Returns true when a French word triggers elision of je/me/te/se/que. */
export function needsElision(word: string, hAspire = false): boolean {
  const trimmed = word.trim();
  if (!trimmed) return false;
  if (VOWEL_START_RE.test(trimmed)) return true;
  if (/^h/i.test(trimmed)) return !hAspire;
  return false;
}

/** Build the pronoun prefix for a finite 6-person row. */
export function formatPronoun(
  personIndex: number,
  verbStart: string,
  options: { subjunctive?: boolean; pronominal?: boolean; hAspire?: boolean } = {}
): string {
  const { subjunctive = false, pronominal = false, hAspire = false } = options;
  const elide = needsElision(verbStart, hAspire);
  const subj = subjunctive;

  if (pronominal) {
    const clitic = REFLEXIVE_CLITICS[personIndex] ?? "";
    const reflexive =
      (personIndex === 0 || personIndex === 1 || personIndex === 2 || personIndex === 5) && elide
        ? `${clitic[0]}'`
        : `${clitic} `;
    if (!subj) {
      const subject = BASE_PRONOUNS[personIndex] ?? "";
      return `${subject} ${reflexive}`;
    }
    if (personIndex === 2) return `qu'il/elle/on ${reflexive}`;
    if (personIndex === 5) return `qu'ils/elles ${reflexive}`;
    return `que ${BASE_PRONOUNS[personIndex]} ${reflexive}`;
  }

  if (!subj) {
    if (personIndex === 0) return elide ? "j'" : "je ";
    return `${BASE_PRONOUNS[personIndex]} `;
  }
  if (personIndex === 0) return elide ? "que j'" : "que je ";
  if (personIndex === 2) return "qu'il/elle/on ";
  if (personIndex === 5) return "qu'ils/elles ";
  return `que ${BASE_PRONOUNS[personIndex]} `;
}

/** Format display infinitive with reflexive pronoun when pronominal. */
export function formatInfinitive(infinitive: string, pronominal: boolean, hAspire = false): string {
  if (!pronominal) return infinitive;
  return needsElision(infinitive, hAspire) ? `s'${infinitive}` : `se ${infinitive}`;
}

function modelPrefix(infinitive: string, suffix: string): string {
  if (!suffix) return infinitive;
  if (infinitive.endsWith(suffix)) {
    return infinitive.slice(0, -suffix.length);
  }
  return infinitive;
}

const AVOIR_FORMS = getModel("avoir").build("");
const ETRE_FORMS = getModel("être").build("");

function agreementSuffix(personIndex: number, invariable?: boolean): string | undefined {
  if (invariable) return undefined;
  if (personIndex === 0 || personIndex === 1 || personIndex === 2) return "(e)";
  return "(e)s";
}

function splitVariant(base: string, variant: string): ConjugatedForm {
  let i = 0;
  const max = Math.min(base.length, variant.length);
  while (i < max && base[i] === variant[i]) i++;
  return {
    radical: variant.slice(0, i),
    stemShift: "",
    ending: variant.slice(i),
    form: variant,
  };
}

function buildParticipleRows(pp: ParticipleForms | null): ConjugatedRow[] {
  if (!pp) return [{ personIndex: 0, pronounDisplay: "", form: null }];
  if (pp.invariable) {
    return [{ personIndex: 0, pronounDisplay: "", form: pp.ms, slotTag: "invar." }];
  }
  return [
    { personIndex: 0, pronounDisplay: "", form: pp.ms, slotTag: "m.s." },
    { personIndex: 1, pronounDisplay: "", form: splitVariant(pp.ms.form, pp.fs), slotTag: "f.s." },
    { personIndex: 2, pronounDisplay: "", form: splitVariant(pp.ms.form, pp.mp), slotTag: "m.p." },
    { personIndex: 3, pronounDisplay: "", form: splitVariant(pp.ms.form, pp.fp), slotTag: "f.p." },
  ];
}
function buildSimpleSixRows(
  slots: SixPersonSlots,
  options: { subjunctive?: boolean; pronominal?: boolean; hAspire?: boolean }
): ConjugatedRow[] {
  return slots.map((slot, personIndex) => ({
    personIndex,
    pronounDisplay: formatPronoun(personIndex, slot?.form ?? "", options),
    form: slot,
  }));
}

function buildCompoundSixRows(
  auxSlots: SixPersonSlots,
  pp: ParticipleForms | null,
  options: {
    subjunctive?: boolean;
    pronominal?: boolean;
    agreeWithSubject: boolean;
    /** Used to restrict defective/impersonal verbs to the persons they actually have. */
    mask: SixPersonSlots;
  }
): ConjugatedRow[] {
  const { subjunctive = false, pronominal = false, agreeWithSubject, mask } = options;
  return auxSlots.map((auxSlot, personIndex) => {
    const active = mask[personIndex] !== null;
    if (!pp || !auxSlot || !active) {
      return {
        personIndex,
        pronounDisplay: formatPronoun(personIndex, "", { subjunctive, pronominal }),
        form: null,
      };
    }
    const isPlural = personIndex >= 3;
    const participleText =
      agreeWithSubject && !pp.invariable && isPlural ? pp.mp : pp.ms.form;
    const displayNote = agreeWithSubject ? agreementSuffix(personIndex, pp.invariable) : undefined;
    const auxForm = auxSlot.form;
    const combinedForm: ConjugatedForm = {
      radical: auxForm,
      stemShift: " ",
      ending: participleText,
      form: `${auxForm} ${participleText}`,
    };
    return {
      personIndex,
      pronounDisplay: formatPronoun(personIndex, auxForm, {
        subjunctive,
        pronominal,
        hAspire: false,
      }),
      form: combinedForm,
      compoundAux: auxForm,
      participleText,
      agreementNote: displayNote,
    };
  });
}

function buildSimpleImpRows(
  slots: [PersonSlot, PersonSlot, PersonSlot],
  pronominal: boolean
): ConjugatedRow[] {
  return slots.map((slot, idx) => {
    if (!slot) {
      return { personIndex: idx, pronounDisplay: "", form: null };
    }
    if (!pronominal) {
      return {
        personIndex: idx,
        pronounDisplay: "",
        form: slot,
      };
    }
    const tonic = IMP_TONIC[idx];
    return {
      personIndex: idx,
      pronounDisplay: "",
      form: {
        radical: slot.radical,
        stemShift: slot.stemShift,
        ending: `${slot.ending}-${tonic}`,
        form: `${slot.form}-${tonic}`,
        alternatives: slot.alternatives?.map((alt) => `${alt}-${tonic}`),
      },
    };
  });
}

function buildCompoundImpRows(
  auxImp: [PersonSlot, PersonSlot, PersonSlot],
  pp: ParticipleForms | null,
  agreeWithSubject: boolean,
  pronominal: boolean,
  mask: [PersonSlot, PersonSlot, PersonSlot]
): ConjugatedRow[] {
  // Pronominal imperative past is virtually unused in modern French.
  if (pronominal) {
    return [0, 1, 2].map((idx) => ({ personIndex: idx, pronounDisplay: "", form: null }));
  }
  return auxImp.map((auxSlot, idx) => {
    if (!pp || !auxSlot || mask[idx] === null) {
      return { personIndex: idx, pronounDisplay: "", form: null };
    }
    const isPlural = idx >= 1;
    const participleText = agreeWithSubject && !pp.invariable && isPlural ? pp.mp : pp.ms.form;
    return {
      personIndex: idx,
      pronounDisplay: "",
      form: {
        radical: auxSlot.form,
        stemShift: " ",
        ending: participleText,
        form: `${auxSlot.form} ${participleText}`,
      },
      compoundAux: auxSlot.form,
      participleText,
      agreementNote: agreeWithSubject ? agreementSuffix(isPlural ? 3 : 0, pp.invariable) : undefined,
    };
  });
}

function makeBlock(
  key: TenseKey,
  rows: ConjugatedRow[],
  participleForms?: ParticipleForms | null
): ConjugatedTenseBlock {
  const meta = TENSE_BY_KEY[key];
  return {
    key,
    mood: meta.mood,
    tier: meta.tier,
    isCompound: meta.isCompound,
    rows,
    ...(participleForms !== undefined ? { participleForms } : {}),
  };
}

/**
 * Determine which person slots exist in compound tenses.
 * Most non-impersonal verbs have all 6 persons (even if their passé simple is defective,
 * e.g. `traire`, `absoudre`, `frire` still form `j'ai frit`, `nous avons trait`, etc.).
 */
function compoundMask(entry: VerbEntry, simple: ModelSimpleForms): SixPersonSlots {
  if (entry.impersonal || entry.modelId === "falloir") {
    return [null, null, simple["ind.present"][2], null, null, null];
  }
  if (entry.modelId === "pleuvoir" || entry.modelId === "échoir" || entry.modelId === "bruire") {
    return [null, null, simple["ind.present"][2], null, null, simple["ind.present"][5]];
  }
  if (entry.modelId === "gésir") {
    return [null, null, null, null, null, null];
  }
  // Defective verbs like `frire`, `clore`, `ouïr` still use compound tenses across all 6 persons.
  return [
    { radical: "", stemShift: "", ending: "", form: "" },
    { radical: "", stemShift: "", ending: "", form: "" },
    { radical: "", stemShift: "", ending: "", form: "" },
    { radical: "", stemShift: "", ending: "", form: "" },
    { radical: "", stemShift: "", ending: "", form: "" },
    { radical: "", stemShift: "", ending: "", form: "" },
  ];
}

export interface ConjugateOptions {
  aux?: "avoir" | "etre";
  pronominal?: boolean;
}

export function conjugateVerb(
  entry: VerbEntry,
  options: ConjugateOptions = {}
): ConjugatedTable {
  const model = getModel(entry.modelId);
  const pronominal = entry.alwaysPronominal
    ? true
    : Boolean(options.pronominal && entry.supportsPronominal);

  let activeAux: "avoir" | "etre";
  if (pronominal) {
    activeAux = "etre";
  } else if (entry.aux === "both") {
    activeAux = options.aux === "avoir" || options.aux === "etre" ? options.aux : "etre";
  } else {
    activeAux = entry.aux;
  }

  const auxForms = activeAux === "etre" ? ETRE_FORMS : AVOIR_FORMS;
  const agreeWithSubject = activeAux === "etre";
  const hAspire = Boolean(entry.hAspire);
  const prefix = modelPrefix(entry.infinitive, model.suffix);
  const simple = model.build(prefix);
  const pp = simple["part.passe"];
  const mask = compoundMask(entry, simple);
  const impMask: [PersonSlot, PersonSlot, PersonSlot] = [mask[1], mask[3], mask[4]];

  // Infinitive present & past
  const infFormText = formatInfinitive(entry.infinitive, pronominal, hAspire);
  const infPresentRows: ConjugatedRow[] = [
    {
      personIndex: 0,
      pronounDisplay: "",
      form: {
        radical: entry.infinitive.slice(0, -2),
        stemShift: "",
        ending: entry.infinitive.slice(-2),
        form: infFormText,
      },
    },
  ];
  const auxInf = activeAux === "etre" ? "être" : "avoir";
  const infPastRows: ConjugatedRow[] = pp
    ? [
        {
          personIndex: 0,
          pronounDisplay: pronominal ? "s'" : "",
          form: {
            radical: auxInf,
            stemShift: " ",
            ending: pp.ms.form,
            form: `${auxInf} ${pp.ms.form}`,
          },
          compoundAux: auxInf,
          participleText: pp.ms.form,
          agreementNote: agreeWithSubject && !pp.invariable ? "(e)(s)" : undefined,
        },
      ]
    : [{ personIndex: 0, pronounDisplay: "", form: null }];

  // Participle present & past
  const partPresSlot = simple["part.present"];
  const partPresRows: ConjugatedRow[] = partPresSlot
    ? [
        {
          personIndex: 0,
          pronounDisplay: pronominal
            ? needsElision(partPresSlot.form, hAspire)
              ? "s'"
              : "se "
            : "",
          form: partPresSlot,
        },
      ]
    : [{ personIndex: 0, pronounDisplay: "", form: null }];

  const partPastRows: ConjugatedRow[] = buildParticipleRows(pp);

  const tenses: Record<TenseKey, ConjugatedTenseBlock> = {
    "ind.present": makeBlock(
      "ind.present",
      buildSimpleSixRows(simple["ind.present"], { pronominal, hAspire })
    ),
    "ind.imparfait": makeBlock(
      "ind.imparfait",
      buildSimpleSixRows(simple["ind.imparfait"], { pronominal, hAspire })
    ),
    "ind.passeSimple": makeBlock(
      "ind.passeSimple",
      buildSimpleSixRows(simple["ind.passeSimple"], { pronominal, hAspire })
    ),
    "ind.futurSimple": makeBlock(
      "ind.futurSimple",
      buildSimpleSixRows(simple["ind.futurSimple"], { pronominal, hAspire })
    ),
    "ind.passeCompose": makeBlock(
      "ind.passeCompose",
      buildCompoundSixRows(auxForms["ind.present"], pp, {
        pronominal,
        agreeWithSubject,
        mask,
      })
    ),
    "ind.plusQueParfait": makeBlock(
      "ind.plusQueParfait",
      buildCompoundSixRows(auxForms["ind.imparfait"], pp, {
        pronominal,
        agreeWithSubject,
        mask,
      })
    ),
    "ind.passeAnterieur": makeBlock(
      "ind.passeAnterieur",
      buildCompoundSixRows(auxForms["ind.passeSimple"], pp, {
        pronominal,
        agreeWithSubject,
        mask,
      })
    ),
    "ind.futurAnterieur": makeBlock(
      "ind.futurAnterieur",
      buildCompoundSixRows(auxForms["ind.futurSimple"], pp, {
        pronominal,
        agreeWithSubject,
        mask,
      })
    ),
    "cond.present": makeBlock(
      "cond.present",
      buildSimpleSixRows(simple["cond.present"], { pronominal, hAspire })
    ),
    "cond.passe": makeBlock(
      "cond.passe",
      buildCompoundSixRows(auxForms["cond.present"], pp, {
        pronominal,
        agreeWithSubject,
        mask,
      })
    ),
    "subj.present": makeBlock(
      "subj.present",
      buildSimpleSixRows(simple["subj.present"], { subjunctive: true, pronominal, hAspire })
    ),
    "subj.imparfait": makeBlock(
      "subj.imparfait",
      buildSimpleSixRows(simple["subj.imparfait"], { subjunctive: true, pronominal, hAspire })
    ),
    "subj.passe": makeBlock(
      "subj.passe",
      buildCompoundSixRows(auxForms["subj.present"], pp, {
        subjunctive: true,
        pronominal,
        agreeWithSubject,
        mask,
      })
    ),
    "subj.plusQueParfait": makeBlock(
      "subj.plusQueParfait",
      buildCompoundSixRows(auxForms["subj.imparfait"], pp, {
        subjunctive: true,
        pronominal,
        agreeWithSubject,
        mask,
      })
    ),
    "imp.present": makeBlock("imp.present", buildSimpleImpRows(simple["imp.present"], pronominal)),
    "imp.passe": makeBlock(
      "imp.passe",
      buildCompoundImpRows(auxForms["imp.present"], pp, agreeWithSubject, pronominal, impMask)
    ),
    "inf.present": makeBlock("inf.present", infPresentRows),
    "inf.passe": makeBlock("inf.passe", infPastRows),
    "part.present": makeBlock("part.present", partPresRows),
    "part.passe": makeBlock("part.passe", partPastRows, pp),
  };

  return { entry, model, activeAux, pronominal, tenses };
}

export function conjugateSimpleForms(entry: VerbEntry): ModelSimpleForms {
  const model = getModel(entry.modelId);
  const prefix = modelPrefix(entry.infinitive, model.suffix);
  return model.build(prefix);
}

export function getConjugationSlot(
  entry: VerbEntry,
  tenseKey: TenseKey,
  personIndex: number,
  options: ConjugateOptions = {}
): ConjugatedRow | null {
  const table = conjugateVerb(entry, options);
  const block = table.tenses[tenseKey];
  return block.rows.find((r) => r.personIndex === personIndex) ?? null;
}
