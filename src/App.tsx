          {!hasAnyContent ? (
            /* Welcome Card - Proporsional & Pas 1 Layar */
            <div className="w-full max-w-[380px] rounded-3xl bg-white/95 backdrop-blur-xs border border-emerald-100 shadow-[0_8px_28px_rgba(4,108,78,0.06)] px-5 py-6 text-center">
              <img
                src="/logo-aiiat.png"
                alt="Logo Penerjemah Indonesia Arab"
                className="mx-auto w-16 h-16 rounded-full object-cover shadow-md border-2 border-emerald-100 mb-3"
              />

              <span className="inline-block px-3 py-0.5 rounded-full bg-emerald-50 border border-emerald-200/70 text-[11px] font-semibold text-emerald-800 tracking-wide mb-2">
                Sahabat Komunikasi Jamaah
              </span>

              <h2 className="text-[19px] font-bold tracking-tight text-emerald-950 text-balance">
                Penerjemah Indonesia ⇔ Arab
              </h2>

              <p className="mt-1.5 text-[13px] leading-relaxed text-slate-600">
                Ketuk tombol suara di bawah untuk bicara langsung, atau ketuk{" "}
                <strong className="text-emerald-800">Foto Tarjim</strong> untuk
                membaca rambu &amp; tulisan Arab.
              </p>

              <div className="mt-3 px-3.5 py-2 rounded-2xl bg-emerald-50/75 border border-emerald-100">
                <p
                  dir="rtl"
                  className="font-arabic text-[15px] leading-relaxed text-emerald-900"
                >
                  اضغط على أحد الزرين أدناه للبدء بالتحدث بحرية.
                </p>
              </div>

              <div className="mt-4 pt-3.5 border-t border-emerald-100/90 space-y-2.5 text-left">
                <div className="flex items-start gap-2.5">
                  <span
                    className="mt-1.5 w-2 h-2 rounded-full bg-emerald-600 shrink-0"
                    aria-hidden="true"
                  />
                  <p className="text-[12.5px] leading-snug text-slate-600">
                    <span className="font-semibold text-emerald-800">
                      Hijau (ID → AR):
                    </span>{" "}
                    Mendengar Bahasa Indonesia lalu membacakannya ke Bahasa Arab.
                  </p>
                </div>

                <div className="flex items-start gap-2.5">
                  <span
                    className="mt-1.5 w-2 h-2 rounded-full bg-teal-600 shrink-0"
                    aria-hidden="true"
                  />
                  <p className="text-[12.5px] leading-snug text-slate-600">
                    <span className="font-semibold text-teal-800">
                      Teal (AR → ID):
                    </span>{" "}
                    Mendengar Bahasa Arab Fushah / Amiyah lalu menerjemahkan ke
                    Bahasa Indonesia.
                  </p>
                </div>

                <div className="flex items-start gap-2.5">
                  <span
                    className="mt-1.5 w-2 h-2 rounded-full bg-amber-500 shrink-0"
                    aria-hidden="true"
                  />
                  <p className="text-[12.5px] leading-snug text-slate-600">
                    <span className="font-semibold text-amber-800">
                      Foto Tarjim:
                    </span>{" "}
                    Foto rambu atau menu Arab untuk melihat harakat, cara baca,
                    dan artinya.
                  </p>
                </div>
              </div>
            </div>
          ) : (
