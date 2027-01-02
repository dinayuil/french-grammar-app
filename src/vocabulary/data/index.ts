import type { VocabEntry, VocabTier, VocabTierMeta } from "../types";

export const VOCAB_TIER_IDS: readonly VocabTier[] = ["tier1", "tier2", "tier3", "tier4"];

export const VOCAB_TIER_META: readonly VocabTierMeta[] = [
  {
    id: "tier1",
    total: 550,
    noun: 242,
    adjective: 132,
    verb: 176,
    freqRange: [1, 1118],
  },
  {
    id: "tier2",
    total: 550,
    noun: 242,
    adjective: 132,
    verb: 176,
    freqRange: [424, 1819],
  },
  {
    id: "tier3",
    total: 550,
    noun: 242,
    adjective: 132,
    verb: 176,
    freqRange: [899, 2068],
  },
  {
    id: "tier4",
    total: 550,
    noun: 242,
    adjective: 132,
    verb: 176,
    freqRange: [1306, 2200],
  },
];

export const VOCAB_TOTAL_COUNT = 2200;

const tierCache = new Map<VocabTier, readonly VocabEntry[]>();
const tierInflight = new Map<VocabTier, Promise<readonly VocabEntry[]>>();

export async function loadVocabTier(tier: VocabTier): Promise<readonly VocabEntry[]> {
  const cached = tierCache.get(tier);
  if (cached) return cached;
  const inflight = tierInflight.get(tier);
  if (inflight) return inflight;

  const loader = (async () => {
    let entries: readonly VocabEntry[];
    if (tier === "tier1") {
      entries = (await import("./tier1")).TIER_1_ENTRIES;
    } else if (tier === "tier2") {
      entries = (await import("./tier2")).TIER_2_ENTRIES;
    } else if (tier === "tier3") {
      entries = (await import("./tier3")).TIER_3_ENTRIES;
    } else {
      entries = (await import("./tier4")).TIER_4_ENTRIES;
    }
    tierCache.set(tier, entries);
    tierInflight.delete(tier);
    return entries;
  })();

  tierInflight.set(tier, loader);
  return loader;
}

export async function loadAllVocabTiers(): Promise<readonly VocabEntry[]> {
  const chunks = await Promise.all(VOCAB_TIER_IDS.map((id) => loadVocabTier(id)));
  return chunks.flat();
}

export function getCachedVocabTier(tier: VocabTier): readonly VocabEntry[] | null {
  return tierCache.get(tier) ?? null;
}

export function getAllCachedVocab(): readonly VocabEntry[] {
  const out: VocabEntry[] = [];
  for (const id of VOCAB_TIER_IDS) {
    const chunk = tierCache.get(id);
    if (chunk) out.push(...chunk);
  }
  return out;
}
