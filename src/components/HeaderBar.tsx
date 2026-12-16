import { Languages, Loader2, Trash2, Volume2, WifiOff } from "lucide-react";
import type { TranslatorStatus } from "../types/translator";

interface HeaderBarProps {
  status: TranslatorStatus;
  recordingElapsedMs: number;
  hasMessages: boolean;
  onClearHistory: () => void;
}

function formatTimer(ms: number): string {
  const totalSec = Math.floor(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export function HeaderBar({
  status,
  recordingElapsedMs,
  hasMessages,
  onClearHistory,
}: HeaderBarProps) {
  return (
    <header className="shrink-0 h-16 px-4 bg-gradient-to-r from-[#046C4E] via-[#057A55] to-[#0E9F6E] text-white shadow-md shadow-emerald-950/15 border-b border-emerald-400/30 flex items-center justify-between gap-2 z-20">
      {/* Brand Title & Islamic Nuance Badge */}
      <div className="flex items-center gap-2.5 min-w-0">
        <div
          className="w-9 h-9 rounded-xl bg-white/15 border border-white/25 backdrop-blur-sm flex items-center justify-center shrink-0 shadow-inner"
          aria-hidden="true"
        >
          <Languages className="w-5 h-5 text-white" />
        </div>
        <div className="min-w-0">
          <h1 className="text-[15.5px] sm:text-[17px] font-bold tracking-tight text-white leading-tight truncate">
            AI Indoarab Translator
          </h1>
          <p className="text-[11px] font-medium text-emerald-100/90 tracking-wide truncate">
            Indonesia ↔ العربية • Umroh & Haji
          </p>
        </div>
      </div>

      {/* Real-time Operational Status Pill + Clear Action */}
      <div className="flex items-center gap-1.5 shrink-0">
        <div
          role="status"
          aria-live="polite"
          className="px-2.5 py-1 rounded-full bg-white/95 shadow-xs border border-emerald-100 flex items-center gap-1.5 text-[11.5px] font-semibold whitespace-nowrap"
        >
          {status === "warming" && (
            <>
              <Loader2
                className="w-3.5 h-3.5 text-amber-500 animate-spin shrink-0"
                aria-hidden="true"
              />
              <span className="text-amber-700">Menyiapkan...</span>
            </>
          )}
          {status === "ready" && (
            <>
              <span
                className="w-2 h-2 rounded-full bg-emerald-600 shrink-0"
                aria-hidden="true"
              />
              <span className="text-emerald-900">Siap</span>
            </>
          )}
          {status === "recording" && (
            <>
              <span className="relative flex h-2.5 w-2.5 shrink-0" aria-hidden="true">
                <span className="animate-rec-ping absolute inline-flex h-full w-full rounded-full bg-rose-500 opacity-75" />
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-rose-600" />
              </span>
              <span className="text-rose-700 tabular-nums">
                {formatTimer(recordingElapsedMs)}
              </span>
            </>
          )}
          {status === "translating" && (
            <>
              <Loader2
                className="w-3.5 h-3.5 text-emerald-600 animate-spin"
                aria-hidden="true"
              />
              <span className="text-emerald-800">Proses...</span>
            </>
          )}
          {status === "speaking" && (
            <>
              <Volume2 className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
              <span className="text-emerald-800">Suara...</span>
            </>
          )}
          {status === "offline" && (
            <>
              <WifiOff className="w-3.5 h-3.5 text-amber-600" aria-hidden="true" />
              <span className="text-amber-700">Offline</span>
            </>
          )}
          {status === "error" && (
            <>
              <span
                className="w-2 h-2 rounded-full bg-rose-600 shrink-0"
                aria-hidden="true"
              />
              <span className="text-rose-700">Gagal</span>
            </>
          )}
        </div>

        {hasMessages && (
          <button
            type="button"
            onClick={onClearHistory}
            aria-label="Hapus riwayat terjemahan"
            title="Hapus riwayat"
            className="min-h-[40px] min-w-[40px] -mr-1.5 rounded-xl flex items-center justify-center text-emerald-100 hover:text-white hover:bg-white/15 active:bg-white/25 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            <Trash2 className="w-[18px] h-[18px]" aria-hidden="true" />
          </button>
        )}
      </div>
    </header>
  );
}
