import { useEffect, useRef, useState } from "react";
import { AlertCircle, Mic, Sparkles, Volume2, X } from "lucide-react";
import { AdminPanel } from "./components/AdminPanel";
import { HeaderBar } from "./components/HeaderBar";
import { LoginScreen } from "./components/LoginScreen";
import { PushToTalkDock } from "./components/PushToTalkDock";
import { TranslationBubble } from "./components/TranslationBubble";
import { useVoiceTranslator } from "./hooks/useVoiceTranslator";

const STORAGE_KEY = "tarjamah_buyer_phone";

export default function App() {
  const isAdminRoute =
    typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).get("admin") === "1";

  const [verifiedPhone, setVerifiedPhone] = useState<string | null>(() =>
    typeof window !== "undefined" ? localStorage.getItem(STORAGE_KEY) : null,
  );

  if (isAdminRoute) {
    return <AdminPanel />;
  }

  if (!verifiedPhone) {
    return (
      <LoginScreen
        onSuccess={(phone) => {
          localStorage.setItem(STORAGE_KEY, phone);
          setVerifiedPhone(phone);
        }}
      />
    );
  }

  return <TranslatorWorkspace />;
}

function TranslatorWorkspace() {
  const {
    status,
    activeDirection,
    recordingElapsedMs,
    waveBars,
    messages,
    playingMessageId,
    errorBanner,
    hintBanner,
    toggleDirection,
    cancelRecording,
    replayMessage,
    clearHistory,
    dismissError,
  } = useVoiceTranslator();

  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages]);

  return (
    <div className="min-h-[100dvh] w-full bg-gradient-to-b from-[#E6F4EE] via-[#EFF7F3] to-[#E3F1EB] flex justify-center">
      {/* Mobile-only portrait frame: full 100% on phone, centered max 480px on desktop, exact 100dvh */}
      <div className="w-full max-w-[480px] h-[100dvh] bg-[#FAFDFB] flex flex-col overflow-hidden sm:border-x sm:border-emerald-200/80 sm:shadow-[0_20px_50px_rgba(4,108,78,0.12)]">
        <HeaderBar
          status={status}
          recordingElapsedMs={recordingElapsedMs}
          hasMessages={messages.length > 0}
          onClearHistory={clearHistory}
        />

        {/* Scrollable Chat History Area with Subtle Islamic Dot-Grid Pattern */}
        <main
          className="flex-1 overflow-y-auto overscroll-contain px-4 py-4"
          style={{
            backgroundImage:
              "radial-gradient(rgba(5, 122, 85, 0.08) 1px, transparent 1px)",
            backgroundSize: "18px 18px",
          }}
        >
          {messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center px-2 py-4">
              {/* Welcome Card */}
              <div className="w-full max-w-[360px] rounded-3xl bg-white/95 backdrop-blur-xs border border-emerald-100 shadow-[0_8px_28px_rgba(4,108,78,0.06)] px-5 py-6">
                {/* Decorative Top Emblem */}
                <div className="relative mx-auto w-14 h-14 rounded-2xl bg-gradient-to-br from-[#046C4E] to-[#0E9F6E] shadow-md shadow-emerald-700/20 flex items-center justify-center text-white mb-4">
                  <Mic className="w-6 h-6" aria-hidden="true" />
                  <span className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-amber-400 text-emerald-950 flex items-center justify-center shadow-xs">
                    <Sparkles className="w-3 h-3" aria-hidden="true" />
                  </span>
                </div>

                <span className="inline-block px-3 py-0.5 rounded-full bg-emerald-50 border border-emerald-200/70 text-[11px] font-semibold text-emerald-800 tracking-wide mb-2">
                  Sahabat Komunikasi Jamaah
                </span>

                <h2 className="text-[19px] font-bold tracking-tight text-emerald-950 text-balance">
                  Penerjemah Suara Umroh &amp; Haji
                </h2>

                <p className="mt-2 text-[13px] leading-relaxed text-slate-600">
                  Ketuk salah satu tombol di bawah untuk mulai merekam tanpa
                  terpotong, lalu ketuk lagi untuk mengirim dan mendengar
                  terjemahan.
                </p>

                {/* Arabic Calligraphy Instruction Box */}
                <div className="mt-3.5 px-3.5 py-2.5 rounded-2xl bg-emerald-50/75 border border-emerald-100">
                  <p
                    dir="rtl"
                    className="font-arabic text-[15.5px] leading-relaxed text-emerald-900"
                  >
                    اضغط على أحد الزرين أدناه للبدء بالتحدث بحرية، ثم اضغط مرة
                    أخرى للإرسال والاستماع للترجمة الفورية.
                  </p>
                </div>

                {/* Usage Guide Section */}
                <div className="mt-4 pt-4 border-t border-emerald-100/90 space-y-2.5 text-left">
                  <div className="flex items-start gap-2.5">
                    <span
                      className="mt-1 w-2 h-2 rounded-full bg-emerald-600 shrink-0"
                      aria-hidden="true"
                    />
                    <p className="text-xs leading-relaxed text-slate-600">
                      <span className="font-semibold text-emerald-800">
                        Tombol Hijau (Indonesia → Arab):
                      </span>{" "}
                      Mendengar Bahasa Indonesia lalu menerjemahkan dan
                      membacakannya ke Bahasa Arab yang natural.
                    </p>
                  </div>

                  <div className="flex items-start gap-2.5">
                    <span
                      className="mt-1 w-2 h-2 rounded-full bg-teal-600 shrink-0"
                      aria-hidden="true"
                    />
                    <p className="text-xs leading-relaxed text-slate-600">
                      <span className="font-semibold text-teal-800">
                        Tombol Kedua (Arab → Indonesia):
                      </span>{" "}
                      Mendengar Bahasa Arab Fushah maupun Amiyah sehari-hari
                      (Saudi, Hijazi, Teluk, Mesir, Syam) lalu menerjemahkan ke
                      Bahasa Indonesia.
                    </p>
                  </div>

                  <div className="flex items-start gap-2 pt-1 pl-0.5">
                    <Volume2
                      className="mt-0.5 w-3.5 h-3.5 text-emerald-600 shrink-0"
                      aria-hidden="true"
                    />
                    <p className="text-[11.5px] leading-relaxed text-slate-500">
                      Ketuk ikon speaker pada riwayat percakapan untuk memutar
                      ulang suara terjemahan kapan saja.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-3.5 pb-2">
              {messages.map((message) => (
                <TranslationBubble
                  key={message.id}
                  message={message}
                  isPlaying={playingMessageId === message.id}
                  onReplay={replayMessage}
                />
              ))}
              <div ref={chatEndRef} className="h-1" />
            </div>
          )}
        </main>

        {/* Contextual Error or Hint Banner */}
        {errorBanner && (
          <div
            role="alert"
            className="mx-3.5 mb-2 px-3.5 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start justify-between gap-2.5 shadow-xs"
          >
            <div className="flex items-start gap-2 min-w-0">
              <AlertCircle
                className="w-4 h-4 shrink-0 mt-0.5 text-rose-600"
                aria-hidden="true"
              />
              <p className="leading-snug">{errorBanner}</p>
            </div>
            <button
              type="button"
              onClick={dismissError}
              aria-label="Tutup pesan kesalahan"
              className="shrink-0 p-1 -m-1 text-rose-500 hover:text-rose-800"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        {!errorBanner && hintBanner && (
          <div
            role="status"
            className="mx-3.5 mb-2 px-3.5 py-2 rounded-xl bg-emerald-950 text-emerald-50 border border-emerald-800 text-xs text-center leading-snug shadow-sm"
          >
            {hintBanner}
          </div>
        )}

        {/* Two Dedicated Tap-Only Buttons (Mulai / Selesai) */}
        <PushToTalkDock
          status={status}
          activeDirection={activeDirection}
          recordingElapsedMs={recordingElapsedMs}
          waveBars={waveBars}
          onToggleDirection={toggleDirection}
          onCancel={cancelRecording}
        />
      </div>
    </div>
  );
}
