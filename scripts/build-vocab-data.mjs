#!/usr/bin/env node
/**
 * Build script for the commercial-friendly open-licensed French vocabulary bank.
 *
 * Data sources (all permissive / share-alike, no NC clause):
 *   - Lexique 3.83 (CC-BY-SA 4.0): frequency rankings, POS, gender/number, inflections
 *   - Wiktionary via Kaikki.org (CC-BY-SA 4.0): French definitions, IPA, Chinese glosses
 *   - Tatoeba (CC-BY 2.0 FR): French-Mandarin example sentence pairs
 *
 * Raw downloads are cached strictly outside the repository (os.tmpdir()/fge-vocab-cache
 * or --cache <dir>) so nothing large or extraneous lands inside `app/`.
 *
 * Usage:
 *   node scripts/build-vocab-data.mjs [--cache <dir>] [--target <count>]
 */
import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { spawn } from "node:child_process";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const APP_ROOT = path.resolve(SCRIPT_DIR, "..");
const OUT_DIR = path.join(APP_ROOT, "src", "vocabulary", "data");

const URLS = {
  lexique: "http://www.lexique.org/databases/Lexique383/Lexique383.tsv",
  zhSimp:
    "https://kaikki.org/zhwiktionary/%E6%B3%95%E8%AF%AD/kaikki.org-dictionary-%E6%B3%95%E8%AF%AD.jsonl.gz",
  zhTrad:
    "https://kaikki.org/zhwiktionary/%E6%B3%95%E8%AA%9E/kaikki.org-dictionary-%E6%B3%95%E8%AA%9E.jsonl.gz",
  frNoun:
    "https://kaikki.org/frwiktionary/Fran%C3%A7ais/pos-noun/kaikki.org-dictionary-Fran%C3%A7ais-by-pos-noun.jsonl.gz",
  frAdj:
    "https://kaikki.org/frwiktionary/Fran%C3%A7ais/pos-adj/kaikki.org-dictionary-Fran%C3%A7ais-by-pos-adj.jsonl.gz",
  frVerb:
    "https://kaikki.org/frwiktionary/Fran%C3%A7ais/pos-verb/kaikki.org-dictionary-Fran%C3%A7ais-by-pos-verb.jsonl.gz",
  tatoebaFra: "https://downloads.tatoeba.org/exports/per_language/fra/fra_sentences.tsv.bz2",
  tatoebaCmn: "https://downloads.tatoeba.org/exports/per_language/cmn/cmn_sentences.tsv.bz2",
  tatoebaLinks: "https://downloads.tatoeba.org/exports/per_language/fra/fra-cmn_links.tsv.bz2",
};

const VALID_FRENCH_WORD_RE = /^[a-zàâäéèêëîïôöùûüÿçœæ][a-zàâäéèêëîïôöùûüÿçœæ'-]*$/i;
const CJK_RE = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/;
const H_ASPIRE_SKIP_PREFIXES = new Set(["h"]);
const VOWEL_START_RE = /^[aeiouyàâäéèêëîïôöùûüœæ]/i;
const BAD_TAG_RE = /\b(?:vulgaire|grossier|injurieux|péjoratif|très familier|désuet|archaïque|vieilli|argot|obsolète|tabou|insulte)\b/i;
const BAD_DEF_RE = /(?:forme fléchie|participe passé|participe présent|féminin singulier|masculin pluriel|féminin pluriel|pluriel de|féminin de|variante orthographique de|synonyme de|voir |cf\.|\{\{|\}\}|^\s*$)/i;
const TRAD_ONLY_CHARS_RE = /[體國學語書時來後說點這們為開關問對個發經進過動實現給還從讓認該聽讀寫賣買吃喝愛見長門間東車電風飛馬魚鳥龍龜點燈畫貓狗紅藍綠黃黑白無萬與專業會應紹薦陳佈列樂斷辭別詳猶廠厰懷疑討厭憎惡諒寬視]/;
const POS_PREFIX_RE = /^(?:(?:n\.?\s*(?:m|f|m\.?\/?f|f\.?\/?m|pl|sg)\.?|v\.?\s*(?:t|i|tr|intr|pr|pron|imp|aux|t\.?\s*dir|t\.?\s*ind)?\.?|adj\.?(?:\s*(?:inv|m|f|qual))?\.?|adv\.?|prep\.?|conj\.?|〈[^〉]+〉)\s*)+/i;
const INVARIABLE_PLURAL_SET = new Set(["cours", "sens", "temps", "corps", "pays", "bois", "mois", "fois", "voix", "prix", "nez", "bras", "dos", "bas", "pas", "cas", "jus", "gaz", "riz", "fils", "os", "poids", "héros", "succès", "progrès", "procès", "accès", "excès", "repas", "discours", "secours", "velours", "souris", "brebis", "croix", "noix", "paix", "choix", "taux"]);

function stripLeadingPosTags(text) {
  let out = text.trim();
  for (let i = 0; i < 3; i += 1) {
    const next = out.replace(POS_PREFIX_RE, "").trim();
    if (next === out) break;
    out = next;
  }
  return out;
}

function cleanGlossZhSegment(seg) {
  let s = stripLeadingPosTags(seg);
  s = s.replace(/^[（(][^）)]{1,12}[）)]\s*/g, "").trim();
  s = s.replace(/[〈<][^〉>]{1,10}[〉>]\s*/g, "").trim();
  s = s.replace(/^[,，、:：;；\s]+|[,，、:：;；\s]+$/g, "");
  return s;
}

function truncateGlossList(parts, maxLen) {
  const out = [];
  let len = 0;
  for (const p of parts) {
    const addLen = out.length === 0 ? p.length : p.length + 1;
    if (len + addLen > maxLen && out.length > 0) break;
    out.push(p);
    len += addLen;
  }
  return out.join("；");
}

function parseArgs(argv) {
  let cacheDir = path.join(os.tmpdir(), "fge-vocab-cache");
  let targetTotal = 2200;
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--cache" && argv[i + 1]) {
      cacheDir = path.resolve(argv[i + 1]);
      i += 1;
    } else if (argv[i] === "--target" && argv[i + 1]) {
      const n = Number(argv[i + 1]);
      if (Number.isFinite(n) && n >= 400 && n <= 8000) targetTotal = Math.round(n);
      i += 1;
    }
  }
  return { cacheDir, targetTotal };
}

