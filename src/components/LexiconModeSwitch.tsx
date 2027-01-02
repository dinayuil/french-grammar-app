import { useLocale } from "../i18n/LocaleProvider";

export type LexiconMode = "vocab" | "conjugation";

interface Props {
  mode: LexiconMode;
  onChange: (mode: LexiconMode) => void;
}

export function LexiconModeSwitch({ mode, onChange }: Props) {
  const { t } = useLocale();
  return (
    <div
      className="vocab-mode-switch"
      role="tablist"
      aria-label={t("lexicon.mode.label")}
    >
      <button
        type="button"
        role="tab"
        aria-selected={mode === "vocab"}
        className={`vocab-mode-btn${mode === "vocab" ? " is-active" : ""}`}
        onClick={() => onChange("vocab")}
      >
        {t("lexicon.mode.vocab")}
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={mode === "conjugation"}
        className={`vocab-mode-btn${mode === "conjugation" ? " is-active" : ""}`}
        onClick={() => onChange("conjugation")}
      >
        {t("lexicon.mode.conjugation")}
      </button>
    </div>
  );
}
