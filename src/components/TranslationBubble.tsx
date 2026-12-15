import { Loader2, Square, Volume2 } from "lucide-react";
import type { TranslationMessage } from "../types/translator";

interface TranslationBubbleProps {
  message: TranslationMessage;
  isPlaying: boolean;
  onReplay: (messageId: string) => void;
}

function formatTime(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function TranslationBubble({
  message,
  isPlaying,
  onReplay,
}: TranslationBubbleProps) {
  const isIdToAr = message.direction === "id-to-ar";
  const isDone = message.status === "done" && message.translatedText.length > 0;

  const cardSurface = isIdToAr
    ? "bg-white border-emerald-200/90"
    : "bg-[#F2F7FF] border-blue-200/90";

  const directionColor = isIdToAr ? "text-emerald-700" : "text-blue-700";

  const speakerButtonClass = isPlaying
    ? isIdToAr
      ? "bg-emerald-600 text-white"
      : "bg-blue-600 text-white"
    : isDone
      ? isIdToAr
        ? "bg-emerald-50 text-emerald-700 hover:bg-emerald-100 active:scale-95"
        : "bg-blue-100/70 text-blue-700 hover:bg-blue-100 active:scale-95"
      : "bg-slate-100 text-slate-300 cursor-not-allowed";

  return (
    <article
      className={`rounded-2xl border px-4 pt-2.5 pb-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] ${cardSurface}`}
    >
      {/* Top Unboxed Metadata + Instant Browser TTS Replay Button */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs min-w-0">
          <span className={`font-semibold whitespace-nowrap ${directionColor}`}>
            {isIdToAr ? "Indonesia → Arab" : "Arab → Indonesia"}
          </span>
          <span className="text-slate-300" aria-hidden="true">
            ·
          </span>
          <span className="text-slate-400 tabular-nums whitespace-nowrap">
            {message.durationSec} dtk
          </span>
          <span className="text-slate-300" aria-hidden="true">
            ·
          </span>
          <time
            dateTime={new Date(message.timestamp).toISOString()}
            className="text-slate-400 tabular-nums whitespace-nowrap"
          >
            {formatTime(message.timestamp)}
          </time>
        </div>

        <button
          type="button"
          disabled={!isDone}
          onClick={() => onReplay(message.id)}
          aria-label={
            isPlaying ? "Hentikan suara terjemahan" : "Putar ulang suara terjemahan"
          }
          className={`min-h-[44px] min-w-[44px] -mr-1.5 -mt-0.5 rounded-xl flex items-center justify-center transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-500 ${speakerButtonClass}`}
        >
          {isPlaying ? (
            <div className="flex items-center gap-1.5">
              <span className="flex items-end gap-[2px] h-3.5" aria-hidden="true">
                <span className="w-[2.5px] h-full bg-current rounded-full origin-bottom animate-eq-1" />
                <span className="w-[2.5px] h-full bg-current rounded-full origin-bottom animate-eq-2" />
                <span className="w-[2.5px] h-full bg-current rounded-full origin-bottom animate-eq-3" />
              </span>
              <Square className="w-2.5 h-2.5 fill-current" aria-hidden="true" />
            </div>
          ) : (
            <Volume2 className="w-5 h-5" aria-hidden="true" />
          )}
        </button>
      </div>

      {/* Large High-Contrast Translated Text */}
      <div
        dir={isIdToAr ? "rtl" : "ltr"}
        className={`mt-2 ${isIdToAr ? "text-right font-arabic" : "text-left"}`}
      >
        {isDone ? (
          <p
            className={
              isIdToAr
                ? "text-[26px] leading-[1.68] font-semibold text-slate-950 break-words"
                : "text-[22px] leading-[1.45] font-semibold text-slate-950 tracking-[-0.01em] break-words"
            }
          >
            {message.translatedText}
          </p>
        ) : (
          <div
            className={`flex items-center gap-2 py-2 text-slate-500 ${
              isIdToAr ? "justify-end" : "justify-start"
            }`}
          >
            <Loader2
              className="w-4 h-4 animate-spin text-blue-600 shrink-0"
              aria-hidden="true"
            />
            <span className="text-sm font-medium">
              {isIdToAr
                ? "Menerjemahkan ke Bahasa Arab..."
                : "Menerjemahkan ke Bahasa Indonesia..."}
            </span>
          </div>
        )}
      </div>
    </article>
  );
}
