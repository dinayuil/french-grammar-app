/**
 * Explicit linguistic overrides and classification rules for French verbs.
 * Covers 100% of third-group verbs in `french-verbs-list` plus injected core verbs,
 * misclassified entries, `-eler`/`-eter` splits, auxiliaries, h aspiré,
 * always-pronominal verbs, and impersonal verbs.
 */

export const SKIP_LEXICON_ARTIFACTS: ReadonlySet<string> = new Set([
  "fiche",
  "embatre",
  "amuïr",
  "en approcher",
  "en contrebalancer",
  "en débarrasser",
  "en ficher",
  "en fouir",
  "en féliciter",
  "en inquiéter",
  "en occuper",
  "en rappeler",
  "en tirer",
  "en trouver",
  "te baigner",
  "entr'aimer",
  "entr'égorger",
]);

/** Verbs that `french-verbs-list` puts in 3rd group but conjugate regularly in 2nd group (-iss-). */
export const RECLASSIFY_TO_GROUP2: ReadonlySet<string> = new Set([
  "désassortir",
  "impartir",
]);

/** `-eler` verbs that take grave accent `è` (model `peler`) instead of doubling `ll` (model `appeler`). */
export const PELER_VERBS: ReadonlySet<string> = new Set([
  "agneler",
  "celer",
  "ciseler",
  "congeler",
  "déceler",
  "décongeler",
  "dégeler",
  "démanteler",
  "écarteler",
  "geler",
  "harceler",
  "marteler",
  "modeler",
  "peler",
  "receler",
  "recongeler",
  "regeler",
  "remodeler",
  "surgeler",
]);

/** `-eter` verbs that take grave accent `è` (model `acheter`) instead of doubling `tt` (model `jeter`). */
export const ACHETER_VERBS: ReadonlySet<string> = new Set([
  "acheter",
  "bégueter",
  "corseter",
  "crocheter",
  "fileter",
  "fureter",
  "haleter",
  "préacheter",
  "racheter",
]);

/**
 * Exact third-group (and aux) model assignments.
 * Suffix rules below handle the remaining compounds (`-tendre`, `-duire`, `-eindre`, etc.).
 */
