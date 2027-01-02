import { useEffect, useMemo, useRef, useState } from "react";
import type { StudyKind } from "../engine";
import { useLocale } from "../i18n/LocaleProvider";
import { formatNumber } from "../i18n/format";
import { speakFrench, stopSpeech } from "../speech";
import { SearchIcon, SpeakerIcon, StarIcon } from "../components/icons";
import { LexiconModeSwitch } from "../components/LexiconModeSwitch";
import {
  VOCAB_TIER_IDS,
  VOCAB_TIER_META,
  VOCAB_TOTAL_COUNT,
  getAllCachedVocab,
  getCachedVocabTier,
  loadAllVocabTiers,
  loadVocabTier,
} from "../vocabulary/data";
import { searchVocab } from "../vocabulary/search";
import { buildSrsQueue, cardStage, type SrsRating } from "../vocabulary/srs";
import {
  MAX_DAILY_NEW_LIMIT,
  MIN_DAILY_NEW_LIMIT,
  getTodayNewCount,
  normalizeDailyNewLimit,
  summarizeVocabProgress,
  type VocabState,
} from "../vocabulary/storage";
import {
  formatPosShort,
  formatVocabHeadword,
  posBadgeClass,
  type VocabEntry,
  type VocabPos,
  type VocabTier,
} from "../vocabulary/types";
import { VocabFlashcardView } from "./VocabFlashcardView";
import { VocabQuizView } from "./VocabQuizView";

type StatusFilter = "all" | "due" | "mastered" | "bookmarked" | "mistakes";
type QuizScopeChoice = "filtered" | "due" | "bookmarks" | "mistakes";

const PAGE_SIZE = 50;

interface Props {
  state: VocabState;
  today: string;
  soundEnabled: boolean;
  query: string;
  onQueryChange: (q: string) => void;
  subview: "hub" | "detail" | "flashcards" | "quiz";
  activeWordId?: string;
  quizScope?: QuizScopeChoice;
  autoStartQuiz?: boolean;
  onBackToHome?: () => void;
  onNavigate: (next: {
    subview: "hub" | "detail" | "flashcards" | "quiz";
    wordId?: string;
    quizScope?: QuizScopeChoice;
    autoStartQuiz?: boolean;
  }) => void;
  onSwitchToConjugation: () => void;
  onOpenConjugationVerb: (infinitive: string) => void;
  onUpdatePrefs: (patch: Partial<VocabState["prefs"]>) => void;
  onRateSrs: (wordId: string, rating: SrsRating, tier: VocabTier) => void;
  onToggleBookmark: (wordId: string) => void;
  onRecordQuizResult: (wordId: string, correct: boolean) => void;
  onClearMistakes: () => void;
  onAwardXp: (itemKey: string) => void;
  onSessionComplete?: () => void;
  onStudyTick?: (kind: StudyKind, seconds: number) => void;
}

function renderHighlightedExample(sentence: string, hit: string) {
  if (!hit) return sentence;
  const idx = sentence.indexOf(hit);
  if (idx === -1) return sentence;
  return (
    <>
      {sentence.slice(0, idx)}
      <mark className="vocab-ex-mark">{sentence.slice(idx, idx + hit.length)}</mark>
      {sentence.slice(idx + hit.length)}
    </>
  );
}