async function ensureDownloaded(url, destPath) {
  if (existsSync(destPath)) {
    return destPath;
  }
  mkdirSync(path.dirname(destPath), { recursive: true });
  const tmpPath = `${destPath}.part`;
  console.log(`[download] ${url}`);
  const res = await fetch(url, {
    headers: { "User-Agent": "fge-vocab-builder/1.0 (+https://github.com/dinayuil/french-grammar-app)" },
    redirect: "follow",
  });
  if (!res.ok || !res.body) {
    throw new Error(`Failed to download ${url}: HTTP ${res.status}`);
  }
  await pipeline(Readable.fromWeb(res.body), createWriteStream(tmpPath));
  const { renameSync } = await import("node:fs");
  renameSync(tmpPath, destPath);
  return destPath;
}

function parseFrNum(raw) {
  if (!raw) return 0;
  const n = Number(String(raw).trim().replace(",", "."));
  return Number.isFinite(n) ? n : 0;
}

function loadCuratedVerbs() {
  const filePath = path.join(APP_ROOT, "src", "conjugation", "data", "coreVerbs.ts");
  const text = readFileSync(filePath, "utf8");
  const map = new Map();
  const re = /^\s*(?:"([^"]+)"|'([^']+)'|([a-zàâäéèêëîïôöùûüÿçœæ]+))\s*:\s*\{\s*tier:\s*"[^"]+",\s*glossZh:\s*"([^"]+)"/gm;
  let m;
  while ((m = re.exec(text)) !== null) {
    const inf = (m[1] || m[2] || m[3]).trim().toLowerCase();
    const gloss = m[4].trim();
    if (inf && gloss) map.set(inf, gloss);
  }
  console.log(`[curated-verbs] loaded ${map.size} entries`);
  return map;
}

async function loadConjugationInfinitives() {
  const mod = await import("french-verbs-list");
  const list = mod.default ?? mod;
  const set = new Set(["être", "avoir"]);
  for (const grp of ["firstGroup", "secondGroup", "thirdGroup"]) {
    if (Array.isArray(list[grp])) {
      for (const v of list[grp]) {
        const clean = String(v).trim().toLowerCase();
        if (clean) set.add(clean);
      }
    }
  }
  const core = loadCuratedVerbs();
  for (const k of core.keys()) set.add(k);
  const overridesPath = path.join(APP_ROOT, "src", "conjugation", "data", "overrides.ts");
  if (existsSync(overridesPath)) {
    const oText = readFileSync(overridesPath, "utf8");
    const infRe = /infinitive:\s*"([^"]+)"/g;
    let m;
    while ((m = infRe.exec(oText)) !== null) {
      set.add(m[1].trim().toLowerCase());
    }
  }
  console.log(`[conjugation-lexicon] loaded ${set.size} infinitives`);
  return { set, curated: core };
}

function loadHAspireVerbs() {
  const overridesPath = path.join(APP_ROOT, "src", "conjugation", "data", "overrides.ts");
  const set = new Set();
  if (!existsSync(overridesPath)) return set;
  const text = readFileSync(overridesPath, "utf8");
  const blockMatch = text.match(/H_ASPIRE_VERBS\s*=\s*new Set\(\[([\s\S]*?)\]\)/);
  if (blockMatch) {
    const strRe = /"([^"]+)"/g;
    let m;
    while ((m = strRe.exec(blockMatch[1])) !== null) set.add(m[1].trim().toLowerCase());
  }
  return set;
}

