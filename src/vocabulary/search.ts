import type { UiLocale } from "../i18n/types";
import type { VocabEntry, VocabPos } from "./types";

function foldForSearch(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function entryMatchesQuery(entry: VocabEntry, qRaw: string, qFolded: string, locale: UiLocale): boolean {
  const lemmaFold = foldForSearch(entry.lemma);
  if (lemmaFold.includes(qFolded)) return true;

  if (entry.pos === "noun") {
    if (foldForSearch(entry.plural).includes(qFolded)) return true;
    const hw = entry.article === "l'" ? `l'${entry.lemma}` : `${entry.article} ${entry.lemma}`;
    if (foldForSearch(hw).includes(qFolded)) return true;
  } else if (entry.pos === "adjective") {
    const vals = [entry.forms.ms, entry.forms.fs, entry.forms.mp, entry.forms.fp];
    if (vals.some((v) => foldForSearch(v).includes(qFolded))) return true;
  }

  if (locale === "zh-CN" && entry.glossZh.toLowerCase().includes(qRaw)) {
    return true;
  }
  if (locale === "fr" && foldForSearch(entry.defFr).includes(qFolded)) {
    return true;
  }
  return false;
}

export function searchVocab(
  words: readonly VocabEntry[],
  query: string,
  locale: UiLocale,
  posFilter: VocabPos | "all" = "all",
  limit = 60
): VocabEntry[] {
  const qRaw = query.trim().toLowerCase();
  if (!qRaw) return [];
  const qFolded = foldForSearch(qRaw);

  const exact: VocabEntry[] = [];
  const prefix: VocabEntry[] = [];
  const rest: VocabEntry[] = [];

  for (const entry of words) {
    if (posFilter !== "all" && entry.pos !== posFilter) continue;
    if (!entryMatchesQuery(entry, qRaw, qFolded, locale)) continue;

    const lemmaFold = foldForSearch(entry.lemma);
    if (lemmaFold === qFolded) exact.push(entry);
    else if (lemmaFold.startsWith(qFolded)) prefix.push(entry);
    else rest.push(entry);
  }

  const byFreq = (a: VocabEntry, b: VocabEntry) => a.freqRank - b.freqRank;
  exact.sort(byFreq);
  prefix.sort(byFreq);
  rest.sort(byFreq);
  return [...exact, ...prefix, ...rest].slice(0, limit);
}
