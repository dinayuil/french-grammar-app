import { Capacitor, registerPlugin } from "@capacitor/core";
import { isDesktopPlatform } from "./native/desktop";
import { isHarmonyPlatform } from "./native/platform";

export type SpeechStatus = "ok" | "cancelled" | "unavailable" | "error";

export interface SpeakOptions {
  rate?: number;
  lang?: string;
}

interface FgeTtsPlugin {
  speak(options: { text: string; lang: string; rate: number }): Promise<{ status: string }>;
  stop(): Promise<void>;
  isAvailable(): Promise<{ available: boolean }>;
}

let ttsPlugin: FgeTtsPlugin | undefined;
let activeUtteranceId = 0;
let activeUtteranceRef: SpeechSynthesisUtterance | null = null;

const VOICES_WAIT_TIMEOUT_MS = 600;
const QUALITY_VOICE_NAME_RE = /(?:natural|neural|denise|henri|google)/i;

function getTtsPlugin(): FgeTtsPlugin {
  ttsPlugin ??= registerPlugin<FgeTtsPlugin>("FgeTts");
  return ttsPlugin;
}

function isAndroidCapacitor(): boolean {
  if (isHarmonyPlatform() || isDesktopPlatform()) return false;
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

function hasWebSpeech(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.speechSynthesis !== "undefined" &&
    typeof SpeechSynthesisUtterance !== "undefined"
  );
}

function normalizeLang(lang: string | undefined): string {
  return (lang || "").toLowerCase().replace(/_/g, "-").trim();
}

function voiceRank(voice: SpeechSynthesisVoice): number {
  const lang = normalizeLang(voice.lang);
  const isFrFr = lang === "fr-fr";
  const isQuality = QUALITY_VOICE_NAME_RE.test(voice.name || "");
  if (isFrFr && voice.localService) return 0;
  if (isFrFr && isQuality) return 1;
  if (isFrFr) return 2;
  if (voice.localService) return 3;
  return 4;
}

/** Return strictly French voices ordered by offline quality and locale accuracy. */
export function rankFrenchVoices(voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice[] {
  return voices
    .filter((v) => {
      const lang = normalizeLang(v.lang);
      return lang === "fr" || lang.startsWith("fr-");
    })
    .slice()
    .sort((a, b) => voiceRank(a) - voiceRank(b));
}

function readVoices(synth: SpeechSynthesis): SpeechSynthesisVoice[] {
  try {
    return typeof synth.getVoices === "function" ? synth.getVoices() : [];
  } catch {
    return [];
  }
}

function loadFrenchVoices(synth: SpeechSynthesis): Promise<SpeechSynthesisVoice[]> {
  const immediate = rankFrenchVoices(readVoices(synth));
  if (immediate.length > 0) return Promise.resolve(immediate);

  const canListen =
    typeof synth.addEventListener === "function" &&
    typeof synth.removeEventListener === "function";
  const hasOnProperty = "onvoiceschanged" in synth;
  if (!canListen && !hasOnProperty) {
    return Promise.resolve([]);
  }

  return new Promise<SpeechSynthesisVoice[]>((resolve) => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const prevHandler = hasOnProperty ? synth.onvoiceschanged : null;

    const finish = (list: SpeechSynthesisVoice[]) => {
      if (settled) return;
      settled = true;
      if (timer !== undefined) clearTimeout(timer);
      if (canListen) {
        try {
          synth.removeEventListener("voiceschanged", onChanged);
        } catch {
          // Ignore teardown error.
        }
      } else if (hasOnProperty && synth.onvoiceschanged === onChanged) {
        synth.onvoiceschanged = prevHandler ?? null;
      }
      resolve(list);
    };

    const onChanged = () => {
      const ranked = rankFrenchVoices(readVoices(synth));
      if (ranked.length > 0) finish(ranked);
    };

    if (canListen) {
      synth.addEventListener("voiceschanged", onChanged);
    } else if (hasOnProperty) {
      synth.onvoiceschanged = onChanged;
    }

    // Re-check once after subscribing in case voices populated between calls.
    const afterSub = rankFrenchVoices(readVoices(synth));
    if (afterSub.length > 0) {
      finish(afterSub);
      return;
    }

    timer = setTimeout(() => {
      finish(rankFrenchVoices(readVoices(synth)));
    }, VOICES_WAIT_TIMEOUT_MS);
  });
}

