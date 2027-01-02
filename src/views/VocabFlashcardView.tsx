import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { StudyKind } from "../engine";
import { useLocale } from "../i18n/LocaleProvider";
import { formatNumber } from "../i18n/format";
import { speakFrench, stopSpeech } from "../speech";
import { useStudyTimer } from "../studyTimer";
import { SpeakerIcon, StarIcon } from "../components/icons";
import {
  buildSrsQueue,
  previewNextIntervals,
  type SrsRating,
} from "../vocabulary/srs";
import { getTodayNewCount, type VocabState } from "../vocabulary/storage";
import {
  formatPosShort,
  formatVocabHeadword,
  posBadgeClass,
  type VocabEntry,
  type VocabPos,
  type VocabTier,
} from "../vocabulary/types";

interface Props {
  words: readonly VocabEntry[];
  state: VocabState;
  today: string;
  tierFilter: VocabTier | "all";
  posFilter: VocabPos | "all";
  onRate: (wordId: string, rating: SrsRating, tier: VocabTier) => void;
  onToggleBookmark: (wordId: string) => void;
  onToggleAutoSpeak: (enabled: boolean) => void;
  onOpenConjugation: (infinitive: string) => void;
  onGoToQuiz: () => void;
  onBack: () => void;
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

export function VocabFlashcardView({
  words,
  state,
  today,
  tierFilter,
  posFilter,
  onRate,
  onToggleBookmark,
  onToggleAutoSpeak,
  onOpenConjugation,
  onGoToQuiz,
  onBack,
  onStudyTick,
}: Props) {
  const { locale, t } = useLocale();
  const [queue, setQueue] = useState<VocabEntry[]>(
    () =>
      buildSrsQueue(words, {
        tier: tierFilter,
        pos: posFilter,
        dailyNewLimit: state.prefs.dailyNewLimit,
        todayNewCount: getTodayNewCount(state, today),
        cards: state.cards,
        today,
      }).queue
  );
  const [initialTotal] = useState(() => queue.length);
  const [flipped, setFlipped] = useState(false);
  const [completedReviews, setCompletedReviews] = useState(0);
  const [againCount, setAgainCount] = useState(0);
  const [knownCount, setKnownCount] = useState(0);
  const [requeuedNotice, setRequeuedNotice] = useState(false);
  const [ttsNotice, setTtsNotice] = useState<"unavailable" | "error" | null>(null);
  const lastAutoSpokenId = useRef<string | null>(null);

  useStudyTimer((seconds) => onStudyTick?.("read", seconds));

  const current = queue[0] ?? null;

  const playAudio = useCallback(async (text: string, rate = 1) => {
    const status = await speakFrench(text, { rate });
    if (status === "unavailable") setTtsNotice("unavailable");
    else if (status === "error") setTtsNotice("error");
    else if (status === "ok") setTtsNotice(null);
  }, []);

  useEffect(() => {
    if (!current || !state.prefs.autoSpeak) return;
    if (lastAutoSpokenId.current === current.id) return;
    lastAutoSpokenId.current = current.id;
    void playAudio(formatVocabHeadword(current), state.prefs.speechRate);
  }, [current, state.prefs.autoSpeak, state.prefs.speechRate, playAudio]);

  useEffect(() => () => stopSpeech(), []);

  const intervalPreview = useMemo(
    () => (current ? previewNextIntervals(state.cards[current.id], today) : null),
    [current, state.cards, today]
  );

  const handleRate = useCallback(
    (rating: SrsRating) => {
      if (!current) return;
      onRate(current.id, rating, current.tier);
      setCompletedReviews((c) => c + 1);
      setFlipped(false);
      lastAutoSpokenId.current = null;
      if (rating === "again") {
        setAgainCount((c) => c + 1);
        setRequeuedNotice(true);
        setQueue((prev) => {
          const rest = prev.slice(1);
          const insertAt = Math.min(2, rest.length);
          return [...rest.slice(0, insertAt), current, ...rest.slice(insertAt)];
        });
      } else {
        setRequeuedNotice(false);
        if (rating === "good" || rating === "easy") setKnownCount((c) => c + 1);
        setQueue((prev) => prev.slice(1));
      }
    },
    [current, onRate]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!current) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (!flipped && (e.code === "Space" || e.code === "Enter")) {
        e.preventDefault();
        setFlipped(true);
        return;
      }
      if (flipped) {
        if (e.key === "1") handleRate("again");
        else if (e.key === "2") handleRate("hard");
        else if (e.key === "3") handleRate("good");
        else if (e.key === "4") handleRate("easy");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [current, flipped, handleRate]);

  const formatInterval = (days: number) =>
    days <= 0
      ? t("vocab.srs.intervalNow")
      : t("vocab.srs.intervalDays", { days: formatNumber(locale, days) });

  if (initialTotal === 0) {
    return (
      <div className="vocab-srs">
        <div className="vocab-topbar">
          <button type="button" className="btn btn-secondary btn-small" onClick={onBack}>
            {t("vocab.action.backToHub")}
          </button>
        </div>
        <div className="vocab-empty-card">
          <h2>{t("vocab.srs.emptyTitle")}</h2>
          <p>{t("vocab.srs.emptyDesc")}</p>
          <div className="vocab-empty-actions">
            <button type="button" className="btn btn-primary" onClick={onGoToQuiz}>
              {t("vocab.action.goToQuiz")}
            </button>
            <button type="button" className="btn btn-secondary" onClick={onBack}>
              {t("vocab.action.backToVocab")}
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!current) {
    return (
      <div className="vocab-srs">
        <div className="vocab-topbar">
          <button type="button" className="btn btn-secondary btn-small" onClick={onBack}>
            {t("vocab.action.backToHub")}
          </button>
        </div>
        <div className="vocab-settlement">
          <h2 className="vocab-settlement-title">{t("vocab.srs.doneTitle")}</h2>
          <p className="vocab-settlement-stats">
            {t("vocab.srs.doneStats", {
              total: formatNumber(locale, completedReviews),
              again: formatNumber(locale, againCount),
              known: formatNumber(locale, knownCount),
            })}
          </p>
          <div className="vocab-settlement-actions">
            <button type="button" className="btn btn-primary" onClick={onGoToQuiz}>
              {t("vocab.action.goToQuiz")}
            </button>
            <button type="button" className="btn btn-secondary" onClick={onBack}>
              {t("vocab.action.backToVocab")}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const headword = formatVocabHeadword(current);
  const bookmarked = state.bookmarks.includes(current.id);
  const progressDone = initialTotal - queue.length;

  return (
    <div className="vocab-srs">
      <div className="vocab-topbar">
        <button type="button" className="btn btn-secondary btn-small" onClick={onBack}>
          {t("vocab.action.backToHub")}
        </button>
        <span className="vocab-srs-counter">
          {t("vocab.srs.progress", {
            current: formatNumber(locale, Math.min(progressDone + 1, initialTotal)),
            total: formatNumber(locale, initialTotal),
          })}
        </span>
        <button
          type="button"
          className={`vocab-chip${state.prefs.autoSpeak ? " is-active" : ""}`}
          aria-pressed={state.prefs.autoSpeak}
          onClick={() => onToggleAutoSpeak(!state.prefs.autoSpeak)}
        >
          {t("vocab.srs.autoSpeak")}
        </button>
      </div>

      {ttsNotice && (
        <div className="vocab-notice" role="status">
          {t(ttsNotice === "unavailable" ? "vocab.tts.unavailable" : "vocab.tts.error")}
        </div>
      )}

      {requeuedNotice && (
        <div className="vocab-requeue-note" role="status">
          {t("vocab.srs.requeued")}
        </div>
      )}

      <div
        className={`vocab-flashcard${flipped ? " is-flipped" : ""}`}
        onClick={() => {
          if (!flipped) setFlipped(true);
        }}
      >
        <div className="vocab-card-head">
          <div className="vocab-badges">
            <span className={`vocab-badge is-pos ${posBadgeClass(current)}`}>
              {formatPosShort(current)}
            </span>
            <span className="vocab-badge">{t(`vocab.tier.${current.tier}Short`)}</span>
          </div>
          <button
            type="button"
            className={`vocab-star-btn${bookmarked ? " is-active" : ""}`}
            aria-label={t(bookmarked ? "vocab.action.bookmarked" : "vocab.action.bookmark")}
            aria-pressed={bookmarked}
            onClick={(e) => {
              e.stopPropagation();
              onToggleBookmark(current.id);
            }}
          >
            <StarIcon filled={bookmarked} className="vocab-icon-sm" />
          </button>
        </div>

        <div className="vocab-card-front">
          <div className="vocab-card-word" lang="fr">
            {headword}
          </div>
          {state.prefs.showIpa && current.ipa && (
            <div className="vocab-card-ipa">{current.ipa}</div>
          )}
          <div className="vocab-audio-row">
            <button
              type="button"
              className="vocab-audio-btn"
              onClick={(e) => {
                e.stopPropagation();
                void playAudio(headword, 1);
              }}
            >
              <SpeakerIcon className="vocab-icon-sm" />
              <span>{t("vocab.action.speak")}</span>
            </button>
            <button
              type="button"
              className="vocab-audio-btn is-slow"
              onClick={(e) => {
                e.stopPropagation();
                void playAudio(headword, 0.72);
              }}
            >
              <span>{t("vocab.action.speakSlow")}</span>
            </button>
          </div>
        </div>

        {!flipped ? (
          <div className="vocab-card-flip-zone">
            <p className="vocab-srs-hint">{t("vocab.srs.hint")}</p>
            <button
              type="button"
              className="btn btn-primary vocab-flip-btn"
              onClick={(e) => {
                e.stopPropagation();
                setFlipped(true);
              }}
            >
              {t("vocab.action.flip")}
            </button>
          </div>
        ) : (
          <div className="vocab-card-back">
            {locale === "zh-CN" && (
              <div className="vocab-gloss-zh">{current.glossZh}</div>
            )}
            <div className="vocab-def-fr" lang="fr">
              {current.defFr}
            </div>

            {current.pos === "noun" && (
              <div className="vocab-forms-box">
                <span>
                  {t(`vocab.detail.gender.${current.gender}`)}
                  {current.hAspire ? ` · ${t("vocab.detail.hAspire")}` : ""}
                </span>
                <span>
                  {t("vocab.detail.plural")}: <strong lang="fr">{current.plural}</strong>
                </span>
              </div>
            )}

            {current.pos === "adjective" && (
              <div className="vocab-adj-grid" lang="fr">
                <span>
                  <small>{t("vocab.detail.adj.ms")}</small>
                  <strong>{current.forms.ms}</strong>
                </span>
                <span>
                  <small>{t("vocab.detail.adj.fs")}</small>
                  <strong>{current.forms.fs}</strong>
                </span>
                <span>
                  <small>{t("vocab.detail.adj.mp")}</small>
                  <strong>{current.forms.mp}</strong>
                </span>
                <span>
                  <small>{t("vocab.detail.adj.fp")}</small>
                  <strong>{current.forms.fp}</strong>
                </span>
              </div>
            )}

            {current.pos === "verb" && current.conjugationInfinitive && (
              <div className="vocab-verb-link-row">
                <button
                  type="button"
                  className="btn btn-secondary btn-small"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenConjugation(current.conjugationInfinitive!);
                  }}
                >
                  {t("vocab.action.openConjugationFull")} →
                </button>
              </div>
            )}

            <div className="vocab-example-box">
              <div className="vocab-example-fr" lang="fr">
                {renderHighlightedExample(current.exampleFr, current.exampleHighlight)}
              </div>
              {locale === "zh-CN" && (
                <div className="vocab-example-zh">{current.exampleZh}</div>
              )}
              <div className="vocab-audio-row is-compact">
                <button
                  type="button"
                  className="vocab-audio-btn"
                  onClick={(e) => {
                    e.stopPropagation();
                    void playAudio(current.exampleFr, 1);
                  }}
                >
                  <SpeakerIcon className="vocab-icon-sm" />
                  <span>{t("vocab.action.speakExample")}</span>
                </button>
                <button
                  type="button"
                  className="vocab-audio-btn is-slow"
                  onClick={(e) => {
                    e.stopPropagation();
                    void playAudio(current.exampleFr, 0.72);
                  }}
                >
                  <span>{t("vocab.action.speakExampleSlow")}</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {flipped && intervalPreview && (
        <div className="vocab-rating-row" role="group" aria-label={t("vocab.srs.title")}>
          {(
            [
              ["again", "vocab.action.rateAgain", "is-again"],
              ["hard", "vocab.action.rateHard", "is-hard"],
              ["good", "vocab.action.rateGood", "is-good"],
              ["easy", "vocab.action.rateEasy", "is-easy"],
            ] as const
          ).map(([rating, labelKey, cls]) => (
            <button
              key={rating}
              type="button"
              className={`vocab-rate-btn ${cls}`}
              onClick={() => handleRate(rating)}
            >
              <span className="vocab-rate-label">{t(labelKey)}</span>
              <span className="vocab-rate-interval">{formatInterval(intervalPreview[rating])}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
