import { useEffect, useState, type ReactNode } from "react";
import type { Progress, ShareCardContent } from "../types";
import type { ThemeChoice } from "../theme";
import type { ClientSyncController } from "../sync/useClientSync";
import type { ClientUpdates } from "../native/useClientUpdates";
import {
  MAX_DAILY_NEW_LIMIT,
  MIN_DAILY_NEW_LIMIT,
  normalizeDailyNewLimit,
  type DailyNewLimit,
} from "../vocabulary/storage";
import {
  DAILY_ALL_VERBS,
  DAILY_CURATED_VERBS,
  DAILY_MODEL_VERBS,
  type DailyVerbPool,
} from "../conjugation/daily";
import { GOAL_PRESETS, STORAGE_KEY } from "../config";
import { DEFAULT_PROGRESS } from "../storage";
import { PlusMinusIcon } from "../components/icons";
import { useLocale } from "../i18n/LocaleProvider";
import { formatNumber } from "../i18n/format";
import { isUiLocale } from "../i18n/locale";
import { ClientUpdateSettings } from "./ClientUpdateSettings";
import { ProgressBackup } from "./ProgressBackup";
import { SyncSettings } from "./SyncSettings";

type SettingsGroupId = "appearance" | "learning" | "data" | "danger";

const ALL_GROUP_IDS: readonly SettingsGroupId[] = [
  "appearance",
  "learning",
  "data",
  "danger",
];

interface Props {
  progress: Progress;
  onChange: (p: Progress) => void;
  themeChoice?: ThemeChoice;
  onThemeChange?: (choice: ThemeChoice) => void;
  dailyVerbPool?: DailyVerbPool;
  onDailyVerbPoolChange?: (pool: DailyVerbPool) => void;
  vocabDailyNewLimit?: DailyNewLimit;
  onVocabDailyNewLimitChange?: (limit: DailyNewLimit) => void;
  vocabAutoSpeak?: boolean;
  onVocabAutoSpeakChange?: (enabled: boolean) => void;
  /** 只在原生容器传入;网页版保持 null,对应设置完全不渲染。 */
  syncController?: ClientSyncController | null;
  /** 只在原生容器传入;网页版为 null,不显示客户端更新入口。 */
  clientUpdates?: ClientUpdates | null;
}

const THEME_OPTIONS: ReadonlyArray<{
  value: ThemeChoice;
  key:
    | "settings.theme.light"
    | "settings.theme.system"
    | "settings.theme.dark";
}> = [
  { value: "light", key: "settings.theme.light" },
  { value: "system", key: "settings.theme.system" },
  { value: "dark", key: "settings.theme.dark" },
];

const SHARE_CONTENT_OPTIONS: ReadonlyArray<{
  value: ShareCardContent;
  key:
    | "settings.shareCard.xp"
    | "settings.shareCard.time"
    | "settings.shareCard.both";
}> = [
  { value: "xp", key: "settings.shareCard.xp" },
  { value: "time", key: "settings.shareCard.time" },
  { value: "both", key: "settings.shareCard.both" },
];

const DAILY_POOL_OPTIONS: ReadonlyArray<{
  value: DailyVerbPool;
  key:
    | "settings.dailyVerbPool.models"
    | "settings.dailyVerbPool.curated"
    | "settings.dailyVerbPool.all";
  hintKey:
    | "settings.dailyVerbPool.hint.models"
    | "settings.dailyVerbPool.hint.curated"
    | "settings.dailyVerbPool.hint.all";
  count: number;
}> = [
  {
    value: "models",
    key: "settings.dailyVerbPool.models",
    hintKey: "settings.dailyVerbPool.hint.models",
    count: DAILY_MODEL_VERBS.length,
  },
  {
    value: "curated",
    key: "settings.dailyVerbPool.curated",
    hintKey: "settings.dailyVerbPool.hint.curated",
    count: DAILY_CURATED_VERBS.length,
  },
  {
    value: "all",
    key: "settings.dailyVerbPool.all",
    hintKey: "settings.dailyVerbPool.hint.all",
    count: DAILY_ALL_VERBS.length,
  },
];

