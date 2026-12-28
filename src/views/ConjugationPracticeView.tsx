import { useMemo, useRef, useState } from "react";
import { MODEL_BY_ID, VERB_BY_INFINITIVE } from "../conjugation/lexicon";
import {
  generatePracticeSession,
  gradeConjugationAnswer,
  type ConjugationQuestion,
  type PracticeConfig,
  type PracticeGroupFilter,
  type PracticeTarget,
} from "../conjugation/practice";
import { searchVerbs } from "../conjugation/search";
import type {
  ConjugationState,
  PracticeCount,
  PracticeFormat,
  PracticeScope,
} from "../conjugation/storage";
import {
  CORE_TENSE_KEYS,
  LITERARY_TENSE_SET,
  MOODS,
  PRACTICABLE_TENSE_KEYS,
  TENSE_BY_KEY,
} from "../conjugation/tenses";
import type { TenseKey } from "../conjugation/types";
import { useLocale } from "../i18n/LocaleProvider";
import { playSound } from "../sound";
import { useStudyTimer } from "../studyTimer";
import type { StudyKind } from "../engine";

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

interface Props {
  state: ConjugationState;
  soundEnabled: boolean;
  initialConfig?: PracticeConfig | null;
  autoStart?: boolean;
  onUpdatePrefs: (patch: Partial<ConjugationState["prefs"]>) => void;
  onRecordResult: (
    q: ConjugationQuestion,
    correct: boolean
  ) => void;
  onAwardXp: (itemKey: string) => void;
  onSessionComplete?: () => void;
  onOpenTable: (infinitive: string, pronominal?: boolean, tenseKey?: TenseKey) => void;
  onBack: () => void;
  onStudyTick?: (kind: StudyKind, seconds: number) => void;
}

type Phase = "setup" | "quiz" | "settlement";

