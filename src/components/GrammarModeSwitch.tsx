import { useLocale } from "../i18n/LocaleProvider";

export type GrammarMode = "practice" | "library";

interface Props {
  mode: GrammarMode;
  onChange: (mode: GrammarMode) => void;
}

export function GrammarModeSwitch({ mode, onChange }: Props) {
  const { t } = useLocale();
  return (
    <div
      className="vocab-mode-switch grammar-mode-switch"
      role="tablist"
      aria-label={t("grammar.mode.label")}
    >
      <button
        type="button"
        role="tab"
        aria-selected={mode === "practice"}
        className={`vocab-mode-btn${mode === "practice" ? " is-active" : ""}`}
        onClick={() => onChange("practice")}
      >
        {t("grammar.mode.practice")}
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={mode === "library"}
        className={`vocab-mode-btn${mode === "library" ? " is-active" : ""}`}
        onClick={() => onChange("library")}
      >
        {t("grammar.mode.library")}
      </button>
    </div>
  );
}
