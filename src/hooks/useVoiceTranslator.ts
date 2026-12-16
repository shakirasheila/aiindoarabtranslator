import { useCallback, useEffect, useRef, useState } from "react";
import { VoiceRecorder } from "../audio/voiceRecorder";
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

  const recorderRef = useRef<VoiceRecorder | null>(null);
  const activeDirectionRef = useRef<TranslationDirection | null>(null);
  const isStartingRef = useRef(false);
  const cancelAfterStartRef = useRef(false);
  const isBusyTranslatingRef = useRef(false);
  const isWarmingRef = useRef(
    typeof navigator === "undefined" || navigator.onLine !== false,
  );
  const recordingStartTsRef = useRef(0);
  const timerIntervalRef = useRef<number | null>(null);
  const hintTimeoutRef = useRef<number | null>(null);
  const isUnmountedRef = useRef(false);

  const getRecorder = useCallback((): VoiceRecorder => {
    if (!recorderRef.current) {
      recorderRef.current = new VoiceRecorder();
    }
    return recorderRef.current;
  }, []);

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
      // Tetap buka kunci setelah timeout agar pengguna tidak terjebak jika sinyal lambat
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
      recorderRef.current?.dispose();
      recorderRef.current = null;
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

  const sendAudioForTranslation = useCallback(
    async (
      direction: TranslationDirection,
      base64: string,
      mimeType: string,
      durationMs: number,
    ) => {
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
            audioBase64: base64,
            mimeType,
            direction,
          }),
        });

        if (isUnmountedRef.current) return;

        if (res.status === 401 || res.status === 403) {
          if (typeof window !== "undefined") {
            localStorage.removeItem(STORAGE_KEY);
            window.location.reload();
          }
          return;
        }

        const contentType = res.headers.get("content-type") || "";

        if (!res.ok || !contentType.includes("text/event-stream") || !res.body) {
          const payload = (await res.json().catch(() => ({}))) as {
            translation?: string;
            empty?: boolean;
            error?: string;
          };
          if (!res.ok) {
            throw new Error(
              payload.error || "Gagal memproses terjemahan dari server.",
            );
          }
          const translated = (payload.translation ?? "").trim();
          if (payload.empty || !translated) {
            setMessages((prev) => prev.filter((m) => m.id !== msgId));
            setStatus("ready");
            showHint("Suara tidak terdengar jelas. Dekatkan HP lalu coba rekam lagi.");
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
          speakMessageNow(msgId, translated, direction);
          return;
        }

        // Baca streaming teks secara real-time saat kata pertama tiba
        const reader = res.body.getReader();
        const decoder = new TextDecoder("utf-8");
        let buffer = "";
        let finalTranslated = "";
        let isEmpty = false;

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const lines = buffer.split("\n\n");
          buffer = lines.pop() ?? "";

          for (const block of lines) {
            const dataLine = block
              .split("\n")
              .find((l) => l.startsWith("data: "));
            if (!dataLine) continue;

            const evt = JSON.parse(dataLine.slice(6)) as {
              type?: "chunk" | "done" | "error";
              text?: string;
              translation?: string;
              empty?: boolean;
              error?: string;
            };

            if (isUnmountedRef.current) return;

            if (evt.type === "error") {
              throw new Error(evt.error || "Gagal menerjemahkan suara.");
            }

            if (evt.type === "chunk" && evt.text) {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === msgId
                    ? { ...m, translatedText: evt.text!, status: "done" }
                    : m,
                ),
              );
            }

            if (evt.type === "done") {
              isEmpty = Boolean(evt.empty);
              finalTranslated = (evt.translation ?? "").trim();
            }
          }
        }

        if (isUnmountedRef.current) return;

        if (isEmpty || !finalTranslated) {
          setMessages((prev) => prev.filter((m) => m.id !== msgId));
          setStatus("ready");
          showHint("Suara tidak terdengar jelas. Dekatkan HP lalu coba rekam lagi.");
          return;
        }

        setMessages((prev) =>
          prev.map((m) =>
            m.id === msgId
              ? { ...m, translatedText: finalTranslated, status: "done" }
              : m,
          ),
        );

        setStatus("ready");
        speakMessageNow(msgId, finalTranslated, direction);
      } catch (err) {
        if (isUnmountedRef.current) return;
        const errMsg =
          err instanceof Error
            ? err.message
            : "Gagal menerjemahkan suara. Periksa koneksi internet Anda.";
        setMessages((prev) => prev.filter((m) => m.id !== msgId));
        setErrorBanner(errMsg);
        setStatus(navigator.onLine === false ? "offline" : "error");
      } finally {
        isBusyTranslatingRef.current = false;
      }
    },
    [showHint, speakMessageNow],
  );

  const startRecording = useCallback(
    async (direction: TranslationDirection) => {
      if (
        isWarmingRef.current ||
        isBusyTranslatingRef.current ||
        activeDirectionRef.current !== null ||
        isStartingRef.current
      ) {
        return;
      }

      if (navigator.onLine === false) {
        setStatus("offline");
        setErrorBanner("Tidak ada koneksi internet. Periksa jaringan HP Anda.");
        return;
      }

      stopSpeech();
      setPlayingMessageId(null);
      setErrorBanner(null);
      setHintBanner(null);

      activeDirectionRef.current = direction;
      isStartingRef.current = true;
      cancelAfterStartRef.current = false;
      setActiveDirection(direction);
      setStatus("recording");
      setRecordingElapsedMs(0);
      setWaveBars(IDLE_BARS);

      try {
        const recorder = getRecorder();
        await recorder.start((bars) => {
          if (!isUnmountedRef.current) {
            setWaveBars(bars);
          }
        });

        isStartingRef.current = false;

        if (cancelAfterStartRef.current || activeDirectionRef.current !== direction) {
          cancelAfterStartRef.current = false;
          activeDirectionRef.current = null;
          setActiveDirection(null);
          setWaveBars(IDLE_BARS);
          recorder.cancel();
          setStatus("ready");
          return;
        }

        recordingStartTsRef.current = Date.now();
        stopTimer();
        timerIntervalRef.current = window.setInterval(() => {
          if (!isUnmountedRef.current) {
            setRecordingElapsedMs(Date.now() - recordingStartTsRef.current);
          }
        }, 100);
      } catch (err) {
        isStartingRef.current = false;
        cancelAfterStartRef.current = false;
        activeDirectionRef.current = null;
        setActiveDirection(null);
        setWaveBars(IDLE_BARS);
        stopTimer();
        setStatus("ready");

        const isDenied =
          err instanceof Error &&
          (err.name === "NotAllowedError" || err.name === "PermissionDeniedError");
        setErrorBanner(
          isDenied
            ? "Izin mikrofon ditolak. Aktifkan izin mikrofon di pengaturan browser HP Anda."
            : err instanceof Error
              ? err.message
              : "Gagal mengakses mikrofon.",
        );
      }
    },
    [getRecorder, stopTimer],
  );

  const stopAndTranslate = useCallback(
    async (direction: TranslationDirection) => {
      if (activeDirectionRef.current !== direction) return;

      if (isStartingRef.current) {
        cancelAfterStartRef.current = true;
        return;
      }

      stopTimer();
      const recorder = getRecorder();
      activeDirectionRef.current = null;
      setActiveDirection(null);
      setRecordingElapsedMs(0);
      setWaveBars(IDLE_BARS);

      const recorded = await recorder.stop();
      if (isUnmountedRef.current) return;

      if (!recorded || recorded.durationMs < 280) {
        setStatus(navigator.onLine === false ? "offline" : "ready");
        showHint("Rekaman terlalu singkat. Ketuk Mulai, ucapkan kalimat, lalu ketuk Selesai.");
        return;
      }

      await sendAudioForTranslation(
        direction,
        recorded.base64,
        recorded.mimeType,
        recorded.durationMs,
      );
    },
    [getRecorder, sendAudioForTranslation, showHint, stopTimer],
  );

  const toggleDirection = useCallback(
    (direction: TranslationDirection) => {
      if (isWarmingRef.current) return;

      unlockSpeechSynthesis();
      void requestWakeLock();

      if (activeDirectionRef.current === direction) {
        void stopAndTranslate(direction);
      } else if (activeDirectionRef.current === null) {
        void startRecording(direction);
      }
    },
    [requestWakeLock, startRecording, stopAndTranslate],
  );

  const cancelRecording = useCallback(() => {
    stopTimer();
    cancelAfterStartRef.current = isStartingRef.current;
    isStartingRef.current = false;
    activeDirectionRef.current = null;
    setActiveDirection(null);
    setRecordingElapsedMs(0);
    setWaveBars(IDLE_BARS);
    getRecorder().cancel();
    setStatus(navigator.onLine === false ? "offline" : "ready");
    showHint("Rekaman dibatalkan.");
  }, [getRecorder, showHint, stopTimer]);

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