export function ConjugationPracticeView({
  state,
  soundEnabled,
  initialConfig = null,
  autoStart = false,
  onUpdatePrefs,
  onRecordResult,
  onAwardXp,
  onSessionComplete,
  onOpenTable,
  onBack,
  onStudyTick,
}: Props) {
  const { locale, t } = useLocale();
  const initialTarget: PracticeTarget = initialConfig?.target ?? { kind: "core" };

  const [targetKind, setTargetKind] = useState<PracticeTarget["kind"]>(initialTarget.kind);
  const [selectedVerb, setSelectedVerb] = useState<string>(
    initialTarget.kind === "verb" ? initialTarget.infinitive : "être"
  );
  const [selectedPronominal, setSelectedPronominal] = useState<boolean>(
    initialTarget.kind === "verb" ? Boolean(initialTarget.pronominal) : false
  );
  const [selectedAux, setSelectedAux] = useState<"avoir" | "etre" | undefined>(
    initialTarget.kind === "verb" ? initialTarget.aux : undefined
  );
  const [verbQuery, setVerbQuery] = useState("");
  const [groupFilter, setGroupFilter] = useState<PracticeGroupFilter>(
    initialTarget.kind === "group" ? initialTarget.group : "group3"
  );
  const [scope, setScope] = useState<PracticeScope>(
    initialConfig?.tenseScope ?? state.prefs.practiceScope
  );
  const [customTenses, setCustomTenses] = useState<TenseKey[]>(
    initialConfig?.customTenses ?? state.prefs.practiceCustomTenses
  );
  const [format, setFormat] = useState<PracticeFormat>(
    initialConfig?.format ?? state.prefs.practiceFormat
  );
  const [count, setCount] = useState<PracticeCount>(
    initialConfig?.count ?? state.prefs.practiceCount
  );

  const [questions, setQuestions] = useState<ConjugationQuestion[]>(() => {
    if (autoStart && initialConfig) {
      return generatePracticeSession(initialConfig, state);
    }
    return [];
  });
  const [phase, setPhase] = useState<Phase>(() =>
    autoStart && initialConfig ? "quiz" : "setup"
  );
  const [index, setIndex] = useState(0);
  const [inputValue, setInputValue] = useState("");
  const [selectedOption, setSelectedOption] = useState<string | null>(null);
  const [checked, setChecked] = useState<{
    correct: boolean;
    accentNearMiss: boolean;
    userText: string;
  } | null>(null);
  const [results, setResults] = useState<Array<{ q: ConjugationQuestion; correct: boolean }>>([]);
  const [xpEarned, setXpEarned] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useStudyTimer((seconds) => {
    if (phase === "quiz") onStudyTick?.("practice", seconds);
  });

  const verbSuggestions = useMemo(
    () => (verbQuery.trim() ? searchVerbs(verbQuery, locale, 8) : []),
    [verbQuery, locale]
  );

  const currentConfig = (): PracticeConfig => {
    let target: PracticeTarget;
    if (targetKind === "verb") {
      target = {
        kind: "verb",
        infinitive: selectedVerb,
        pronominal: selectedPronominal,
        aux: selectedAux,
      };
    } else if (targetKind === "group") {
      target = { kind: "group", group: groupFilter };
    } else if (targetKind === "models") {
      target = { kind: "models" };
    } else if (targetKind === "bookmarks") {
      target = { kind: "bookmarks" };
    } else if (targetKind === "mistakes") {
      target = { kind: "mistakes" };
    } else {
      target = { kind: "core" };
    }
    return {
      target,
      tenseScope: scope,
      customTenses,
      format,
      count,
    };
  };

  const launch = (cfg: PracticeConfig, presetQuestions?: ConjugationQuestion[]) => {
    onUpdatePrefs({
      practiceScope: cfg.tenseScope,
      practiceCustomTenses: cfg.customTenses ?? customTenses,
      practiceFormat: cfg.format,
      practiceCount: cfg.count,
    });
    const list = presetQuestions ?? generatePracticeSession(cfg, state);
    setQuestions(list);
    setIndex(0);
    setInputValue("");
    setSelectedOption(null);
    setChecked(null);
    setResults([]);
    setXpEarned(0);
    setPhase("quiz");
  };

  const toggleCustomTense = (tk: TenseKey) => {
    setCustomTenses((prev) => {
      if (prev.includes(tk)) {
        return prev.length > 1 ? prev.filter((k) => k !== tk) : prev;
      }
      return [...prev, tk];
    });
  };

  const insertAccent = (ch: string) => {
    const el = inputRef.current;
    if (!el || checked) return;
    const start = el.selectionStart ?? inputValue.length;
    const end = el.selectionEnd ?? inputValue.length;
    const next = inputValue.slice(0, start) + ch + inputValue.slice(end);
    setInputValue(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + ch.length, start + ch.length);
    });
  };

  const currentQuestion = questions[index];

  const handleCheck = (forcedChoice?: string) => {
    if (!currentQuestion || checked) return;
    const raw = currentQuestion.format === "choice" ? (forcedChoice ?? selectedOption ?? "") : inputValue;
    if (!raw.trim()) return;
    const grade = gradeConjugationAnswer(currentQuestion, raw);
    setChecked({ correct: grade.correct, accentNearMiss: grade.accentNearMiss, userText: raw });
    setResults((prev) => [...prev, { q: currentQuestion, correct: grade.correct }]);
    onRecordResult(currentQuestion, grade.correct);
    if (grade.correct) {
      playSound("correct", soundEnabled);
      onAwardXp(
        `${currentQuestion.infinitive}:${currentQuestion.pronominal ? "p" : "n"}:${currentQuestion.tenseKey}:${currentQuestion.personIndex}`
      );
      setXpEarned((x) => x + 2);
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
    setInputValue("");
    setSelectedOption(null);
    setChecked(null);
  };

  // ---- SETUP PHASE ----
  if (phase === "setup") {
    const selectedEntry = VERB_BY_INFINITIVE.get(selectedVerb);
    return (
      <div className="conj-practice-setup">
        <div className="conj-topbar">
          <button type="button" className="btn btn-secondary btn-small" onClick={onBack}>
            ← {t("conj.action.backToHub")}
          </button>
        </div>

        <h2 className="conj-section-heading">{t("conj.practice.setupTitle")}</h2>

        <fieldset className="conj-setup-group">
          <legend>{t("conj.practice.targetLabel")}</legend>
          <div className="conj-chip-grid">
            {(
              [
                ["core", "conj.practice.target.core"],
                ["verb", "conj.practice.target.verb"],
                ["models", "conj.practice.target.models"],
                ["group", "conj.practice.target.group"],
                ["bookmarks", "conj.practice.target.bookmarks"],
                ["mistakes", "conj.practice.target.mistakes"],
              ] as const
            ).map(([kind, labelKey]) => (
              <button
                key={kind}
                type="button"
                className={`conj-chip${targetKind === kind ? " is-active" : ""}`}
                aria-pressed={targetKind === kind}
                onClick={() => setTargetKind(kind)}
              >
                {t(labelKey)}
                {kind === "mistakes" ? ` (${Object.keys(state.mistakes).length})` : ""}
                {kind === "bookmarks" ? ` (${state.bookmarks.length})` : ""}
              </button>
            ))}
          </div>

          {targetKind === "verb" && (
            <div className="conj-verb-picker">
              <div className="conj-picked-verb">
                <strong>{selectedEntry?.displayInfinitive ?? selectedVerb}</strong>
                {locale === "zh-CN" && selectedEntry?.glossZh && (
                  <span className="conj-hero-gloss">{selectedEntry.glossZh}</span>
                )}
              </div>
              <input
                type="search"
                className="library-search"
                value={verbQuery}
                placeholder={t("conj.practice.verbPicker")}
                onChange={(e) => setVerbQuery(e.target.value)}
              />
              {verbSuggestions.length > 0 && (
                <div className="conj-picker-results">
                  {verbSuggestions.map((hit) => (
                    <button
                      key={hit.entry.infinitive}
                      type="button"
                      className="conj-picker-item"
                      onClick={() => {
                        setSelectedVerb(hit.entry.infinitive);
                        setSelectedPronominal(hit.preferPronominal);
                        setSelectedAux(undefined);
                        setVerbQuery("");
                      }}
                    >
                      <span>{hit.entry.displayInfinitive}</span>
                      {locale === "zh-CN" && hit.entry.glossZh && (
                        <small>{hit.entry.glossZh}</small>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {targetKind === "group" && (
            <div className="conj-chip-grid conj-sub-grid">
              {(
                [
                  ["aux", "conj.family.aux"],
                  ["er-regular", "conj.family.er-regular"],
                  ["er-ortho", "conj.family.er-ortho"],
                  ["ir-regular", "conj.family.ir-regular"],
                  ["group3", "conj.group.3"],
                ] as const
              ).map(([g, labelKey]) => (
                <button
                  key={g}
                  type="button"
                  className={`conj-chip${groupFilter === g ? " is-active" : ""}`}
                  aria-pressed={groupFilter === g}
                  onClick={() => setGroupFilter(g)}
                >
                  {t(labelKey)}
                </button>
              ))}
            </div>
          )}
        </fieldset>

        <fieldset className="conj-setup-group">
          <legend>{t("conj.scope.label")}</legend>
          <div className="conj-chip-grid">
            {(
              [
                ["core", "conj.scope.core"],
                ["standard", "conj.scope.standard"],
                ["all", "conj.scope.allWithLiterary"],
                ["custom", "conj.scope.custom"],
              ] as const
            ).map(([val, labelKey]) => (
              <button
                key={val}
                type="button"
                className={`conj-chip${scope === val ? " is-active" : ""}`}
                aria-pressed={scope === val}
                onClick={() => setScope(val)}
              >
                {t(labelKey)}
              </button>
            ))}
          </div>
          {scope === "core" && <p className="conj-scope-note">{t("conj.scope.coreDesc")}</p>}
          {scope === "custom" && (
            <div className="conj-chip-grid conj-sub-grid">
              {PRACTICABLE_TENSE_KEYS.map((tk) => {
                const active = customTenses.includes(tk);
                const isLit = LITERARY_TENSE_SET.has(tk);
                return (
                  <button
                    key={tk}
                    type="button"
                    className={`conj-chip${active ? " is-active" : ""}${isLit ? " is-literary-chip" : ""}`}
                    aria-pressed={active}
                    onClick={() => toggleCustomTense(tk)}
                  >
                    {t(TENSE_BY_KEY[tk].labelKey)}
                  </button>
                );
              })}
            </div>
          )}
        </fieldset>

        <fieldset className="conj-setup-group">
          <legend>{t("conj.practice.formatLabel")}</legend>
          <div className="conj-chip-grid">
            {(
              [
                ["mixed", "conj.practice.format.mixed"],
                ["type", "conj.practice.format.type"],
                ["choice", "conj.practice.format.choice"],
              ] as const
            ).map(([val, labelKey]) => (
              <button
                key={val}
                type="button"
                className={`conj-chip${format === val ? " is-active" : ""}`}
                aria-pressed={format === val}
                onClick={() => setFormat(val)}
              >
                {t(labelKey)}
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset className="conj-setup-group">
          <legend>{t("conj.practice.countLabel")}</legend>
          <div className="conj-chip-grid">
            {([5, 10, 20] as const).map((n) => (
              <button
                key={n}
                type="button"
                className={`conj-chip${count === n ? " is-active" : ""}`}
                aria-pressed={count === n}
                onClick={() => setCount(n)}
              >
                {t("conj.practice.countUnit", { count: n })}
              </button>
            ))}
          </div>
        </fieldset>

        <button
          type="button"
          className="btn btn-primary conj-start-btn"
          onClick={() => launch(currentConfig())}
        >
          {t("conj.practice.start")}
        </button>
      </div>
    );
  }

  // ---- EMPTY GENERATED SESSION ----
  if (questions.length === 0) {
    return (
      <div className="conj-practice-empty">
        <p>{t("conj.practice.empty")}</p>
        <div className="conj-empty-actions">
          <button type="button" className="btn btn-primary" onClick={() => setPhase("setup")}>
            {t("conj.practice.settings")}
          </button>
          <button type="button" className="btn btn-secondary" onClick={onBack}>
            {t("conj.action.backToHub")}
          </button>
        </div>
      </div>
    );
  }

  // ---- SETTLEMENT PHASE ----
  if (phase === "settlement") {
    const correctCount = results.filter((r) => r.correct).length;
    const total = results.length;
    const rate = total > 0 ? Math.round((correctCount / total) * 100) : 0;
    const missed = results.filter((r) => !r.correct).map((r) => r.q);

    return (
      <div className="conj-settlement">
        <h2 className="conj-settle-title">{t("conj.settle.title")}</h2>
        <div className="conj-settle-stats">
          <div className="conj-stat-card">
            <div className="conj-stat-val">{t("conj.settle.score", { correct: correctCount, total })}</div>
          </div>
          <div className="conj-stat-card">
            <div className="conj-stat-val">{t("conj.settle.accuracy", { rate })}</div>
          </div>
          <div className="conj-stat-card">
            <div className="conj-stat-val is-xp">{t("conj.settle.xp", { xp: xpEarned })}</div>
          </div>
        </div>

        {missed.length === 0 ? (
          <p className="conj-settle-perfect">{t("conj.settle.perfect")}</p>
        ) : (
          <section className="conj-missed-card">
            <h3>{t("conj.settle.missedTitle")}</h3>
            <ul className="conj-missed-list">
              {missed.map((q) => (
                <li key={q.id} className="conj-missed-item">
                  <div>
                    <strong>{q.displayInfinitive}</strong> ·{" "}
                    <span>{t(TENSE_BY_KEY[q.tenseKey].labelKey)}</span>
                  </div>
                  <div className="conj-missed-ans">
                    {q.promptPronoun}
                    <span className="conj-end">{q.answer}</span>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}

        <div className="conj-settle-actions">
          {missed.length > 0 && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => launch(currentConfig(), missed)}
            >
              {t("conj.settle.retryMissed", { count: missed.length })}
            </button>
          )}
          <button
            type="button"
            className={`btn ${missed.length === 0 ? "btn-primary" : "btn-secondary"}`}
            onClick={() => launch(currentConfig())}
          >
            {t("conj.settle.again")}
          </button>
          {targetKind === "verb" && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => onOpenTable(selectedVerb, selectedPronominal)}
            >
              {t("conj.action.jumpToTable")}
            </button>
          )}
          <button type="button" className="btn btn-secondary" onClick={() => setPhase("setup")}>
            {t("conj.practice.settings")}
          </button>
          <button type="button" className="btn btn-secondary" onClick={onBack}>
            {t("conj.action.backToHub")}
          </button>
        </div>
      </div>
    );
  }

  // ---- QUIZ PHASE ----
  const meta = TENSE_BY_KEY[currentQuestion.tenseKey];
  const model = MODEL_BY_ID[currentQuestion.modelId];
  const verbEntry = VERB_BY_INFINITIVE.get(currentQuestion.infinitive);
  const progressPct = ((index + (checked ? 1 : 0)) / questions.length) * 100;
  const isCoreTense = CORE_TENSE_KEYS.includes(currentQuestion.tenseKey);

  return (
    <div className="conj-quiz">
      <div className="lesson-header">
        <button type="button" className="btn btn-secondary btn-small" onClick={onBack}>
          {t("conj.practice.exit")}
        </button>
        <div className="lesson-progress-track">
          <div className="lesson-progress-fill" style={{ width: `${progressPct}%` }} />
        </div>
        <button type="button" className="btn btn-secondary btn-small" onClick={() => setPhase("setup")}>
          {t("conj.practice.settings")}
        </button>
      </div>

      <p className="conj-quiz-counter">
        {t("conj.practice.progress", { current: index + 1, total: questions.length })}
      </p>

      <div className="conj-quiz-card">
        <div className="conj-quiz-badges">
          <span className="conj-pill">
            {t(MOODS.find((m) => m.id === meta.mood)!.labelKey)}
          </span>
          <span className={`conj-pill${isCoreTense ? " is-core" : ""}`}>{t(meta.labelKey)}</span>
          {currentQuestion.genderHint && (
            <span className="conj-pill">
              {currentQuestion.genderHint === "f"
                ? t("conj.practice.genderF")
                : t("conj.practice.genderM")}
            </span>
          )}
        </div>

        <h2 className="conj-quiz-verb">{currentQuestion.displayInfinitive}</h2>
        {locale === "zh-CN" && verbEntry?.glossZh && (
          <p className="conj-quiz-gloss">{verbEntry.glossZh}</p>
        )}

        <div className="conj-quiz-prompt">
          <span className="conj-prompt-pronoun">{currentQuestion.promptPronoun}</span>
          <span className="conj-prompt-blank">
            {checked ? (
              <span className="conj-answer-inline">{currentQuestion.answer}</span>
            ) : (
              "_____"
            )}
          </span>
        </div>

        {currentQuestion.format === "choice" && currentQuestion.options ? (
          <div className="options conj-options">
            {currentQuestion.options.map((opt) => {
              const isSelected = selectedOption === opt;
              const isAnswer =
                opt === currentQuestion.answer || currentQuestion.alternatives.includes(opt);
              const cls = checked
                ? isAnswer
                  ? "option-btn correct"
                  : isSelected
                    ? "option-btn wrong"
                    : "option-btn"
                : isSelected
                  ? "option-btn selected"
                  : "option-btn";
              return (
                <button
                  key={opt}
                  type="button"
                  className={cls}
                  disabled={Boolean(checked)}
                  onClick={() => {
                    setSelectedOption(opt);
                    handleCheck(opt);
                  }}
                >
                  {opt}
                </button>
              );
            })}
          </div>
        ) : (
          <form
            className="conj-type-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (checked) handleNext();
              else handleCheck();
            }}
          >
            <input
              ref={inputRef}
              type="text"
              className="conj-type-input"
              aria-label={t("conj.practice.inputLabel")}
              placeholder={t("conj.practice.inputPlaceholder")}
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              disabled={Boolean(checked)}
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
            />
            <div className="conj-accent-bar">
              {ACCENT_KEYS.map((ch) => (
                <button
                  key={ch}
                  type="button"
                  className="conj-accent-key"
                  disabled={Boolean(checked)}
                  onClick={() => insertAccent(ch)}
                >
                  {ch}
                </button>
              ))}
            </div>
            {!checked && (
              <button
                type="submit"
                className="btn btn-primary conj-check-btn"
                disabled={!inputValue.trim()}
              >
                {t("common.check")}
              </button>
            )}
          </form>
        )}

        {checked && (
          <div className={`feedback ${checked.correct ? "good" : "bad"} conj-feedback`}>
            <div className="conj-feedback-title">
              {checked.correct ? t("question.correct") : t("question.incorrect")}
            </div>
            {!checked.correct && (
              <p className="conj-feedback-line">
                {checked.accentNearMiss && (
                  <strong className="conj-accent-warn">{t("conj.practice.accentNearMiss")} </strong>
                )}
                {t("conj.practice.answerIs", {
                  answer: `${currentQuestion.promptPronoun}${currentQuestion.answer}`,
                })}
              </p>
            )}
            {currentQuestion.alternatives.length > 0 && (
              <p className="conj-feedback-alt">
                {t("conj.practice.alsoAccepted", {
                  forms: currentQuestion.alternatives.join(" / "),
                })}
              </p>
            )}
            {model && (
              <p className="conj-feedback-note">
                {locale === "fr" ? model.summaryFr : model.summaryZh}
              </p>
            )}
            <button type="button" className="btn btn-primary conj-next-btn" onClick={handleNext}>
              {index + 1 >= questions.length ? t("conj.practice.finish") : t("common.continue")}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
