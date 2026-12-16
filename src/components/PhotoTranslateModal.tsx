import { useRef } from "react";
import { Camera, Image as ImageIcon, X } from "lucide-react";

interface PhotoTranslateModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectFile: (file: File) => void;
}

export function PhotoTranslateModal({
  isOpen,
  onClose,
  onSelectFile,
}: PhotoTranslateModalProps) {
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);

  if (!isOpen) return null;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) {
      onClose();
      onSelectFile(file);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-emerald-950/45 backdrop-blur-[2px] p-3"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[460px] rounded-3xl bg-white border border-emerald-100 shadow-2xl p-5 animate-in fade-in slide-in-from-bottom-4 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-3">
          <div>
            <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700">
              Foto Tarjim
            </span>
            <h3 className="text-base font-bold text-emerald-950">
              Terjemahkan Teks Arab dari Foto
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pilihan foto"
            className="p-2 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="text-xs text-slate-600 leading-relaxed mb-4">
          Arahkan kamera ke papan petunjuk jalan, rambu masjid, menu, atau kaligrafi untuk melihat harakat, cara baca, arti, dan konteksnya.
        </p>

        {/* Input tersembunyi untuk Kamera langsung (capture="environment" membuka kamera belakang HP) */}
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={handleFileChange}
          className="hidden"
        />

        {/* Input tersembunyi untuk Galeri Smartphone */}
        <input
          ref={galleryInputRef}
          type="file"
          accept="image/*"
          onChange={handleFileChange}
          className="hidden"
        />

        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => cameraInputRef.current?.click()}
            className="flex flex-col items-center justify-center gap-2 p-4 rounded-2xl bg-gradient-to-br from-[#046C4E] to-[#0E9F6E] text-white shadow-md shadow-emerald-700/20 active:scale-[0.98] transition"
          >
            <div className="w-11 h-11 rounded-full bg-white/15 flex items-center justify-center">
              <Camera className="w-6 h-6" />
            </div>
            <span className="text-xs font-bold">Ambil Foto</span>
            <span className="text-[10.5px] text-emerald-100">Kamera Langsung</span>
          </button>

          <button
            type="button"
            onClick={() => galleryInputRef.current?.click()}
            className="flex flex-col items-center justify-center gap-2 p-4 rounded-2xl bg-emerald-50 hover:bg-emerald-100/80 border border-emerald-200 text-emerald-950 active:scale-[0.98] transition"
          >
            <div className="w-11 h-11 rounded-full bg-emerald-600/10 text-emerald-700 flex items-center justify-center">
              <ImageIcon className="w-6 h-6" />
            </div>
            <span className="text-xs font-bold">Pilih Galeri</span>
            <span className="text-[10.5px] text-slate-500">Foto Tersimpan</span>
          </button>
        </div>
      </div>
    </div>
  );
}