async function parseLexique(tsvPath) {
  console.log(`[lexique] parsing ${tsvPath}`);
  const rl = readline.createInterface({
    input: createReadStream(tsvPath, { encoding: "utf8" }),
    crlfDelay: Infinity,
  });

  let headers = null;
  let idx = {};
  /** @type {Map<string, any>} */
  const lemmas = new Map();

  for await (const line of rl) {
    if (!line) continue;
    const cols = line.split("\t");
    if (!headers) {
      headers = cols.map((h) => h.trim());
      for (const name of [
        "ortho",
        "phon",
        "lemme",
        "cgram",
        "genre",
        "nombre",
        "freqlemfilms2",
        "freqlemlivres",
        "islem",
        "infover",
      ]) {
        idx[name] = headers.indexOf(name);
      }
      continue;
    }

    const cgram = (cols[idx.cgram] || "").trim();
    if (cgram !== "NOM" && cgram !== "ADJ" && cgram !== "VER") continue;
    const ortho = (cols[idx.ortho] || "").trim();
    const lemmeRaw = (cols[idx.lemme] || "").trim();
    if (!ortho || !lemmeRaw) continue;
    if (lemmeRaw !== lemmeRaw.toLowerCase()) continue; // skip proper nouns / acronyms
    if (lemmeRaw.length < 2 || lemmeRaw.length > 26) continue;
    if (!VALID_FRENCH_WORD_RE.test(lemmeRaw)) continue;
    if (lemmeRaw.includes("'")) continue;

    const pos = cgram === "NOM" ? "noun" : cgram === "ADJ" ? "adjective" : "verb";
    const key = `${pos}:${lemmeRaw}`;
    const freqFilms = parseFrNum(cols[idx.freqlemfilms2]);
    const freqBooks = parseFrNum(cols[idx.freqlemlivres]);
    const freqScore = 0.65 * freqFilms + 0.35 * freqBooks;
    const genre = (cols[idx.genre] || "").trim();
    const nombre = (cols[idx.nombre] || "").trim();

    let rec = lemmas.get(key);
    if (!rec) {
      rec = {
        pos,
        lemma: lemmeRaw,
        freqScore,
        freqFilms,
        freqBooks,
        genres: new Set(),
        nombres: new Set(),
        orthos: new Set([lemmeRaw]),
        nounForms: { ms: null, mp: null, fs: null, fp: null },
        adjForms: { ms: null, fs: null, mp: null, fp: null },
        lemmaIsLemmaForm: false,
      };
      lemmas.set(key, rec);
    } else if (freqScore > rec.freqScore) {
      rec.freqScore = freqScore;
      rec.freqFilms = freqFilms;
      rec.freqBooks = freqBooks;
    }

    if (ortho === ortho.toLowerCase() && VALID_FRENCH_WORD_RE.test(ortho)) {
      rec.orthos.add(ortho);
      if (ortho === lemmeRaw) rec.lemmaIsLemmaForm = true;
      if (genre) rec.genres.add(genre);
      if (nombre) rec.nombres.add(nombre);

      if (pos === "noun") {
        if (genre === "m" && (nombre === "s" || !nombre) && !rec.nounForms.ms) rec.nounForms.ms = ortho;
        if (genre === "m" && nombre === "p" && !rec.nounForms.mp) rec.nounForms.mp = ortho;
        if (genre === "f" && (nombre === "s" || !nombre) && !rec.nounForms.fs) rec.nounForms.fs = ortho;
        if (genre === "f" && nombre === "p" && !rec.nounForms.fp) rec.nounForms.fp = ortho;
      } else if (pos === "adjective") {
        if (genre === "m" && nombre === "s" && !rec.adjForms.ms) rec.adjForms.ms = ortho;
        if (genre === "f" && nombre === "s" && !rec.adjForms.fs) rec.adjForms.fs = ortho;
        if (genre === "m" && nombre === "p" && !rec.adjForms.mp) rec.adjForms.mp = ortho;
        if (genre === "f" && nombre === "p" && !rec.adjForms.fp) rec.adjForms.fp = ortho;
        if (!genre && nombre === "s") {
          rec.adjForms.ms ||= ortho;
          rec.adjForms.fs ||= ortho;
        }
        if (!genre && nombre === "p") {
          rec.adjForms.mp ||= ortho;
          rec.adjForms.fp ||= ortho;
        }
        if (genre === "m" && !nombre) {
          rec.adjForms.ms ||= ortho;
        }
        if (genre === "f" && !nombre) {
          rec.adjForms.fs ||= ortho;
        }
      }
    }
  }

  // Filter out very rare words early to keep memory light when joining Wiktionary & Tatoeba.
  const candidates = new Map();
  const byPos = { noun: [], adjective: [], verb: [] };
  for (const rec of lemmas.values()) {
    if (rec.freqScore < 0.8) continue;
    byPos[rec.pos].push(rec);
  }
  for (const pos of ["noun", "adjective", "verb"]) {
    byPos[pos].sort((a, b) => b.freqScore - a.freqScore);
    const cap = pos === "noun" ? 4500 : pos === "verb" ? 2800 : 2800;
    for (const rec of byPos[pos].slice(0, cap)) {
      candidates.set(`${rec.pos}:${rec.lemma}`, rec);
    }
  }
  console.log(
    `[lexique] kept ${candidates.size} candidates (noun=${Math.min(byPos.noun.length, 4500)}, adj=${Math.min(byPos.adjective.length, 2800)}, verb=${Math.min(byPos.verb.length, 2800)})`
  );
  return candidates;
}

function cleanWikiText(raw) {
  if (!raw) return "";
  return String(raw)
    .replace(/\{\{[^}]*\}\}/g, "")
    .replace(/\[\[([^|\]]+)\|([^\]]+)\]\]/g, "$2")
    .replace(/\[\[([^\]]+)\]\]/g, "$1")
    .replace(/''+/g, "")
    .replace(/<[^>]+>/g, "")
    .replace(/[\u200b-\u200f\ufeff]/g, "")
    .replace(/\s+/g, " ")
    .replace(/\s+([,.;:!?])/g, "$1")
    .replace(/^[\s,;:.·—\-]+|[\s,;:.·—\-]+$/g, "")
    .trim();
}

function truncateAtBoundary(text, maxLen) {
  if (text.length <= maxLen) return text;
  const slice = text.slice(0, maxLen);
  const cut = Math.max(slice.lastIndexOf("；"), slice.lastIndexOf("，"), slice.lastIndexOf(";"), slice.lastIndexOf(","), slice.lastIndexOf(" "));
  if (cut >= Math.floor(maxLen * 0.5)) {
    return slice.slice(0, cut).replace(/[；，;,\s]+$/g, "");
  }
  return slice.replace(/[；，;,\s]+$/g, "");
}

function normalizeGlossZh(glosses) {
  const parts = [];
  const seen = new Set();
  for (const raw of glosses) {
    let g = cleanWikiText(raw);
    if (!g || !CJK_RE.test(g)) continue;
    g = stripLeadingPosTags(g);
    // Strip leading domain brackets like "(医学) "
    g = g.replace(/^(?:[（(][^）)]{1,10}[）)]\s*)+/g, "").trim();
    // Skip meta-definitions and single-word awkward homographs
    if (/^(?:的|某人|某物|复数|阳性|阴性|第一|第二|第三|变位|变格)/.test(g) && g.length <= 6) continue;
    if (/(?:的复数|的阴性|的变位|的过去分词|的现在分词|变体|旧拼写|过时|古语|同“|见“|参见)/.test(g)) continue;
    // Remove latin parentheticals if long
    g = g.replace(/\s*[（(][A-Za-zÀ-ÿ\s,'’.—\-]{3,}[）)]/g, "").trim();
    // Split on semicolons first, keeping gloss concise (up to 3 short senses, max 28 chars)
    for (const seg of g.split(/[；;]/)) {
      const s = cleanGlossZhSegment(seg);
      if (!s || !CJK_RE.test(s)) continue;
      if (/[A-Za-z]{4,}/.test(s) && s.length > 18) continue;
      // Avoid cramming a long comma list into one sense
      const subItems = s.split(/[，,]/).map((x) => x.trim()).filter(Boolean);
      const compact = subItems.length > 3 ? subItems.slice(0, 3).join("，") : s;
      const key = compact.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      parts.push(compact);
      if (parts.length >= 3) break;
    }
    if (parts.length >= 3) break;
  }
  if (parts.length === 0) return "";
  return truncateGlossList(parts, 36);
}

function mapKaikkiPos(posRaw) {
  const p = String(posRaw || "").toLowerCase();
  if (p === "noun" || p === "nom") return "noun";
  if (p === "adj" || p === "adjective" || p === "adjectif") return "adjective";
  if (p === "verb" || p === "verbe") return "verb";
  return null;
}

async function readGzJsonl(gzPath, onRecord) {
  const stream = createReadStream(gzPath).pipe(zlib.createGunzip());
  const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });
  for await (const line of rl) {
    if (!line) continue;
    let obj;
    try {
      obj = JSON.parse(line);
    } catch {
      continue;
    }
    onRecord(obj);
  }
}

