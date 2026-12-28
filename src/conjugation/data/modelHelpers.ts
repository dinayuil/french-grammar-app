import type {
  ConjugatedForm,
  ParticipleForms,
  PersonSlot,
  SixPersonSlots,
} from "../types";

export const IMP_ENDINGS = ["ais", "ais", "ait", "ions", "iez", "aient"] as const;
export const FUT_ENDINGS = ["ai", "as", "a", "ons", "ez", "ont"] as const;
export const COND_ENDINGS = ["ais", "ais", "ait", "ions", "iez", "aient"] as const;
export const SUBJ_ENDINGS = ["e", "es", "e", "ions", "iez", "ent"] as const;

export const PS_A_ENDINGS = ["ai", "as", "a", "âmes", "âtes", "èrent"] as const;
export const PS_I_ENDINGS = ["is", "is", "it", "îmes", "îtes", "irent"] as const;
export const PS_U_ENDINGS = ["us", "us", "ut", "ûmes", "ûtes", "urent"] as const;
export const PS_IN_ENDINGS = ["ins", "ins", "int", "înmes", "întes", "inrent"] as const;

export const SUBJ_IMP_A_ENDINGS = ["asse", "asses", "ât", "assions", "assiez", "assent"] as const;
export const SUBJ_IMP_I_ENDINGS = ["isse", "isses", "ît", "issions", "issiez", "issent"] as const;
export const SUBJ_IMP_U_ENDINGS = ["usse", "usses", "ût", "ussions", "ussiez", "ussent"] as const;
export const SUBJ_IMP_IN_ENDINGS = ["insse", "insses", "înt", "inssions", "inssiez", "inssent"] as const;

export const ER_PRES_ENDINGS = ["e", "es", "e", "ons", "ez", "ent"] as const;

export function cf(
  radical: string,
  stemShift: string,
  ending: string,
  alternatives?: string[]
): ConjugatedForm {
  const form = `${radical}${stemShift}${ending}`;
  if (alternatives && alternatives.length > 0) {
    return { radical, stemShift, ending, form, alternatives };
  }
  return { radical, stemShift, ending, form };
}

export function buildSix(
  prefix: string,
  stemShift: string,
  endings: readonly [string, string, string, string, string, string]
): SixPersonSlots {
  return [
    cf(prefix, stemShift, endings[0]),
    cf(prefix, stemShift, endings[1]),
    cf(prefix, stemShift, endings[2]),
    cf(prefix, stemShift, endings[3]),
    cf(prefix, stemShift, endings[4]),
    cf(prefix, stemShift, endings[5]),
  ];
}

export function buildImparfait(prefix: string, stemShift: string): SixPersonSlots {
  return buildSix(prefix, stemShift, IMP_ENDINGS);
}

export function buildFutur(prefix: string, stemShift: string): SixPersonSlots {
  return buildSix(prefix, stemShift, FUT_ENDINGS);
}

export function buildCond(prefix: string, stemShift: string): SixPersonSlots {
  return buildSix(prefix, stemShift, COND_ENDINGS);
}

export function buildSubj(prefix: string, stemShift: string): SixPersonSlots {
  return buildSix(prefix, stemShift, SUBJ_ENDINGS);
}

export function buildSubjSplit(
  prefix: string,
  sgShift: string,
  plShift: string
): SixPersonSlots {
  return [
    cf(prefix, sgShift, "e"),
    cf(prefix, sgShift, "es"),
    cf(prefix, sgShift, "e"),
    cf(prefix, plShift, "ions"),
    cf(prefix, plShift, "iez"),
    cf(prefix, sgShift, "ent"),
  ];
}

export function only3rd(
  sg: PersonSlot,
  pl: PersonSlot = null
): SixPersonSlots {
  return [null, null, sg, null, null, pl];
}

export function only3rdSg(sg: PersonSlot): SixPersonSlots {
  return [null, null, sg, null, null, null];
}

export function ppRegular(
  prefix: string,
  stemShift: string,
  ending: string
): ParticipleForms {
  const ms = cf(prefix, stemShift, ending);
  const base = ms.form;
  return {
    ms,
    fs: `${base}e`,
    mp: base.endsWith("s") ? base : `${base}s`,
    fp: `${base}es`,
  };
}

export function ppInvariable(
  prefix: string,
  stemShift: string,
  ending: string
): ParticipleForms {
  const ms = cf(prefix, stemShift, ending);
  return {
    ms,
    fs: ms.form,
    mp: ms.form,
    fp: ms.form,
    invariable: true,
  };
}

export function ppCircumflex(
  prefix: string,
  msShift: string,
  msEnding: string,
  baseShift: string,
  baseEnding: string
): ParticipleForms {
  const ms = cf(prefix, msShift, msEnding);
  const base = `${prefix}${baseShift}${baseEnding}`;
  return {
    ms,
    fs: `${base}e`,
    mp: `${base}s`,
    fp: `${base}es`,
  };
}

export function nullSix(): SixPersonSlots {
  return [null, null, null, null, null, null];
}

/** Build a split-stem futur/cond pair with 1990 reform alternatives for -é(.)er verbs. */
export function buildAltFutur(
  prefix: string,
  primaryShift: string,
  altShift: string
): SixPersonSlots {
  return FUT_ENDINGS.map((e) =>
    cf(prefix, primaryShift, e, [`${prefix}${altShift}${e}`])
  ) as SixPersonSlots;
}

export function buildAltCond(
  prefix: string,
  primaryShift: string,
  altShift: string
): SixPersonSlots {
  return COND_ENDINGS.map((e) =>
    cf(prefix, primaryShift, e, [`${prefix}${altShift}${e}`])
  ) as SixPersonSlots;
}