export function VocabView({
  state,
  today,
  soundEnabled,
  query,
  onQueryChange,
  subview,
  activeWordId,
  quizScope,
  autoStartQuiz,
  onBackToHome,
  onNavigate,
  onSwitchToConjugation,
  onOpenConjugationVerb,
  onUpdatePrefs,
  onRateSrs,
  onToggleBookmark,
  onRecordQuizResult,
  onClearMistakes,
  onAwardXp,
  onSessionComplete,
  onStudyTick,
}: Props) {
  const { locale, t } = useLocale();
  const activeTier = state.prefs.activeTier;
  const posFilter = state.prefs.posFilter;

  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [visibleLimit, setVisibleLimit] = useState(PAGE_SIZE);
  const [tierWords, setTierWords] = useState<readonly VocabEntry[]>(
    () => getCachedVocabTier(activeTier) ?? []
  );
  const [allWords, setAllWords] = useState<readonly VocabEntry[]>(() => {
    const cached = getAllCachedVocab();
    return cached.length === VOCAB_TOTAL_COUNT ? cached : [];
  });
  const [tierLoading, setTierLoading] = useState(() => getCachedVocabTier(activeTier) === null);
  const [allLoading, setAllLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [ttsNotice, setTtsNotice] = useState<"unavailable" | "error" | null>(null);
  const [editingQuota, setEditingQuota] = useState(false);
  const [quotaInput, setQuotaInput] = useState(() => String(state.prefs.dailyNewLimit));
  const previousLocaleRef = useRef(locale);

  useEffect(() => {
    if (previousLocaleRef.current === locale) return;
    previousLocaleRef.current = locale;
    if (query !== "") onQueryChange("");
  }, [locale, query, onQueryChange]);

  useEffect(() => () => stopSpeech(), []);

  useEffect(() => {
    let alive = true;
    const cached = getCachedVocabTier(activeTier);
    if (cached) {
      setTierWords(cached);
      setTierLoading(false);
      setLoadError(false);
      return;
    }
    setTierLoading(true);
    setLoadError(false);
    void loadVocabTier(activeTier)
      .then((entries) => {
        if (!alive) return;
        setTierWords(entries);
        setTierLoading(false);
      })
      .catch(() => {
        if (!alive) return;
        setLoadError(true);
        setTierLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [activeTier]);

  const needAllWords =
    query.trim().length > 0 ||
    statusFilter === "due" ||
    statusFilter === "mastered" ||
    statusFilter === "bookmarked" ||
    statusFilter === "mistakes" ||
    subview === "quiz" ||
    subview === "detail";

  useEffect(() => {
    if (!needAllWords || allWords.length === VOCAB_TOTAL_COUNT) return;
    let alive = true;
    setAllLoading(true);
    void loadAllVocabTiers()
      .then((entries) => {
        if (!alive) return;
        setAllWords(entries);
        setAllLoading(false);
      })
      .catch(() => {
        if (!alive) return;
        setLoadError(true);
        setAllLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [needAllWords, allWords.length]);

  const loadedPool = allWords.length > 0 ? allWords : tierWords;
  const wordById = useMemo(() => {
    const map = new Map<string, VocabEntry>();
    for (const w of loadedPool) map.set(w.id, w);
    return map;
  }, [loadedPool]);

  const summary = useMemo(
    () => summarizeVocabProgress(state, today, loadedPool),
    [state, today, loadedPool]
  );

  const tierQueue = useMemo(
    () =>
      buildSrsQueue(tierWords, {
        tier: activeTier,
        pos: posFilter,
        dailyNewLimit: state.prefs.dailyNewLimit,
        todayNewCount: getTodayNewCount(state, today),
        cards: state.cards,
        today,
      }),
    [tierWords, activeTier, posFilter, state.prefs.dailyNewLimit, state.cards, today]
  );

  const trimmedQuery = query.trim();
  const displayList = useMemo(() => {
    if (trimmedQuery) {
      return searchVocab(loadedPool, trimmedQuery, locale, posFilter, 120);
    }
    const base =
      statusFilter === "all"
        ? tierWords
        : loadedPool.filter((w) => {
            if (statusFilter === "due") {
              const card = state.cards[w.id];
              return Boolean(card && card.dueDate <= today);
            }
            if (statusFilter === "mastered") return cardStage(state.cards[w.id]) === "mastered";
            if (statusFilter === "bookmarked") return state.bookmarks.includes(w.id);
            return Boolean(state.mistakes[w.id]);
          });
    return posFilter === "all" ? base : base.filter((w) => w.pos === posFilter);
  }, [
    trimmedQuery,
    loadedPool,
    locale,
    posFilter,
    statusFilter,
    tierWords,
    state.cards,
    state.bookmarks,
    state.mistakes,
    today,
  ]);

  const playAudio = async (text: string, rate = 1) => {
    const status = await speakFrench(text, { rate });
    if (status === "unavailable") setTtsNotice("unavailable");
    else if (status === "error") setTtsNotice("error");
    else if (status === "ok") setTtsNotice(null);
  };

  // ---- FLASHCARD SUBVIEW ----
  if (subview === "flashcards") {
    if (tierLoading) {
      return (
        <div className="vocab-srs">
          <div className="vocab-topbar">
            <button
              type="button"
              className="btn btn-secondary btn-small"
              onClick={() => onNavigate({ subview: "hub" })}
            >
              {t("vocab.action.backToHub")}
            </button>
          </div>
          <p className="vocab-empty-inline">{t("vocab.tier.loading")}</p>
        </div>
      );
    }
    return (
      <VocabFlashcardView
        words={tierWords}
        state={state}
        today={today}
        tierFilter={activeTier}
        posFilter={posFilter}
        onRate={onRateSrs}
        onToggleBookmark={onToggleBookmark}
        onToggleAutoSpeak={(enabled) => onUpdatePrefs({ autoSpeak: enabled })}
        onOpenConjugation={onOpenConjugationVerb}
        onGoToQuiz={() => onNavigate({ subview: "quiz", quizScope: "filtered" })}
        onBack={() => onNavigate({ subview: "hub" })}
        onStudyTick={onStudyTick}
      />
    );
  }

  // ---- QUIZ SUBVIEW ----
  if (subview === "quiz") {
    if (autoStartQuiz && allLoading) {
      return (
        <div className="vocab-quiz">
          <div className="vocab-topbar">
            <button
              type="button"
              className="btn btn-secondary btn-small"
              onClick={() => (onBackToHome ? onBackToHome() : onNavigate({ subview: "hub" }))}
            >
              {onBackToHome ? t("common.back") : t("vocab.action.backToHub")}
            </button>
          </div>
          <p className="vocab-empty-inline">{t("vocab.tier.loading")}</p>
        </div>
      );
    }
    return (
      <VocabQuizView
        allLoadedWords={loadedPool}
        activeTier={activeTier}
        activePos={posFilter}
        state={state}
        today={today}
        soundEnabled={soundEnabled}
        initialScope={quizScope ?? "filtered"}
        autoStart={autoStartQuiz}
        onUpdatePrefs={onUpdatePrefs}
        onRecordResult={onRecordQuizResult}
        onAwardXp={onAwardXp}
        onSessionComplete={onSessionComplete}
        onOpenConjugation={onOpenConjugationVerb}
        onBack={() => (onBackToHome ? onBackToHome() : onNavigate({ subview: "hub" }))}
        onStudyTick={onStudyTick}
      />
    );
  }

  // ---- DETAIL SUBVIEW ----
  if (subview === "detail" && activeWordId) {
    const entry = wordById.get(activeWordId);
    if (!entry) {
      return (
        <div className="vocab-detail">
          <div className="vocab-topbar">
            <button
              type="button"
              className="btn btn-secondary btn-small"
              onClick={() => onNavigate({ subview: "hub" })}
            >
              {t("vocab.action.backToHub")}
            </button>
          </div>
          <p className="vocab-empty-inline">{t("vocab.tier.loading")}</p>
        </div>
      );
    }

    const headword = formatVocabHeadword(entry);
    const bookmarked = state.bookmarks.includes(entry.id);
    const card = state.cards[entry.id];
    const stage = cardStage(card);

    return (
      <div className="vocab-detail">
        <div className="vocab-topbar">
          <button
            type="button"
            className="btn btn-secondary btn-small"
            onClick={() => onNavigate({ subview: "hub" })}
          >
            {t("vocab.action.backToHub")}
          </button>
          <button
            type="button"
            className={`vocab-star-btn${bookmarked ? " is-active" : ""}`}
            aria-label={t(bookmarked ? "vocab.action.bookmarked" : "vocab.action.bookmark")}
            aria-pressed={bookmarked}
            onClick={() => onToggleBookmark(entry.id)}
          >
            <StarIcon filled={bookmarked} className="vocab-icon-sm" />
          </button>
        </div>

        {ttsNotice && (
          <div className="vocab-notice" role="status">
            {t(ttsNotice === "unavailable" ? "vocab.tts.unavailable" : "vocab.tts.error")}
          </div>
        )}

        <section className="vocab-detail-hero">
          <div className="vocab-badges">
            <span className={`vocab-badge is-pos ${posBadgeClass(entry)}`}>
              {formatPosShort(entry)}
            </span>
            <span className="vocab-badge">{t(`vocab.tier.${entry.tier}Short`)}</span>
            <span className={`vocab-stage-pill is-${stage}`}>{t(`vocab.stage.${stage}`)}</span>
          </div>
          <h1 className="vocab-detail-word" lang="fr">
            {headword}
          </h1>
          {entry.ipa && <div className="vocab-detail-ipa">{entry.ipa}</div>}
          <div className="vocab-audio-row">
            <button
              type="button"
              className="vocab-audio-btn"
              onClick={() => void playAudio(headword, 1)}
            >
              <SpeakerIcon className="vocab-icon-sm" />
              <span>{t("vocab.action.speak")}</span>
            </button>
            <button
              type="button"
              className="vocab-audio-btn is-slow"
              onClick={() => void playAudio(headword, 0.72)}
            >
              <span>{t("vocab.action.speakSlow")}</span>
            </button>
          </div>
        </section>

        <section className="vocab-detail-section">
          <h2 className="vocab-detail-label">{t("vocab.detail.meaning")}</h2>
          {locale === "zh-CN" && <div className="vocab-gloss-zh">{entry.glossZh}</div>}
          <p className="vocab-def-fr" lang="fr">
            {entry.defFr}
          </p>
        </section>

        <section className="vocab-detail-section">
          <h2 className="vocab-detail-label">{t("vocab.detail.forms")}</h2>
          {entry.pos === "noun" && (
            <div className="vocab-forms-box">
              <span>
                {t(`vocab.detail.gender.${entry.gender}`)}
                {entry.hAspire ? ` · ${t("vocab.detail.hAspire")}` : ""}
              </span>
              <span>
                {t("vocab.detail.plural")}: <strong lang="fr">{entry.plural}</strong>
              </span>
            </div>
          )}
          {entry.pos === "adjective" && (
            <div className="vocab-adj-grid" lang="fr">
              <span>
                <small>{t("vocab.detail.adj.ms")}</small>
                <strong>{entry.forms.ms}</strong>
              </span>
              <span>
                <small>{t("vocab.detail.adj.fs")}</small>
                <strong>{entry.forms.fs}</strong>
              </span>
              <span>
                <small>{t("vocab.detail.adj.mp")}</small>
                <strong>{entry.forms.mp}</strong>
              </span>
              <span>
                <small>{t("vocab.detail.adj.fp")}</small>
                <strong>{entry.forms.fp}</strong>
              </span>
            </div>
          )}
          {entry.pos === "verb" && (
            <div className="vocab-verb-detail-box">
              {entry.conjugationInfinitive ? (
                <>
                  <span className="vocab-verb-linked-note">{t("vocab.detail.verbLinked")}</span>
                  <button
                    type="button"
                    className="btn btn-primary btn-small"
                    onClick={() => onOpenConjugationVerb(entry.conjugationInfinitive!)}
                  >
                    {t("vocab.action.openConjugationFull")} →
                  </button>
                </>
              ) : (
                <span className="vocab-verb-linked-note">—</span>
              )}
            </div>
          )}
        </section>

        <section className="vocab-detail-section">
          <h2 className="vocab-detail-label">{t("vocab.detail.example")}</h2>
          <div className="vocab-example-box">
            <div className="vocab-example-fr" lang="fr">
              {renderHighlightedExample(entry.exampleFr, entry.exampleHighlight)}
            </div>
            {locale === "zh-CN" && <div className="vocab-example-zh">{entry.exampleZh}</div>}
            <div className="vocab-audio-row is-compact">
              <button
                type="button"
                className="vocab-audio-btn"
                onClick={() => void playAudio(entry.exampleFr, 1)}
              >
                <SpeakerIcon className="vocab-icon-sm" />
                <span>{t("vocab.action.speakExample")}</span>
              </button>
              <button
                type="button"
                className="vocab-audio-btn is-slow"
                onClick={() => void playAudio(entry.exampleFr, 0.72)}
              >
                <span>{t("vocab.action.speakExampleSlow")}</span>
              </button>
            </div>
          </div>
        </section>

        <section className="vocab-detail-section">
          <h2 className="vocab-detail-label">{t("vocab.detail.srsStatus")}</h2>
          {card ? (
            <div className="vocab-srs-meta">
              <span>{t("vocab.detail.reps", { count: formatNumber(locale, card.reps) })}</span>
              <span>
                {t("vocab.detail.interval", { days: formatNumber(locale, card.intervalDays) })}
              </span>
              <span>
                {card.dueDate <= today
                  ? t("vocab.detail.dueNow")
                  : t("vocab.detail.due", { date: card.dueDate })}
              </span>
            </div>
          ) : (
            <p className="vocab-empty-inline">{t("vocab.detail.notStarted")}</p>
          )}
        </section>
      </div>
    );
  }

  // ---- HUB ----
  const visibleRows = displayList.slice(0, visibleLimit);
  const remainingCount = Math.max(0, displayList.length - visibleRows.length);
  const activeTierMeta = VOCAB_TIER_META.find((m) => m.id === activeTier) ?? VOCAB_TIER_META[0]!;

  return (
    <div className="vocab-hub">
      <LexiconModeSwitch mode="vocab" onChange={(m) => m === "conjugation" && onSwitchToConjugation()} />

      <header className="vocab-hub-header">
        <div>
          <h1 className="vocab-title">{t("vocab.title")}</h1>
          <p className="vocab-subtitle">{t("vocab.subtitle")}</p>
        </div>
      </header>

      {ttsNotice && (
        <div className="vocab-notice" role="status">
          {t(ttsNotice === "unavailable" ? "vocab.tts.unavailable" : "vocab.tts.error")}
        </div>
      )}

      <section className="vocab-dashboard">
        <div className="vocab-stats-grid">
          <div className="vocab-stat">
            <span className="vocab-stat-num">{formatNumber(locale, tierQueue.due.length)}</span>
            <span className="vocab-stat-label">{t("vocab.dashboard.due")}</span>
          </div>
          <div className="vocab-stat">
            <span className="vocab-stat-num">{formatNumber(locale, summary.todayNewCount)}</span>
            <span className="vocab-stat-label">
              {t("vocab.dashboard.newToday")}
            </span>
          </div>
          <div className="vocab-stat">
            <span className="vocab-stat-num">{formatNumber(locale, summary.masteredCount)}</span>
            <span className="vocab-stat-label">{t("vocab.dashboard.mastered")}</span>
          </div>
        </div>
        <div className="vocab-dashboard-actions">
          <button
            type="button"
            className="btn btn-primary vocab-quick-btn"
            disabled={tierLoading}
            onClick={() => onNavigate({ subview: "flashcards" })}
          >
            {t("vocab.dashboard.startSrs")}
          </button>
          <button
            type="button"
            className="btn btn-secondary vocab-quick-btn"
            onClick={() => onNavigate({ subview: "quiz", quizScope: "filtered" })}
          >
            {t("vocab.dashboard.startQuiz")}
          </button>
          {summary.mistakeCount > 0 && (
            <button
              type="button"
              className="btn btn-secondary vocab-quick-btn is-mistake"
              onClick={() =>
                onNavigate({ subview: "quiz", quizScope: "mistakes", autoStartQuiz: true })
              }
            >
              {t("vocab.dashboard.reviewMistakes", {
                count: formatNumber(locale, summary.mistakeCount),
              })}
            </button>
          )}
        </div>
        <div className="vocab-quota-row">
          <div className="vocab-quota-hint">
            {tierQueue.queue.length === 0 && !tierLoading
              ? t("vocab.dashboard.emptyQueue")
              : t("vocab.dashboard.quotaHint", {
                  limit: formatNumber(locale, state.prefs.dailyNewLimit),
                })}
          </div>
          {editingQuota ? (
            <form
              className="vocab-quota-form"
              onSubmit={(e) => {
                e.preventDefault();
                const parsed = Number.parseInt(quotaInput.trim(), 10);
                const next = normalizeDailyNewLimit(parsed, state.prefs.dailyNewLimit);
                onUpdatePrefs({ dailyNewLimit: next });
                setQuotaInput(String(next));
                setEditingQuota(false);
              }}
            >
              <input
                type="number"
                inputMode="numeric"
                min={MIN_DAILY_NEW_LIMIT}
                max={MAX_DAILY_NEW_LIMIT}
                className="vocab-limit-input is-inline"
                aria-label={t("settings.vocabDailyNewLimit")}
                value={quotaInput}
                onChange={(e) => setQuotaInput(e.target.value)}
              />
              <button type="submit" className="btn btn-primary btn-small">
                {t("common.save")}
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-small"
                onClick={() => {
                  setQuotaInput(String(state.prefs.dailyNewLimit));
                  setEditingQuota(false);
                }}
              >
                {t("common.cancel")}
              </button>
            </form>
          ) : (
            <button
              type="button"
              className="vocab-quota-edit-btn"
              onClick={() => {
                setQuotaInput(String(state.prefs.dailyNewLimit));
                setEditingQuota(true);
              }}
            >
              {t("vocab.dashboard.editQuota")}
            </button>
          )}
        </div>
      </section>

      <div className="vocab-search-wrap">
        <SearchIcon />
        <input
          type="search"
          className="vocab-search-input"
          value={query}
          aria-label={t("vocab.search.label")}
          placeholder={t("vocab.search.placeholder")}
          onChange={(e) => {
            onQueryChange(e.target.value);
            setVisibleLimit(PAGE_SIZE);
          }}
        />
        {query && (
          <button
            type="button"
            className="vocab-search-clear"
            aria-label={t("vocab.search.clear")}
            onClick={() => onQueryChange("")}
          >
            ×
          </button>
        )}
      </div>

      <div className="vocab-tier-tabs" role="tablist" aria-label={t("vocab.title")}>
        {VOCAB_TIER_IDS.map((tierId: VocabTier) => {
          const meta = VOCAB_TIER_META.find((m) => m.id === tierId)!;
          const tierMastered = summary.byTier[tierId].mastered;
          const pct = meta.total > 0 ? Math.min(100, Math.round((tierMastered / meta.total) * 100)) : 0;
          const active = activeTier === tierId && !trimmedQuery;
          return (
            <button
              key={tierId}
              type="button"
              role="tab"
              aria-selected={active}
              className={`vocab-tier-tab${active ? " is-active" : ""}`}
              onClick={() => {
                onUpdatePrefs({ activeTier: tierId });
                setStatusFilter("all");
                setVisibleLimit(PAGE_SIZE);
                if (trimmedQuery) onQueryChange("");
              }}
            >
              <span className="vocab-tier-tab-title">{t(`vocab.tier.${tierId}`)}</span>
              <span className="vocab-tier-tab-count">
                {t("vocab.tier.progress", {
                  mastered: formatNumber(locale, tierMastered),
                  total: formatNumber(locale, meta.total),
                })}
              </span>
              <span className="vocab-tier-bar" aria-hidden="true">
                <span style={{ width: `${pct}%` }} />
              </span>
            </button>
          );
        })}
      </div>

      <div className="vocab-filter-bar">
        <div className="vocab-chip-row">
          {(
            [
              ["all", "vocab.pos.all"],
              ["noun", "vocab.pos.noun"],
              ["adjective", "vocab.pos.adjective"],
              ["verb", "vocab.pos.verb"],
            ] as const
          ).map(([pos, labelKey]) => (
            <button
              key={pos}
              type="button"
              className={`vocab-chip${posFilter === pos ? " is-active" : ""}`}
              aria-pressed={posFilter === pos}
              onClick={() => {
                onUpdatePrefs({ posFilter: pos as VocabPos | "all" });
                setVisibleLimit(PAGE_SIZE);
              }}
            >
              {t(labelKey)}
              {!trimmedQuery && statusFilter === "all" && pos !== "all" && (
                <span className="vocab-chip-num">
                  {formatNumber(locale, activeTierMeta[pos])}
                </span>
              )}
            </button>
          ))}
        </div>

        {!trimmedQuery && (
          <div className="vocab-chip-row is-status">
            {(
              [
                ["all", "vocab.filter.all"],
                ["due", "vocab.filter.due"],
                ["mastered", "vocab.filter.mastered"],
                ["bookmarked", "vocab.filter.bookmarked"],
                ["mistakes", "vocab.filter.mistakes"],
              ] as const
            ).map(([st, labelKey]) => (
              <button
                key={st}
                type="button"
                className={`vocab-chip is-soft${statusFilter === st ? " is-active" : ""}`}
                aria-pressed={statusFilter === st}
                onClick={() => {
                  setStatusFilter(st);
                  setVisibleLimit(PAGE_SIZE);
                }}
              >
                {t(labelKey)}
              </button>
            ))}
            {statusFilter === "mistakes" && summary.mistakeCount > 0 && (
              <button
                type="button"
                className="vocab-clear-btn"
                onClick={onClearMistakes}
              >
                {t("vocab.action.clearMistakes")}
              </button>
            )}
          </div>
        )}
      </div>

      {loadError ? (
        <div className="vocab-empty-inline">{t("vocab.tier.loadError")}</div>
      ) : (tierLoading && !trimmedQuery) || (allLoading && (trimmedQuery || statusFilter !== "all")) ? (
        <div className="vocab-empty-inline">
          {t(trimmedQuery ? "vocab.search.loadingAll" : "vocab.tier.loading")}
        </div>
      ) : displayList.length === 0 ? (
        <div className="vocab-empty-inline">
          {t(trimmedQuery ? "vocab.search.empty" : "vocab.list.empty")}
        </div>
      ) : (
        <>
          <div className="vocab-list-meta">
            <span>{t("vocab.list.count", { count: formatNumber(locale, displayList.length) })}</span>
            {!trimmedQuery && statusFilter === "all" && (
              <span>{t(`vocab.tier.desc.${activeTier}`)}</span>
            )}
          </div>
          <div className="vocab-list">
            {visibleRows.map((entry) => {
              const headword = formatVocabHeadword(entry);
              const stage = cardStage(state.cards[entry.id]);
              const bookmarked = state.bookmarks.includes(entry.id);
              return (
                <article
                  key={entry.id}
                  className="vocab-row"
                  onClick={() => onNavigate({ subview: "detail", wordId: entry.id })}
                >
                  <div className="vocab-row-main">
                    <div className="vocab-row-head">
                      <strong className="vocab-row-word" lang="fr">
                        {headword}
                      </strong>
                      <span className={`vocab-badge is-pos ${posBadgeClass(entry)}`}>
              {formatPosShort(entry)}
            </span>
                      {entry.ipa && <span className="vocab-row-ipa">{entry.ipa}</span>}
                      <span className={`vocab-stage-dot is-${stage}`} title={t(`vocab.stage.${stage}`)} />
                    </div>
                    <div className="vocab-row-meaning">
                      {locale === "zh-CN" ? entry.glossZh : entry.defFr}
                    </div>
                  </div>
                  <div className="vocab-row-actions">
                    <button
                      type="button"
                      className="vocab-icon-btn"
                      aria-label={`${t("vocab.action.speak")} ${headword}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        void playAudio(headword, state.prefs.speechRate);
                      }}
                    >
                      <SpeakerIcon className="vocab-icon-sm" />
                    </button>
                    <button
                      type="button"
                      className={`vocab-icon-btn${bookmarked ? " is-active" : ""}`}
                      aria-label={t(bookmarked ? "vocab.action.bookmarked" : "vocab.action.bookmark")}
                      aria-pressed={bookmarked}
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleBookmark(entry.id);
                      }}
                    >
                      <StarIcon filled={bookmarked} className="vocab-icon-sm" />
                    </button>
                    {entry.pos === "verb" && entry.conjugationInfinitive && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-small vocab-conj-link"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenConjugationVerb(entry.conjugationInfinitive!);
                        }}
                      >
                        {t("vocab.action.openConjugation")} →
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
          {remainingCount > 0 && (
            <button
              type="button"
              className="btn btn-secondary vocab-more-btn"
              onClick={() => setVisibleLimit((n) => n + PAGE_SIZE)}
            >
              {t("vocab.action.showMore", { count: formatNumber(locale, remainingCount) })}
            </button>
          )}
        </>
      )}

      <footer className="vocab-attribution">{t("vocab.attribution")}</footer>
    </div>
  );
}