async function parseZhWiktionary(gzPath, candidates, targetMap, label, allowTraditional) {
  console.log(`[${label}] scanning ${gzPath}`);
  let hits = 0;
  await readGzJsonl(gzPath, (obj) => {
    const word = String(obj.word || "").trim().toLowerCase();
    const pos = mapKaikkiPos(obj.pos);
    if (!word || !pos) return;
    const key = `${pos}:${word}`;
    if (!candidates.has(key)) return;
    if (targetMap.has(key)) return;

    const senses = Array.isArray(obj.senses) ? obj.senses : [];
    const glosses = [];
    for (const s of senses) {
      const tags = Array.isArray(s.tags) ? s.tags.join(" ") : "";
      if (/form-of|alt-of|obsolete|archaic|vulgar|derogatory/i.test(tags)) continue;
      if (Array.isArray(s.glosses)) {
        for (const g of s.glosses) glosses.push(g);
      } else if (typeof s.raw_gloss === "string") {
        glosses.push(s.raw_gloss);
      }
    }
    const clean = normalizeGlossZh(glosses);
    if (!clean) return;
    if (!allowTraditional && TRAD_ONLY_CHARS_RE.test(clean)) return;
    targetMap.set(key, clean);
    hits += 1;
  });
  console.log(`[${label}] extracted ${hits} Chinese glosses`);
}

function normalizeIpa(sounds) {
  if (!Array.isArray(sounds)) return "";
  for (const s of sounds) {
    if (!s || typeof s.ipa !== "string") continue;
    const raw = s.ipa.trim().replace(/\\/g, "/");
    if (!raw || raw.length > 36) continue;
    if (raw.startsWith("/") && raw.endsWith("/")) return raw;
    if (raw.startsWith("[") && raw.endsWith("]")) return `/${raw.slice(1, -1)}/`;
    return `/${raw}/`;
  }
  return "";
}

function isHAspireFromWiki(obj) {
  const sounds = Array.isArray(obj.sounds) ? obj.sounds : [];
  for (const s of sounds) {
    if (Array.isArray(s.tags) && s.tags.some((t) => /aspirat/i.test(String(t)))) return true;
  }
  const headTemplates = Array.isArray(obj.head_templates) ? obj.head_templates : [];
  for (const ht of headTemplates) {
    const args = ht?.args ? Object.values(ht.args).join(" ") : "";
    if (/h\s*aspir/i.test(args) || /\|asp/i.test(String(ht?.expansion || ""))) return true;
  }
  const soundsIpa = normalizeIpa(sounds);
  if (obj.word && String(obj.word).toLowerCase().startsWith("h")) {
    const forms = Array.isArray(obj.forms) ? obj.forms : [];
    for (const f of forms) {
      if (typeof f.form === "string" && /^l[eao]\s+h/i.test(f.form)) return true;
    }
    if (/\s*\/[ʔh]/.test(soundsIpa)) return true;
  }
  return false;
}

function extractFrDef(senses) {
  for (const s of senses) {
    const tags = Array.isArray(s.tags) ? s.tags.join(" ") : "";
    if (tags.includes("form-of") || tags.includes("alt-of")) continue;
    if (BAD_TAG_RE.test(tags)) continue;
    const rawList = Array.isArray(s.glosses) && s.glosses.length > 0 ? s.glosses : s.raw_glosses;
    if (!Array.isArray(rawList) || rawList.length === 0) continue;
    const raw = String(rawList[0] || "");
    const cleaned = cleanWikiText(raw);
    if (!cleaned || cleaned.length < 6) continue;
    if (CJK_RE.test(cleaned)) continue;
    if (BAD_DEF_RE.test(cleaned)) continue;
    // Strip leading domain qualifier in parentheses when followed by real def
    const stripped = cleaned.replace(/^\([^)]{1,24}\)\s*/g, "").trim();
    const chosen = stripped.length >= 6 ? stripped : cleaned;
    if (chosen.length > 135) {
      const sentenceCut = chosen.slice(0, 132).match(/^(.{24,}?)[;:.!?]\s/);
      if (sentenceCut) return `${sentenceCut[1]}.`;
      const cut = truncateAtBoundary(chosen, 128);
      return /[.!?…]$/.test(cut) ? cut : `${cut}…`;
    }
    return chosen;
  }
  return "";
}

function extractFrWikiZhTranslation(obj) {
  const buckets = [];
  if (Array.isArray(obj.translations)) buckets.push(...obj.translations);
  if (Array.isArray(obj.senses)) {
    for (const s of obj.senses) {
      if (Array.isArray(s.translations)) buckets.push(...s.translations);
    }
  }
  const simp = [];
  const other = [];
  for (const tr of buckets) {
    const code = String(tr?.lang_code || tr?.code || "").toLowerCase();
    const lang = String(tr?.lang || "").toLowerCase();
    if (code !== "zh" && code !== "cmn" && code !== "zh-hans" && code !== "zh-cn" && !lang.includes("chinois")) {
      continue;
    }
    const word = cleanWikiText(tr.word || "");
    if (!word || !CJK_RE.test(word)) continue;
    const tags = Array.isArray(tr.tags) ? tr.tags.join(" ") : "";
    if (/traditional|traditionnel/i.test(tags) && !/simplified|simplifi/i.test(tags)) continue;
    if (TRAD_ONLY_CHARS_RE.test(word)) other.push(word);
    else simp.push(word);
  }
  return normalizeGlossZh(simp.length > 0 ? simp : other);
}

