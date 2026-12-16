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
