import { useEffect, useMemo, useRef, useState } from "react";
import { getDailyVerbTeaser } from "../conjugation/daily";
import {
  ALPHABET_LETTERS,
  ALL_VERBS,
  CORE_VERBS,
  MODEL_BY_ID,
  MODEL_LIST,
  VERBS_BY_LETTER,
  VERBS_BY_MODEL,
  VERB_BY_INFINITIVE,
} from "../conjugation/lexicon";
import type { PracticeConfig } from "../conjugation/practice";
import { reverseLookup, searchVerbs } from "../conjugation/search";
import type { ConjugationState, DailyVerbPool, DailyVerbRecord } from "../conjugation/storage";
import { MOODS, TENSE_BY_KEY } from "../conjugation/tenses";
import type { TenseKey, VerbEntry, VerbGroup } from "../conjugation/types";
import { useLocale } from "../i18n/LocaleProvider";
import { formatDate, formatNumber } from "../i18n/format";
import { SearchIcon, StarIcon } from "../components/icons";
import { LexiconModeSwitch } from "../components/LexiconModeSwitch";
import { ConjugationTableView } from "./ConjugationTableView";
import { ConjugationPracticeView } from "./ConjugationPracticeView";
import type { ConjugationQuestion } from "../conjugation/practice";
import type { StudyKind } from "../engine";

type HubTab = "models" | "core" | "all" | "saved";
type GroupFilter = "all" | VerbGroup;

interface Props {
  state: ConjugationState;
  soundEnabled: boolean;
  query: string;
  onQueryChange: (q: string) => void;
  subview: "hub" | "detail" | "practice";
  activeVerb?: string;
  activePronominal?: boolean;
  highlightTense?: TenseKey;
  autoStartPractice?: boolean;
  practiceTargetKind?: "verb" | "mistakes";
  practiceNonce?: number;
  dailyEntry?: VerbEntry;
  dailyRecord?: DailyVerbRecord;
  returnToVocab?: boolean;
  onSwitchToVocab?: () => void;
  onReturnToVocab?: () => void;
  onBackToHome?: () => void;
  onRerollDaily?: () => void;
  onChangeDailyPool?: (pool: DailyVerbPool) => void;
  onMarkDailyStudied?: (infinitive: string) => void;
  onNavigate: (next: {
    subview: "hub" | "detail" | "practice";
    verb?: string;
    pronominal?: boolean;
    highlightTense?: TenseKey;
    autoStartPractice?: boolean;
    practiceNonce?: number;
  }) => void;
  onUpdatePrefs: (patch: Partial<ConjugationState["prefs"]>) => void;
  onToggleBookmark: (infinitive: string) => void;
  onRecordRecent: (infinitive: string) => void;
  onRecordResult: (q: ConjugationQuestion, correct: boolean) => void;
  onClearMistakes: () => void;
  onAwardXp: (itemKey: string) => void;
  onSessionComplete?: () => void;
  onStudyTick?: (kind: StudyKind, seconds: number) => void;
}

const PAGE_SIZE = 60;