export const EXACT_MODEL_MAP: Readonly<Record<string, string>> = {
  // Auxiliaries
  être: "être",
  avoir: "avoir",

  // 2nd group special
  haïr: "haïr",
  "entre-haïr": "haïr",

  // 3rd group -er
  aller: "aller",

  // 3rd group -ir
  tenir: "tenir",
  abstenir: "tenir",
  appartenir: "tenir",
  contenir: "tenir",
  détenir: "tenir",
  entretenir: "tenir",
  maintenir: "tenir",
  obtenir: "tenir",
  retenir: "tenir",
  soutenir: "tenir",

  venir: "venir",
  advenir: "venir",
  circonvenir: "venir",
  contrevenir: "venir",
  convenir: "venir",
  devenir: "venir",
  disconvenir: "venir",
  intervenir: "venir",
  obvenir: "venir",
  parvenir: "venir",
  prévenir: "venir",
  provenir: "venir",
  redevenir: "venir",
  revenir: "venir",
  souvenir: "venir",
  subvenir: "venir",
  survenir: "venir",

  acquérir: "acquérir",
  conquérir: "acquérir",
  enquérir: "acquérir",
  reconquérir: "acquérir",
  requérir: "acquérir",

  sentir: "sentir",
  consentir: "sentir",
  pressentir: "sentir",
  ressentir: "sentir",
  mentir: "sentir",
  démentir: "sentir",
  partir: "sentir",
  départir: "sentir",
  repartir: "sentir",
  sortir: "sentir",
  ressortir: "sentir",
  repentir: "sentir",

  dormir: "dormir",
  endormir: "dormir",
  rendormir: "dormir",

  servir: "servir",
  desservir: "servir",
  resservir: "servir",

  vêtir: "vêtir",
  dévêtir: "vêtir",
  revêtir: "vêtir",

  ouvrir: "ouvrir",
  entrouvrir: "ouvrir",
  rentrouvrir: "ouvrir",
  rouvrir: "ouvrir",
  couvrir: "ouvrir",
  découvrir: "ouvrir",
  recouvrir: "ouvrir",
  redécouvrir: "ouvrir",
  offrir: "ouvrir",
  souffrir: "ouvrir",

  cueillir: "cueillir",
  accueillir: "cueillir",
  recueillir: "cueillir",

  assaillir: "assaillir",
  tressaillir: "assaillir",
  saillir: "assaillir",
  défaillir: "assaillir",

  faillir: "faillir",

  bouillir: "bouillir",
  débouillir: "bouillir",

  courir: "courir",
  accourir: "courir",
  concourir: "courir",
  discourir: "courir",
  encourir: "courir",
  parcourir: "courir",
  recourir: "courir",
  secourir: "courir",

  mourir: "mourir",
  fuir: "fuir",
  enfuir: "fuir",
  gésir: "gésir",
  ouïr: "ouïr",

  // 3rd group -oir
  recevoir: "recevoir",
  apercevoir: "recevoir",
  concevoir: "recevoir",
  décevoir: "recevoir",
  entrapercevoir: "recevoir",
  percevoir: "recevoir",

  devoir: "devoir",
  redevoir: "devoir",

  voir: "voir",
  entrevoir: "voir",
  revoir: "voir",
  prévoir: "prévoir",
  pourvoir: "pourvoir",
  dépourvoir: "pourvoir",
  repourvoir: "pourvoir",

  savoir: "savoir",
  pouvoir: "pouvoir",
  vouloir: "vouloir",
  revouloir: "vouloir",

  valoir: "valoir",
  équivaloir: "valoir",
  revaloir: "valoir",
  prévaloir: "prévaloir",

  falloir: "falloir",
  pleuvoir: "pleuvoir",
  repleuvoir: "pleuvoir",

  mouvoir: "mouvoir",
  émouvoir: "émouvoir",
  promouvoir: "émouvoir",

  asseoir: "asseoir",
  rasseoir: "asseoir",
  surseoir: "surseoir",
  échoir: "échoir",
  déchoir: "déchoir",

  // 3rd group -re
  rompre: "rompre",
  corrompre: "rompre",
  interrompre: "rompre",

  prendre: "prendre",
  apprendre: "prendre",
  comprendre: "prendre",
  désapprendre: "prendre",
  entreprendre: "prendre",
  rapprendre: "prendre",
  réapprendre: "prendre",
  reprendre: "prendre",
  surprendre: "prendre",

  battre: "battre",
  abattre: "battre",
  combattre: "battre",
  contrebattre: "battre",
  débattre: "battre",
  embattre: "battre",
  rabattre: "battre",
  rebattre: "battre",
  soubattre: "battre",

  mettre: "mettre",
  admettre: "mettre",
  commettre: "mettre",
  compromettre: "mettre",
  décommettre: "mettre",
  démettre: "mettre",
  émettre: "mettre",
  mainmettre: "mettre",
  omettre: "mettre",
  permettre: "mettre",
  promettre: "mettre",
  réadmettre: "mettre",
  remettre: "mettre",
  retransmettre: "mettre",
  soumettre: "mettre",
  transmettre: "mettre",

  dire: "dire",
  redire: "dire",
  contredire: "interdire",
  dédire: "interdire",
  interdire: "interdire",
  médire: "interdire",
  prédire: "interdire",
  maudire: "maudire",

  faire: "faire",
  contrefaire: "faire",
  défaire: "faire",
  méfaire: "faire",
  parfaire: "faire",
  redéfaire: "faire",
  refaire: "faire",
  satisfaire: "faire",
  surfaire: "faire",

  nuire: "nuire",
  luire: "nuire",
  reluire: "nuire",

  écrire: "écrire",
  circonscrire: "écrire",
  décrire: "écrire",
  inscrire: "écrire",
  prescrire: "écrire",
  proscrire: "écrire",
  récrire: "écrire",
  réécrire: "écrire",
  réinscrire: "écrire",
  retranscrire: "écrire",
  souscrire: "écrire",
  transcrire: "écrire",

  lire: "lire",
  élire: "lire",
  réélire: "lire",
  relire: "lire",

  boire: "boire",
  reboire: "boire",

  croire: "croire",
  mécroire: "croire",

  naître: "naître",
  renaître: "naître",

  croître: "croître",
  accroître: "accroître",
  décroître: "accroître",
  recroître: "accroître",

  plaire: "plaire",
  complaire: "plaire",
  déplaire: "plaire",
  taire: "taire",

  vivre: "vivre",
  revivre: "vivre",
  survivre: "vivre",

  suivre: "suivre",
  poursuivre: "suivre",

  rire: "rire",
  sourire: "rire",

  suffire: "suffire",
  confire: "confire",
  déconfire: "confire",
  circoncire: "circoncire",

  conclure: "conclure",
  exclure: "conclure",
  inclure: "inclure",
  occlure: "inclure",

  coudre: "coudre",
  découdre: "coudre",
  recoudre: "coudre",

  moudre: "moudre",
  émoudre: "moudre",
  remoudre: "moudre",

  résoudre: "résoudre",
  absoudre: "absoudre",
  dissoudre: "absoudre",
  redissoudre: "absoudre",

  vaincre: "vaincre",
  convaincre: "vaincre",

  traire: "traire",
  abstraire: "traire",
  braire: "traire",
  distraire: "traire",
  extraire: "traire",
  raire: "traire",
  rentraire: "traire",
  retraire: "traire",
  soustraire: "traire",

  clore: "clore",
  déclore: "clore",
  éclore: "clore",
  enclore: "clore",

  paître: "paître",
  repaître: "paître",

  frire: "frire",
  bruire: "bruire",

  // Slang/colloquial verb present in french-verbs-list (je fous, il fout, nous foutons, foutu)
  foutre: "rendre",
};