async function parseFrWiktionary(gzPath, expectedPos, candidates, infoMap) {
  console.log(`[frwiktionary:${expectedPos}] scanning ${gzPath}`);
  let hits = 0;
  await readGzJsonl(gzPath, (obj) => {
    const word = String(obj.word || "").trim().toLowerCase();
    if (!word) return;
    const key = `${expectedPos}:${word}`;
    if (!candidates.has(key)) return;

    const existing = infoMap.get(key) || { defFr: "", ipa: "", hAspire: false, zhTrans: "", forms: [] };
    const senses = Array.isArray(obj.senses) ? obj.senses : [];
    // Skip entries that are strictly form-of placeholders
    const hasRealSense = senses.some((s) => {
      const tags = Array.isArray(s.tags) ? s.tags.join(" ") : "";
      return !tags.includes("form-of") && !tags.includes("alt-of");
    });
    if (!hasRealSense) return;

    if (!existing.defFr) {
      const def = extractFrDef(senses);
      if (def) {
        existing.defFr = def;
        hits += 1;
      }
    }
    if (!existing.ipa) {
      const ipa = normalizeIpa(obj.sounds);
      if (ipa) existing.ipa = ipa;
    }
    if (!existing.hAspire && isHAspireFromWiki(obj)) {
      existing.hAspire = true;
    }
    if (!existing.zhTrans) {
      const zh = extractFrWikiZhTranslation(obj);
      if (zh) existing.zhTrans = zh;
    }
    if (Array.isArray(obj.forms) && existing.forms.length === 0) {
      existing.forms = obj.forms
        .filter((f) => f && typeof f.form === "string" && Array.isArray(f.tags))
        .slice(0, 12)
        .map((f) => ({ form: f.form.trim().toLowerCase(), tags: f.tags.map(String) }));
    }
    infoMap.set(key, existing);
  });
  console.log(`[frwiktionary:${expectedPos}] extracted ${hits} French definitions`);
}

function streamBz2Lines(bz2Path) {
  const proc = spawn("python", [
    "-c",
    "import bz2, sys\nwith bz2.open(sys.argv[1], 'rt', encoding='utf-8', errors='replace') as f:\n    for line in f:\n        sys.stdout.write(line)",
    bz2Path,
  ], { stdio: ["ignore", "pipe", "pipe"] });
  let stderr = "";
  proc.stderr.on("data", (chunk) => { stderr += chunk.toString(); });
  const done = new Promise((resolve, reject) => {
    proc.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`python bz2 reader exited ${code}: ${stderr}`));
    });
  });
  const rl = readline.createInterface({ input: proc.stdout, crlfDelay: Infinity });
  return { rl, done };
}

async function loadTatoebaPairs(fraPath, cmnPath, linksPath, neededForms) {
  console.log("[tatoeba] loading fra-cmn links");
  const fraToCmn = new Map();
  const neededFraIds = new Set();
  const neededCmnIds = new Set();
  {
    const { rl, done } = streamBz2Lines(linksPath);
    for await (const line of rl) {
      const [fraId, cmnId] = line.split("\t");
      if (!fraId || !cmnId) continue;
      if (!fraToCmn.has(fraId)) fraToCmn.set(fraId, []);
      const arr = fraToCmn.get(fraId);
      if (arr.length < 3) {
        arr.push(cmnId);
        neededFraIds.add(fraId);
        neededCmnIds.add(cmnId);
      }
    }
    await done;
  }
  console.log(`[tatoeba] ${fraToCmn.size} linked French sentence IDs`);

  const cmnTexts = new Map();
  {
    const { rl, done } = streamBz2Lines(cmnPath);
    for await (const line of rl) {
      const parts = line.split("\t");
      if (parts.length < 3) continue;
      const [id, , text] = parts;
      if (!neededCmnIds.has(id)) continue;
      const clean = text.trim();
      if (!clean || !CJK_RE.test(clean)) continue;
      if (clean.length < 4 || clean.length > 52) continue;
      if (/\[[^\]]*\]|\{[^}]*\}|\uFFFD/.test(clean)) continue;
      cmnTexts.set(id, clean);
    }
    await done;
  }

  /** @type {Map<string, Array<{fr: string, zh: string, hit: string, score: number}>>} */
  const formIndex = new Map();
  const tokenRe = /[a-zàâäéèêëîïôöùûüÿçœæ]+(?:-[a-zàâäéèêëîïôöùûüÿçœæ]+)*/gi;
  let sentenceCount = 0;

  {
    const { rl, done } = streamBz2Lines(fraPath);
    for await (const line of rl) {
      const parts = line.split("\t");
      if (parts.length < 3) continue;
      const [id, , textRaw] = parts;
      if (!neededFraIds.has(id)) continue;
      const fr = textRaw.trim();
      if (!fr || fr.length < 16 || fr.length > 98) continue;
      if (CJK_RE.test(fr)) continue;
      if (!/[.!?]$/.test(fr)) continue;
      const words = fr.split(/\s+/);
      if (words.length < 4 || words.length > 14) continue;

      const cmnIds = fraToCmn.get(id) || [];
      let bestZh = "";
      for (const cid of cmnIds) {
        const candidateZh = cmnTexts.get(cid);
        if (!candidateZh) continue;
        if (!bestZh) bestZh = candidateZh;
        if (!TRAD_ONLY_CHARS_RE.test(candidateZh)) {
          bestZh = candidateZh;
          break;
        }
      }
      if (!bestZh) continue;
      // Score prefers natural medium-short declarative sentences with simplified Chinese
      const tradPenalty = TRAD_ONLY_CHARS_RE.test(bestZh) ? 40 : 0;
      const lenPenalty = Math.abs(words.length - 8) * 2;
      const score = 100 - lenPenalty - tradPenalty;

      sentenceCount += 1;
      const seenTokens = new Set();
      let m;
      tokenRe.lastIndex = 0;
      while ((m = tokenRe.exec(fr)) !== null) {
        const hit = m[0];
        const lower = hit.toLowerCase();
        if (!neededForms.has(lower) || seenTokens.has(lower)) continue;
        seenTokens.add(lower);
        let bucket = formIndex.get(lower);
        if (!bucket) {
          bucket = [];
          formIndex.set(lower, bucket);
        }
        if (bucket.length < 6) {
          bucket.push({ fr, zh: bestZh, hit, score });
        } else {
          // Keep highest-scoring examples
          let minIdx = 0;
          for (let i = 1; i < bucket.length; i += 1) {
            if (bucket[i].score < bucket[minIdx].score) minIdx = i;
          }
          if (score > bucket[minIdx].score) {
            bucket[minIdx] = { fr, zh: bestZh, hit, score };
          }
        }
      }
    }
    await done;
  }

  console.log(`[tatoeba] indexed ${sentenceCount} bilingual pairs across ${formIndex.size} forms`);
  return formIndex;
}