// Warm up Chromium voice list early without throwing in test/SSR environments.
if (hasWebSpeech()) {
  try {
    readVoices(window.speechSynthesis);
  } catch {
    // Ignore warm-up errors.
  }
}

export function isSpeechSupported(): boolean {
  return isAndroidCapacitor() || hasWebSpeech();
}

export function stopSpeech(): void {
  activeUtteranceId += 1;
  activeUtteranceRef = null;
  if (isAndroidCapacitor()) {
    void getTtsPlugin()
      .stop()
      .catch(() => {
        // Best effort stop on native layer.
      });
    return;
  }
  if (hasWebSpeech()) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore synthesis cancel errors.
    }
  }
}

function speakWithVoice(
  synth: SpeechSynthesis,
  text: string,
  voice: SpeechSynthesisVoice,
  rate: number,
  runId: number
): Promise<SpeechStatus> {
  return new Promise<SpeechStatus>((resolve) => {
    try {
      if (synth.speaking || synth.pending) {
        synth.cancel();
      }

      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = voice.lang || "fr-FR";
      utterance.voice = voice;
      utterance.rate = rate;
      activeUtteranceRef = utterance;

      let settled = false;
      const finish = (status: SpeechStatus) => {
        if (settled) return;
        settled = true;
        if (activeUtteranceRef === utterance) {
          activeUtteranceRef = null;
        }
        resolve(runId !== activeUtteranceId && status === "ok" ? "cancelled" : status);
      };

      utterance.onend = () => finish("ok");
      utterance.onerror = (event) => {
        const err = (event as SpeechSynthesisErrorEvent | undefined)?.error;
        if (err === "canceled" || err === "interrupted") {
          finish("cancelled");
        } else if (
          err === "language-unavailable" ||
          err === "voice-unavailable" ||
          err === "synthesis-unavailable" ||
          err === "network" ||
          err === "synthesis-failed"
        ) {
          finish("unavailable");
        } else {
          finish("error");
        }
      };

      synth.speak(utterance);
    } catch {
      activeUtteranceRef = null;
      resolve("unavailable");
    }
  });
}

export async function speakFrench(
  text: string,
  options: SpeakOptions = {}
): Promise<SpeechStatus> {
  const trimmed = text.trim();
  if (!trimmed) return "error";

  const lang = options.lang ?? "fr-FR";
  const rate = typeof options.rate === "number" && options.rate > 0 ? options.rate : 1;
  const runId = ++activeUtteranceId;

  if (isAndroidCapacitor()) {
    try {
      const res = await getTtsPlugin().speak({ text: trimmed, lang, rate });
      if (runId !== activeUtteranceId) return "cancelled";
      if (res?.status === "unavailable") return "unavailable";
      if (res?.status === "cancelled") return "cancelled";
      if (res?.status === "error") return "error";
      return "ok";
    } catch {
      return "unavailable";
    }
  }

  if (!hasWebSpeech()) {
    return "unavailable";
  }

  const synth = window.speechSynthesis;
  const frenchVoices = await loadFrenchVoices(synth);
  if (runId !== activeUtteranceId) return "cancelled";
  // Never fall back to a non-French system voice (e.g. en-US).
  if (frenchVoices.length === 0) return "unavailable";

  for (const voice of frenchVoices) {
    if (runId !== activeUtteranceId) return "cancelled";
    const status = await speakWithVoice(synth, trimmed, voice, rate, runId);
    if (status === "ok" || status === "cancelled") return status;
    // Retry next French voice only when synthesis/network failed.
    if (status !== "unavailable") return status;
  }
  return "unavailable";
}
