import { createRoot, type Root } from "react-dom/client";
import { act, useState, type ReactNode } from "react";
import { describe, expect, test, vi } from "vitest";
import { SettingsView } from "./views/SettingsView";
import { LocaleProvider } from "./i18n/LocaleProvider";
import { DEFAULT_PROGRESS } from "./storage";
import type { Progress } from "./types";
import type { ClientSyncController } from "./sync/useClientSync";
import type { SyncSnapshot } from "./sync/types";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  localStorage.clear();
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function withLocale(node: ReactNode) {
  return (
    <LocaleProvider supportedLocales={["zh-CN", "fr"]}>{node}</LocaleProvider>
  );
}

function renderSettings(progress: Progress, onChange: (p: Progress) => void = () => {}) {
  act(() =>
    root.render(withLocale(<SettingsView progress={progress} onChange={onChange} />))
  );
}

const SYNC_SNAPSHOT: SyncSnapshot = {
  status: "idle",
  config: null,
  message: "",
  lastSyncedAt: null,
  conflict: null,
};

function fakeSyncController(): ClientSyncController {
  return {
    subscribe: () => () => {},
    getSnapshot: () => SYNC_SNAPSHOT,
    initialize: async () => {},
    configure: async () => {},
    disconnect: async () => {},
    sync: async () => {},
    resolveConflict: async () => {},
    notifyLocalChange: () => {},
    dispose: () => {},
  };
}

function openGroup(id: "appearance" | "learning" | "data" | "danger") {
  const toggle = container.querySelector<HTMLButtonElement>(
    `[data-settings-group="${id}"] .settings-group-toggle`
  );
  if (!toggle) throw new Error(`设置分组未找到: ${id}`);
  if (toggle.getAttribute("aria-expanded") !== "true") click(toggle);
}

function shareContentButtons(): HTMLButtonElement[] {
  openGroup("learning");
  const group = container.querySelector<HTMLElement>(
    '[role="radiogroup"][aria-label="分享卡内容"]'
  );
  if (!group) throw new Error("分享卡内容设置组未找到");
  return Array.from(group.querySelectorAll<HTMLButtonElement>("button"));
}

function dailyPoolButtons(): HTMLButtonElement[] {
  openGroup("learning");
  const group = container.querySelector<HTMLElement>(
    '[role="radiogroup"][aria-label="每日随机动词范围"]'
  );
  if (!group) throw new Error("每日随机动词范围设置组未找到");
  return Array.from(group.querySelectorAll<HTMLButtonElement>("button"));
}