/** 旧运行时对象可能还没有 shareCardContent;选择器按默认「都有」显示。 */
function shareContentFor(progress: Progress): ShareCardContent {
  const value = progress.shareCardContent;
  return value === "xp" || value === "time" || value === "both" ? value : "both";
}

export function SettingsView({
  progress,
  onChange,
  themeChoice = "system",
  onThemeChange,
  dailyVerbPool = "models",
  onDailyVerbPoolChange,
  vocabDailyNewLimit = 15,
  onVocabDailyNewLimitChange,
  vocabAutoSpeak = true,
  onVocabAutoSpeakChange,
  syncController = null,
  clientUpdates = null,
}: Props) {
  const { choice, locale, supportedLocales, setLocale, t } = useLocale();
  const [confirming, setConfirming] = useState(false);
  const [customLimitInput, setCustomLimitInput] = useState(() => String(vocabDailyNewLimit));
  const [openGroups, setOpenGroups] = useState<Set<SettingsGroupId>>(
    () => new Set()
  );

  useEffect(() => {
    setCustomLimitInput(String(vocabDailyNewLimit));
  }, [vocabDailyNewLimit]);

  const applyCustomLimit = () => {
    const parsed = Number.parseInt(customLimitInput.trim(), 10);
    const next = normalizeDailyNewLimit(parsed, vocabDailyNewLimit);
    setCustomLimitInput(String(next));
    onVocabDailyNewLimitChange?.(next);
  };

  const shareContent = shareContentFor(progress);
  // 只列真正注册了界面文案的语言;重复值不生成选项,少于两种时整段隐藏。
  const languages = [...new Set(supportedLocales.filter(isUiLocale))];
  const allOpen = openGroups.size === ALL_GROUP_IDS.length;

  const toggleGroup = (id: SettingsGroupId) => {
    setOpenGroups((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAll = () => {
    setOpenGroups((prev) =>
      prev.size === ALL_GROUP_IDS.length ? new Set() : new Set(ALL_GROUP_IDS)
    );
  };

  const activeThemeMeta =
    THEME_OPTIONS.find((item) => item.value === themeChoice) ?? THEME_OPTIONS[1]!;
  const activePoolMeta =
    DAILY_POOL_OPTIONS.find((item) => item.value === dailyVerbPool) ??
    DAILY_POOL_OPTIONS[0]!;
  const activeLanguageLabel =
    choice === "system" ? t("language.system") : t(`language.${choice}`);

  const appearanceSummaryParts = [
    ...(languages.length >= 2 ? [activeLanguageLabel] : []),
    t(activeThemeMeta.key),
    t(progress.sound ? "settings.sound.on" : "settings.sound.off"),
  ];

  const learningSummaryParts = [
    t("settings.dailyGoalValue", {
      xp: formatNumber(locale, progress.dailyGoal),
    }),
    t(activePoolMeta.key),
    ...(locale !== "fr"
      ? [
          t(
            progress.translationEnabled
              ? "translation.enable"
              : "translation.disable"
          ),
        ]
      : []),
  ];

  const renderGroup = (
    id: SettingsGroupId,
    title: string,
    summary: string,
    children: ReactNode,
    danger = false
  ) => {
    const isOpen = openGroups.has(id);
    return (
      <section
        key={id}
        className={`settings-group${isOpen ? " is-open" : ""}${
          danger ? " is-danger" : ""
        }`}
        data-settings-group={id}
      >
        <button
          type="button"
          className="settings-group-toggle"
          aria-expanded={isOpen}
          onClick={() => toggleGroup(id)}
        >
          <span className="settings-group-copy">
            <span className="settings-group-title">{title}</span>
            <span className="settings-group-summary">{summary}</span>
          </span>
          <PlusMinusIcon open={isOpen} />
        </button>
        {isOpen && <div className="settings-group-body">{children}</div>}
      </section>
    );
  };

  return (
    <div className="settings">
      <div className="settings-header">
        <h1 className="settings-heading">{t("settings.title")}</h1>
        <button
          type="button"
          className="btn btn-secondary btn-small settings-expand-all"
          onClick={toggleAll}
        >
          {t(allOpen ? "settings.collapseAll" : "settings.expandAll")}
        </button>
      </div>

      {clientUpdates && <ClientUpdateSettings updates={clientUpdates} />}

      <div className="settings-groups">
        {renderGroup(
          "appearance",
          t("settings.group.appearance"),
          appearanceSummaryParts.join(" · "),
          <>
            {languages.length >= 2 && (
              <fieldset className="language-settings">
                <legend className="settings-title">{t("language.label")}</legend>
                <div className="goal-presets language-options">
                  <label className="language-option">
                    <input
                      className="visually-hidden"
                      type="radio"
                      name="ui-locale"
                      value="system"
                      checked={choice === "system"}
                      onChange={() => setLocale("system")}
                    />
                    <span
                      className={`theme-option ${
                        choice === "system" ? "selected" : ""
                      }`}
                    >
                      {t("language.system")}
                    </span>
                  </label>
                  {languages.map((code) => (
                    <label className="language-option" key={code}>
                      <input
                        className="visually-hidden"
                        type="radio"
                        name="ui-locale"
                        value={code}
                        checked={choice === code}
                        onChange={() => setLocale(code)}
                      />
                      <span
                        className={`theme-option ${
                          choice === code ? "selected" : ""
                        }`}
                        lang={code}
                      >
                        {t(`language.${code}`)}
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>
            )}

            <div className="settings-title">{t("settings.appearance")}</div>
            <div
              className="goal-presets"
              role="radiogroup"
              aria-label={t("settings.appearance")}
            >
              {THEME_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={themeChoice === option.value}
                  className={`theme-option ${
                    themeChoice === option.value ? "selected" : ""
                  }`}
                  onClick={() => onThemeChange?.(option.value)}
                >
                  {t(option.key)}
                </button>
              ))}
            </div>

            <div className="settings-title">{t("settings.sound")}</div>
            <div className="goal-presets">
              {[
                { value: true, key: "settings.sound.on" },
                { value: false, key: "settings.sound.off" },
              ].map((o) => (
                <button
                  key={String(o.value)}
                  type="button"
                  className={`option-btn ${
                    progress.sound === o.value ? "selected" : ""
                  }`}
                  onClick={() => onChange({ ...progress, sound: o.value })}
                >
                  {t(o.key as "settings.sound.on" | "settings.sound.off")}
                </button>
              ))}
            </div>
          </>
        )}

        {renderGroup(
          "learning",
          t("settings.group.learning"),
          learningSummaryParts.join(" · "),
          <>
            <div className="settings-title">{t("settings.dailyGoal")}</div>
            <div className="goal-presets">
              {GOAL_PRESETS.map((g) => (
                <button
                  key={g}
                  type="button"
                  className={`option-btn ${
                    progress.dailyGoal === g ? "selected" : ""
                  }`}
                  onClick={() => onChange({ ...progress, dailyGoal: g })}
                >
                  {t("settings.dailyGoalValue", {
                    xp: formatNumber(locale, g),
                  })}
                </button>
              ))}
            </div>

            <div className="settings-title">{t("settings.dailyVerbPool")}</div>
            <div
              className="goal-presets"
              role="radiogroup"
              aria-label={t("settings.dailyVerbPool")}
            >
              {DAILY_POOL_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={dailyVerbPool === option.value}
                  className={`theme-option ${
                    dailyVerbPool === option.value ? "selected" : ""
                  }`}
                  onClick={() => onDailyVerbPoolChange?.(option.value)}
                >
                  {t(option.key)}
                </button>
              ))}
            </div>
            <p className="settings-pool-hint">
              {t(activePoolMeta.hintKey, {
                count: formatNumber(locale, activePoolMeta.count),
              })}
            </p>

            <div className="settings-title">{t("settings.vocabDailyNewLimit")}</div>
            <form
              className="vocab-limit-custom-row"
              onSubmit={(e) => {
                e.preventDefault();
                applyCustomLimit();
              }}
            >
              <label className="vocab-limit-custom-label" htmlFor="vocab-daily-limit-input">
                {t("settings.vocabDailyNewLimitCustom", {
                  min: formatNumber(locale, MIN_DAILY_NEW_LIMIT),
                  max: formatNumber(locale, MAX_DAILY_NEW_LIMIT),
                })}
              </label>
              <div className="vocab-limit-custom-controls">
                <input
                  id="vocab-daily-limit-input"
                  type="number"
                  inputMode="numeric"
                  min={MIN_DAILY_NEW_LIMIT}
                  max={MAX_DAILY_NEW_LIMIT}
                  className="vocab-limit-input"
                  value={customLimitInput}
                  onChange={(e) => setCustomLimitInput(e.target.value)}
                />
                <button type="submit" className="btn btn-secondary btn-small">
                  {t("settings.vocabDailyNewLimitApply")}
                </button>
              </div>
            </form>

            <div className="settings-title">{t("settings.vocabAutoSpeak")}</div>
            <div className="goal-presets">
              {[
                { value: true, key: "settings.sound.on" as const },
                { value: false, key: "settings.sound.off" as const },
              ].map((o) => (
                <button
                  key={`vocab-autospeak-${String(o.value)}`}
                  type="button"
                  className={`option-btn ${
                    vocabAutoSpeak === o.value ? "selected" : ""
                  }`}
                  onClick={() => onVocabAutoSpeakChange?.(o.value)}
                >
                  {t(o.key)}
                </button>
              ))}
            </div>

            {locale !== "fr" && (
              <>
                <div className="settings-title">{t("translation.title")}</div>
                <div className="goal-presets">
                  {[
                    { value: true, key: "translation.enable" },
                    { value: false, key: "translation.disable" },
                  ].map((o) => (
                    <button
                      key={String(o.value)}
                      type="button"
                      className={`option-btn ${
                        progress.translationEnabled === o.value
                          ? "selected"
                          : ""
                      }`}
                      onClick={() =>
                        onChange({ ...progress, translationEnabled: o.value })
                      }
                    >
                      {t(o.key as "translation.enable" | "translation.disable")}
                    </button>
                  ))}
                </div>

                <div className="settings-title">{t("translation.timing")}</div>
                <div className="goal-presets">
                  {[
                    {
                      value: "before" as const,
                      key: "translation.before" as const,
                    },
                    {
                      value: "after" as const,
                      key: "translation.after" as const,
                    },
                  ].map((o) => (
                    <button
                      key={o.value}
                      type="button"
                      className={`option-btn ${
                        progress.translationTiming === o.value ? "selected" : ""
                      }`}
                      disabled={!progress.translationEnabled}
                      onClick={() =>
                        onChange({ ...progress, translationTiming: o.value })
                      }
                    >
                      {t(o.key)}
                    </button>
                  ))}
                </div>
              </>
            )}

            <div className="settings-title">{t("settings.shareCard")}</div>
            <div
              className="goal-presets"
              role="radiogroup"
              aria-label={t("settings.shareCard")}
            >
              {SHARE_CONTENT_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={shareContent === option.value}
                  className={`option-btn ${
                    shareContent === option.value ? "selected" : ""
                  }`}
                  onClick={() =>
                    onChange({ ...progress, shareCardContent: option.value })
                  }
                >
                  {t(option.key)}
                </button>
              ))}
            </div>
          </>
        )}

        {renderGroup(
          "data",
          t("settings.group.data"),
          syncController
            ? t("settings.summary.backupAndSync")
            : t("settings.summary.backupOnly"),
          <>
            <ProgressBackup progress={progress} onChange={onChange} />
            {syncController && <SyncSettings controller={syncController} />}
          </>
        )}

        {renderGroup(
          "danger",
          t("settings.group.danger"),
          t("settings.summary.danger"),
          confirming ? (
            <div className="danger-row">
              <span>{t("settings.clearConfirm")}</span>
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => {
                  localStorage.removeItem(STORAGE_KEY);
                  onChange({ ...DEFAULT_PROGRESS });
                  setConfirming(false);
                }}
              >
                {t("settings.clearConfirmAction")}
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setConfirming(false)}
              >
                {t("common.cancel")}
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="btn btn-danger-outline"
              onClick={() => setConfirming(true)}
            >
              {t("settings.clear")}
            </button>
          ),
          true
        )}
      </div>

      <div className="settings-note">{t("settings.note")}</div>
    </div>
  );
}
