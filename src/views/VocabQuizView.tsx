import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { StudyKind } from "../engine";
import { useLocale } from "../i18n/LocaleProvider";
import { formatNumber } from "../i18n/format";
import { playSound } from "../sound";
import { speakFrench, stopSpeech } from "../speech";
import { useStudyTimer } from "../studyTimer";
import { SpeakerIcon } from "../components/icons";
import {
  generateVocabQuiz,
  gradeVocabAnswer,
  type VocabGradeResult,
  type VocabQuizConfig,
  type VocabQuizQuestion,
} from "../vocabulary/quiz";
import type { VocabQuizCount, VocabQuizFormat, VocabState } from "../vocabulary/storage";
import {
  formatPosShort,
  formatVocabHeadword,
  posBadgeClass,
  type VocabEntry,
  type VocabPos,
  type VocabTier,
} from "../vocabulary/types";

const ACCENT_KEYS = [
  "é",
  "è",
  "ê",
  "ë",
  "à",
  "â",
  "ç",
  "î",
  "ï",
  "ô",
  "ù",
  "û",
  "ü",
  "œ",
  "'",
] as const;

type ScopeChoice = "filtered" | "due" | "bookmarks" | "mistakes";
type Phase = "setup" | "quiz" | "settlement";

interface Props {
  allLoadedWords: readonly VocabEntry[];
  activeTier: VocabTier;
  activePos: VocabPos | "all";
  state: VocabState;
  today: string;
  soundEnabled: boolean;
  initialScope?: ScopeChoice;
  autoStart?: boolean;
  onUpdatePrefs: (patch: Partial<VocabState["prefs"]>) => void;
  onRecordResult: (wordId: string, correct: boolean) => void;
  onAwardXp: (itemKey: string) => void;
  onSessionComplete?: () => void;
  onOpenConjugation: (infinitive: string) => void;
  onBack: () => void;
  onStudyTick?: (kind: StudyKind, seconds: number) => void;
}

