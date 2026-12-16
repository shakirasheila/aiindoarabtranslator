import { useCallback, useEffect, useRef, useState } from "react";
import {
  speakTranslation,
  stopSpeech,
  unlockSpeechSynthesis,
} from "../audio/speechTts";
import type {
  TranslationDirection,
  TranslationMessage,
  TranslatorStatus,
} from "../types/translator";
import { useWakeLock } from "./useWakeLock";

const IDLE_BARS = [0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2];
const STORAGE_KEY = "tarjamah_buyer_phone";

function createMessageId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `msg-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

type SpeechRecognitionConstructor = new () => {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: any) => void) | null;
  onerror: ((event: any) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

function getSpeechRecognitionClass(): SpeechRecognitionConstructor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

export function useVoiceTranslator() {
  const [status, setStatus] = useState<TranslatorStatus>(() =>
    typeof navigator !== "undefined" && navigator.onLine === false
      ? "offline"
      : "warming",
  );
  const [activeDirection, setActiveDirection] =
    useState<TranslationDirection | null>(null);
  const [recordingElapsedMs, setRecordingElapsedMs] = useState(0);
  const [waveBars, setWaveBars] = useState<number[]>(IDLE_BARS);
  const [messages, setMessages] = useState<TranslationMessage[]>([]);
  const [playingMessageId, setPlayingMessageId] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [hintBanner, setHintBanner] = useState<string | null>(null);

  const { isWakeLockActive, requestWakeLock } = useWakeLock();

  const recognitionRef = useRef<InstanceType<SpeechRecognitionConstructor> | null>(null);
  const activeDirectionRef = useRef<TranslationDirection | null>(null);
  const capturedTranscriptRef = useRef<string>("");
  const interimTranscriptRef = useRef<string>("");
  const isManualStopRef = useRef(false);
  const isCancelledRef = useRef(false);
  const hasSubmittedCurrentTurnRef = useRef(false);
  const isBusyTranslatingRef = useRef(false);
  const isWarmingRef = useRef(
    typeof navigator === "undefined" || navigator.onLine !== false,
  );
  const recordingStartTsRef = useRef(0);
  const timerIntervalRef = useRef<number | null>(null);
  const stopFallbackTimeoutRef = useRef<number | null>(null);
  const hintTimeoutRef = useRef<number | null>(null);
  const isUnmountedRef = useRef(false);

  const showHint = useCallback((text: string) => {
    setHintBanner(text);
    if (hintTimeoutRef.current !== null) {
      window.clearTimeout(hintTimeoutRef.current);
    }
    hintTimeoutRef.current = window.setTimeout(() => {
      setHintBanner(null);
      hintTimeoutRef.current = null;
    }, 3000);
  }, []);

  const stopTimer = useCallback(() => {
    if (timerIntervalRef.current !== null) {
      window.clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }
    if (stopFallbackTimeoutRef.current !== null) {
      window.clearTimeout(stopFallbackTimeoutRef.current);
      stopFallbackTimeoutRef.current = null;
    }
  }, []);

  const warmUpServer = useCallback(async () => {
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      isWarmingRef.current = false;
      setStatus("offline");
      return;
    }

    isWarmingRef.current = true;
    setStatus("warming");

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 7000);

    try {
      const warmupInit: RequestInit = {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ warmup: true }),
        cache: "no-store",
        signal: controller.signal,
      };

      await Promise.all([
        fetch("/api/translate", warmupInit),
        fetch("/api/translate-image", warmupInit),
      ]);
    } catch {
      // Tetap buka kunci setelah timeout
    } finally {
      window.clearTimeout(timeoutId);
      isWarmingRef.current = false;
      if (!isUnmountedRef.current) {
        setStatus((curr) =>
          navigator.onLine === false
            ? "offline"
            : curr === "warming"
              ? "ready"
              : curr,
        );
      }
    }
  }, []);

  useEffect(() => {
    isUnmountedRef.current = false;
    void requestWakeLock();
    void warmUpServer();

    const handleOnline = () => {
      setErrorBanner(null);
      void warmUpServer();
    };
    const handleOffline = () => {
      isWarmingRef.current = false;
      setStatus("offline");
      setErrorBanner("Koneksi internet terputus. Pastikan sinyal seluler/Wi-Fi aktif.");
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      isUnmountedRef.current = true;
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      stopTimer();
      if (hintTimeoutRef.current !== null) {
        window.clearTimeout(hintTimeoutRef.current);
      }
      stopSpeech();
      try {
        recognitionRef.current?.abort();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    };
  }, [requestWakeLock, stopTimer, warmUpServer]);

  const speakMessageNow = useCallback(
    (messageId: string, text: string, direction: TranslationDirection) => {
      const lang = direction === "id-to-ar" ? "ar-SA" : "id-ID";
      speakTranslation(text, lang, {
        onStart: () => {
          if (isUnmountedRef.current) return;
          setPlayingMessageId(messageId);
          setStatus((curr) =>
            curr === "recording" || curr === "translating" ? curr : "speaking",
          );
        },
        onEnd: () => {
          if (isUnmountedRef.current) return;
          setPlayingMessageId((curr) => (curr === messageId ? null : curr));
          setStatus((curr) => (curr === "speaking" ? "ready" : curr));
        },
      });
    },
    [],
  );

  const sendTextForTranslation = useCallback(
    async (
      direction: TranslationDirection,
      spokenText: string,
      durationMs: number,
    ) => {
      const cleanSpoken = spokenText.trim();
      if (!cleanSpoken) {
        setStatus(navigator.onLine === false ? "offline" : "ready");
        showHint("Suara tidak tertangkap jelas. Dekatkan HP lalu coba bicara lagi.");
        return;
      }

      const msgId = createMessageId();
      const durationSec = Math.max(1, Math.round(durationMs / 1000));

      isBusyTranslatingRef.current = true;
      setStatus("translating");
      setErrorBanner(null);

      setMessages((prev) => [
        ...prev,
        {
          id: msgId,
          direction,
          translatedText: "",
          timestamp: Date.now(),
          durationSec,
          status: "translating",
        },
      ]);

      try {
        const buyerPhone =
          typeof window !== "undefined"
            ? localStorage.getItem(STORAGE_KEY) || ""
            : "";

        const res = await fetch("/api/translate", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-user-phone": buyerPhone,
          },
          body: JSON.stringify({
            text: cleanSpoken,
            direction,
          }),
        });

        const payload = (await res.json()) as {
          translation?: string;
          empty?: boolean;
          error?: string;
        };

        if (isUnmountedRef.current) return;

        if (res.status === 401 || res.status === 403) {
          if (typeof window !== "undefined") {
            localStorage.removeItem(STORAGE_KEY);
            window.location.reload();
          }
          return;
        }

        if (!res.ok) {
          throw new Error(
            payload.error || "Gagal memproses terjemahan dari server.",
          );
        }

        const translated = (payload.translation ?? "").trim();

        if (payload.empty || !translated) {
          setMessages((prev) => prev.filter((m) => m.id !== msgId));
          setStatus("ready");
          showHint("Ucapan tidak dikenali. Silakan ulangi dengan suara jelas.");
          return;
        }

        setMessages((prev) =>
          prev.map((m) =>
            m.id === msgId
              ? { ...m, translatedText: translated, status: "done" }
              : m,
          ),
        );
        setStatus("ready");

        // Teks tampil sekaligus langsung dibunyikan otomatis
        speakMessageNow(msgId, translated, direction);
      } catch (err) {
        if (isUnmountedRef.current) return;
        const errMsg =
          err instanceof Error
            ? err.message
            : "Gagal menerjemahkan ucapan. Periksa koneksi internet Anda.";
        setMessages((prev) => prev.filter((m) => m.id !== msgId));
        setErrorBanner(errMsg);
        setStatus(navigator.onLine === false ? "offline" : "error");
      } finally {
        isBusyTranslatingRef.current = false;
      }
    },
    [showHint, speakMessageNow],
  );

  const finalizeAndSubmit = useCallback(
    (direction: TranslationDirection) => {
      if (hasSubmittedCurrentTurnRef.current) return;
      hasSubmittedCurrentTurnRef.current = true;

      const elapsed = Date.now() - recordingStartTsRef.current;
      const fullText = `${capturedTranscriptRef.current} ${interimTranscriptRef.current}`.trim();

      stopTimer();
      activeDirectionRef.current = null;
      setActiveDirection(null);
      setRecordingElapsedMs(0);
      setWaveBars(IDLE_BARS);

      void sendTextForTranslation(direction, fullText, elapsed);
    },
    [sendTextForTranslation, stopTimer],
  );

  const startRecording = useCallback(
    (direction: TranslationDirection) => {
      if (
        isWarmingRef.current ||
        isBusyTranslatingRef.current ||
        activeDirectionRef.current !== null
      ) {
        return;
      }

      if (navigator.onLine === false) {
        setStatus("offline");
        setErrorBanner("Tidak ada koneksi internet. Periksa jaringan HP Anda.");
        return;
      }

      const SpeechRec = getSpeechRecognitionClass();
      if (!SpeechRec) {
        setErrorBanner(
          "Browser ini belum mendukung pengenalan suara langsung. Gunakan Chrome di Android atau Safari di iPhone.",
        );
        return;
      }

      stopSpeech();
      setPlayingMessageId(null);
      setErrorBanner(null);
      setHintBanner(null);

      capturedTranscriptRef.current = "";
      interimTranscriptRef.current = "";
      isManualStopRef.current = false;
      isCancelledRef.current = false;
      hasSubmittedCurrentTurnRef.current = false;

      const recognition = new SpeechRec();
      recognition.lang = direction === "id-to-ar" ? "id-ID" : "ar-SA";
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;

      recognition.onresult = (event: any) => {
        let finalChunk = "";
        let interimChunk = "";
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const transcript = event.results[i]?.[0]?.transcript || "";
          if (event.results[i].isFinal) {
            finalChunk += transcript + " ";
          } else {
            interimChunk += transcript;
          }
        }
        if (finalChunk) {
          capturedTranscriptRef.current += finalChunk;
        }
        interimTranscriptRef.current = interimChunk;

        setWaveBars([
          0.35 + Math.random() * 0.55,
          0.45 + Math.random() * 0.5,
          0.55 + Math.random() * 0.45,
          0.65 + Math.random() * 0.35,
          0.55 + Math.random() * 0.45,
          0.45 + Math.random() * 0.5,
          0.35 + Math.random() * 0.55,
        ]);
      };

      recognition.onerror = (event: any) => {
        if (isUnmountedRef.current || isCancelledRef.current) return;
        const code = String(event?.error || "");
        if (code === "no-speech" || code === "aborted") return;

        stopTimer();
        activeDirectionRef.current = null;
        setActiveDirection(null);
        setRecordingElapsedMs(0);
        setWaveBars(IDLE_BARS);
        setStatus("ready");

        if (code === "not-allowed" || code === "service-not-allowed") {
          setErrorBanner(
            "Izin mikrofon ditolak. Aktifkan izin mikrofon di pengaturan browser HP Anda.",
          );
        } else {
          setErrorBanner(`Gagal menangkap suara (${code}). Silakan coba lagi.`);
        }
      };

      recognition.onend = () => {
        if (isUnmountedRef.current) return;

        if (
          activeDirectionRef.current === direction &&
          !isManualStopRef.current &&
          !isCancelledRef.current
        ) {
          try {
            recognition.start();
            return;
          } catch {
            // lanjutkan ke pengiriman jika tidak bisa restart
          }
        }

        if (isCancelledRef.current) {
          isCancelledRef.current = false;
          return;
        }

        finalizeAndSubmit(direction);
      };

      try {
        recognitionRef.current = recognition;
        activeDirectionRef.current = direction;
        recordingStartTsRef.current = Date.now();
        setActiveDirection(direction);
        setStatus("recording");
        setRecordingElapsedMs(0);
        setWaveBars(IDLE_BARS);

        recognition.start();

        stopTimer();
        timerIntervalRef.current = window.setInterval(() => {
          if (!isUnmountedRef.current) {
            setRecordingElapsedMs(Date.now() - recordingStartTsRef.current);
          }
        }, 100);
      } catch (err) {
        activeDirectionRef.current = null;
        setActiveDirection(null);
        stopTimer();
        setStatus("ready");
        setErrorBanner(
          err instanceof Error ? err.message : "Gagal memulai mikrofon.",
        );
      }
    },
    [finalizeAndSubmit, stopTimer],
  );

  const stopAndTranslate = useCallback(
    (direction: TranslationDirection) => {
      if (activeDirectionRef.current !== direction) return;
      isManualStopRef.current = true;
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }

      // Pengaman: jika browser HP lambat menutup mikrofon >800ms, langsung kirim teks yang sudah tertangkap
      stopFallbackTimeoutRef.current = window.setTimeout(() => {
        if (
          activeDirectionRef.current === direction &&
          !isCancelledRef.current &&
          !hasSubmittedCurrentTurnRef.current
        ) {
          try {
            recognitionRef.current?.abort();
          } catch {
            // ignore
          }
          finalizeAndSubmit(direction);
        }
      }, 800);
    },
    [finalizeAndSubmit],
  );

  const toggleDirection = useCallback(
    (direction: TranslationDirection) => {
      if (isWarmingRef.current) return;

      unlockSpeechSynthesis();
      void requestWakeLock();

      if (activeDirectionRef.current === direction) {
        stopAndTranslate(direction);
      } else if (activeDirectionRef.current === null) {
        startRecording(direction);
      }
    },
    [requestWakeLock, startRecording, stopAndTranslate],
  );

  const cancelRecording = useCallback(() => {
    stopTimer();
    isCancelledRef.current = true;
    isManualStopRef.current = true;
    hasSubmittedCurrentTurnRef.current = true;
    activeDirectionRef.current = null;
    setActiveDirection(null);
    setRecordingElapsedMs(0);
    setWaveBars(IDLE_BARS);
    try {
      recognitionRef.current?.abort();
    } catch {
      // ignore
    }
    setStatus(navigator.onLine === false ? "offline" : "ready");
    showHint("Pengambilan suara dibatalkan.");
  }, [showHint, stopTimer]);

  const replayMessage = useCallback(
    (messageId: string) => {
      unlockSpeechSynthesis();
      void requestWakeLock();

      if (playingMessageId === messageId) {
        stopSpeech();
        setPlayingMessageId(null);
        setStatus((curr) => (curr === "speaking" ? "ready" : curr));
        return;
      }

      const target = messages.find((m) => m.id === messageId);
      if (!target || !target.translatedText.trim()) return;

      speakMessageNow(target.id, target.translatedText, target.direction);
    },
    [messages, playingMessageId, requestWakeLock, speakMessageNow],
  );

  const clearHistory = useCallback(() => {
    stopSpeech();
    setPlayingMessageId(null);
    setMessages([]);
    if (status === "speaking" || status === "error") {
      setStatus("ready");
    }
  }, [status]);

  return {
    status,
    activeDirection,
    recordingElapsedMs,
    waveBars,
    messages,
    playingMessageId,
    errorBanner,
    hintBanner,
    isWakeLockActive,
    toggleDirection,
    cancelRecording,
    replayMessage,
    clearHistory,
    dismissError: () => {
      setErrorBanner(null);
      if (status === "error") {
        setStatus("ready");
      }
    },
  };
}