function click(element: HTMLElement) {
  act(() => {
    element.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
}

describe("SettingsView 同步入口", () => {
  test("网页版没有同步控制器时不显示跨设备同步", () => {
    renderSettings(DEFAULT_PROGRESS);
    openGroup("data");
    expect(container.textContent).not.toContain("跨设备同步");
    expect(container.querySelector("#sync-url")).toBeNull();
  });

  test("原生端传入控制器后显示同步设置", () => {
    act(() =>
      root.render(
        withLocale(
          <SettingsView
            progress={DEFAULT_PROGRESS}
            onChange={() => {}}
            syncController={fakeSyncController()}
          />
        )
      )
    );
    openGroup("data");
    expect(container.textContent).toContain("跨设备同步");
    expect(container.querySelector("#sync-url")).not.toBeNull();
    expect(container.textContent).not.toContain("网页版");
  });
});

describe("SettingsView AI 披露", () => {
  test("底部显示内容说明", () => {
    renderSettings(DEFAULT_PROGRESS);
    expect(container.textContent).toContain("内容由 AI 参与编写与复核");
    expect(container.textContent).toContain("未经过人工法语审校");
  });
});

describe("SettingsView 分享卡内容", () => {
  test("标题为分享卡内容,选项严格为经验、时间、都有", () => {
    renderSettings({ ...DEFAULT_PROGRESS, shareCardContent: "both" });
    openGroup("learning");

    expect(container.textContent).toContain("分享卡内容");
    expect(shareContentButtons().map((button) => button.textContent)).toEqual([
      "经验",
      "时间",
      "都有",
    ]);
    expect(container.textContent).not.toContain("经验（XP）");
    expect(container.textContent).not.toContain("经验(XP)");
  });

  test("默认都有选中", () => {
    renderSettings({ ...DEFAULT_PROGRESS, shareCardContent: "both" });

    const buttons = shareContentButtons();
    expect(buttons.find((button) => button.textContent === "都有")?.getAttribute("aria-checked")).toBe(
      "true"
    );
    expect(buttons.find((button) => button.textContent === "经验")?.getAttribute("aria-checked")).toBe(
      "false"
    );
    expect(buttons.find((button) => button.textContent === "时间")?.getAttribute("aria-checked")).toBe(
      "false"
    );
  });

  test("点击时间通过 onChange 保存模式并保留其他进度字段", () => {
    const progress = {
      ...DEFAULT_PROGRESS,
      xp: 120,
      dailyGoal: 60,
      shareCardContent: "xp" as const,
    };
    const onChange = vi.fn();
    renderSettings(progress, onChange);

    click(shareContentButtons().find((button) => button.textContent === "时间")!);

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith({ ...progress, shareCardContent: "time" });
  });

  test("旧进度对象缺少 shareCardContent 时按都有显示", () => {
    const legacy = { ...DEFAULT_PROGRESS } as Partial<Progress>;
    delete legacy.shareCardContent;
    renderSettings(legacy as Progress);

    expect(shareContentButtons().find((button) => button.textContent === "都有")?.getAttribute(
      "aria-checked"
    )).toBe("true");
  });

  test("选择后重新渲染仍保持选中", () => {
    function Harness() {
      const [progress, setProgress] = useState<Progress>({
        ...DEFAULT_PROGRESS,
        shareCardContent: "both",
      });
      return <SettingsView progress={progress} onChange={setProgress} />;
    }

    act(() => root.render(withLocale(<Harness />)));
    click(shareContentButtons().find((button) => button.textContent === "时间")!);

    const buttons = shareContentButtons();
    expect(buttons.find((button) => button.textContent === "时间")?.getAttribute("aria-checked")).toBe(
      "true"
    );
    expect(buttons.find((button) => button.textContent === "都有")?.getAttribute("aria-checked")).toBe(
      "false"
    );
  });
});

describe("SettingsView 分组折叠与每日动词范围", () => {
  test("默认全部收起并展示摘要，支持独立展开收起与全部展开/收起", () => {
    renderSettings({ ...DEFAULT_PROGRESS, dailyGoal: 60 });

    const toggles = Array.from(
      container.querySelectorAll<HTMLButtonElement>(".settings-group-toggle")
    );
    expect(toggles).toHaveLength(4);
    expect(toggles.every((btn) => btn.getAttribute("aria-expanded") === "false")).toBe(true);
    expect(container.querySelectorAll(".settings-group-body")).toHaveLength(0);
    expect(container.textContent).toContain("60 XP / 天");
    expect(container.textContent).toContain("典范动词");

    openGroup("appearance");
    expect(container.querySelectorAll(".settings-group-body")).toHaveLength(1);
    expect(
      container.querySelector('[data-settings-group="appearance"] .settings-group-toggle')?.getAttribute(
        "aria-expanded"
      )
    ).toBe("true");

    const toggleAll = container.querySelector<HTMLButtonElement>(".settings-expand-all")!;
    expect(toggleAll.textContent).toBe("全部展开");
    click(toggleAll);
    expect(container.querySelectorAll(".settings-group-body")).toHaveLength(4);
    expect(toggleAll.textContent).toBe("全部收起");

    click(toggleAll);
    expect(container.querySelectorAll(".settings-group-body")).toHaveLength(0);
    expect(toggleAll.textContent).toBe("全部展开");
  });

  test("每日随机动词范围支持典范/常用/全部三选一", () => {
    const onPoolChange = vi.fn();
    act(() =>
      root.render(
        withLocale(
          <SettingsView
            progress={DEFAULT_PROGRESS}
            onChange={() => {}}
            dailyVerbPool="models"
            onDailyVerbPoolChange={onPoolChange}
          />
        )
      )
    );

    const buttons = dailyPoolButtons();
    expect(buttons.map((b) => b.textContent)).toEqual(["典范动词", "常用动词", "全部动词"]);
    expect(buttons[0]?.getAttribute("aria-checked")).toBe("true");

    click(buttons[2]!);
    expect(onPoolChange).toHaveBeenCalledWith("all");

    click(buttons[1]!);
    expect(onPoolChange).toHaveBeenCalledWith("curated");
  });
});
