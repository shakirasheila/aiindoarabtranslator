export type SpeechLang = "ar-SA" | "id-ID";

let unlocked = false;
let activeUtterance: SpeechSynthesisUtterance | null = null;
let cachedVoices: SpeechSynthesisVoice[] = [];

const MALE_VOICE_HINTS = [
  "male",
  "man",
  "ardi",
  "andika",
  "hamed",
  "naayf",
  "tarik",
  "maged",
  "majed",
  "shakir",
  "hamdan",
  "fahd",
  "fahed",
  "omar",
  "karim",
  "youssef",
];

function isLikelyMaleVoice(voice: SpeechSynthesisVoice): boolean {
  const nameLower = voice.name.toLowerCase();
  return MALE_VOICE_HINTS.some((hint) => nameLower.includes(hint));
}

function refreshVoices(): SpeechSynthesisVoice[] {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    return [];
  }
  const voices = window.speechSynthesis.getVoices();
  if (voices.length > 0) {
    cachedVoices = voices;
  }
  return cachedVoices;
}

if (typeof window !== "undefined" && "speechSynthesis" in window) {
  refreshVoices();
  window.speechSynthesis.addEventListener?.("voiceschanged", () => {
    refreshVoices();
  });
}

function pickBestVoice(lang: SpeechLang): SpeechSynthesisVoice | null {
  const voices = refreshVoices();
  if (voices.length === 0) return null;

  const targetLower = lang.toLowerCase();
  const prefix = targetLower.split("-")[0];

  const exactMatches = voices.filter(
    (v) => v.lang.toLowerCase().replace("_", "-") === targetLower,
  );
  const prefixMatches = voices.filter((v) =>
    v.lang.toLowerCase().replace("_", "-").startsWith(prefix),
  );

  // 1. Exact locale + male voice (prioritize localService)
  const exactMale = exactMatches.filter(isLikelyMaleVoice);
  if (exactMale.length > 0) {
    return exactMale.find((v) => v.localService) ?? exactMale[0];
  }

  // 2. Language family + male voice (e.g. ar-EG, ar-AE, ar-BH, id)
  const prefixMale = prefixMatches.filter(isLikelyMaleVoice);
  if (prefixMale.length > 0) {
    return prefixMale.find((v) => v.localService) ?? prefixMale[0];
  }

  // 3. Fallback: exact locale match, preferring local/high-quality voices
  if (exactMatches.length > 0) {
    return exactMatches.find((v) => v.localService) ?? exactMatches[0];
  }

  // 4. Fallback: language family match
  if (prefixMatches.length > 0) {
    return prefixMatches.find((v) => v.localService) ?? prefixMatches[0];
  }

  return null;
}

/**
 * MUST be invoked synchronously inside the user's first button press (onPointerDown / onClick)
 * so iOS Safari unlocks window.speechSynthesis for subsequent async playback after fetch().
 */
export function unlockSpeechSynthesis(): void {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    return;
  }

  refreshVoices();

  if (unlocked) {
    if (window.speechSynthesis.paused) {
      try {
        window.speechSynthesis.resume();
      } catch {
        // ignore
      }
    }
    return;
  }

  try {
    const silent = new SpeechSynthesisUtterance(" ");
    silent.volume = 0;
    silent.rate = 10;
    silent.lang = "id-ID";
    window.speechSynthesis.speak(silent);
    unlocked = true;
  } catch {
    // Ignore browser restrictions
  }
}

export function stopSpeech(): void {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    return;
  }
  activeUtterance = null;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // ignore
  }
}

export function isSpeechSupported(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

export function speakTranslation(
  text: string,
  lang: SpeechLang,
  callbacks?: {
    onStart?: () => void;
    onEnd?: () => void;
  },
): boolean {
  if (!text.trim() || !isSpeechSupported()) {
    callbacks?.onEnd?.();
    return false;
  }

  const synth = window.speechSynthesis;

  try {
    synth.cancel();
  } catch {
    // ignore
  }

  const utterance = new SpeechSynthesisUtterance(text.trim());
  utterance.lang = lang;
  utterance.rate = lang === "ar-SA" ? 0.94 : 1.0;
  utterance.volume = 1.0;

  const voice = pickBestVoice(lang);
  if (voice) {
    utterance.voice = voice;
    // Slightly lower pitch for a deeper/warmer tone; drop a bit more if fallback isn't explicitly male
    utterance.pitch = isLikelyMaleVoice(voice) ? 0.92 : 0.85;
  } else {
    utterance.pitch = 0.85;
  }

  // Keep strong reference to prevent mobile Safari/Chrome GC from dropping onend
  activeUtterance = utterance;

  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    if (activeUtterance === utterance) {
      activeUtterance = null;
    }
    callbacks?.onEnd?.();
  };

  utterance.onstart = () => {
    callbacks?.onStart?.();
  };
  utterance.onend = finish;
  utterance.onerror = finish;

  try {
    synth.speak(utterance);
    if (synth.paused) {
      synth.resume();
    }
    callbacks?.onStart?.();
    return true;
  } catch {
    finish();
    return false;
  }
}
