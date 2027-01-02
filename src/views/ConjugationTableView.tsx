import { useMemo, useState } from "react";
import { conjugateVerb } from "../conjugation/engine";
import { VERBS_BY_MODEL } from "../conjugation/lexicon";
import type { ConjugationPrefs } from "../conjugation/storage";
import { CORE_TENSE_SET, LITERARY_TENSE_KEYS, MOODS, TENSE_BY_KEY } from "../conjugation/tenses";
import type {
  ConjugatedForm,
  ConjugatedRow,
  ConjugatedTenseBlock,
  TenseKey,
  VerbEntry,
} from "../conjugation/types";
import { useLocale } from "../i18n/LocaleProvider";
import { useStudyTimer } from "../studyTimer";
import type { StudyKind } from "../engine";
import { StarIcon } from "../components/icons";

interface Props {
  entry: VerbEntry;
  initialPronominal?: boolean;
  highlightTense?: TenseKey;
  bookmarked: boolean;
  prefs: ConjugationPrefs;
  onUpdatePrefs: (patch: Partial<ConjugationPrefs>) => void;
  onToggleBookmark: (infinitive: string) => void;
  onBack: () => void;
  backLabel?: string;
  onOpenVerb: (infinitive: string, pronominal?: boolean) => void;
  onPracticeVerb: (infinitive: string, pronominal: boolean, aux?: "avoir" | "etre") => void;
  onStudyTick?: (kind: StudyKind, seconds: number) => void;
}

function renderForm(form: ConjugatedForm, highlight: boolean) {
  if (!highlight) return <span>{form.form}</span>;
  return (
    <span>
      {form.radical && <span className="conj-rad">{form.radical}</span>}
      {form.stemShift && <span className="conj-shift">{form.stemShift}</span>}
      {form.ending && <span className="conj-end">{form.ending}</span>}
    </span>
  );
}

function auxLabelKey(aux: VerbEntry["aux"]) {
  if (aux === "etre") return "conj.badge.auxEtre" as const;
  if (aux === "both") return "conj.badge.auxBoth" as const;
  return "conj.badge.auxAvoir" as const;
}

function groupLabelKey(group: VerbEntry["group"]) {
  if (group === "aux") return "conj.group.aux" as const;
  if (group === 1) return "conj.group.1" as const;
  if (group === 2) return "conj.group.2" as const;
  return "conj.group.3" as const;
}