export function VocabQuizView({
  allLoadedWords,
  activeTier,
  activePos,
  state,
  today,
  soundEnabled,
  initialScope = "filtered",
  autoStart = false,
  onUpdatePrefs,
  onRecordResult,
  onAwardXp,
  onSessionComplete,
  onOpenConjugation,
  onBack,
  onStudyTick,
}: Props) {
  const { locale, t } = useLocale();
  const [scope, setScope] = useState<ScopeChoice>(initialScope);
  const [format, setFormat] = useState<VocabQuizFormat>(state.prefs.quizFormat);
  const [count, setCount] = useState<VocabQuizCount>(state.prefs.quizCount);
  const [phase, setPhase] = useState<Phase>("setup");
  const [questions, setQuestions] = useState<VocabQuizQuestion[]>([]);
  const [index, setIndex] = useState(0);
  const [typed, setTyped] = useState("");
  const [selectedOpt, setSelectedOpt] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<VocabGradeResult | null>(null);
  const [firstPassCorrect, setFirstPassCorrect] = useState(0);
  const [ttsNotice, setTtsNotice] = useState<"unavailable" | "error" | null>(null);
  const autoStartedRef = useRef(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useStudyTimer((seconds) => {
    if (phase === "quiz") onStudyTick?.("practice", seconds);
  });

  useEffect(() => () => stopSpeech(), []);

  const poolForScope = useCallback(
    (s: ScopeChoice): VocabEntry[] => {
      if (s === "due") {
        return allLoadedWords.filter((w) => {
          const card = state.cards[w.id];
          return card && card.dueDate <= today;
        });
      }
      if (s === "bookmarks") {
        const set = new Set(state.bookmarks);
        return allLoadedWords.filter((w) => set.has(w.id));
      }
      if (s === "mistakes") {
        return allLoadedWords.filter((w) => Boolean(state.mistakes[w.id]));
      }
      return allLoadedWords.filter(
        (w) => w.tier === activeTier && (activePos === "all" || w.pos === activePos)
      );
    },
    [allLoadedWords, activeTier, activePos, state.cards, state.bookmarks, state.mistakes, today]
  );

  const currentPool = useMemo(() => poolForScope(scope), [poolForScope, scope]);

  const startQuiz = useCallback(
    (overrideScope?: ScopeChoice) => {
      const targetScope = overrideScope ?? scope;
      const pool = poolForScope(targetScope);
      if (pool.length === 0) return;
      const config: VocabQuizConfig = {
        target:
          targetScope === "filtered"
            ? { kind: "filtered", tier: activeTier, pos: activePos }
            : { kind: targetScope },
        format,
        count,
      };
      const built = generateVocabQuiz(pool, allLoadedWords, config, locale);
      if (built.length === 0) return;
      onUpdatePrefs({ quizFormat: format, quizCount: count });
      setQuestions(built);
      setIndex(0);
      setTyped("");
      setSelectedOpt(null);
      setFeedback(null);
      setFirstPassCorrect(0);
      setPhase("quiz");
    },
    [scope, poolForScope, activeTier, activePos, format, count, allLoadedWords, locale, onUpdatePrefs]
  );

  useEffect(() => {
    if (autoStart && !autoStartedRef.current && allLoadedWords.length > 0) {
      autoStartedRef.current = true;
      startQuiz(initialScope);
    }
  }, [autoStart, allLoadedWords.length, initialScope, startQuiz]);

  const current = questions[index] ?? null;

  const playAudio = async (text: string, rate = 1) => {
    const status = await speakFrench(text, { rate });
    if (status === "unavailable") setTtsNotice("unavailable");
    else if (status === "error") setTtsNotice("error");
    else if (status === "ok") setTtsNotice(null);
  };

  const applyAnswer = (response: number | string) => {
    if (!current || feedback) return;
    const result = gradeVocabAnswer(current, response);
    setFeedback(result);
    if (typeof response === "number") setSelectedOpt(response);
    onRecordResult(current.wordId, result.correct);
    if (result.correct) {
      setFirstPassCorrect((c) => c + 1);
      onAwardXp(`${current.wordId}:${current.kind}`);
      playSound("correct", soundEnabled);
    } else {
      playSound("wrong", soundEnabled);
    }
  };

  const handleNext = () => {
    if (index + 1 >= questions.length) {
      playSound("complete", soundEnabled);
      setPhase("settlement");
      onSessionComplete?.();
      return;
    }
    setIndex((i) => i + 1);
    setTyped("");
    setSelectedOpt(null);
    setFeedback(null);
  };

  const appendAccent = (ch: string) => {
    setTyped((prev) => prev + ch);
    inputRef.current?.focus();
  };

  if (phase === "setup") {
    return (
      <div className="vocab-quiz-setup">
        <div className="vocab-topbar">
          <button type="button" className="btn btn-secondary btn-small" onClick={onBack}>
            {t("vocab.action.backToHub")}
          </button>
          <h2 className="vocab-sub-heading">{t("vocab.quiz.title")}</h2>
        </div>

        <div className="vocab-setup-card">
          <div className="vocab-setup-label">{t("vocab.quiz.scope")}</div>
          <div className="vocab-chip-row">
            {(
              [
                ["filtered", "vocab.quiz.scope.filtered"],
                ["due", "vocab.quiz.scope.due"],
                ["bookmarks", "vocab.quiz.scope.bookmarks"],
                ["mistakes", "vocab.quiz.scope.mistakes"],
              ] as const
            ).map(([val, key]) => (
              <button
                key={val}
                type="button"
                className={`vocab-chip${scope === val ? " is-active" : ""}`}
                aria-pressed={scope === val}
                onClick={() => setScope(val)}
              >
                {t(key)} ({formatNumber(locale, poolForScope(val).length)})
              </button>
            ))}
          </div>

          <div className="vocab-setup-label">{t("vocab.quiz.format")}</div>
          <div className="vocab-chip-row">
            {(
              [
                ["mixed", "vocab.quiz.format.mixed"],
                ["meaning", "vocab.quiz.format.meaning"],
                ["cloze", "vocab.quiz.format.cloze"],
                ["spelling", "vocab.quiz.format.spelling"],
              ] as const
            ).map(([val, key]) => (
              <button
                key={val}
                type="button"
                className={`vocab-chip${format === val ? " is-active" : ""}`}
                aria-pressed={format === val}
                onClick={() => setFormat(val)}
              >
                {t(key)}
              </button>
            ))}
          </div>

          <div className="vocab-setup-label">{t("vocab.quiz.count")}</div>
          <div className="vocab-chip-row">
            {([5, 10, 20] as const).map((n) => (
              <button
                key={n}
                type="button"
                className={`vocab-chip${count === n ? " is-active" : ""}`}
                aria-pressed={count === n}
                onClick={() => setCount(n)}
              >
                {t("vocab.quiz.countValue", { count: formatNumber(locale, n) })}
              </button>
            ))}
          </div>

          {currentPool.length === 0 ? (
            <p className="vocab-empty-inline">{t("vocab.quiz.empty")}</p>
          ) : (
            <button
              type="button"
              className="btn btn-primary vocab-start-btn"
              onClick={() => startQuiz()}
            >
              {t("vocab.action.startQuiz")}
            </button>
          )}
        </div>
      </div>
    );
  }

  if (phase === "settlement") {
    const rate = questions.length > 0 ? Math.round((firstPassCorrect / questions.length) * 100) : 0;
    return (
      <div className="vocab-settlement">
        <h2 className="vocab-settlement-title">{t("vocab.quiz.doneTitle")}</h2>
        <p className="vocab-settlement-stats">
          {t("vocab.quiz.score", {
            correct: formatNumber(locale, firstPassCorrect),
            total: formatNumber(locale, questions.length),
            rate: formatNumber(locale, rate),
          })}
        </p>
        <div className="vocab-settlement-actions">
          <button type="button" className="btn btn-primary" onClick={() => startQuiz()}>
            {t("vocab.action.retry")}
          </button>
          <button type="button" className="btn btn-secondary" onClick={onBack}>
            {t("vocab.action.backToVocab")}
          </button>
        </div>
      </div>
    );
  }

  if (!current) return null;

  const entry = current.entry;
  const headword = formatVocabHeadword(entry);
  const hintMeaning = locale === "fr" ? entry.defFr : entry.glossZh;

  return (
    <div className="vocab-quiz">
      <div className="vocab-topbar">
        <button type="button" className="btn btn-secondary btn-small" onClick={onBack}>
          {t("vocab.action.backToHub")}
        </button>
        <span className="vocab-srs-counter">
          {t("vocab.srs.progress", {
            current: formatNumber(locale, index + 1),
            total: formatNumber(locale, questions.length),
          })}
        </span>
      </div>

      {ttsNotice && (
        <div className="vocab-notice" role="status">
          {t(ttsNotice === "unavailable" ? "vocab.tts.unavailable" : "vocab.tts.error")}
        </div>
      )}

      <div className="vocab-quiz-card">
        <div className="vocab-badges">
          <span className={`vocab-badge is-pos ${posBadgeClass(entry)}`}>
            {formatPosShort(entry)}
          </span>
          <span className="vocab-badge">{t(`vocab.quiz.format.${current.kind}`)}</span>
        </div>

        <p className="vocab-quiz-prompt">{t(`vocab.quiz.prompt.${current.kind}`)}</p>

        {current.kind === "meaning" && (
          <div className="vocab-quiz-stimulus">
            <div className="vocab-card-word" lang="fr">
              {headword}
            </div>
            {state.prefs.showIpa && entry.ipa && (
              <div className="vocab-card-ipa">{entry.ipa}</div>
            )}
            <div className="vocab-audio-row is-compact">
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
          </div>
        )}

        {current.kind === "cloze" && (
          <div className="vocab-quiz-stimulus">
            <div className="vocab-cloze-sentence" lang="fr">
              {current.clozeSentence}
            </div>
            <div className="vocab-cloze-hint">{hintMeaning}</div>
          </div>
        )}

        {current.kind === "spelling" && (
          <div className="vocab-quiz-stimulus">
            <div className="vocab-spelling-clue">{hintMeaning}</div>
            {entry.pos === "noun" && (
              <div className="vocab-spelling-meta">
                {t(`vocab.detail.gender.${entry.gender}`)}
              </div>
            )}
          </div>
        )}

        {(current.kind === "meaning" || current.kind === "cloze") && current.options && (
          <div className="vocab-options">
            {current.options.map((opt, i) => {
              const isSelected = selectedOpt === i;
              const isCorrect = current.answerIndex === i;
              let cls = "option-btn vocab-option-btn";
              if (feedback) {
                if (isCorrect) cls += " correct";
                else if (isSelected && !isCorrect) cls += " wrong";
              }
              return (
                <button
                  key={`${i}:${opt}`}
                  type="button"
                  className={cls}
                  disabled={Boolean(feedback)}
                  onClick={() => applyAnswer(i)}
                >
                  {opt}
                </button>
              );
            })}
          </div>
        )}

        {current.kind === "spelling" && (
          <form
            className="vocab-spelling-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (!feedback && typed.trim()) applyAnswer(typed);
            }}
          >
            <input
              ref={inputRef}
              type="text"
              className="vocab-type-input"
              value={typed}
              disabled={Boolean(feedback)}
              placeholder={t("vocab.quiz.spellingPlaceholder")}
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              onChange={(e) => setTyped(e.target.value)}
            />
            <div className="vocab-accent-keys">
              {ACCENT_KEYS.map((ch) => (
                <button
                  key={ch}
                  type="button"
                  className="accent-key"
                  disabled={Boolean(feedback)}
                  onClick={() => appendAccent(ch)}
                >
                  {ch}
                </button>
              ))}
            </div>
            {!feedback && (
              <button
                type="submit"
                className="btn btn-primary vocab-check-btn"
                disabled={!typed.trim()}
              >
                {t("common.check")}
              </button>
            )}
          </form>
        )}

        {feedback && (
          <div
            className={`vocab-feedback${feedback.correct ? " is-correct" : " is-wrong"}`}
            role="status"
          >
            <div className="vocab-feedback-head">
              <strong>
                {feedback.correct ? t("question.correct") : t("question.incorrect")}
              </strong>
              {!feedback.correct && (
                <span>
                  {feedback.accentWarning
                    ? t("vocab.quiz.accentWarning", { answer: feedback.expectedDisplay })
                    : t("vocab.quiz.correctAnswer", { answer: feedback.expectedDisplay })}
                </span>
              )}
            </div>
            <div className="vocab-feedback-example" lang="fr">
              {entry.exampleFr}
            </div>
            {locale === "zh-CN" && (
              <div className="vocab-feedback-zh">{entry.exampleZh}</div>
            )}
            <div className="vocab-feedback-actions">
              <button
                type="button"
                className="vocab-audio-btn"
                onClick={() => void playAudio(entry.exampleFr, 1)}
              >
                <SpeakerIcon className="vocab-icon-sm" />
                <span>{t("vocab.action.speakExample")}</span>
              </button>
              {entry.pos === "verb" && entry.conjugationInfinitive && (
                <button
                  type="button"
                  className="btn btn-secondary btn-small"
                  onClick={() => onOpenConjugation(entry.conjugationInfinitive!)}
                >
                  {t("vocab.action.openConjugationFull")} →
                </button>
              )}
            </div>
            <button type="button" className="btn btn-primary vocab-next-btn" onClick={handleNext}>
              {index + 1 >= questions.length ? t("vocab.action.finish") : t("vocab.action.next")}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