/** Suffix rules for third-group verbs not listed directly above. */
export const THIRD_GROUP_SUFFIX_RULES: ReadonlyArray<readonly [string, string]> = [
  ["aindre", "peindre"],
  ["eindre", "peindre"],
  ["oindre", "peindre"],
  ["uire", "conduire"],
  ["aître", "connaître"],
  ["dre", "rendre"],
];

/** Verbs taking strictly `être` in compound tenses (when not pronominal). */
export const ETRE_AUX_VERBS: ReadonlySet<string> = new Set([
  "aller",
  "arriver",
  "décéder",
  "devenir",
  "échoir",
  "éclore",
  "intervenir",
  "mourir",
  "naître",
  "obvenir",
  "partir",
  "parvenir",
  "provenir",
  "redevenir",
  "renaître",
  "repartir",
  "rester",
  "retomber",
  "revenir",
  "survenir",
  "tomber",
  "venir",
  "advenir",
]);

/** Verbs taking either `être` (intransitive) or `avoir` (transitive / different meaning). */
export const BOTH_AUX_VERBS: ReadonlySet<string> = new Set([
  "accourir",
  "apparaître",
  "convenir",
  "demeurer",
  "descendre",
  "disparaître",
  "échouer",
  "entrer",
  "expirer",
  "monter",
  "paraître",
  "passer",
  "redescendre",
  "remonter",
  "rentrer",
  "repasser",
  "ressortir",
  "retourner",
  "sortir",
]);

