import { useEffect, useRef } from "react";
import { AlertCircle, Mic, Volume2, X } from "lucide-react";
import { HeaderBar } from "./components/HeaderBar";
import { PushToTalkDock } from "./components/PushToTalkDock";
import { TranslationBubble } from "./components/TranslationBubble";
import { useVoiceTranslator } from "./hooks/useVoiceTranslator";

export default function App() {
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
    <div className="min-h-[100dvh] w-full bg-[#E8ECEF] flex justify-center">
      {/* Mobile-only portrait frame: full 100% on phone, centered max 480px on desktop, exact 100dvh */}
      <div className="w-full max-w-[480px] h-[100dvh] bg-[#F7F8FA] flex flex-col overflow-hidden sm:border-x sm:border-slate-300/75 sm:shadow-[0_16px_48px_rgba(15,23,42,0.08)]">
        <HeaderBar
          status={status}
          recordingElapsedMs={recordingElapsedMs}
          hasMessages={messages.length > 0}
          onClearHistory={clearHistory}
        />

        {/* Scrollable Chat History Area */}
        <main className="flex-1 overflow-y-auto overscroll-contain px-4 py-4">
          {messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center px-3 py-6">
              <div className="w-12 h-12 rounded-2xl bg-white border border-slate-200/90 shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex items-center justify-center text-slate-700 mb-5">
                <Mic className="w-5 h-5" aria-hidden="true" />
              </div>

              <h2 className="text-[20px] font-bold tracking-tight text-slate-900 text-balance">
                Penerjemah Suara Umroh &amp; Haji
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-500 max-w-[310px]">
                Ketuk salah satu tombol di bawah untuk mulai merekam tanpa
                terpotong, lalu ketuk lagi untuk mengirim dan mendengar
                terjemahan.
              </p>

              <p
                dir="rtl"
                className="mt-3 font-arabic text-[16px] leading-relaxed text-slate-600 max-w-[310px]"
              >
                اضغط على أحد الزرين أدناه للبدء بالتحدث بحرية، ثم اضغط مرة أخرى
                للإرسال والاستماع للترجمة الفورية.
              </p>

              <div className="mt-7 w-full max-w-[320px] border-t border-slate-200/80 pt-5 space-y-3 text-left">
                <p className="text-xs leading-relaxed text-slate-600">
                  <span className="font-semibold text-emerald-700">
                    Tombol Hijau (Indonesia → Arab):
                  </span>{" "}
                  Mendengar Bahasa Indonesia lalu menerjemahkan dan
                  membacakannya ke Bahasa Arab yang natural.
                </p>
                <p className="text-xs leading-relaxed text-slate-600">
                  <span className="font-semibold text-blue-700">
                    Tombol Biru (Arab → Indonesia):
                  </span>{" "}
                  Mendengar Bahasa Arab Fushah maupun Amiyah sehari-hari (Saudi,
                  Hijazi, Teluk, Mesir, Syam) lalu menerjemahkan ke Bahasa
                  Indonesia.
                </p>
                <div className="flex items-start gap-2 pt-0.5">
                  <Volume2 className="mt-0.5 w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                  <p className="text-xs leading-relaxed text-slate-500">
                    Ketuk ikon speaker pada riwayat percakapan untuk memutar
                    ulang suara terjemahan kapan saja.
                  </p>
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
            className="mx-3.5 mb-2 px-3.5 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start justify-between gap-2.5"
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
            className="mx-3.5 mb-2 px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs text-center leading-snug"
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
