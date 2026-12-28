import frenchVerbsList from "french-verbs-list";
import { CURATED_VERBS } from "./data/coreVerbs";
import { MODEL_BY_ID, MODEL_LIST } from "./data/models";
import {
  ACHETER_VERBS,
  ALWAYS_PRONOMINAL_VERBS,
  BOTH_AUX_VERBS,
  ETRE_AUX_VERBS,
  EXACT_MODEL_MAP,
  H_ASPIRE_VERBS,
  IMPERSONAL_VERBS,
  INJECTED_VERBS,
  NO_PRONOMINAL_VERBS,
  PELER_VERBS,
  RECLASSIFY_TO_GROUP2,
  SKIP_LEXICON_ARTIFACTS,
  THIRD_GROUP_SUFFIX_RULES,
} from "./data/overrides";
import { formatInfinitive } from "./engine";
import type { Auxiliary, VerbEntry, VerbGroup } from "./types";

const AcuteErRe =
  /é(?:ch|ph|th|gn|gu|qu|vr|br|cr|dr|fr|gr|pr|tr|bl|cl|fl|gl|pl|[bcdfgjklmnpqrstvwz])er$/;
const MuteErRe =
  /(?<![aeiouyàâäéèêëîïôöùûü])e(?:ch|ph|th|gn|gu|qu|vr|br|cr|dr|fr|gr|pr|tr|bl|cl|fl|gl|pl|[bcdfgjklmnpqrstvwz])er$/;

function classifyGroup1Model(infinitive: string): string {
  if (infinitive === "envoyer" || infinitive === "renvoyer") return "envoyer";
  if (infinitive.endsWith("éger")) return "assiéger";
  if (/[eé]cer$/.test(infinitive)) return "dépecer";
  if (infinitive.endsWith("cer")) return "placer";
  if (infinitive.endsWith("ger")) return "manger";
  if (infinitive.endsWith("eler")) {
    return PELER_VERBS.has(infinitive) ? "peler" : "appeler";
  }
  if (infinitive.endsWith("eter")) {
    return ACHETER_VERBS.has(infinitive) ? "acheter" : "jeter";
  }
  if (infinitive.endsWith("ayer")) return "payer";
  if (infinitive.endsWith("oyer") || infinitive.endsWith("uyer")) return "broyer";
  if (AcuteErRe.test(infinitive)) return "céder";
  if (MuteErRe.test(infinitive)) return "peser";
  if (infinitive.endsWith("éer")) return "créer";
  if (infinitive.endsWith("ier")) return "crier";
  return "aimer";
}

function classifyModel(infinitive: string, group: VerbGroup): string {
  const exact = EXACT_MODEL_MAP[infinitive];
  if (exact) return exact;

  if (group === 1) return classifyGroup1Model(infinitive);
  if (group === 2) return infinitive === "haïr" ? "haïr" : "finir";

  for (const [suffix, modelId] of THIRD_GROUP_SUFFIX_RULES) {
    if (infinitive.endsWith(suffix)) return modelId;
  }

  throw new Error(`Unclassified third-group verb: "${infinitive}"`);
}

function resolveAux(infinitive: string, alwaysPronominal: boolean, modelId: string): Auxiliary {
  if (alwaysPronominal) return "etre";
  if (BOTH_AUX_VERBS.has(infinitive)) return "both";
  if (ETRE_AUX_VERBS.has(infinitive)) return "etre";
  const model = MODEL_BY_ID[modelId];
  return model ? model.defaultAux : "avoir";
}