/** Verified French verbs beginning with h aspiré (block elision of je/me/te/se/que). */
export const H_ASPIRE_VERBS: ReadonlySet<string> = new Set([
  "hâbler",
  "hacher",
  "hachurer",
  "hacker",
  "haïr",
  "haler",
  "hâler",
  "haleter",
  "hancher",
  "handicaper",
  "hanter",
  "happer",
  "haranguer",
  "harasser",
  "harceler",
  "harder",
  "harnacher",
  "harponner",
  "hasarder",
  "hâter",
  "haubaner",
  "hausser",
  "haver",
  "hennir",
  "hérisser",
  "héroïser",
  "herser",
  "heurter",
  "hocher",
  "hoqueter",
  "houer",
  "huer",
  "hurler",
]);

/** Verbs that are essentially pronominal (always conjugated with se / s'). */
export const ALWAYS_PRONOMINAL_VERBS: ReadonlySet<string> = new Set([
  "abstenir",
  "agenouiller",
  "blottir",
  "désister",
  "écrier",
  "écrouler",
  "efforcer",
  "emparer",
  "empresser",
  "enfuir",
  "enquérir",
  "évader",
  "évanouir",
  "exclamer",
  "méfier",
  "moquer",
  "obstiner",
  "repentir",
  "souvenir",
  "suicider",
]);

/** Impersonal verbs (3rd person singular only; cannot be pronominal). */
export const IMPERSONAL_VERBS: ReadonlySet<string> = new Set([
  "falloir",
  "pleuvoir",
  "repleuvoir",
  "neiger",
  "grêler",
  "tonner",
  "bruiner",
  "venter",
]);

/** Verbs that cannot be used in pronominal form. */
export const NO_PRONOMINAL_VERBS: ReadonlySet<string> = new Set([
  "être",
  "avoir",
  "pouvoir",
  "falloir",
  "pleuvoir",
  "repleuvoir",
  "neiger",
  "grêler",
  "tonner",
  "bruiner",
  "venter",
  "gésir",
  "ouïr",
  "échoir",
  "bruire",
  "aller",
  "arriver",
  "rester",
  "venir",
  "revenir",
  "devenir",
  "partir",
  "mourir",
  "naître",
]);

/** Additional verbs to guarantee in the lexicon even if absent from `french-verbs-list`. */
export const INJECTED_VERBS: ReadonlyArray<{
  infinitive: string;
  group: "aux" | 1 | 2 | 3;
}> = [
  { infinitive: "être", group: "aux" },
  { infinitive: "avoir", group: "aux" },
  { infinitive: "souvenir", group: 3 },
  { infinitive: "maudire", group: 3 },
  { infinitive: "déchoir", group: 3 },
  { infinitive: "échoir", group: 3 },
  { infinitive: "surseoir", group: 3 },
  { infinitive: "bruire", group: 3 },
  { infinitive: "enquérir", group: 3 },
  { infinitive: "repentir", group: 3 },
  { infinitive: "enfuir", group: 3 },
  { infinitive: "abstenir", group: 3 },
  { infinitive: "dédire", group: 3 },
  { infinitive: "promouvoir", group: 3 },
  { infinitive: "redevoir", group: 3 },
  { infinitive: "méfier", group: 1 },
  { infinitive: "moquer", group: 1 },
  { infinitive: "évanouir", group: 2 },
  { infinitive: "emparer", group: 1 },
  { infinitive: "efforcer", group: 1 },
  { infinitive: "écrier", group: 1 },
  { infinitive: "évader", group: 1 },
  { infinitive: "agenouiller", group: 1 },
  { infinitive: "blottir", group: 2 },
  { infinitive: "désister", group: 1 },
  { infinitive: "écrouler", group: 1 },
  { infinitive: "empresser", group: 1 },
  { infinitive: "exclamer", group: 1 },
  { infinitive: "obstiner", group: 1 },
  { infinitive: "suicider", group: 1 },
  { infinitive: "neiger", group: 1 },
  { infinitive: "grêler", group: 1 },
  { infinitive: "tonner", group: 1 },
  { infinitive: "bruiner", group: 1 },
  { infinitive: "venter", group: 1 },
];
