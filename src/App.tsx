import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  BookOpen,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  History,
  Loader2,
  Mic,
  Sparkles,
  Volume2,
  X,
} from "lucide-react";
import { AdminPanel } from "./components/AdminPanel";
import { HeaderBar } from "./components/HeaderBar";
import { LoginScreen } from "./components/LoginScreen";
import { PhotoTranslateModal } from "./components/PhotoTranslateModal";
import { PushToTalkDock } from "./components/PushToTalkDock";
import { TranslationBubble } from "./components/TranslationBubble";
import { useVoiceTranslator } from "./hooks/useVoiceTranslator";
import { compressImageFile } from "./utils/imageCompressor";
import { speakTranslation, unlockSpeechSynthesis } from "./audio/speechTts";

const STORAGE_KEY = "tarjamah_buyer_phone";
const HISTORY_PER_PAGE = 10;

interface PhotoTarjimItem {
  id: string;
  previewUrl: string;
  arabicText: string;
  transliteration: string;
  translation: string;
  context: string;
  timestamp: number;
}

interface CloudHistoryItem {
  id: string;
  mode: "voice" | "photo" | "text" | string;
  direction: string;
  source_text: string;
  translated_text: string;
  created_at: string;
}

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

  const [isPhotoModalOpen, setIsPhotoModalOpen] = useState(false);
  const [isTranslatingPhoto, setIsTranslatingPhoto] = useState(false);
  const [photoItems, setPhotoItems] = useState<PhotoTarjimItem[]>([]);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [speakingPhotoId, setSpeakingPhotoId] = useState<string | null>(null);

  // State khusus Modal Riwayat Cloud + Pagination
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [cloudHistory, setCloudHistory] = useState<CloudHistoryItem[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [historyFilter, setHistoryFilter] = useState<"all" | "voice" | "photo">("all");
  const [historyPage, setHistoryPage] = useState(1);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, photoItems, isTranslatingPhoto]);

  const fetchCloudHistory = async () => {
    setHistoryLoading(true);
    setHistoryError(null);
    try {
      const buyerPhone =
        typeof window !== "undefined"
          ? localStorage.getItem(STORAGE_KEY) || ""
          : "";
      const res = await fetch("/api/history", {
        method: "GET",
        headers: { "x-user-phone": buyerPhone },
      });
      const data = (await res.json()) as {
        ok?: boolean;
        history?: CloudHistoryItem[];
        error?: string;
      };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Gagal memuat riwayat.");
      }
      setCloudHistory(data.history ?? []);
      setHistoryPage(1);
    } catch (err) {
      setHistoryError(
        err instanceof Error ? err.message : "Gagal memuat riwayat.",
      );
    } finally {
      setHistoryLoading(false);
    }
  };

  const handleOpenHistory = () => {
    setIsHistoryOpen(true);
    void fetchCloudHistory();
  };

  const handleCopyText = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 1800);
    } catch {
      // Abaikan jika browser menolak akses clipboard
    }
  };

  const handleSpeakHistoryItem = (item: CloudHistoryItem) => {
    const isArOutput = item.direction === "id-to-ar";
    const textToSpeak = isArOutput ? item.translated_text : item.source_text;
    if (!textToSpeak) return;
    unlockSpeechSynthesis();
    speakTranslation(textToSpeak, "ar-SA", {
      onStart: () => setSpeakingPhotoId(item.id),
      onEnd: () => setSpeakingPhotoId((curr) => (curr === item.id ? null : curr)),
    });
  };

  const handleSelectPhotoFile = async (file: File) => {
    setPhotoError(null);
    setIsTranslatingPhoto(true);

    try {
      const compressed = await compressImageFile(file, 800, 0.72);
      const buyerPhone =
        typeof window !== "undefined"
          ? localStorage.getItem(STORAGE_KEY) || ""
          : "";

      const res = await fetch("/api/translate-image", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-user-phone": buyerPhone,
        },
        body: JSON.stringify({
          imageBase64: compressed.base64,
          mimeType: compressed.mimeType,
        }),
      });

      const payload = (await res.json()) as {
        empty?: boolean;
        error?: string;
        result?: {
          arabicText: string;
          transliteration: string;
          translation: string;
          context: string;
        };
      };

      if (res.status === 401 || res.status === 403) {
        if (typeof window !== "undefined") {
          localStorage.removeItem(STORAGE_KEY);
          window.location.reload();
        }
        return;
      }

      if (!res.ok) {
        throw new Error(payload.error || "Gagal menerjemahkan foto.");
      }

      if (payload.empty || !payload.result) {
        setPhotoError(
          payload.error ||
            "Tulisan Arab tidak terbaca jelas pada foto. Coba ambil foto lebih dekat dan fokus.",
        );
        return;
      }

      const newItem: PhotoTarjimItem = {
        id: `photo-${Date.now()}`,
        previewUrl: compressed.previewUrl,
        arabicText: payload.result.arabicText,
        transliteration: payload.result.transliteration,
        translation: payload.result.translation,
        context: payload.result.context,
        timestamp: Date.now(),
      };

      setPhotoItems((prev) => [...prev, newItem]);
    } catch (err) {
      setPhotoError(
        err instanceof Error
          ? err.message
          : "Terjadi kendala saat memproses foto. Periksa koneksi internet.",
      );
    } finally {
      setIsTranslatingPhoto(false);
    }
  };

  const handleSpeakPhotoArabic = (item: PhotoTarjimItem) => {
    if (!item.arabicText) return;
    unlockSpeechSynthesis();
    speakTranslation(item.arabicText, "ar-SA", {
      onStart: () => setSpeakingPhotoId(item.id),
      onEnd: () => setSpeakingPhotoId((curr) => (curr === item.id ? null : curr)),
    });
  };

  const handleClearAll = () => {
    clearHistory();
    setPhotoItems([]);
    setPhotoError(null);
  };

  const hasAnyContent =
    messages.length > 0 || photoItems.length > 0 || isTranslatingPhoto;

  // Filter & Pagination untuk Riwayat Cloud
  const filteredHistory = cloudHistory.filter((item) => {
    if (historyFilter === "all") return true;
    if (historyFilter === "photo") return item.mode === "photo";
    return item.mode !== "photo";
  });

  const totalPages = Math.max(
    1,
    Math.ceil(filteredHistory.length / HISTORY_PER_PAGE),
  );
  const safePage = Math.min(historyPage, totalPages);
  const startIndex = (safePage - 1) * HISTORY_PER_PAGE;
  const paginatedHistory = filteredHistory.slice(
    startIndex,
    startIndex + HISTORY_PER_PAGE,
  );

  return (
    <div className="min-h-[100dvh] w-full bg-gradient-to-b from-[#E6F4EE] via-[#EFF7F3] to-[#E3F1EB] flex justify-center">
      {/* Mobile-only portrait frame */}
      <div className="relative w-full max-w-[480px] h-[100dvh] bg-[#FAFDFB] flex flex-col overflow-hidden sm:border-x sm:border-emerald-200/80 sm:shadow-[0_20px_50px_rgba(4,108,78,0.12)]">
        <HeaderBar
          status={status}
          recordingElapsedMs={recordingElapsedMs}
          hasMessages={hasAnyContent}
          onClearHistory={handleClearAll}
        />

        {/* Bar Tombol Riwayat di Atas (tepat di bawah indikator siap) */}
        <div className="px-4 py-2 bg-white/90 border-b border-emerald-100/80 flex items-center justify-end shrink-0">
          <button
            type="button"
            onClick={handleOpenHistory}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-50 hover:bg-emerald-100 text-[#046C4E] font-bold text-xs border border-emerald-200/80 active:scale-95 transition"
          >
            <History className="w-3.5 h-3.5" />
            <span>Riwayat Terjemahan</span>
          </button>
        </div>

        {/* Scrollable Chat & Photo History Area */}
        <main
          className="flex-1 overflow-y-auto overscroll-contain px-4 py-4"
          style={{
            backgroundImage:
              "radial-gradient(rgba(5, 122, 85, 0.08) 1px, transparent 1px)",
            backgroundSize: "18px 18px",
          }}
        >
          {!hasAnyContent ? (
            <div className="h-full flex flex-col items-center justify-center text-center px-2 py-4">
              {/* Welcome Card */}
              <div className="w-full max-w-[360px] rounded-3xl bg-white/95 backdrop-blur-xs border border-emerald-100 shadow-[0_8px_28px_rgba(4,108,78,0.06)] px-5 py-6">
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
                  Penerjemah Suara &amp; Foto Umroh
                </h2>

                <p className="mt-2 text-[13px] leading-relaxed text-slate-600">
                  Ketuk tombol suara di bawah untuk percakapan langsung, atau
                  ketuk tombol <strong className="text-emerald-800">Foto Tarjim</strong> untuk
                  membaca rambu &amp; tulisan Arab.
                </p>

                <div className="mt-3.5 px-3.5 py-2.5 rounded-2xl bg-emerald-50/75 border border-emerald-100">
                  <p
                    dir="rtl"
                    className="font-arabic text-[15.5px] leading-relaxed text-emerald-900"
                  >
                    اضغط على أحد الزرين أدناه للبدء بالتحدث بحرية، أو استخدم
                    زر تصوير النصوص لترجمة اللوحات الإرشادية.
                  </p>
                </div>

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
                      Mendengar Bahasa Indonesia lalu membacakannya ke Bahasa Arab.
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
                      Mendengar Bahasa Arab Fushah maupun Amiyah sehari-hari lalu
                      menerjemahkan ke Bahasa Indonesia.
                    </p>
                  </div>

                  <div className="flex items-start gap-2.5">
                    <span
                      className="mt-1 w-2 h-2 rounded-full bg-amber-500 shrink-0"
                      aria-hidden="true"
                    />
                    <p className="text-xs leading-relaxed text-slate-600">
                      <span className="font-semibold text-amber-800">
                        Tombol Foto Tarjim (Kamera):
                      </span>{" "}
                      Foto rambu jalan, kaligrafi, atau menu Arab untuk melihat
                      harakat, cara baca, arti, dan konteksnya.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-3.5 pb-14">
              {/* Riwayat Terjemahan Suara */}
              {messages.map((message) => (
                <TranslationBubble
                  key={message.id}
                  message={message}
                  isPlaying={playingMessageId === message.id}
                  onReplay={replayMessage}
                />
              ))}

              {/* Kartu Hasil Foto Tarjim */}
              {photoItems.map((item) => (
                <div
                  key={item.id}
                  className="rounded-3xl bg-white border border-emerald-200/80 shadow-[0_6px_24px_rgba(4,108,78,0.07)] overflow-hidden"
                >
                  {/* Header & Thumbnail Foto */}
                  <div className="flex items-center gap-3 p-3 bg-emerald-50/70 border-b border-emerald-100">
                    <img
                      src={item.previewUrl}
                      alt="Foto teks Arab"
                      className="w-14 h-14 rounded-2xl object-cover border border-emerald-200 shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[10.5px] font-bold">
                        <Camera className="w-3 h-3" /> Foto Tarjim
                      </span>
                      <p className="mt-1 text-xs text-slate-600 truncate">
                        Hasil pembacaan teks &amp; konteks lokasi
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleSpeakPhotoArabic(item)}
                      aria-label="Dengarkan pelafalan Arab"
                      className={`p-2.5 rounded-full border transition shrink-0 ${
                        speakingPhotoId === item.id
                          ? "bg-emerald-600 text-white border-emerald-600 animate-pulse"
                          : "bg-white text-emerald-700 border-emerald-200 hover:bg-emerald-50"
                      }`}
                    >
                      <Volume2 className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Isi 4 Bagian: Arab Berharakat, Transliterasi, Terjemahan, Konteks */}
                  <div className="p-4 space-y-3">
                    {item.arabicText && (
                      <div className="p-3 rounded-2xl bg-emerald-50/60 border border-emerald-100">
                        <p
                          dir="rtl"
                          className="font-arabic text-xl leading-loose text-emerald-950 text-right"
                        >
                          {item.arabicText}
                        </p>
                      </div>
                    )}

                    {item.transliteration && (
                      <div>
                        <span className="text-[10.5px] font-bold uppercase tracking-wider text-emerald-700">
                          Cara Baca
                        </span>
                        <p className="mt-0.5 text-[13px] italic font-medium text-slate-700">
                          “{item.transliteration}”
                        </p>
                      </div>
                    )}

                    <div>
                      <span className="text-[10.5px] font-bold uppercase tracking-wider text-teal-700">
                        Terjemahan Indonesia
                      </span>
                      <p className="mt-0.5 text-[14.5px] font-bold text-slate-900 leading-snug">
                        {item.translation}
                      </p>
                    </div>

                    {item.context && (
                      <div className="pt-2.5 border-t border-slate-100 flex items-start gap-2">
                        <BookOpen className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                        <p className="text-xs text-slate-600 leading-relaxed">
                          <span className="font-semibold text-slate-800">
                            Konteks:{" "}
                          </span>
                          {item.context}
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              ))}

              {/* Indikator Loading saat memproses Foto */}
              {isTranslatingPhoto && (
                <div className="rounded-2xl bg-white border border-emerald-200 p-4 flex items-center gap-3 shadow-xs">
                  <Loader2 className="w-5 h-5 text-emerald-600 animate-spin shrink-0" />
                  <div>
                    <p className="text-xs font-bold text-emerald-950">
                      Membaca tulisan Arab pada foto...
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Menambahkan harakat, cara baca, dan konteks singkat
                    </p>
                  </div>
                </div>
              )}

              <div ref={chatEndRef} className="h-1" />
            </div>
          )}
        </main>

        {/* Tombol Terpisah Khusus Foto Tarjim */}
        <div className="px-4 pb-2 flex justify-end pointer-events-none">
          <button
            type="button"
            disabled={
              isTranslatingPhoto ||
              status === "warming" ||
              status === "offline" ||
              status === "recording" ||
              status === "translating"
            }
            onClick={() => setIsPhotoModalOpen(true)}
            className="pointer-events-auto inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-amber-500 hover:bg-amber-600 disabled:opacity-45 disabled:cursor-not-allowed text-emerald-950 font-bold text-xs shadow-lg shadow-amber-900/15 border border-amber-300 active:scale-95 transition"
          >
            <Camera className="w-4 h-4 text-emerald-950" />
            <span>{status === "warming" ? "Menyiapkan..." : "Foto Tarjim"}</span>
          </button>
        </div>

        {/* Banner Error Suara atau Foto */}
        {(errorBanner || photoError) && (
          <div
            role="alert"
            className="mx-3.5 mb-2 px-3.5 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start justify-between gap-2.5 shadow-xs"
          >
            <div className="flex items-start gap-2 min-w-0">
              <AlertCircle
                className="w-4 h-4 shrink-0 mt-0.5 text-rose-600"
                aria-hidden="true"
              />
              <p className="leading-snug">{errorBanner || photoError}</p>
            </div>
            <button
              type="button"
              onClick={() => {
                dismissError();
                setPhotoError(null);
              }}
              aria-label="Tutup pesan kesalahan"
              className="shrink-0 p-1 -m-1 text-rose-500 hover:text-rose-800"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        {!errorBanner && !photoError && hintBanner && (
          <div
            role="status"
            className="mx-3.5 mb-2 px-3.5 py-2 rounded-xl bg-emerald-950 text-emerald-50 border border-emerald-800 text-xs text-center leading-snug shadow-sm"
          >
            {hintBanner}
          </div>
        )}

        {/* Two Dedicated Tap-Only Buttons */}
        <PushToTalkDock
          status={status}
          activeDirection={activeDirection}
          recordingElapsedMs={recordingElapsedMs}
          waveBars={waveBars}
          onToggleDirection={toggleDirection}
          onCancel={cancelRecording}
        />

        {/* Modal Pilihan Ambil Kamera atau Galeri */}
        <PhotoTranslateModal
          isOpen={isPhotoModalOpen}
          onClose={() => setIsPhotoModalOpen(false)}
          onSelectFile={handleSelectPhotoFile}
        />

        {/* Modal Riwayat Terjemahan User (Pagination 1, 2, 3...) */}
        {isHistoryOpen && (
          <div className="fixed inset-0 z-50 bg-emerald-950/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center">
            <div className="w-full max-w-[480px] h-[85dvh] sm:h-[80dvh] bg-[#FAFDFB] rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden border border-emerald-200/80">
              {/* Header Modal */}
              <div className="px-4 py-3.5 bg-gradient-to-r from-[#046C4E] to-[#0E9F6E] text-white flex items-center justify-between shrink-0">
                <div className="flex items-center gap-2">
                  <History className="w-5 h-5" />
                  <div>
                    <h2 className="text-sm font-bold leading-tight">
                      Riwayat Terjemahan Saya
                    </h2>
                    <p className="text-[11px] text-emerald-100/90">
                      {filteredHistory.length} tersimpan
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsHistoryOpen(false)}
                  aria-label="Tutup riwayat"
                  className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 transition"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Filter Tab */}
              <div className="px-4 pt-3 pb-2 flex gap-2 border-b border-emerald-100 bg-white shrink-0">
                {(
                  [
                    { id: "all", label: "Semua" },
                    { id: "voice", label: "Suara" },
                    { id: "photo", label: "Foto" },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setHistoryFilter(tab.id);
                      setHistoryPage(1);
                    }}
                    className={`px-3 py-1 rounded-full text-xs font-semibold border transition ${
                      historyFilter === tab.id
                        ? "bg-[#046C4E] text-white border-[#046C4E]"
                        : "bg-emerald-50/50 text-emerald-900 border-emerald-200"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {/* Daftar Riwayat */}
              <div className="flex-1 overflow-y-auto px-4 py-3 space-y-2.5">
                {historyLoading ? (
                  <div className="py-12 flex flex-col items-center justify-center gap-2 text-emerald-700">
                    <Loader2 className="w-6 h-6 animate-spin" />
                    <p className="text-xs font-medium">Memuat riwayat...</p>
                  </div>
                ) : historyError ? (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs text-center">
                    {historyError}
                  </div>
                ) : paginatedHistory.length === 0 ? (
                  <div className="py-12 text-center text-xs text-slate-500">
                    Belum ada riwayat terjemahan pada kategori ini.
                  </div>
                ) : (
                  paginatedHistory.map((item) => {
                    const isArOutput = item.direction === "id-to-ar";
                    return (
                      <div
                        key={item.id}
                        className="rounded-2xl bg-white border border-emerald-100 p-3 shadow-2xs space-y-2"
                      >
                        <div className="flex items-center justify-between text-[10.5px] text-slate-500">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-bold ${
                              item.mode === "photo"
                                ? "bg-amber-100 text-amber-900"
                                : "bg-emerald-100 text-emerald-800"
                            }`}
                          >
                            {item.mode === "photo" ? (
                              <>
                                <Camera className="w-3 h-3" /> Foto
                              </>
                            ) : (
                              <>
                                <Mic className="w-3 h-3" /> Suara
                              </>
                            )}
                          </span>
                          <span>
                            {new Date(item.created_at).toLocaleString("id-ID", {
                              day: "2-digit",
                              month: "short",
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                        </div>

                        <p
                          dir={!isArOutput ? "rtl" : "ltr"}
                          className={`text-xs text-slate-600 leading-relaxed ${
                            !isArOutput ? "font-arabic text-base text-right" : ""
                          }`}
                        >
                          {item.source_text}
                        </p>

                        <p
                          dir={isArOutput ? "rtl" : "ltr"}
                          className={`text-sm font-bold text-[#046C4E] leading-snug ${
                            isArOutput ? "font-arabic text-lg text-right" : ""
                          }`}
                        >
                          {item.translated_text}
                        </p>

                        <div className="pt-1.5 border-t border-slate-100 flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => handleSpeakHistoryItem(item)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition ${
                              speakingPhotoId === item.id
                                ? "bg-emerald-600 text-white border-emerald-600"
                                : "bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100"
                            }`}
                          >
                            <Volume2 className="w-3.5 h-3.5" />
                            <span>Putar</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void handleCopyText(
                                item.id,
                                `${item.source_text}\n${item.translated_text}`,
                              )
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-50 text-slate-700 border border-slate-200 hover:bg-slate-100 transition"
                          >
                            {copiedId === item.id ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-emerald-600" />
                                <span className="text-emerald-700">Disalin</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5" />
                                <span>Salin</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Footer Pagination (1, 2, 3...) */}
              {!historyLoading && totalPages > 1 && (
                <div className="px-4 py-3 bg-white border-t border-emerald-100 flex items-center justify-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setHistoryPage((p) => Math.max(1, p - 1))}
                    aria-label="Halaman sebelumnya"
                    className="w-8 h-8 rounded-lg border border-emerald-200 flex items-center justify-center text-emerald-900 disabled:opacity-40 hover:bg-emerald-50"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>

                  {Array.from({ length: totalPages }, (_, idx) => idx + 1).map(
                    (pageNum) => (
                      <button
                        key={pageNum}
                        type="button"
                        onClick={() => setHistoryPage(pageNum)}
                        className={`w-8 h-8 rounded-lg text-xs font-bold border transition ${
                          safePage === pageNum
                            ? "bg-[#046C4E] text-white border-[#046C4E]"
                            : "bg-white text-emerald-900 border-emerald-200 hover:bg-emerald-50"
                        }`}
                      >
                        {pageNum}
                      </button>
                    ),
                  )}

                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() =>
                      setHistoryPage((p) => Math.min(totalPages, p + 1))
                    }
                    aria-label="Halaman berikutnya"
                    className="w-8 h-8 rounded-lg border border-emerald-200 flex items-center justify-center text-emerald-900 disabled:opacity-40 hover:bg-emerald-50"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
