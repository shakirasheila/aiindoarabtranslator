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
  const isTranslating = status === "translating";
  const isOffline = status === "offline";

  const idActive = activeDirection === "id-to-ar";
  const arActive = activeDirection === "ar-to-id";

  const idDisabled = isTranslating || isOffline || arActive;
  const arDisabled = isTranslating || isOffline || idActive;

  const handleContextMenu = (e: ReactMouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
  };

  return (
    <div className="shrink-0 bg-white/95 backdrop-blur-md border-t border-slate-200/90 px-3.5 pt-3 pb-[max(0.875rem,env(safe-area-inset-bottom))] z-20">
      {/* Live Active Recording Strip (Pulsing Dot + 7-Band Waveform + Timer + Cancel) */}
      {isRecording && (
        <div
          role="status"
          aria-live="polite"
          className={`mb-3 px-3.5 py-2 rounded-xl border flex items-center justify-between gap-3 ${
            idActive
              ? "bg-emerald-50 border-emerald-200/90 text-emerald-950"
              : "bg-blue-50 border-blue-200/90 text-blue-950"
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
                    idActive ? "bg-emerald-600" : "bg-blue-600"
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
            className="min-h-[34px] px-2.5 rounded-lg bg-white border border-slate-200 text-slate-700 text-xs font-semibold flex items-center gap-1 active:scale-95 transition-transform whitespace-nowrap"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Batal</span>
          </button>
        </div>
      )}

      {/* Two Dedicated Tap-Only Buttons (Mulai / Selesai) */}
      <div className="grid grid-cols-2 gap-3">
        {/* Left Button (Hijau): Indonesia -> Arab */}
        <button
          type="button"
          disabled={idDisabled}
          aria-pressed={idActive}
          onContextMenu={handleContextMenu}
          onClick={() => onToggleDirection("id-to-ar")}
          className={`ptt-button relative h-[78px] rounded-2xl px-3 flex flex-col items-center justify-center gap-1.5 text-white transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 ${
            idActive
              ? "bg-emerald-700 scale-[0.98] ring-4 ring-emerald-500/35 shadow-inner"
              : idDisabled
                ? "bg-emerald-600/45 cursor-not-allowed"
                : "bg-emerald-600 hover:bg-emerald-700 active:scale-[0.98] shadow-[0_2px_8px_rgba(5,150,105,0.24)]"
          }`}
        >
          <div className="flex items-center gap-1.5">
            {isTranslating ? (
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
          <span className="text-[11px] font-medium text-emerald-50/90 whitespace-nowrap">
            {idActive ? "Ketuk untuk terjemahkan" : "Ketuk Mulai → Arab"}
          </span>
        </button>

        {/* Right Button (Biru): Arab (Fushah & Amiyah) -> Indonesia */}
        <button
          type="button"
          disabled={arDisabled}
          aria-pressed={arActive}
          onContextMenu={handleContextMenu}
          onClick={() => onToggleDirection("ar-to-id")}
          className={`ptt-button relative h-[78px] rounded-2xl px-3 flex flex-col items-center justify-center gap-1.5 text-white transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
            arActive
              ? "bg-blue-700 scale-[0.98] ring-4 ring-blue-500/35 shadow-inner"
              : arDisabled
                ? "bg-blue-600/45 cursor-not-allowed"
                : "bg-blue-600 hover:bg-blue-700 active:scale-[0.98] shadow-[0_2px_8px_rgba(37,99,235,0.24)]"
          }`}
        >
          <div className="flex items-center gap-1.5">
            {isTranslating ? (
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
          <span className="text-[11px] font-medium text-blue-50/90 whitespace-nowrap">
            {arActive ? "Ketuk untuk terjemahkan" : "Fushah/Amiyah → Indo"}
          </span>
        </button>
      </div>
    </div>
  );
}