function makeEntry(infinitive: string, rawGroup: VerbGroup): VerbEntry {
  const group: VerbGroup = RECLASSIFY_TO_GROUP2.has(infinitive) ? 2 : rawGroup;
  const modelId = classifyModel(infinitive, group);
  const alwaysPronominal = ALWAYS_PRONOMINAL_VERBS.has(infinitive);
  const impersonal = IMPERSONAL_VERBS.has(infinitive);
  const hAspire = H_ASPIRE_VERBS.has(infinitive);
  const supportsPronominal =
    !impersonal && !NO_PRONOMINAL_VERBS.has(infinitive) && group !== "aux";
  const curated = CURATED_VERBS[infinitive];
  const aux = resolveAux(infinitive, alwaysPronominal, modelId);
  const displayInfinitive = formatInfinitive(infinitive, alwaysPronominal, hAspire);

  return {
    infinitive,
    displayInfinitive,
    group,
    modelId,
    aux,
    ...(hAspire ? { hAspire: true } : {}),
    ...(alwaysPronominal ? { alwaysPronominal: true } : {}),
    supportsPronominal,
    ...(impersonal ? { impersonal: true } : {}),
    tier: curated?.tier ?? "standard",
    ...(curated?.glossZh ? { glossZh: curated.glossZh } : {}),
  };
}

function buildLexicon(): VerbEntry[] {
  const seen = new Set<string>();
  const entries: VerbEntry[] = [];

  const push = (raw: string, group: VerbGroup) => {
    const infinitive = raw.trim().toLowerCase();
    if (!infinitive || seen.has(infinitive) || SKIP_LEXICON_ARTIFACTS.has(infinitive)) {
      return;
    }
    seen.add(infinitive);
    entries.push(makeEntry(infinitive, group));
  };

  for (const item of INJECTED_VERBS) {
    push(item.infinitive, item.group);
  }
  for (const v of frenchVerbsList.thirdGroup) push(v, 3);
  for (const v of frenchVerbsList.secondGroup) push(v, 2);
  for (const v of frenchVerbsList.firstGroup) push(v, 1);

  entries.sort((a, b) => a.infinitive.localeCompare(b.infinitive, "fr"));
  return entries;
}

export const ALL_VERBS: readonly VerbEntry[] = buildLexicon();

export const VERB_BY_INFINITIVE: ReadonlyMap<string, VerbEntry> = new Map(
  ALL_VERBS.map((entry) => [entry.infinitive, entry])
);

export const CORE_VERBS: readonly VerbEntry[] = ALL_VERBS.filter(
  (entry) => entry.tier === "core"
);

export const VERBS_BY_MODEL: ReadonlyMap<string, readonly VerbEntry[]> = (() => {
  const map = new Map<string, VerbEntry[]>();
  for (const model of MODEL_LIST) {
    map.set(model.id, []);
  }
  for (const entry of ALL_VERBS) {
    const list = map.get(entry.modelId);
    if (list) list.push(entry);
    else map.set(entry.modelId, [entry]);
  }
  return map;
})();

function foldFirstLetter(infinitive: string): string {
  const folded = infinitive
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase();
  const ch = folded[0] ?? "#";
  return ch >= "A" && ch <= "Z" ? ch : "#";
}

export const VERBS_BY_LETTER: ReadonlyMap<string, readonly VerbEntry[]> = (() => {
  const map = new Map<string, VerbEntry[]>();
  for (const entry of ALL_VERBS) {
    const letter = foldFirstLetter(entry.infinitive);
    const list = map.get(letter);
    if (list) list.push(entry);
    else map.set(letter, [entry]);
  }
  return map;
})();

export const ALPHABET_LETTERS: readonly string[] = Array.from(
  { length: 26 },
  (_, i) => String.fromCharCode(65 + i)
).filter((letter) => (VERBS_BY_LETTER.get(letter)?.length ?? 0) > 0);

/** Strip leading `se ` / `s'` from a query if present. */
export function stripReflexivePrefix(raw: string): { base: string; pronominal: boolean } {
  const normalized = raw.trim().toLowerCase().replace(/[\u2018\u2019\u201B]/g, "'");
  if (normalized.startsWith("se ")) {
    return { base: normalized.slice(3).trim(), pronominal: true };
  }
  if (normalized.startsWith("s'")) {
    return { base: normalized.slice(2).trim(), pronominal: true };
  }
  return { base: normalized, pronominal: false };
}

export function getVerbEntry(query: string): VerbEntry | null {
  const { base } = stripReflexivePrefix(query);
  return VERB_BY_INFINITIVE.get(base) ?? null;
}

export { MODEL_LIST, MODEL_BY_ID };