function buildNounArticle(lemma, gender, onlyPlural, hAspire) {
  if (onlyPlural && !INVARIABLE_PLURAL_SET.has(lemma)) return "les";
  if (VOWEL_START_RE.test(lemma) || (lemma.startsWith("h") && !hAspire)) {
    return "l'";
  }
  return gender === "f" ? "la" : "le";
}

function inferNounPlural(lemma, rec, wikiForms) {
  if (rec.nounForms.mp && rec.genres.has("m") && !rec.genres.has("f")) return rec.nounForms.mp;
  if (rec.nounForms.fp && rec.genres.has("f") && !rec.genres.has("m")) return rec.nounForms.fp;
  if (rec.nounForms.mp) return rec.nounForms.mp;
  if (rec.nounForms.fp) return rec.nounForms.fp;
  for (const f of wikiForms) {
    if (f.tags.includes("plural") && !f.tags.includes("singular") && VALID_FRENCH_WORD_RE.test(f.form)) {
      return f.form;
    }
  }
  if (/[sxz]$/.test(lemma)) return lemma;
  if (/(?:eau|au|eu)$/.test(lemma)) return `${lemma}x`;
  if (lemma.endsWith("al") && lemma !== "bal" && lemma !== "carnaval" && lemma !== "festival") {
    return `${lemma.slice(0, -2)}aux`;
  }
  return `${lemma}s`;
}

function inferAdjForms(lemma, rec, wikiForms) {
  let ms = rec.adjForms.ms || lemma;
  let fs = rec.adjForms.fs || "";
  let mp = rec.adjForms.mp || "";
  let fp = rec.adjForms.fp || "";

  for (const f of wikiForms) {
    if (!VALID_FRENCH_WORD_RE.test(f.form)) continue;
    const t = new Set(f.tags);
    if (!fs && t.has("feminine") && t.has("singular")) fs = f.form;
    if (!mp && t.has("masculine") && t.has("plural")) mp = f.form;
    if (!fp && t.has("feminine") && t.has("plural")) fp = f.form;
  }

  if (!fs) {
    if (ms.endsWith("e")) fs = ms;
    else if (ms.endsWith("eux")) fs = `${ms.slice(0, -1)}se`;
    else if (ms.endsWith("f")) fs = `${ms.slice(0, -1)}ve`;
    else if (ms.endsWith("er")) fs = `${ms.slice(0, -2)}ère`;
    else if (ms.endsWith("et")) fs = `${ms}te`;
    else fs = `${ms}e`;
  }
  if (!mp) {
    if (/[sx]$/.test(ms)) mp = ms;
    else if (ms.endsWith("eau")) mp = `${ms}x`;
    else if (ms.endsWith("al")) mp = `${ms.slice(0, -2)}aux`;
    else mp = `${ms}s`;
  }
  if (!fp) {
    fp = fs.endsWith("s") ? fs : `${fs}s`;
  }
  return { ms, fs, mp, fp };
}

function pickBestExample(rec, formIndex) {
  let best = null;
  let bestScore = -999;
  for (const form of rec.orthos) {
    const bucket = formIndex.get(form);
    if (!bucket) continue;
    for (const ex of bucket) {
      if (!ex.fr.includes(ex.hit)) continue;
      // Bonus when the exact lemma itself appears in the sentence
      const exactBonus = ex.hit.toLowerCase() === rec.lemma ? 12 : 0;
      const total = ex.score + exactBonus;
      if (total > bestScore) {
        bestScore = total;
        best = ex;
      }
    }
  }
  return best;
}

function formatCompactTuple(entry) {
  if (entry.pos === "noun") {
    // ["n", lemma, freqRank, glossZh, defFr, ipa, exampleFr, exampleZh, exampleHighlight, gender, article, plural, hAspire?1:0]
    return [
      "n",
      entry.lemma,
      entry.freqRank,
      entry.glossZh,
      entry.defFr,
      entry.ipa,
      entry.exampleFr,
      entry.exampleZh,
      entry.exampleHighlight,
      entry.gender,
      entry.article,
      entry.plural,
      entry.hAspire ? 1 : 0,
    ];
  }
  if (entry.pos === "adjective") {
    // ["a", lemma, freqRank, glossZh, defFr, ipa, exampleFr, exampleZh, exampleHighlight, ms, fs, mp, fp]
    return [
      "a",
      entry.lemma,
      entry.freqRank,
      entry.glossZh,
      entry.defFr,
      entry.ipa,
      entry.exampleFr,
      entry.exampleZh,
      entry.exampleHighlight,
      entry.forms.ms,
      entry.forms.fs,
      entry.forms.mp,
      entry.forms.fp,
    ];
  }
  // ["v", lemma, freqRank, glossZh, defFr, ipa, exampleFr, exampleZh, exampleHighlight, conjugationInfinitive || ""]
  return [
    "v",
    entry.lemma,
    entry.freqRank,
    entry.glossZh,
    entry.defFr,
    entry.ipa,
    entry.exampleFr,
    entry.exampleZh,
    entry.exampleHighlight,
    entry.conjugationInfinitive || "",
  ];
}

function licenseHeader(tierLabel) {
  return `/**
 * Auto-generated by scripts/build-vocab-data.mjs — do not edit by hand.
 * Tier: ${tierLabel}
 *
 * Third-party open data attribution:
 * - Lexique 3.83 (http://www.lexique.org/) — CC-BY-SA 4.0
 * - Wiktionary via Kaikki.org (https://kaikki.org/) — CC-BY-SA 4.0
 * - Tatoeba (https://tatoeba.org/) — CC-BY 2.0 FR
 */
`;
}

function writeTierModule(tierId, tierNum, entries) {
  const rows = entries.map(formatCompactTuple);
  const content = `${licenseHeader(`tier${tierNum}`)}import { decodeVocabTuple, type RawVocabTuple } from "./decode";
import type { VocabEntry } from "../types";

const RAW: readonly RawVocabTuple[] = [
${rows.map((r) => `  ${JSON.stringify(r)},`).join("\n")}
];

export const TIER_${tierNum}_ENTRIES: readonly VocabEntry[] = RAW.map((row) =>
  decodeVocabTuple(row, "${tierId}")
);
`;
  const filePath = path.join(OUT_DIR, `${tierId}.ts`);
  writeFileSync(filePath, content, "utf8");
  return Buffer.byteLength(content, "utf8");
}

