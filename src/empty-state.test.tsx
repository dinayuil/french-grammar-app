import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { describe, expect, test, beforeEach, afterEach, vi } from "vitest";
import App from "./App";
import { HomeView } from "./views/HomeView";
import { CHAPTERS } from "./content";
import { DEFAULT_PROGRESS } from "./storage";
import { STORAGE_KEY } from "./config";
import type { Chapter, Progress } from "./types";
import { LocaleProvider } from "./i18n/LocaleProvider";
import { UI_LOCALES } from "./i18n/types";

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
  localStorage.clear();
});

const $$ = (s: string) => [...container.querySelectorAll(s)];
const $ = (s: string) => container.querySelector(s);

function click(el: Element | null) {
  if (!el) throw new Error("element not found");
  act(() => {
    el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
}

function renderApp() {
  act(() => root.render(<App />));
}

function renderHomeView(props: {
  chapters: Chapter[];
  progress: Progress;
  openChapterId?: string;
  onOpenLesson?: (chapterId: string, lessonId: string) => void;
  onOpenCards?: (chapterId: string) => void;
  onOpenReview?: () => void;
}) {
  act(() =>
    root.render(
      <LocaleProvider supportedLocales={UI_LOCALES}>
        <HomeView
          chapters={props.chapters}
          progress={props.progress}
          openChapterId={props.openChapterId}
          onOpenLesson={props.onOpenLesson ?? vi.fn()}
          onOpenCards={props.onOpenCards ?? vi.fn()}
          onOpenReview={props.onOpenReview ?? vi.fn()}
        />
      </LocaleProvider>
    )
  );
}

const syntheticChapter: Chapter = {
  id: "ch-synthetic",
  title: "合成章节",
  titleFr: "Chapitre synthétique",
  cards: [],
  lessons: [
    {
      id: "les-synthetic-1",
      title: "合成关卡",
      kind: "lesson",
      source: "test",
      questions: [
        {
          id: "q-synthetic-1",
          prompt: "测试题干",
          explain: "测试讲解",
          type: "choice",
          options: ["A", "B"],
          answer: 0,
        },
      ],
    },
  ],
  challenges: [],
};

const secondSyntheticChapter: Chapter = {
  ...syntheticChapter,
  id: "ch-synthetic-2",
  title: "合成章节二",
  titleFr: "Chapitre synthétique II",
};

const staleProgress: Progress = {
  ...DEFAULT_PROGRESS,
  mistakes: {
    "stale-unknown-qid": { lastWrong: "2026-01-01", count: 3 },
  },
};

function firstPublicQuestionId(): string | undefined {
  return CHAPTERS.flatMap((ch) => [...ch.lessons, ...ch.challenges])
    .flatMap((lesson) => lesson.questions)[0]?.id;
}

describe("HomeView 空 chapters(显式空 fixture,与 edition 无关)", () => {
  test("空 chapters:固定文案、无章节卡、复习禁用且不触发回调", () => {
    const onOpenReview = vi.fn();
    renderHomeView({ chapters: [], progress: DEFAULT_PROGRESS, onOpenReview });
    expect(container.textContent).toContain("原创题库正在准备中");
    expect($$(".chapter-card").length).toBe(0);
    const reviewBtn = $(".btn-review") as HTMLButtonElement | null;
    expect(reviewBtn).not.toBeNull();
    expect(reviewBtn!.disabled).toBe(true);
    click(reviewBtn);
    expect(onOpenReview).not.toHaveBeenCalled();
  });

  test("空 chapters 且仅有未知旧错题:复习禁用、无计数、不触发回调", () => {
    const onOpenReview = vi.fn();
    renderHomeView({ chapters: [], progress: staleProgress, onOpenReview });
    expect(container.textContent).toContain("原创题库正在准备中");
    expect($$(".chapter-card").length).toBe(0);
    const reviewBtn = $(".btn-review") as HTMLButtonElement | null;
    expect(reviewBtn).not.toBeNull();
    expect(reviewBtn!.disabled).toBe(true);
    expect($$(".review-count").length).toBe(0);
    click(reviewBtn);
    expect(onOpenReview).not.toHaveBeenCalled();
  });
});

describe("App 导航与设置(不依赖题库是否为空)", () => {
  test("统计和设置切换正常,设置保存后回主页不崩溃", () => {
    renderApp();
    const statsNav = [...$$(".nav-item")].find((el) => el.textContent?.includes("统计"));
    click(statsNav ?? null);
    expect($$(".stats").length).toBe(1);

    const homeNav = [...$$(".nav-item")].find((el) => el.textContent?.includes("首页"));
    click(homeNav ?? null);
    expect($$(".home").length).toBe(1);

    const settingsNav = [...$$(".nav-item")].find((el) => el.textContent?.includes("设置"));
    click(settingsNav ?? null);
    expect($$(".settings").length).toBe(1);
    click(container.querySelector('[data-settings-group="learning"] .settings-group-toggle'));

    const goal120 = [...$$(".option-btn")].find((el) => el.textContent?.includes("120 XP"));
    click(goal120 ?? null);
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}");
    expect(saved.dailyGoal).toBe(120);

    click(homeNav ?? null);
    expect($$(".home").length).toBe(1);
  });
});

describe.skipIf(__FGE_EDITION__ !== "public")("真实公开 App:非空题库", () => {
  test("真实章节进入第一关练习", () => {
    renderApp();
    click([...$$(".nav-item")].find((el) => el.textContent?.includes("语法")) ?? null);
    expect(container.querySelector(".empty-state")).toBeNull();
    const chapterCards = $$(".chapter-card");
    expect(chapterCards.length).toBeGreaterThan(0);

    const firstChapter = chapterCards[0];
    expect(firstChapter.querySelector(".chapter-title")?.textContent?.trim()).toBeTruthy();
    click(firstChapter.querySelector(".chapter-toggle"));

    const lessonItems = $$(".lesson-item");
    expect(lessonItems.length).toBeGreaterThan(0);
    const firstLesson = lessonItems[0];
    expect(firstLesson.textContent?.trim()).toBeTruthy();
    click(firstLesson);

    expect($$(".lesson").length).toBe(1);
    expect($(".quiz-prompt")?.textContent?.trim()).toBeTruthy();
    expect($(".lesson-counter")?.textContent).toMatch(/^1\/\d+$/);
  });

  test("真实公开错题可进入复习", () => {
    const questionId = firstPublicQuestionId();
    expect(questionId).toBeTruthy();
    const progress: Progress = {
      ...DEFAULT_PROGRESS,
      mistakes: {
        [questionId!]: { lastWrong: "2026-01-01", count: 1 },
      },
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));

    renderApp();
    const reviewBtn = $(".btn-review") as HTMLButtonElement | null;
    expect(reviewBtn).not.toBeNull();
    expect(reviewBtn!.disabled).toBe(false);
    expect($$(".review-count").length).toBe(1);
    click(reviewBtn);

    expect($$(".lesson").length).toBe(1);
    expect($(".quiz-prompt")?.textContent?.trim()).toBeTruthy();
  });
});

