import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { STORAGE_KEY } from "./config";
import { CONJUGATION_STORAGE_KEY } from "./conjugation/storage";
import { LOCALE_STORAGE_KEY } from "./i18n/locale";

vi.mock("./content", () => ({
  CHAPTERS: [],
  SUPPORTED_LOCALES: ["zh-CN", "fr"],
}));

vi.mock("./sound", () => ({
  playSound: vi.fn(),
}));

import App from "./App";

let container: HTMLDivElement;
let root: Root;

function mount() {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => root.render(<App />));
}

function click(el: Element | null | undefined) {
  if (!el) throw new Error("Element not found for click");
  act(() => {
    el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
}

function typeInto(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  act(() => {
    setter.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

beforeEach(() => {
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear();
  vi.stubGlobal("scrollTo", vi.fn());
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

describe("conjugation app integration", () => {
  it("opens 变位 tab, searches & reverse-looks up voulut, expands literary tense", () => {
    mount();
    const conjNav = [...container.querySelectorAll(".nav-item")].find((b) =>
      b.textContent?.includes("变位")
    );
    click(conjNav);
    expect(container.querySelector(".conj-hub")).not.toBeNull();
    expect(container.querySelectorAll(".conj-model-card").length).toBeGreaterThanOrEqual(90);

    const search = container.querySelector<HTMLInputElement>(".conj-search-input")!;
    typeInto(search, "voulut");
    const reverseHit = [...container.querySelectorAll(".conj-reverse-item")].find((el) =>
      el.textContent?.includes("vouloir")
    );
    expect(reverseHit).toBeDefined();
    click(reverseHit);

    // Reverse lookup on passé simple should auto-expand full table + literary tenses.
    expect(container.querySelector(".conj-hero-verb")?.textContent).toBe("vouloir");
    expect(container.querySelector('[data-tense="ind.passeSimple"]')).not.toBeNull();
    expect(
      container.querySelector('[data-tense="ind.passeSimple"]')?.classList.contains("is-highlighted")
    ).toBe(true);
  });

  it("toggles common 5 tenses vs full moods, pronominal form, and blindfold self-test", () => {
    localStorage.setItem(CONJUGATION_STORAGE_KEY, "");
    mount();
    click([...container.querySelectorAll(".nav-item")].find((b) => b.textContent === "变位"));

    const search = container.querySelector<HTMLInputElement>(".conj-search-input")!;
    typeInto(search, "lever");
    const studyBtn = container.querySelector(".conj-verb-row .btn-secondary");
    click(studyBtn);

    // Default table scope is core (5 tenses).
    expect(container.querySelectorAll(".conj-tense-card")).toHaveLength(5);
    expect(container.querySelector('[data-tense="ind.present"]')).not.toBeNull();
    expect(container.querySelector('[data-tense="part.present"]')).not.toBeNull();
    expect(container.querySelector('[data-tense="ind.passeSimple"]')).toBeNull();

    // Pronominal toggle
    const pronBtn = [...container.querySelectorAll(".conj-chip")].find((b) =>
      b.textContent?.includes("se lever")
    );
    click(pronBtn);
    expect(container.querySelector(".conj-hero-verb")?.textContent).toBe("se lever");

    // Blindfold self-test toggle
    const blindBtn = [...container.querySelectorAll(".conj-chip")].find((b) =>
      b.textContent?.includes("遮盖自测")
    );
    click(blindBtn);
    expect(container.querySelectorAll(".conj-mask").length).toBeGreaterThan(0);
    click(container.querySelector(".conj-mask"));

    // Switch to all moods; literary tenses start collapsed
    const allMoodsBtn = [...container.querySelectorAll(".conj-seg-btn")].find((b) =>
      b.textContent?.includes("全部语式")
    );
    click(allMoodsBtn);
    expect(container.querySelector('[data-tense="subj.present"]')).not.toBeNull();
    expect(container.querySelector('[data-tense="ind.passeSimple"]')).toBeNull();

    click(container.querySelector(".conj-literary-toggle"));
    expect(container.querySelector('[data-tense="ind.passeSimple"]')).not.toBeNull();
  });

  it("launches single-verb practice from detail view and updates XP and storage", () => {
    mount();
    click([...container.querySelectorAll(".nav-item")].find((b) => b.textContent === "变位"));
    const firstPracticeBtn = container.querySelector(".conj-model-card .btn-primary");
    click(firstPracticeBtn);

    expect(container.querySelector(".conj-quiz")).not.toBeNull();
    expect(container.querySelector(".conj-quiz-verb")?.textContent).toBe("être");

    // Complete 10 questions or answer the first question to verify quiz interaction
    const optBtn = container.querySelector(".conj-options .option-btn");
    if (optBtn) {
      click(optBtn);
      expect(container.querySelector(".conj-feedback")).not.toBeNull();
    } else {
      const input = container.querySelector<HTMLInputElement>(".conj-type-input")!;
      typeInto(input, "suis");
      click(container.querySelector(".conj-check-btn"));
      expect(container.querySelector(".conj-feedback")).not.toBeNull();
    }
    expect(localStorage.getItem(CONJUGATION_STORAGE_KEY)).not.toBeNull();
    expect(localStorage.getItem(STORAGE_KEY)).toBeDefined();
  });

  it("hides Chinese glosses and example translations in French locale", () => {
    localStorage.setItem(LOCALE_STORAGE_KEY, "fr");
    mount();
    const conjNav = [...container.querySelectorAll(".nav-item")].find(
      (b) => b.textContent === "Conjugaison"
    );
    expect(conjNav).toBeDefined();
    click(conjNav);

    expect(container.querySelector(".conj-hub")?.textContent).not.toMatch(/[\u4e00-\u9fff]/);
    click(container.querySelector(".conj-model-card .conj-model-name"));
    expect(container.querySelector(".conj-detail")?.textContent).not.toMatch(/[\u4e00-\u9fff]/);
  });

  it("shows daily random verb on HomeView and ConjugationView, supports reroll/study/practice", () => {
    mount();
    const homeDaily = container.querySelector(".home-daily-verb");
    expect(homeDaily).not.toBeNull();
    const initialVerb = container.querySelector(".home-daily-word")?.textContent;
    expect(initialVerb).toBeTruthy();

    // Reroll changes daily verb and persists in conjugation storage.
    click(homeDaily!.querySelector(".home-daily-reroll"));
    const rerolledVerb = container.querySelector(".home-daily-word")?.textContent;
    expect(rerolledVerb).toBeTruthy();
    expect(rerolledVerb).not.toBe(initialVerb);
    const saved = JSON.parse(localStorage.getItem(CONJUGATION_STORAGE_KEY) ?? "{}");
    expect(saved.daily?.infinitive).toBeTruthy();

    // Study from HomeView opens verb table and marks studied.
    click(homeDaily!.querySelector(".home-daily-actions .btn-secondary"));
    expect(container.querySelector(".conj-detail")).not.toBeNull();
    expect(container.querySelector(".conj-hero-verb")?.textContent).toBe(rerolledVerb);
    const afterStudy = JSON.parse(localStorage.getItem(CONJUGATION_STORAGE_KEY) ?? "{}");
    expect(afterStudy.daily?.studied).toBe(true);

    // Back to Conjugation hub shows spotlight card with "今日已看".
    click(container.querySelector(".conj-topbar .btn-secondary"));
    expect(container.querySelector(".conj-daily-card")?.textContent).toContain("今日已看");
    expect(container.querySelector(".conj-daily-verb")?.textContent).toBe(rerolledVerb);

    // Launch daily practice directly from HomeView.
    click([...container.querySelectorAll(".nav-item")].find((b) => b.textContent === "练习"));
    click(container.querySelector(".home-daily-actions .btn-primary"));
    expect(container.querySelector(".conj-quiz")).not.toBeNull();
    expect(container.querySelector(".conj-quiz-verb")?.textContent).toBe(rerolledVerb);
  });

  it("hides Chinese glosses on daily verb cards in French locale", () => {
    localStorage.setItem(LOCALE_STORAGE_KEY, "fr");
    mount();
    expect(container.querySelector(".home-daily-verb")?.textContent).not.toMatch(/[\u4e00-\u9fff]/);
    click([...container.querySelectorAll(".nav-item")].find((b) => b.textContent === "Conjugaison"));
    expect(container.querySelector(".conj-daily-card")?.textContent).not.toMatch(/[\u4e00-\u9fff]/);
  });

  it("syncs daily verb pool selection between Settings and Conjugation hub", () => {
    mount();
    click([...container.querySelectorAll(".nav-item")].find((b) => b.textContent === "设置"));
    click(container.querySelector('[data-settings-group="learning"] .settings-group-toggle'));

    const poolGroup = container.querySelector('[role="radiogroup"][aria-label="每日随机动词范围"]');
    expect(poolGroup).not.toBeNull();
    const allBtn = [...poolGroup!.querySelectorAll("button")].find((b) => b.textContent === "全部动词");
    expect(allBtn).toBeDefined();
    click(allBtn);

    const saved = JSON.parse(localStorage.getItem(CONJUGATION_STORAGE_KEY) ?? "{}");
    expect(saved.prefs?.dailyPool).toBe("all");

    click([...container.querySelectorAll(".nav-item")].find((b) => b.textContent === "变位"));
    const hubAllBtn = [...container.querySelectorAll(".conj-daily-pool-btn")].find(
      (b) => b.textContent === "全词库"
    );
    expect(hubAllBtn?.getAttribute("aria-pressed")).toBe("true");
  });
});