function writeDecodeAndIndex(tierStats) {
  const decodeContent = `import type { VocabEntry, VocabTier } from "../types";

export type RawNounTuple = readonly [
  "n",
  string,
  number,
  string,
  string,
  string,
  string,
  string,
  string,
  "m" | "f" | "mf",
  "le" | "la" | "l'" | "les",
  string,
  0 | 1,
];

export type RawAdjTuple = readonly [
  "a",
  string,
  number,
  string,
  string,
  string,
  string,
  string,
  string,
  string,
  string,
  string,
  string,
];

export type RawVerbTuple = readonly [
  "v",
  string,
  number,
  string,
  string,
  string,
  string,
  string,
  string,
  string,
];

export type RawVocabTuple = RawNounTuple | RawAdjTuple | RawVerbTuple;

export function decodeVocabTuple(row: RawVocabTuple, tier: VocabTier): VocabEntry {
  const [kind, lemma, freqRank, glossZh, defFr, ipa, exampleFr, exampleZh, exampleHighlight] = row;
  if (kind === "n") {
    const [, , , , , , , , , gender, article, plural, hAspireFlag] = row;
    return {
      id: \`n:\${lemma}\`,
      lemma,
      pos: "noun",
      tier,
      freqRank,
      glossZh,
      defFr,
      ...(ipa ? { ipa } : {}),
      exampleFr,
      exampleZh,
      exampleHighlight,
      gender,
      article,
      plural,
      ...(hAspireFlag === 1 ? { hAspire: true } : {}),
    };
  }
  if (kind === "a") {
    const [, , , , , , , , , ms, fs, mp, fp] = row;
    return {
      id: \`a:\${lemma}\`,
      lemma,
      pos: "adjective",
      tier,
      freqRank,
      glossZh,
      defFr,
      ...(ipa ? { ipa } : {}),
      exampleFr,
      exampleZh,
      exampleHighlight,
      forms: { ms, fs, mp, fp },
    };
  }
  const conjInf = row[9];
  return {
    id: \`v:\${lemma}\`,
    lemma,
    pos: "verb",
    tier,
    freqRank,
    glossZh,
    defFr,
    ...(ipa ? { ipa } : {}),
    exampleFr,
    exampleZh,
    exampleHighlight,
    ...(conjInf ? { conjugationInfinitive: conjInf } : {}),
  };
}
`;
  writeFileSync(path.join(OUT_DIR, "decode.ts"), decodeContent, "utf8");

  const metaLines = tierStats.map(
    (s) => `  {
    id: "${s.id}",
    total: ${s.total},
    noun: ${s.noun},
    adjective: ${s.adjective},
    verb: ${s.verb},
    freqRange: [${s.freqMin}, ${s.freqMax}],
  }`
  );
  const totalAll = tierStats.reduce((sum, s) => sum + s.total, 0);

  const indexContent = `import type { VocabEntry, VocabTier, VocabTierMeta } from "../types";

export const VOCAB_TIER_IDS: readonly VocabTier[] = ["tier1", "tier2", "tier3", "tier4"];

export const VOCAB_TIER_META: readonly VocabTierMeta[] = [
${metaLines.join(",\n")},
];

export const VOCAB_TOTAL_COUNT = ${totalAll};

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
`;
  writeFileSync(path.join(OUT_DIR, "index.ts"), indexContent, "utf8");
}

function balancedSlice(allByPos, totalCap, tierCount) {
  // Aim for roughly 44% nouns, 24% adjectives, 32% verbs while never exceeding available entries.
  const targetN = Math.round(totalCap * 0.44);
  const targetA = Math.round(totalCap * 0.24);
  const targetV = totalCap - targetN - targetA;

  const nouns = allByPos.noun.slice(0, targetN);
  const adjs = allByPos.adjective.slice(0, targetA);
  const verbs = allByPos.verb.slice(0, targetV);

  const selected = [...nouns, ...adjs, ...verbs];
  if (selected.length < totalCap) {
    const used = new Set(selected.map((e) => `${e.pos}:${e.lemma}`));
    const extras = [...allByPos.noun, ...allByPos.adjective, ...allByPos.verb]
      .filter((e) => !used.has(`${e.pos}:${e.lemma}`))
      .sort((a, b) => b.freqScore - a.freqScore);
    selected.push(...extras.slice(0, totalCap - selected.length));
  }

  // Assign global freqRank across selected items by descending freqScore.
  selected.sort((a, b) => b.freqScore - a.freqScore);
  selected.forEach((entry, idx) => {
    entry.freqRank = idx + 1;
  });

  // Partition each POS separately into 4 frequency-ordered buckets so every tier stays balanced.
  const buckets = Array.from({ length: tierCount }, () => []);
  for (const pos of ["noun", "adjective", "verb"]) {
    const group = selected.filter((e) => e.pos === pos).sort((a, b) => a.freqRank - b.freqRank);
    const size = group.length;
    const base = Math.floor(size / tierCount);
    const rem = size % tierCount;
    let cursor = 0;
    for (let t = 0; t < tierCount; t += 1) {
      const take = base + (t < rem ? 1 : 0);
      buckets[t].push(...group.slice(cursor, cursor + take));
      cursor += take;
    }
  }
  for (const b of buckets) {
    b.sort((a, b2) => a.freqRank - b2.freqRank);
  }
  return buckets;
}