describe("有题模式下功能不被禁用", () => {
  test("非空章节可展开并启动关卡", () => {
    const onOpenLesson = vi.fn();
    renderHomeView({ chapters: [syntheticChapter], progress: DEFAULT_PROGRESS, onOpenLesson });
    expect($$(".chapter-card").length).toBe(1);
    expect(container.textContent).toContain("合成章节");
    expect($(".chapter-title")?.textContent).toBe("合成章节");
    expect($(".chapter-index")?.textContent).toContain("01");
    expect($(".chapter-toggle")?.getAttribute("aria-label")).toContain("第1章");

    click($(".chapter-toggle"));
    const lessonBtn = $(".lesson-item");
    expect(lessonBtn).not.toBeNull();
    expect(lessonBtn!.textContent).toContain("合成关卡");

    click(lessonBtn);
    expect(onOpenLesson).toHaveBeenCalledWith("ch-synthetic", "les-synthetic-1");
  });

  test("多章编号按顺序显示，标题不再带第N章前缀", () => {
    renderHomeView({
      chapters: [syntheticChapter, secondSyntheticChapter],
      progress: DEFAULT_PROGRESS,
    });
    expect($$(".chapter-index b").map((el) => el.textContent)).toEqual(["01", "02"]);
    expect($$(".chapter-title").map((el) => el.textContent)).toEqual([
      "合成章节",
      "合成章节二",
    ]);
  });

  test("错题 ID 对应现有题目时复习按钮可用", () => {
    const onOpenReview = vi.fn();
    const progress: Progress = {
      ...DEFAULT_PROGRESS,
      mistakes: {
        "q-synthetic-1": { lastWrong: "2026-01-01", count: 1 },
      },
    };
    renderHomeView({
      chapters: [syntheticChapter],
      progress,
      onOpenReview,
    });
    const reviewBtn = $(".btn-review") as HTMLButtonElement | null;
    expect(reviewBtn).not.toBeNull();
    expect(reviewBtn!.disabled).toBe(false);
    expect($$(".review-count").length).toBe(1);
    click(reviewBtn);
    expect(onOpenReview).toHaveBeenCalled();
  });

  test("openChapterId 自动展开对应章节", () => {
    renderHomeView({
      chapters: [syntheticChapter],
      progress: DEFAULT_PROGRESS,
      openChapterId: "ch-synthetic",
    });
    expect($$(".lesson-item").length).toBe(1);
  });
});
