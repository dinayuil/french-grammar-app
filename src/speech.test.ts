import { afterEach, describe, expect, it, vi } from "vitest";
import { rankFrenchVoices, speakFrench, stopSpeech } from "./speech";

class FakeUtterance {
  text: string;
  lang = "";
  rate = 1;
  voice: unknown = null;
  onend: (() => void) | null = null;
  onerror: ((e: unknown) => void) | null = null;
  constructor(text: string) {
    this.text = text;
  }
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("speech", () => {
  it("returns unavailable when Web Speech API is absent", async () => {
    vi.stubGlobal("speechSynthesis", undefined);
    vi.stubGlobal("SpeechSynthesisUtterance", undefined);
    expect(await speakFrench("bonjour")).toBe("unavailable");
  });

  it("never falls back to English/Chinese voices when no French voice exists", async () => {
    const speak = vi.fn();
    vi.stubGlobal("speechSynthesis", {
      speaking: false,
      pending: false,
      cancel: vi.fn(),
      speak,
      getVoices: () => [
        { lang: "en-US", localService: true, name: "Microsoft Zira" },
        { lang: "zh-CN", localService: true, name: "Microsoft Huihui" },
      ],
    });
    vi.stubGlobal("SpeechSynthesisUtterance", FakeUtterance);

    expect(await speakFrench("La maison")).toBe("unavailable");
    expect(speak).not.toHaveBeenCalled();
  });

  it("waits for voiceschanged when voices load asynchronously", async () => {
    let voices: Array<Record<string, unknown>> = [];
    const listeners = new Set<() => void>();
    const frVoice = { lang: "fr-FR", localService: false, name: "Microsoft Denise Online (Natural)" };
    let spokenVoice: unknown = null;

    vi.stubGlobal("speechSynthesis", {
      speaking: false,
      pending: false,
      cancel: vi.fn(),
      getVoices: () => voices,
      addEventListener: (event: string, fn: () => void) => {
        if (event === "voiceschanged") listeners.add(fn);
      },
      removeEventListener: (event: string, fn: () => void) => {
        if (event === "voiceschanged") listeners.delete(fn);
      },
      speak: (u: FakeUtterance) => {
        spokenVoice = u.voice;
        u.onend?.();
      },
    });
    vi.stubGlobal("SpeechSynthesisUtterance", FakeUtterance);

    const promise = speakFrench("Bonjour", { rate: 0.72 });
    setTimeout(() => {
      voices = [frVoice];
      for (const fn of listeners) fn();
    }, 15);

    expect(await promise).toBe("ok");
    expect(spokenVoice).toBe(frVoice);
    expect(listeners.size).toBe(0);
  });

  it("ranks local fr-FR > online natural fr-FR > fr-CA and falls back across French voices on network failure", async () => {
    const caVoice = { lang: "fr-CA", localService: true, name: "Canadian French" } as SpeechSynthesisVoice;
    const onlineFr = { lang: "fr-FR", localService: false, name: "Google français" } as SpeechSynthesisVoice;
    const localFr = { lang: "fr-FR", localService: true, name: "Microsoft Hortense" } as SpeechSynthesisVoice;
    const enVoice = { lang: "en-US", localService: true, name: "Zira" } as SpeechSynthesisVoice;

    expect(rankFrenchVoices([enVoice, caVoice, onlineFr, localFr])).toEqual([
      localFr,
      onlineFr,
      caVoice,
    ]);

    const attempted: string[] = [];
    const cancel = vi.fn();
    vi.stubGlobal("speechSynthesis", {
      speaking: false,
      pending: false,
      cancel,
      getVoices: () => [onlineFr, caVoice],
      speak: (u: FakeUtterance) => {
        const name = (u.voice as SpeechSynthesisVoice).name;
        attempted.push(name);
        if (name === "Google français") {
          u.onerror?.({ error: "network" });
        } else {
          u.onend?.();
        }
      },
    });
    vi.stubGlobal("SpeechSynthesisUtterance", FakeUtterance);

    expect(await speakFrench("merci")).toBe("ok");
    expect(attempted).toEqual(["Google français", "Canadian French"]);

    stopSpeech();
    expect(cancel).toHaveBeenCalledTimes(1);
  });
});