async function main() {
  const { cacheDir, targetTotal } = parseArgs(process.argv.slice(2));
  console.log(`[build-vocab] cache=${cacheDir} targetTotal=${targetTotal}`);
  mkdirSync(cacheDir, { recursive: true });
  mkdirSync(OUT_DIR, { recursive: true });

  const [
    lexiquePath,
    zhSimpPath,
    zhTradPath,
    frNounPath,
    frAdjPath,
    frVerbPath,
    tatoebaFraPath,
    tatoebaCmnPath,
    tatoebaLinksPath,
  ] = await Promise.all([
    ensureDownloaded(URLS.lexique, path.join(cacheDir, "Lexique383.tsv")),
    ensureDownloaded(URLS.zhSimp, path.join(cacheDir, "zh-simp-fr.jsonl.gz")),
    ensureDownloaded(URLS.zhTrad, path.join(cacheDir, "zh-trad-fr.jsonl.gz")),
    ensureDownloaded(URLS.frNoun, path.join(cacheDir, "fr-noun.jsonl.gz")),
    ensureDownloaded(URLS.frAdj, path.join(cacheDir, "fr-adj.jsonl.gz")),
    ensureDownloaded(URLS.frVerb, path.join(cacheDir, "fr-verb.jsonl.gz")),
    ensureDownloaded(URLS.tatoebaFra, path.join(cacheDir, "fra_sentences.tsv.bz2")),
    ensureDownloaded(URLS.tatoebaCmn, path.join(cacheDir, "cmn_sentences.tsv.bz2")),
    ensureDownloaded(URLS.tatoebaLinks, path.join(cacheDir, "fra-cmn_links.tsv.bz2")),
  ]);

  const { set: conjugationInfinitives, curated: curatedVerbs } = await loadConjugationInfinitives();
  const hAspireVerbs = loadHAspireVerbs();
  const candidates = await parseLexique(lexiquePath);

  const zhSimpMap = new Map();
  const zhTradMap = new Map();
  await parseZhWiktionary(zhSimpPath, candidates, zhSimpMap, "zhwiktionary-simp", false);
  await parseZhWiktionary(zhTradPath, candidates, zhTradMap, "zhwiktionary-trad", true);

  const frInfoMap = new Map();
  await parseFrWiktionary(frNounPath, "noun", candidates, frInfoMap);
  await parseFrWiktionary(frAdjPath, "adjective", candidates, frInfoMap);
  await parseFrWiktionary(frVerbPath, "verb", candidates, frInfoMap);

  const neededForms = new Set();
  for (const rec of candidates.values()) {
    for (const f of rec.orthos) neededForms.add(f);
  }
  const formIndex = await loadTatoebaPairs(tatoebaFraPath, tatoebaCmnPath, tatoebaLinksPath, neededForms);

  const qualifiedByPos = { noun: [], adjective: [], verb: [] };
  let skippedNoZh = 0;
  let skippedNoFrDef = 0;
  let skippedNoEx = 0;

  for (const [key, rec] of candidates.entries()) {
    const info = frInfoMap.get(key);
    if (!info || !info.defFr) {
      skippedNoFrDef += 1;
      continue;
    }

    let glossZh = "";
    if (rec.pos === "verb" && curatedVerbs.has(rec.lemma)) {
      glossZh = curatedVerbs.get(rec.lemma);
    } else if (zhSimpMap.has(key)) {
      glossZh = zhSimpMap.get(key);
    } else if (info.zhTrans && !TRAD_ONLY_CHARS_RE.test(info.zhTrans)) {
      glossZh = info.zhTrans;
    } else if (zhTradMap.has(key) && !TRAD_ONLY_CHARS_RE.test(zhTradMap.get(key))) {
      glossZh = zhTradMap.get(key);
    }
    if (!glossZh) {
      skippedNoZh += 1;
      continue;
    }

    const ex = pickBestExample(rec, formIndex);
    if (!ex) {
      skippedNoEx += 1;
      continue;
    }

    const base = {
      pos: rec.pos,
      lemma: rec.lemma,
      freqScore: rec.freqScore,
      freqRank: 0,
      glossZh,
      defFr: info.defFr,
      ipa: info.ipa || "",
      exampleFr: ex.fr,
      exampleZh: ex.zh,
      exampleHighlight: ex.hit,
    };

    if (rec.pos === "noun") {
      const hasM = rec.genres.has("m");
      const hasF = rec.genres.has("f");
      const gender = hasM && hasF ? "mf" : hasF ? "f" : "m";
      const onlyPlural =
        rec.nombres.has("p") &&
        !rec.nombres.has("s") &&
        !INVARIABLE_PLURAL_SET.has(rec.lemma) &&
        !rec.lemma.endsWith("s");
      const hAspire = info.hAspire || hAspireVerbs.has(rec.lemma);
      const article = buildNounArticle(rec.lemma, gender, onlyPlural, hAspire);
      const plural = onlyPlural ? rec.lemma : inferNounPlural(rec.lemma, rec, info.forms);
      qualifiedByPos.noun.push({ ...base, gender, article, plural, hAspire });
    } else if (rec.pos === "adjective") {
      const forms = inferAdjForms(rec.lemma, rec, info.forms);
      qualifiedByPos.adjective.push({ ...base, forms });
    } else {
      const conjInf = conjugationInfinitives.has(rec.lemma) ? rec.lemma : "";
      qualifiedByPos.verb.push({ ...base, conjugationInfinitive: conjInf });
    }
  }

  for (const pos of ["noun", "adjective", "verb"]) {
    qualifiedByPos[pos].sort((a, b) => b.freqScore - a.freqScore);
  }
  console.log(
    `[qualified] noun=${qualifiedByPos.noun.length} adj=${qualifiedByPos.adjective.length} verb=${qualifiedByPos.verb.length} (skipped: noFrDef=${skippedNoFrDef}, noZh=${skippedNoZh}, noEx=${skippedNoEx})`
  );

  const buckets = balancedSlice(qualifiedByPos, targetTotal, 4);
  const tierStats = [];
  for (let i = 0; i < 4; i += 1) {
    const id = `tier${i + 1}`;
    const list = buckets[i];
    const bytes = writeTierModule(id, i + 1, list);
    const stat = {
      id,
      total: list.length,
      noun: list.filter((e) => e.pos === "noun").length,
      adjective: list.filter((e) => e.pos === "adjective").length,
      verb: list.filter((e) => e.pos === "verb").length,
      freqMin: list[0]?.freqRank ?? 0,
      freqMax: list[list.length - 1]?.freqRank ?? 0,
    };
    tierStats.push(stat);
    console.log(
      `[write] ${id}.ts bytes=${bytes} total=${stat.total} (n=${stat.noun}, a=${stat.adjective}, v=${stat.verb}) rank=${stat.freqMin}-${stat.freqMax}`
    );
  }
  writeDecodeAndIndex(tierStats);
  console.log("[build-vocab] done!");
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