export function ConjugationTableView({
  entry,
  initialPronominal,
  highlightTense,
  bookmarked,
  prefs,
  onUpdatePrefs,
  onToggleBookmark,
  onBack,
  backLabel,
  onOpenVerb,
  onPracticeVerb,
  onStudyTick,
}: Props) {
  const { locale, t } = useLocale();
  const [pronominal, setPronominal] = useState(
    entry.alwaysPronominal ? true : Boolean(initialPronominal && entry.supportsPronominal)
  );
  const [auxChoice, setAuxChoice] = useState<"avoir" | "etre">("etre");
  const [blindfold, setBlindfold] = useState(false);
  const [revealed, setRevealed] = useState<Set<string>>(() => new Set());
  const [familyLimit, setFamilyLimit] = useState(24);

  useStudyTimer((seconds) => onStudyTick?.("read", seconds));

  const table = useMemo(
    () =>
      conjugateVerb(entry, {
        pronominal,
        aux: entry.aux === "both" ? auxChoice : undefined,
      }),
    [entry, pronominal, auxChoice]
  );

  const familyMembers = useMemo(
    () =>
      (VERBS_BY_MODEL.get(table.model.id) ?? []).filter(
        (m) => m.infinitive !== entry.infinitive
      ),
    [table.model.id, entry.infinitive]
  );

  const isCoreScope = prefs.tableScope === "core";
  const showLiterary = prefs.showLiterary;

  const toggleReveal = (cellId: string) => {
    setRevealed((prev) => {
      const next = new Set(prev);
      if (next.has(cellId)) next.delete(cellId);
      else next.add(cellId);
      return next;
    });
  };

  const revealAll = () => {
    const next = new Set<string>();
    for (const block of Object.values(table.tenses)) {
      for (const row of block.rows) {
        if (row.form) next.add(`${block.key}:${row.personIndex}`);
      }
    }
    setRevealed(next);
  };

  const renderTenseCard = (block: ConjugatedTenseBlock) => {
    const meta = TENSE_BY_KEY[block.key];
    const isHighlighted = highlightTense === block.key;
    const isLiterary = meta.tier === "literary";
    const visibleRows = block.rows;
    const hasAnyForm = visibleRows.some((r) => r.form !== null);

    return (
      <section
        key={block.key}
        className={`conj-tense-card${isHighlighted ? " is-highlighted" : ""}${isLiterary ? " is-literary" : ""}`}
        data-tense={block.key}
      >
        <header className="conj-tense-head">
          <h4 className="conj-tense-title">{t(meta.labelKey)}</h4>
          {isLiterary && <span className="conj-pill is-literary">{t("conj.literary.badge")}</span>}
        </header>

        {!hasAnyForm ? (
          <p className="conj-empty-slot">{t("conj.notExist")}</p>
        ) : (
          <ul className="conj-rows">
            {visibleRows.map((row: ConjugatedRow) => {
              const cellId = `${block.key}:${row.personIndex}`;
              const isHidden = blindfold && row.form !== null && !revealed.has(cellId);
              const pronoun =
                row.pronounDisplay ||
                row.slotTag ||
                (meta.mood === "imperatif"
                  ? t(
                      `conj.person.imp.${row.personIndex}` as
                        | "conj.person.imp.0"
                        | "conj.person.imp.1"
                        | "conj.person.imp.2"
                    )
                  : "");

              return (
                <li key={cellId} className="conj-row">
                  <span className="conj-pronoun">{pronoun}</span>
                  {row.form === null ? (
                    <span className="conj-missing">—</span>
                  ) : isHidden ? (
                    <button
                      type="button"
                      className="conj-mask"
                      onClick={() => toggleReveal(cellId)}
                    >
                      • • •
                    </button>
                  ) : (
                    <span
                      className="conj-form"
                      onClick={blindfold ? () => toggleReveal(cellId) : undefined}
                    >
                      {row.compoundAux && row.participleText ? (
                        <>
                          <span className={prefs.highlightEndings ? "conj-aux" : ""}>
                            {row.compoundAux}
                          </span>{" "}
                          <span className={prefs.highlightEndings ? "conj-end" : ""}>
                            {row.participleText}
                          </span>
                          {row.agreementNote && (
                            <span className="conj-agree">{row.agreementNote}</span>
                          )}
                        </>
                      ) : (
                        renderForm(row.form, prefs.highlightEndings)
                      )}
                      {row.form.alternatives && row.form.alternatives.length > 0 && (
                        <span className="conj-alt">
                          {" "}
                          / {row.form.alternatives.join(" / ")}
                        </span>
                      )}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    );
  };

  const displayVerb = pronominal ? table.tenses["inf.present"].rows[0]?.form?.form ?? entry.displayInfinitive : entry.infinitive;

  return (
    <div className="conj-detail">
      <div className="conj-topbar">
        <button type="button" className="btn btn-secondary btn-small" onClick={onBack}>
          ← {backLabel ?? t("conj.action.backToHub")}
        </button>
        <button
          type="button"
          className={`conj-bookmark-btn${bookmarked ? " is-active" : ""}`}
          aria-pressed={bookmarked}
          onClick={() => onToggleBookmark(entry.infinitive)}
        >
          <StarIcon filled={bookmarked} className="conj-star-icon" />
          <span>{bookmarked ? t("conj.action.bookmarked") : t("conj.action.bookmark")}</span>
        </button>
      </div>

      <header className="conj-hero-card">
        <div className="conj-hero-main">
          <div>
            <h2 className="conj-hero-verb">{displayVerb}</h2>
            {locale === "zh-CN" && entry.glossZh && (
              <p className="conj-hero-gloss">{entry.glossZh}</p>
            )}
          </div>
          <button
            type="button"
            className="btn btn-primary conj-hero-cta"
            onClick={() =>
              onPracticeVerb(
                entry.infinitive,
                pronominal,
                entry.aux === "both" ? auxChoice : undefined
              )
            }
          >
            {t("conj.action.practiceThis")}
          </button>
        </div>

        <div className="conj-badges">
          <span className="conj-pill">{t(groupLabelKey(entry.group))}</span>
          <span className="conj-pill">{t(auxLabelKey(entry.aux))}</span>
          <button
            type="button"
            className="conj-pill conj-pill-btn"
            onClick={() => onOpenVerb(table.model.infinitive)}
          >
            {t("conj.badge.model", { num: table.model.number, name: table.model.infinitive })}
          </button>
          {entry.alwaysPronominal && (
            <span className="conj-pill">{t("conj.badge.alwaysPronominal")}</span>
          )}
          {table.model.defective && (
            <span className="conj-pill is-warn">{t("conj.badge.defective")}</span>
          )}
          {entry.impersonal && (
            <span className="conj-pill is-warn">{t("conj.badge.impersonal")}</span>
          )}
          {entry.hAspire && <span className="conj-pill is-warn">{t("conj.badge.hAspire")}</span>}
        </div>
      </header>

      <div className="conj-controls">
        <div className="conj-segmented" role="group" aria-label={t("conj.scope.label")}>
          <button
            type="button"
            className={`conj-seg-btn${isCoreScope ? " is-active" : ""}`}
            aria-pressed={isCoreScope}
            onClick={() => onUpdatePrefs({ tableScope: "core" })}
          >
            {t("conj.scope.core")}
          </button>
          <button
            type="button"
            className={`conj-seg-btn${!isCoreScope ? " is-active" : ""}`}
            aria-pressed={!isCoreScope}
            onClick={() => onUpdatePrefs({ tableScope: "all" })}
          >
            {t("conj.scope.all")}
          </button>
        </div>

        <div className="conj-toggles">
          {!entry.alwaysPronominal && entry.supportsPronominal && (
            <button
              type="button"
              className={`conj-chip${pronominal ? " is-active" : ""}`}
              aria-pressed={pronominal}
              onClick={() => setPronominal((v) => !v)}
            >
              {t("conj.toggle.pronominal", {
                form: conjugateVerb(entry, { pronominal: true }).tenses["inf.present"].rows[0]
                  ?.form?.form ?? `se ${entry.infinitive}`,
              })}
            </button>
          )}
          {!pronominal && entry.aux === "both" && (
            <div className="conj-aux-switch">
              <span className="conj-aux-label">{t("conj.toggle.auxLabel")}</span>
              <button
                type="button"
                className={`conj-chip${auxChoice === "etre" ? " is-active" : ""}`}
                aria-pressed={auxChoice === "etre"}
                onClick={() => setAuxChoice("etre")}
              >
                être
              </button>
              <button
                type="button"
                className={`conj-chip${auxChoice === "avoir" ? " is-active" : ""}`}
                aria-pressed={auxChoice === "avoir"}
                onClick={() => setAuxChoice("avoir")}
              >
                avoir
              </button>
            </div>
          )}
          <button
            type="button"
            className={`conj-chip${prefs.highlightEndings ? " is-active" : ""}`}
            aria-pressed={prefs.highlightEndings}
            onClick={() => onUpdatePrefs({ highlightEndings: !prefs.highlightEndings })}
          >
            {t("conj.toggle.highlight")}
          </button>
          <button
            type="button"
            className={`conj-chip${blindfold ? " is-active" : ""}`}
            aria-pressed={blindfold}
            onClick={() => {
              setBlindfold((v) => !v);
              setRevealed(new Set());
            }}
          >
            {t("conj.toggle.blindfold")}
          </button>
        </div>
      </div>

      {isCoreScope && <p className="conj-scope-note">{t("conj.scope.coreDesc")}</p>}

      {blindfold && (
        <div className="conj-blindfold-bar">
          <span>{t("conj.blindfold.hint")}</span>
          <div className="conj-blindfold-actions">
            <button type="button" className="btn btn-secondary btn-small" onClick={revealAll}>
              {t("conj.action.revealAll")}
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-small"
              onClick={() => setRevealed(new Set())}
            >
              {t("conj.action.hideAll")}
            </button>
          </div>
        </div>
      )}

      <section className="conj-rule-card">
        <div className="conj-rule-head">
          <strong>{t("conj.rule.title")}</strong>
          <span className="conj-rule-summary">
            {locale === "fr" ? table.model.summaryFr : table.model.summaryZh}
          </span>
        </div>
        <p className="conj-rule-note">
          {locale === "fr" ? table.model.noteFr : table.model.noteZh}
        </p>
        <p className="conj-rule-example">
          <span className="conj-rule-example-label">{t("conj.rule.example")} :</span>{" "}
          <em>{table.model.exampleFr}</em>
          {locale === "zh-CN" && (
            <span className="conj-rule-example-zh"> — {table.model.exampleZh}</span>
          )}
        </p>
      </section>

      {isCoreScope ? (
        <div className="conj-core-grid">
          {(["ind.present", "ind.passeCompose", "ind.imparfait", "ind.futurSimple", "part.present"] as const).map(
            (key) => renderTenseCard(table.tenses[key])
          )}
        </div>
      ) : (
        <div className="conj-moods">
          {!showLiterary && (
            <button
              type="button"
              className="btn btn-secondary btn-small conj-literary-toggle"
              aria-expanded={false}
              onClick={() => onUpdatePrefs({ showLiterary: true })}
            >
              + {t("conj.literary.expand", { count: LITERARY_TENSE_KEYS.length })}
            </button>
          )}
          {showLiterary && (
            <button
              type="button"
              className="btn btn-secondary btn-small conj-literary-toggle"
              aria-expanded={true}
              onClick={() => onUpdatePrefs({ showLiterary: false })}
            >
              − {t("conj.literary.collapse", { count: LITERARY_TENSE_KEYS.length })}
            </button>
          )}

          {MOODS.map((mood) => {
            const visiblePairs = mood.pairs.filter((pair) => {
              if (showLiterary) return true;
              return pair.some((tk) => TENSE_BY_KEY[tk].tier !== "literary");
            });
            if (visiblePairs.length === 0) return null;
            return (
              <section key={mood.id} className="conj-mood-section" data-mood={mood.id}>
                <h3 className="conj-mood-title">{t(mood.labelKey)}</h3>
                <div className="conj-pair-list">
                  {visiblePairs.map((pair) => (
                    <div
                      key={pair.join("-")}
                      className={`conj-pair-row${pair.length === 2 ? " is-paired" : ""}`}
                    >
                      {pair.map((tk) => {
                        if (!showLiterary && TENSE_BY_KEY[tk].tier === "literary") return null;
                        return renderTenseCard(table.tenses[tk]);
                      })}
                    </div>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {familyMembers.length > 0 && (
        <section className="conj-family-card">
          <h3 className="conj-family-title">
            {t("conj.family.title", { count: familyMembers.length })}
          </h3>
          <div className="conj-family-chips">
            {familyMembers.slice(0, familyLimit).map((m) => (
              <button
                key={m.infinitive}
                type="button"
                className={`conj-family-chip${CORE_TENSE_SET.size > 0 && m.tier === "core" ? " is-core" : ""}`}
                onClick={() => onOpenVerb(m.infinitive, m.alwaysPronominal)}
              >
                {m.displayInfinitive}
              </button>
            ))}
          </div>
          {familyMembers.length > familyLimit && (
            <button
              type="button"
              className="btn btn-secondary btn-small conj-more-btn"
              onClick={() => setFamilyLimit((n) => n + 40)}
            >
              {t("conj.action.showMore", { count: familyMembers.length - familyLimit })}
            </button>
          )}
        </section>
      )}
    </div>
  );
}
