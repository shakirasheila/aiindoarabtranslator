import type { MouseEvent as ReactMouseEvent } from "react";
import { Loader2, Mic, Send, X } from "lucide-react";
import type { TranslationDirection, TranslatorStatus } from "../types/translator";

interface PushToTalkDockProps {
  status: TranslatorStatus;
  activeDirection: TranslationDirection | null;
  recordingElapsedMs: number;
  waveBars: number[];
  onToggleDirection: (direction: TranslationDirection) => void;
  onCancel: () => void;
}

function formatTimer(ms: number): string {
  const totalSec = Math.floor(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export function PushToTalkDock({
  status,
  activeDirection,
  recordingElapsedMs,
  waveBars,
  onToggleDirection,
  onCancel,
}: PushToTalkDockProps) {
  const isRecording = activeDirection !== null;
  const isWarming = status === "warming";
  const isTranslating = status === "translating";
  const isOffline = status === "offline";

  const idActive = activeDirection === "id-to-ar";
  const arActive = activeDirection === "ar-to-id";

  const idDisabled = isWarming || isTranslating || isOffline || arActive;
  const arDisabled = isWarming || isTranslating || isOffline || idActive;

  const handleContextMenu = (e: ReactMouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
  };

  return (
    <div className="shrink-0 bg-white/95 backdrop-blur-md border-t border-emerald-100/90 shadow-[0_-6px_24px_rgba(4,108,78,0.05)] px-3.5 pt-3 pb-[max(0.875rem,env(safe-area-inset-bottom))] z-20">
      {/* Live Active Recording Strip */}
      {isRecording && (
        <div
          role="status"
          aria-live="polite"
          className={`mb-3 px-3.5 py-2 rounded-xl border flex items-center justify-between gap-3 ${
            idActive
              ? "bg-emerald-50/90 border-emerald-200 text-emerald-950"
              : "bg-teal-50/90 border-teal-200 text-teal-950"
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="relative flex h-3 w-3 shrink-0" aria-hidden="true">
              <span className="animate-rec-ping absolute inline-flex h-full w-full rounded-full bg-rose-500 opacity-75" />
              <span className="relative inline-flex rounded-full h-3 w-3 bg-rose-600" />
            </span>

            <span
              className="flex items-center gap-[3px] h-5 shrink-0"
              aria-hidden="true"
            >
              {waveBars.map((bar, idx) => (
                <span
                  key={idx}
                  className={`w-[3px] h-full rounded-full origin-center transition-transform duration-75 ${
                    idActive ? "bg-emerald-600" : "bg-teal-600"
                  }`}
                  style={{ transform: `scaleY(${bar})` }}
                />
              ))}
            </span>

            <span className="text-xs font-semibold tabular-nums whitespace-nowrap">
              {formatTimer(recordingElapsedMs)}
            </span>
          </div>

          <button
            type="button"
            onClick={onCancel}
            className="min-h-[34px] px-2.5 rounded-lg bg-white border border-emerald-200/80 text-slate-700 hover:text-rose-700 text-xs font-semibold flex items-center gap-1 active:scale-95 transition-transform whitespace-nowrap shadow-2xs"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Batal</span>
          </button>
        </div>
      )}

      {/* Two Dedicated Tap-Only Buttons (Mulai / Selesai) */}
      <div className="grid grid-cols-2 gap-3">
        {/* Left Button (Hijau Zamrud): Indonesia -> Arab */}
        <button
          type="button"
          disabled={idDisabled}
          aria-pressed={idActive}
          onContextMenu={handleContextMenu}
          onClick={() => onToggleDirection("id-to-ar")}
          className={`ptt-button relative h-[78px] rounded-2xl px-3 flex flex-col items-center justify-center gap-1.5 text-white border transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 ${
            idActive
              ? "bg-[#03543F] border-emerald-300/40 scale-[0.98] ring-4 ring-emerald-500/35 shadow-inner"
              : idDisabled
                ? "bg-emerald-600/40 border-transparent cursor-not-allowed"
                : "bg-gradient-to-br from-[#046C4E] to-[#0E9F6E] border-emerald-400/30 hover:from-[#03543F] hover:to-[#057A55] active:scale-[0.98] shadow-[0_4px_14px_rgba(4,108,78,0.26)]"
          }`}
        >
          <div className="flex items-center gap-1.5">
            {isWarming || isTranslating ? (
              <Loader2 className="w-[17px] h-[17px] animate-spin shrink-0" aria-hidden="true" />
            ) : idActive ? (
              <Send className="w-[17px] h-[17px] shrink-0" aria-hidden="true" />
            ) : (
              <Mic className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
            )}
            <span className="text-[14px] font-bold tracking-tight whitespace-nowrap">
              {idActive ? "Selesai & Kirim" : "Indonesia 🇮🇩"}
            </span>
          </div>
          <span className="text-[11px] font-medium text-emerald-50/95 whitespace-nowrap">
            {isWarming
              ? "Menyiapkan server..."
              : idActive
                ? "Ketuk untuk terjemahkan"
                : "Ketuk Mulai → Arab"}
          </span>
        </button>

        {/* Right Button (Hijau Toska / Teal): Arab -> Indonesia */}
        <button
          type="button"
          disabled={arDisabled}
          aria-pressed={arActive}
          onContextMenu={handleContextMenu}
          onClick={() => onToggleDirection("ar-to-id")}
          className={`ptt-button relative h-[78px] rounded-2xl px-3 flex flex-col items-center justify-center gap-1.5 text-white border transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 ${
            arActive
              ? "bg-[#115E59] border-teal-300/40 scale-[0.98] ring-4 ring-teal-500/35 shadow-inner"
              : arDisabled
                ? "bg-teal-600/40 border-transparent cursor-not-allowed"
                : "bg-gradient-to-br from-[#0F766E] to-[#14B8A6] border-teal-300/30 hover:from-[#115E59] hover:to-[#0D9488] active:scale-[0.98] shadow-[0_4px_14px_rgba(15,118,110,0.24)]"
          }`}
        >
          <div className="flex items-center gap-1.5">
            {isWarming || isTranslating ? (
              <Loader2 className="w-[17px] h-[17px] animate-spin shrink-0" aria-hidden="true" />
            ) : arActive ? (
              <Send className="w-[17px] h-[17px] shrink-0" aria-hidden="true" />
            ) : (
              <Mic className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
            )}
            <span className="text-[14px] font-bold tracking-tight whitespace-nowrap">
              {arActive ? "Selesai & Kirim" : "Arab 🇸🇦"}
            </span>
          </div>
          <span className="text-[11px] font-medium text-teal-50/95 whitespace-nowrap">
            {isWarming
              ? "Menyiapkan server..."
              : arActive
                ? "Ketuk untuk terjemahkan"
                : "Fushah/Amiyah → Indo"}
          </span>
        </button>
      </div>
    </div>
  );
}