export function ConjugationView({
  state,
  soundEnabled,
  query,
  onQueryChange,
  subview,
  activeVerb,
  activePronominal,
  highlightTense,
  autoStartPractice,
  practiceTargetKind,
  practiceNonce,
  dailyEntry,
  dailyRecord,
  returnToVocab,
  onSwitchToVocab,
  onReturnToVocab,
  onBackToHome,
  onRerollDaily,
  onChangeDailyPool,
  onMarkDailyStudied,
  onNavigate,
  onUpdatePrefs,
  onToggleBookmark,
  onRecordRecent,
  onRecordResult,
  onClearMistakes,
  onAwardXp,
  onSessionComplete,
  onStudyTick,
}: Props) {
  const { locale, t } = useLocale();
  const [hubTab, setHubTab] = useState<HubTab>("models");
  const [groupFilter, setGroupFilter] = useState<GroupFilter>("all");
  const [selectedLetter, setSelectedLetter] = useState<string>("A");
  const [visibleLimit, setVisibleLimit] = useState(PAGE_SIZE);
  const [practiceLaunch, setPracticeLaunch] = useState<{
    config: PracticeConfig;
    autoStart: boolean;
    nonce: number;
    fromExternalNonce?: number;
  } | null>(null);
  const previousLocaleRef = useRef(locale);

  useEffect(() => {
    if (previousLocaleRef.current === locale) return;
    previousLocaleRef.current = locale;
    if (query !== "") onQueryChange("");
  }, [locale, query, onQueryChange]);

  const trimmedQuery = query.trim();

  const searchResults = useMemo(
    () => (trimmedQuery ? searchVerbs(trimmedQuery, locale, 24) : []),
    [trimmedQuery, locale]
  );

  const reverseResults = useMemo(
    () => (trimmedQuery ? reverseLookup(trimmedQuery, 18) : []),
    [trimmedQuery]
  );

  const filteredModels = useMemo(
    () =>
      MODEL_LIST.filter((m) => (groupFilter === "all" ? true : m.group === groupFilter)),
    [groupFilter]
  );

  const filteredCore = useMemo(
    () =>
      CORE_VERBS.filter((v) => (groupFilter === "all" ? true : v.group === groupFilter)),
    [groupFilter]
  );

  const filteredAllByLetter = useMemo(() => {
    const base = VERBS_BY_LETTER.get(selectedLetter) ?? [];
    return base.filter((v) => (groupFilter === "all" ? true : v.group === groupFilter));
  }, [selectedLetter, groupFilter]);

  const openVerbTable = (
    infinitive: string,
    pronominal?: boolean,
    tenseKey?: TenseKey
  ) => {
    onRecordRecent(infinitive);
    onMarkDailyStudied?.(infinitive);
    // If jumping to a literary tense from reverse lookup, auto-expand full table + literary tenses.
    if (tenseKey) {
      const meta = TENSE_BY_KEY[tenseKey];
      const patch: Partial<ConjugationState["prefs"]> = {};
      if (meta.tier !== "core") patch.tableScope = "all";
      if (meta.tier === "literary") patch.showLiterary = true;
      if (Object.keys(patch).length > 0) onUpdatePrefs(patch);
    }
    onNavigate({
      subview: "detail",
      verb: infinitive,
      pronominal,
      highlightTense: tenseKey,
    });
  };

  const launchPractice = (config: PracticeConfig, autoStart: boolean) => {
    setPracticeLaunch((prev) => ({
      config,
      autoStart,
      nonce: (prev?.nonce ?? 0) + 1,
      fromExternalNonce: practiceNonce,
    }));
    onNavigate({ subview: "practice" });
  };

  const openVerbPractice = (
    infinitive: string,
    pronominal = false,
    aux?: "avoir" | "etre"
  ) => {
    launchPractice(
      {
        target: { kind: "verb", infinitive, pronominal, aux },
        tenseScope: state.prefs.practiceScope,
        customTenses: state.prefs.practiceCustomTenses,
        format: state.prefs.practiceFormat,
        count: state.prefs.practiceCount,
      },
      true
    );
  };

  // ---- DETAIL SUBVIEW ----
  if (subview === "detail" && activeVerb) {
    const entry = VERB_BY_INFINITIVE.get(activeVerb);
    if (entry) {
      return (
        <ConjugationTableView
          key={`${entry.infinitive}:${activePronominal ? "p" : "n"}:${highlightTense ?? ""}`}
          entry={entry}
          initialPronominal={activePronominal}
          highlightTense={highlightTense}
          bookmarked={state.bookmarks.includes(entry.infinitive)}
          prefs={state.prefs}
          onUpdatePrefs={onUpdatePrefs}
          onToggleBookmark={onToggleBookmark}
          onBack={() =>
            returnToVocab && onReturnToVocab
              ? onReturnToVocab()
              : onNavigate({ subview: "hub" })
          }
          backLabel={returnToVocab ? t("vocab.action.backToHub") : undefined}
          onOpenVerb={(inf, pron) => openVerbTable(inf, pron)}
          onPracticeVerb={(inf, pron, aux) => openVerbPractice(inf, pron, aux)}
          onStudyTick={onStudyTick}
        />
      );
    }
  }

  // ---- PRACTICE SUBVIEW ----
  if (subview === "practice") {
    const effectivePracticeLaunch =
      practiceNonce !== undefined &&
      practiceLaunch?.fromExternalNonce !== practiceNonce &&
      (practiceTargetKind === "mistakes" || activeVerb)
        ? {
            config: {
              target:
                practiceTargetKind === "mistakes"
                  ? ({ kind: "mistakes" } as const)
                  : {
                      kind: "verb" as const,
                      infinitive: activeVerb!,
                      pronominal: Boolean(activePronominal),
                    },
              tenseScope: state.prefs.practiceScope,
              customTenses: state.prefs.practiceCustomTenses,
              format: state.prefs.practiceFormat,
              count: state.prefs.practiceCount,
            },
            autoStart: Boolean(autoStartPractice),
            nonce: practiceNonce,
          }
        : practiceLaunch;
    return (
      <ConjugationPracticeView
        key={effectivePracticeLaunch?.nonce ?? 0}
        state={state}
        soundEnabled={soundEnabled}
        initialConfig={effectivePracticeLaunch?.config ?? null}
        autoStart={effectivePracticeLaunch?.autoStart ?? false}
        onUpdatePrefs={onUpdatePrefs}
        onRecordResult={onRecordResult}
        onAwardXp={onAwardXp}
        onSessionComplete={onSessionComplete}
        onOpenTable={(inf, pron, tk) => openVerbTable(inf, pron, tk)}
        onBack={() => (onBackToHome ? onBackToHome() : onNavigate({ subview: "hub" }))}
        onStudyTick={onStudyTick}
      />
    );
  }

  const mistakes = Object.values(state.mistakes);

  const renderVerbRow = (entry: VerbEntry, preferPronominal = false) => {
    const model = MODEL_BY_ID[entry.modelId];
    const mastery = state.mastery[entry.infinitive];
    const rate =
      mastery && mastery.attempts > 0
        ? Math.round((mastery.correct / mastery.attempts) * 100)
        : null;
    const bookmarked = state.bookmarks.includes(entry.infinitive);

    return (
      <div key={entry.infinitive} className="conj-verb-row">
        <div className="conj-verb-info">
          <div className="conj-verb-line">
            <button
              type="button"
              className="conj-verb-link"
              onClick={() =>
                openVerbTable(entry.infinitive, preferPronominal || entry.alwaysPronominal)
              }
            >
              {entry.displayInfinitive}
            </button>
            {bookmarked && <StarIcon filled className="conj-inline-star" />}
            <span className="conj-mini-tag">
              #{model.number} {model.infinitive}
            </span>
          </div>
          <div className="conj-verb-sub">
            {locale === "zh-CN" && entry.glossZh && <span>{entry.glossZh}</span>}
            {rate !== null && mastery && (
              <span className="conj-mastery-tag">
                {t("conj.saved.mastery", {
                  rate,
                  correct: mastery.correct,
                  attempts: mastery.attempts,
                })}
              </span>
            )}
          </div>
        </div>
        <div className="conj-row-actions">
          <button
            type="button"
            className="btn btn-secondary btn-small"
            onClick={() =>
              openVerbTable(entry.infinitive, preferPronominal || entry.alwaysPronominal)
            }
          >
            {t("conj.action.study")}
          </button>
          <button
            type="button"
            className="btn btn-primary btn-small"
            onClick={() =>
              openVerbPractice(entry.infinitive, preferPronominal || Boolean(entry.alwaysPronominal))
            }
          >
            {t("conj.action.practice")}
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="conj-hub">
      {onSwitchToVocab && (
        <LexiconModeSwitch
          mode="conjugation"
          onChange={(m) => m === "vocab" && onSwitchToVocab()}
        />
      )}
      <header className="conj-hub-header">
        <div>
          <h1 className="conj-title">{t("conj.title")}</h1>
          <p className="conj-subtitle">
            {t("conj.subtitle")} ·{" "}
            {t("conj.badge.lexiconCount", { count: formatNumber(locale, ALL_VERBS.length) })}
          </p>
        </div>
      </header>

      <div className="conj-search-wrap">
        <SearchIcon className="search-icon" />
        <input
          type="search"
          className="library-search conj-search-input"
          value={query}
          aria-label={t("conj.search.label")}
          placeholder={t("conj.search.placeholder")}
          onChange={(e) => onQueryChange(e.target.value)}
        />
        {query && (
          <button
            type="button"
            className="conj-search-clear"
            aria-label={t("conj.search.clear")}
            onClick={() => onQueryChange("")}
          >
            ×
          </button>
        )}
      </div>

      {trimmedQuery ? (
        <div className="conj-search-results">
          {searchResults.length === 0 && reverseResults.length === 0 ? (
            <p className="conj-empty-msg">{t("conj.search.empty")}</p>
          ) : (
            <>
              {searchResults.length > 0 && (
                <section className="conj-result-section">
                  <h2 className="conj-result-heading">{t("conj.search.infinitives")}</h2>
                  <div className="conj-verb-list">
                    {searchResults.map((hit) => renderVerbRow(hit.entry, hit.preferPronominal))}
                  </div>
                </section>
              )}

              {reverseResults.length > 0 && (
                <section className="conj-result-section">
                  <h2 className="conj-result-heading">{t("conj.search.reverse")}</h2>
                  <div className="conj-reverse-list">
                    {reverseResults.map((hit) => {
                      const meta = TENSE_BY_KEY[hit.tenseKey];
                      const personText =
                        meta.mood === "imperatif"
                          ? t(
                              `conj.person.imp.${hit.personIndex}` as
                                | "conj.person.imp.0"
                                | "conj.person.imp.1"
                                | "conj.person.imp.2"
                            )
                          : meta.mood === "participe" || meta.mood === "infinitif"
                            ? ""
                            : t(
                                `conj.person.${hit.personIndex}` as
                                  | "conj.person.0"
                                  | "conj.person.1"
                                  | "conj.person.2"
                                  | "conj.person.3"
                                  | "conj.person.4"
                                  | "conj.person.5"
                              );
                      return (
                        <button
                          key={`${hit.entry.infinitive}|${hit.tenseKey}|${hit.personIndex}|${hit.form}`}
                          type="button"
                          className="conj-reverse-item"
                          onClick={() =>
                            openVerbTable(hit.entry.infinitive, hit.pronominal, hit.tenseKey)
                          }
                        >
                          <div className="conj-reverse-left">
                            <span className="conj-reverse-form">{hit.form}</span>
                            <span className="conj-reverse-arrow">→</span>
                            <strong>{hit.entry.displayInfinitive}</strong>
                            {!hit.exactAccent && (
                              <span className="conj-mini-tag">{t("conj.search.accentHint")}</span>
                            )}
                          </div>
                          <div className="conj-reverse-meta">
                            <span>{t(MOODS.find((m) => m.id === meta.mood)!.labelKey)}</span> ·{" "}
                            <span>{t(meta.labelKey)}</span>
                            {personText ? ` · ${personText}` : ""}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}
            </>
          )}
        </div>
      ) : (
        <>
          {dailyEntry && dailyRecord && (
            <section className="conj-daily-card" aria-label={t("conj.daily.title")}>
              <div className="conj-daily-head">
                <div className="conj-daily-meta">
                  <span className="conj-daily-kicker">{t("conj.daily.title")}</span>
                  <span className="conj-daily-date">
                    {formatDate(locale, `${dailyRecord.date}T00:00:00`, {
                      month: "2-digit",
                      day: "2-digit",
                    })}
                  </span>
                  {dailyRecord.practiced ? (
                    <span className="conj-daily-status is-done">
                      {t("conj.daily.status.practiced")}
                    </span>
                  ) : dailyRecord.studied ? (
                    <span className="conj-daily-status is-seen">
                      {t("conj.daily.status.studied")}
                    </span>
                  ) : null}
                </div>
                {onChangeDailyPool && (
                  <div
                    className="conj-daily-pool"
                    role="group"
                    aria-label={t("conj.daily.poolAria")}
                  >
                    <button
                      type="button"
                      className={`conj-daily-pool-btn${state.prefs.dailyPool === "models" ? " is-active" : ""}`}
                      aria-pressed={state.prefs.dailyPool === "models"}
                      onClick={() => onChangeDailyPool("models")}
                    >
                      {t("conj.daily.pool.models")}
                    </button>
                    <button
                      type="button"
                      className={`conj-daily-pool-btn${state.prefs.dailyPool === "curated" ? " is-active" : ""}`}
                      aria-pressed={state.prefs.dailyPool === "curated"}
                      onClick={() => onChangeDailyPool("curated")}
                    >
                      {t("conj.daily.pool.curated")}
                    </button>
                    <button
                      type="button"
                      className={`conj-daily-pool-btn${state.prefs.dailyPool === "all" ? " is-active" : ""}`}
                      aria-pressed={state.prefs.dailyPool === "all"}
                      onClick={() => onChangeDailyPool("all")}
                    >
                      {t("conj.daily.pool.all")}
                    </button>
                  </div>
                )}
              </div>

              {(() => {
                const model = MODEL_BY_ID[dailyEntry.modelId];
                const teaser = getDailyVerbTeaser(dailyEntry);
                return (
                  <div className="conj-daily-body">
                    <div className="conj-daily-title-row">
                      <button
                        type="button"
                        className="conj-daily-verb"
                        onClick={() =>
                          openVerbTable(dailyEntry.infinitive, dailyEntry.alwaysPronominal)
                        }
                      >
                        {dailyEntry.displayInfinitive}
                      </button>
                      <span className="conj-mini-tag">
                        {t("conj.badge.model", { num: model.number, name: model.infinitive })}
                      </span>
                    </div>
                    {locale === "zh-CN" && dailyEntry.glossZh && (
                      <p className="conj-daily-gloss">{dailyEntry.glossZh}</p>
                    )}
                    <p className="conj-daily-teaser">
                      {teaser.presentSnippets.join(" · ")}
                      {teaser.participle
                        ? ` · ${t("conj.daily.teaserPp", { pp: teaser.participle })}`
                        : ""}
                    </p>
                  </div>
                );
              })()}

              <div className="conj-daily-actions">
                <button
                  type="button"
                  className="btn btn-secondary btn-small"
                  onClick={() =>
                    openVerbTable(dailyEntry.infinitive, dailyEntry.alwaysPronominal)
                  }
                >
                  {t("conj.daily.study")}
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-small"
                  onClick={() =>
                    openVerbPractice(
                      dailyEntry.infinitive,
                      Boolean(dailyEntry.alwaysPronominal)
                    )
                  }
                >
                  {t("conj.daily.practice")}
                </button>
                {onRerollDaily && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-small conj-daily-reroll-btn"
                    aria-label={t("conj.daily.rerollAria")}
                    onClick={onRerollDaily}
                  >
                    {t("conj.daily.reroll")}
                  </button>
                )}
              </div>
            </section>
          )}

          <section className="conj-quick-actions">
            <button
              type="button"
              className="btn btn-primary conj-quick-btn"
              onClick={() =>
                launchPractice(
                  {
                    target: { kind: "core" },
                    tenseScope: "core",
                    format: state.prefs.practiceFormat,
                    count: 10,
                  },
                  true
                )
              }
            >
              {t("conj.action.quickCore")}
            </button>
            <button
              type="button"
              className="btn btn-secondary conj-quick-btn"
              onClick={() =>
                launchPractice(
                  {
                    target: { kind: "core" },
                    tenseScope: state.prefs.practiceScope,
                    customTenses: state.prefs.practiceCustomTenses,
                    format: state.prefs.practiceFormat,
                    count: state.prefs.practiceCount,
                  },
                  false
                )
              }
            >
              {t("conj.action.customPractice")}
            </button>
            {mistakes.length > 0 && (
              <button
                type="button"
                className="btn btn-secondary conj-quick-btn is-mistake"
                onClick={() =>
                  launchPractice(
                    {
                      target: { kind: "mistakes" },
                      tenseScope: state.prefs.practiceScope,
                      format: state.prefs.practiceFormat,
                      count: 10,
                    },
                    true
                  )
                }
              >
                {t("conj.action.reviewMistakes", { count: mistakes.length })}
              </button>
            )}
          </section>

          <div className="conj-tabs" role="tablist">
            {(
              [
                ["models", "conj.tab.models"],
                ["core", "conj.tab.core"],
                ["all", "conj.tab.all"],
                ["saved", "conj.tab.saved"],
              ] as const
            ).map(([tab, labelKey]) => (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={hubTab === tab}
                className={`conj-tab${hubTab === tab ? " is-active" : ""}`}
                onClick={() => setHubTab(tab)}
              >
                {t(labelKey)}
              </button>
            ))}
          </div>

          {hubTab !== "saved" && (
            <div className="conj-filter-row">
              {(
                [
                  ["all", "conj.group.all"],
                  ["aux", "conj.group.aux"],
                  [1, "conj.group.1"],
                  [2, "conj.group.2"],
                  [3, "conj.group.3"],
                ] as const
              ).map(([g, labelKey]) => (
                <button
                  key={String(g)}
                  type="button"
                  className={`conj-chip${groupFilter === g ? " is-active" : ""}`}
                  aria-pressed={groupFilter === g}
                  onClick={() => {
                    setGroupFilter(g);
                    setVisibleLimit(PAGE_SIZE);
                  }}
                >
                  {t(labelKey)}
                </button>
              ))}
            </div>
          )}

          {hubTab === "models" && (
            <div className="conj-model-grid">
              {filteredModels.map((model) => {
                const count = VERBS_BY_MODEL.get(model.id)?.length ?? 0;
                return (
                  <article key={model.id} className="conj-model-card">
                    <div className="conj-model-head">
                      <span className="conj-model-num">#{model.number}</span>
                      <button
                        type="button"
                        className="conj-model-name"
                        onClick={() => openVerbTable(model.infinitive)}
                      >
                        {model.infinitive}
                      </button>
                      <span className="conj-mini-tag">{t("conj.badge.count", { count })}</span>
                    </div>
                    <p className="conj-model-summary">
                      {locale === "fr" ? model.summaryFr : model.summaryZh}
                    </p>
                    <div className="conj-model-actions">
                      <button
                        type="button"
                        className="btn btn-secondary btn-small"
                        onClick={() => openVerbTable(model.infinitive)}
                      >
                        {t("conj.action.study")}
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary btn-small"
                        onClick={() => openVerbPractice(model.infinitive)}
                      >
                        {t("conj.action.practice")}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {hubTab === "core" && (
            <div className="conj-verb-list">
              {filteredCore.map((entry) => renderVerbRow(entry))}
            </div>
          )}

          {hubTab === "all" && (
            <div className="conj-all-section">
              <div className="conj-letter-bar" role="group">
                {ALPHABET_LETTERS.map((letter) => (
                  <button
                    key={letter}
                    type="button"
                    className={`conj-letter-btn${selectedLetter === letter ? " is-active" : ""}`}
                    aria-pressed={selectedLetter === letter}
                    onClick={() => {
                      setSelectedLetter(letter);
                      setVisibleLimit(PAGE_SIZE);
                    }}
                  >
                    {letter}
                  </button>
                ))}
              </div>
              <div className="conj-verb-list">
                {filteredAllByLetter.slice(0, visibleLimit).map((entry) => renderVerbRow(entry))}
              </div>
              {filteredAllByLetter.length > visibleLimit && (
                <button
                  type="button"
                  className="btn btn-secondary btn-small conj-more-btn"
                  onClick={() => setVisibleLimit((n) => n + PAGE_SIZE)}
                >
                  {t("conj.action.showMore", {
                    count: filteredAllByLetter.length - visibleLimit,
                  })}
                </button>
              )}
            </div>
          )}

          {hubTab === "saved" && (
            <div className="conj-saved-wrap">
              <section className="conj-saved-section">
                <div className="conj-saved-head">
                  <h2>{t("conj.saved.mistakes")}</h2>
                  {mistakes.length > 0 && (
                    <div className="conj-row-actions">
                      <button
                        type="button"
                        className="btn btn-primary btn-small"
                        onClick={() =>
                          launchPractice(
                            {
                              target: { kind: "mistakes" },
                              tenseScope: state.prefs.practiceScope,
                              format: state.prefs.practiceFormat,
                              count: 10,
                            },
                            true
                          )
                        }
                      >
                        {t("conj.action.reviewMistakes", { count: mistakes.length })}
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-small"
                        onClick={onClearMistakes}
                      >
                        {t("conj.action.clearMistakes")}
                      </button>
                    </div>
                  )}
                </div>
                {mistakes.length === 0 ? (
                  <p className="conj-empty-msg">{t("conj.saved.mistakesEmpty")}</p>
                ) : (
                  <div className="conj-verb-list">
                    {mistakes.map((m) => (
                      <div key={m.key} className="conj-verb-row">
                        <div className="conj-verb-info">
                          <div className="conj-verb-line">
                            <button
                              type="button"
                              className="conj-verb-link"
                              onClick={() => openVerbTable(m.infinitive, m.pronominal, m.tenseKey)}
                            >
                              {VERB_BY_INFINITIVE.get(m.infinitive)?.displayInfinitive ??
                                m.infinitive}
                            </button>
                            <span className="conj-mini-tag">
                              {t(TENSE_BY_KEY[m.tenseKey].labelKey)}
                            </span>
                          </div>
                          <div className="conj-verb-sub">
                            {t("conj.saved.mistakesCount", { count: m.count })}
                          </div>
                        </div>
                        <button
                          type="button"
                          className="btn btn-secondary btn-small"
                          onClick={() => openVerbTable(m.infinitive, m.pronominal, m.tenseKey)}
                        >
                          {t("conj.action.study")}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="conj-saved-section">
                <h2>{t("conj.saved.bookmarks")}</h2>
                {state.bookmarks.length === 0 ? (
                  <p className="conj-empty-msg">{t("conj.saved.bookmarksEmpty")}</p>
                ) : (
                  <div className="conj-verb-list">
                    {state.bookmarks
                      .map((inf) => VERB_BY_INFINITIVE.get(inf))
                      .filter((e): e is VerbEntry => Boolean(e))
                      .map((entry) => renderVerbRow(entry))}
                  </div>
                )}
              </section>

              <section className="conj-saved-section">
                <h2>{t("conj.saved.recent")}</h2>
                {state.recent.length === 0 ? (
                  <p className="conj-empty-msg">{t("conj.saved.recentEmpty")}</p>
                ) : (
                  <div className="conj-verb-list">
                    {state.recent
                      .map((inf) => VERB_BY_INFINITIVE.get(inf))
                      .filter((e): e is VerbEntry => Boolean(e))
                      .map((entry) => renderVerbRow(entry))}
                  </div>
                )}
              </section>
            </div>
          )}
        </>
      )}
    </div>
  );
}
