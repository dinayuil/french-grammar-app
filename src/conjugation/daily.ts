import { conjugateVerb } from "./engine";
import { ALL_VERBS, MODEL_BY_ID, MODEL_LIST, VERB_BY_INFINITIVE } from "./lexicon";
import type { VerbEntry } from "./types";

export type DailyVerbPool = "models" | "curated" | "all";

function isDailyCandidate(entry: VerbEntry): boolean {
  if (entry.impersonal) return false;
  if (MODEL_BY_ID[entry.modelId]?.defective) return false;
  return true;
}

export const DAILY_MODEL_VERBS: readonly VerbEntry[] = MODEL_LIST.map((m) =>
  VERB_BY_INFINITIVE.get(m.infinitive)
).filter((entry): entry is VerbEntry => Boolean(entry && isDailyCandidate(entry)));

export const DAILY_CURATED_VERBS: readonly VerbEntry[] = ALL_VERBS.filter(
  (entry) => (entry.tier === "core" || entry.tier === "common") && isDailyCandidate(entry)
);

export const DAILY_ALL_VERBS: readonly VerbEntry[] = ALL_VERBS.filter(isDailyCandidate);

export function getDailyPool(pool: DailyVerbPool): readonly VerbEntry[] {
  if (pool === "models") return DAILY_MODEL_VERBS;
  return pool === "all" ? DAILY_ALL_VERBS : DAILY_CURATED_VERBS;
}

/** Deterministic FNV-1a 32-bit hash for stable per-day selection. */
function hashString(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function pickDeterministicDailyVerb(
  date: string,
  pool: DailyVerbPool,
  recentHistory: readonly string[] = []
): VerbEntry {
  const source = getDailyPool(pool);
  const recentSet = new Set(recentHistory.slice(0, 14));
  const filtered = source.filter((entry) => !recentSet.has(entry.infinitive));
  const candidates = filtered.length > 0 ? filtered : source;
  const idx = hashString(`${date}:${pool}`) % candidates.length;
  return candidates[idx];
}

export function pickRerolledDailyVerb(
  pool: DailyVerbPool,
  exclude: readonly string[],
  rng: () => number = Math.random
): VerbEntry {
  const source = getDailyPool(pool);
  const excludedSet = new Set(exclude);
  let candidates = source.filter((entry) => !excludedSet.has(entry.infinitive));
  if (candidates.length === 0 && exclude.length > 0) {
    const current = exclude[0];
    candidates = source.filter((entry) => entry.infinitive !== current);
  }
  if (candidates.length === 0) candidates = [...source];
  const idx = Math.floor(rng() * candidates.length) % candidates.length;
  return candidates[idx];
}

/** Compact teaser: 3 indicative present forms (je, nous, ils) + past participle (m.s.). */
export function getDailyVerbTeaser(entry: VerbEntry): {
  presentSnippets: string[];
  participle: string | null;
} {
  const table = conjugateVerb(entry);
  const presentRows = table.tenses["ind.present"].rows;
  const snippets: string[] = [];

  for (const idx of [0, 3, 5] as const) {
    const row = presentRows[idx];
    if (!row?.form) continue;
    const pronoun = row.pronounDisplay.replace("il/elle/on", "il").replace("ils/elles", "ils");
    snippets.push(`${pronoun}${row.form.form}`);
  }

  const pp = table.tenses["part.passe"].participleForms;
  return {
    presentSnippets: snippets,
    participle: pp ? pp.ms.form : null,
  };
}
