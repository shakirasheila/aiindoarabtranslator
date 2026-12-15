import { Loader2, Trash2, Volume2, WifiOff } from "lucide-react";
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
    <header className="shrink-0 h-14 px-4 bg-white/95 backdrop-blur-md border-b border-slate-200/90 flex items-center justify-between gap-3 z-20">
      {/* Brand Title */}
      <div className="flex items-baseline gap-2 min-w-0">
        <h1 className="text-[17px] font-bold tracking-tight text-slate-900 whitespace-nowrap">
          Tarjamah
        </h1>
        <span className="text-xs font-medium text-slate-400 whitespace-nowrap" aria-hidden="true">
          ·
        </span>
        <span className="text-xs font-medium text-slate-500 whitespace-nowrap">
          ID ↔ AR
        </span>
      </div>

      {/* Real-time Operational Status + Clear Action */}
      <div className="flex items-center gap-1.5 shrink-0">
        <div
          role="status"
          aria-live="polite"
          className="flex items-center gap-2 text-xs font-medium whitespace-nowrap"
        >
          {status === "ready" && (
            <>
              <span
                className="w-2 h-2 rounded-full bg-emerald-600 shrink-0"
                aria-hidden="true"
              />
              <span className="text-slate-700">Siap</span>
            </>
          )}
          {status === "recording" && (
            <>
              <span className="relative flex h-2.5 w-2.5 shrink-0" aria-hidden="true">
                <span className="animate-rec-ping absolute inline-flex h-full w-full rounded-full bg-rose-500 opacity-75" />
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-rose-600" />
              </span>
              <span className="text-rose-700 font-semibold tabular-nums">
                Merekam {formatTimer(recordingElapsedMs)}
              </span>
            </>
          )}
          {status === "translating" && (
            <>
              <Loader2
                className="w-3.5 h-3.5 text-blue-600 animate-spin"
                aria-hidden="true"
              />
              <span className="text-blue-700 font-semibold">Menerjemahkan...</span>
            </>
          )}
          {status === "speaking" && (
            <>
              <Volume2 className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
              <span className="text-emerald-700 font-semibold">Membacakan...</span>
            </>
          )}
          {status === "offline" && (
            <>
              <WifiOff className="w-3.5 h-3.5 text-amber-600" aria-hidden="true" />
              <span className="text-amber-700 font-semibold">Offline</span>
            </>
          )}
          {status === "error" && (
            <>
              <span
                className="w-2 h-2 rounded-full bg-rose-600 shrink-0"
                aria-hidden="true"
              />
              <span className="text-rose-700 font-semibold">Gagal</span>
            </>
          )}
        </div>

        {hasMessages && (
          <button
            type="button"
            onClick={onClearHistory}
            aria-label="Hapus riwayat terjemahan"
            title="Hapus riwayat"
            className="min-h-[44px] min-w-[44px] -mr-2 rounded-xl flex items-center justify-center text-slate-400 hover:text-slate-700 active:bg-slate-100 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-400"
          >
            <Trash2 className="w-[18px] h-[18px]" aria-hidden="true" />
          </button>
        )}
      </div>
    </header>
  );
}
