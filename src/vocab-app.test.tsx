import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { STORAGE_KEY } from "./config";
import { LOCALE_STORAGE_KEY } from "./i18n/locale";
import { VOCAB_STORAGE_KEY } from "./vocabulary/storage";
import type { SpeechStatus } from "./speech";

vi.mock("./content", () => ({
  CHAPTERS: [],
  SUPPORTED_LOCALES: ["zh-CN", "fr"],
}));

vi.mock("./sound", () => ({
  playSound: vi.fn(),
}));

const speakMock = vi.fn<(text: string, opts?: { rate?: number }) => Promise<SpeechStatus>>(
  async () => "ok"
);
const stopMock = vi.fn();

vi.mock("./speech", () => ({
  speakFrench: (text: string, opts?: { rate?: number }) => speakMock(text, opts),
  stopSpeech: () => stopMock(),
  isSpeechSupported: () => true,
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

async function waitForSelector(selector: string, timeoutMs = 2000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (container.querySelector(selector)) return;
    await act(async () => {
      await Promise.resolve();
      await new Promise((r) => setTimeout(r, 20));
    });
  }
}

async function flush() {
  await act(async () => {
    await Promise.resolve();
    await new Promise((r) => setTimeout(r, 20));
  });
}

beforeEach(() => {
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear();
  speakMock.mockReset();
  speakMock.mockResolvedValue("ok");
  stopMock.mockReset();
  vi.stubGlobal("scrollTo", vi.fn());
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

describe("vocabulary app integration", () => {
  it("opens 词汇 tab, loads tier1, filters POS, speaks, and jumps from verb to conjugation and back", async () => {
    mount();
    expect([...container.querySelectorAll(".nav-item")].map((b) => b.textContent)).toEqual([
      "首页",
      "语法",
      "词汇",
      "统计",
      "设置",
    ]);
    expect(container.querySelector(".chapter-list")).toBeNull();
    const homeSide = container.querySelector(".home-side")!;
    const dailyVocabEl = homeSide.querySelector(".home-daily-vocab")!;
    const dailyVerbEl = homeSide.querySelector(".home-daily-verb")!;
    const reviewEl = homeSide.querySelector(".btn-review")!;
    expect(dailyVocabEl).not.toBeNull();
    expect(dailyVocabEl.compareDocumentPosition(reviewEl) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(dailyVerbEl.compareDocumentPosition(reviewEl) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    click([...container.querySelectorAll(".nav-item")].find((b) => b.textContent === "语法"));
    expect(container.querySelector(".grammar-mode-switch")).not.toBeNull();
    expect(container.querySelector(".home-side")).toBeNull();
    click([...container.querySelectorAll(".nav-item")].find((b) => b.textContent === "词汇"));
    await waitForSelector(".vocab-row");

    expect(container.querySelector(".vocab-hub")).not.toBeNull();
    expect(container.querySelectorAll(".vocab-row").length).toBeGreaterThan(0);

    // Filter to nouns and verify masculine (blue) vs feminine (red) POS badges
    const nounChip = [...container.querySelectorAll(".vocab-chip")].find((b) =>
      b.textContent?.startsWith("名词")
    );
    click(nounChip);
    expect(container.querySelector(".vocab-badge.is-pos-nm")).not.toBeNull();
    expect(container.querySelector(".vocab-badge.is-pos-nf")).not.toBeNull();

    // Filter to verbs
    const verbChip = [...container.querySelectorAll(".vocab-chip")].find((b) =>
      b.textContent?.startsWith("动词")
    );
    click(verbChip);
    expect(container.querySelectorAll(".vocab-row").length).toBeGreaterThan(0);
    expect(container.querySelector(".vocab-badge.is-pos-verb")).not.toBeNull();

    // Audio playback
    click(container.querySelector(".vocab-row-actions .vocab-icon-btn"));
    expect(speakMock).toHaveBeenCalledTimes(1);

    // Jump to conjugation table for a verb and return to vocab
    click(container.querySelector(".vocab-conj-link"));
    expect(container.querySelector(".conj-detail")).not.toBeNull();
    const backToVocabBtn = container.querySelector(".conj-topbar .btn-secondary");
    expect(backToVocabBtn?.textContent).toContain("返回词汇");
    click(backToVocabBtn);
    await flush();
    expect(container.querySelector(".vocab-hub")).not.toBeNull();
  });

  it("supports custom daily new word limit inline in vocab dashboard", async () => {
    mount();
    click([...container.querySelectorAll(".nav-item")].find((b) => b.textContent === "词汇"));
    await waitForSelector(".vocab-quota-edit-btn");

    click(container.querySelector(".vocab-quota-edit-btn"));
    const input = container.querySelector<HTMLInputElement>(".vocab-quota-form .vocab-limit-input")!;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    act(() => {
      setter.call(input, "25");
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
    act(() => {
      container
        .querySelector(".vocab-quota-form")!
        .dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });

    expect(container.querySelector(".vocab-quota-hint")?.textContent).toContain("25");
    const saved = JSON.parse(localStorage.getItem(VOCAB_STORAGE_KEY) ?? "{}");
    expect(saved.prefs?.dailyNewLimit).toBe(25);
  });

  it("reviews vocab mistakes directly from home review button and supports fr locale", async () => {
    localStorage.setItem(
      VOCAB_STORAGE_KEY,
      JSON.stringify({
        cards: {},
        bookmarks: [],
        mistakes: {
          "n:maison": { id: "n:maison", lastWrong: "2027-01-02", count: 1 },
        },
        dailyLog: { date: "2027-01-02", newIds: [], reviewedIds: [] },
        prefs: { activeTier: "tier1", posFilter: "all", dailyNewLimit: 15, autoSpeak: false, speechRate: 1, quizFormat: "mixed", quizCount: 10, showIpa: true },
      })
    );
    mount();

    const reviewBtn = container.querySelector<HTMLButtonElement>(".btn-review")!;
    expect(reviewBtn.disabled).toBe(false);
    expect(reviewBtn.textContent).toContain("1");
    expect(reviewBtn.textContent).toContain("单词错题");

    click(reviewBtn);
    await waitForSelector(".vocab-quiz");
    expect(container.querySelector(".vocab-quiz")).not.toBeNull();
  });

  it("shows combined mistake count and bucket buttons when multiple categories have mistakes", async () => {
    localStorage.setItem(
      VOCAB_STORAGE_KEY,
      JSON.stringify({
        cards: {},
        bookmarks: [],
        mistakes: {
          "n:maison": { id: "n:maison", lastWrong: "2027-01-02", count: 1 },
        },
        dailyLog: { date: "2027-01-02", newIds: [], reviewedIds: [] },
        prefs: { activeTier: "tier1", posFilter: "all", dailyNewLimit: 15, autoSpeak: false, speechRate: 1, quizFormat: "mixed", quizCount: 10, showIpa: true },
      })
    );
    localStorage.setItem(
      "fge.public.conjugation.v1",
      JSON.stringify({
        bookmarks: [],
        recent: [],
        prefs: {},
        mastery: {},
        mistakes: {
          "être|n|ind.present|0": {
            key: "être|n|ind.present|0",
            infinitive: "être",
            pronominal: false,
            tenseKey: "ind.present",
            personIndex: 0,
            lastWrong: "2027-01-02",
            count: 2,
          },
        },
        dailyHistory: [],
      })
    );
    localStorage.setItem(LOCALE_STORAGE_KEY, "fr");
    mount();

    const reviewPanel = container.querySelector(".home-review-panel")!;
    expect(reviewPanel.textContent).not.toMatch(/[\u4e00-\u9fff]/);
    expect(reviewPanel.querySelector(".review-count")?.textContent).toBe("2");
    const buckets = [...reviewPanel.querySelectorAll<HTMLButtonElement>(".home-review-bucket")];
    expect(buckets).toHaveLength(2);
    expect(buckets[0]!.textContent).toContain("Vocabulaire");
    expect(buckets[1]!.textContent).toContain("Conjugaison");

    click(buckets[0]!);
    await waitForSelector(".vocab-quiz");
    expect(container.querySelector(".vocab-quiz")).not.toBeNull();
  });

  it("runs SRS flashcard flip + rating and shows unavailable TTS notice gracefully", async () => {
    speakMock.mockResolvedValue("unavailable");
    mount();
    click([...container.querySelectorAll(".nav-item")].find((b) => b.textContent === "词汇"));
    await flush();

    click(container.querySelector(".vocab-dashboard-actions .btn-primary"));
    await waitForSelector(".vocab-notice");

    expect(container.querySelector(".vocab-flashcard")).not.toBeNull();
    expect(container.querySelector(".vocab-notice")?.textContent).toContain("语音包");

    click(container.querySelector(".vocab-flip-btn"));
    expect(container.querySelector(".vocab-card-back")).not.toBeNull();
    click(container.querySelector(".vocab-rate-btn.is-good"));

    const saved = JSON.parse(localStorage.getItem(VOCAB_STORAGE_KEY) ?? "{}");
    expect(Object.keys(saved.cards ?? {}).length).toBe(1);
    expect(saved.dailyLog?.newIds?.length).toBe(1);
  });

  it("switches to quiz, answers a question, and hides all Chinese text in French locale", async () => {
    localStorage.setItem(LOCALE_STORAGE_KEY, "fr");
    mount();
    expect(container.querySelector(".home-daily-vocab")?.textContent).not.toMatch(/[\u4e00-\u9fff]/);
    click([...container.querySelectorAll(".nav-item")].find((b) => b.textContent === "Lexique"));
    await waitForSelector(".vocab-row");

    expect(container.querySelector(".vocab-hub")?.textContent).not.toMatch(/[\u4e00-\u9fff]/);

    click(container.querySelector(".vocab-dashboard-actions .btn-secondary"));
    await flush();
    click(container.querySelector(".vocab-start-btn"));
    expect(container.querySelector(".vocab-quiz")).not.toBeNull();
    expect(container.querySelector(".vocab-quiz")?.textContent).not.toMatch(/[\u4e00-\u9fff]/);

    const optBtn = container.querySelector(".vocab-options .option-btn");
    if (optBtn) {
      click(optBtn);
      expect(container.querySelector(".vocab-feedback")).not.toBeNull();
    }
    expect(localStorage.getItem(STORAGE_KEY)).toBeDefined();
  });
});
