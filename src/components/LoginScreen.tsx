import { useState, type FormEvent } from "react";
import {
  ArrowRight,
  Languages,
  Loader2,
  MessageCircle,
  Phone,
  ShieldCheck,
} from "lucide-react";

interface LoginScreenProps {
  onSuccess: (normalizedPhone: string) => void;
}

const ADMIN_WA_NUMBER = "628818369562";

function buildWaLink(typedPhone: string): string {
  const cleanPhone = typedPhone.trim();
  const message = cleanPhone
    ? `Assalamu'alaikum Admin, saya sudah membeli AI Indoarab Translator dan ingin aktivasi nomor HP saya: ${cleanPhone}`
    : "Assalamu'alaikum Admin, saya sudah membeli AI Indoarab Translator dan ingin aktivasi nomor HP saya.";
  return `https://wa.me/${ADMIN_WA_NUMBER}?text=${encodeURIComponent(message)}`;
}

export function LoginScreen({ onSuccess }: LoginScreenProps) {
  const [phone, setPhone] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!phone.trim() || loading) return;

    setLoading(true);
    setError(null);

    try {
      const res = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        phone?: string;
        error?: string;
      };

      if (!res.ok || !data.ok || !data.phone) {
        throw new Error(data.error || "Nomor HP belum terdaftar.");
      }

      onSuccess(data.phone);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Gagal memverifikasi nomor HP.",
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[100dvh] w-full bg-gradient-to-b from-[#E6F4EE] via-[#EFF7F3] to-[#E3F1EB] flex justify-center">
      <div
        className="w-full max-w-[480px] min-h-[100dvh] bg-[#FAFDFB] flex flex-col justify-between sm:border-x sm:border-emerald-200/80 sm:shadow-[0_20px_50px_rgba(4,108,78,0.12)]"
        style={{
          backgroundImage:
            "radial-gradient(rgba(5, 122, 85, 0.08) 1px, transparent 1px)",
          backgroundSize: "18px 18px",
        }}
      >
        {/* Top Green Header */}
        <header className="h-16 px-4 bg-gradient-to-r from-[#046C4E] via-[#057A55] to-[#0E9F6E] text-white shadow-md shadow-emerald-950/15 flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
            <Languages className="w-5 h-5 text-white" />
          </div>
          <div>
            <h1 className="text-[16px] font-bold tracking-tight leading-tight">
              AI Indoarab Translator
            </h1>
            <p className="text-[11px] text-emerald-100/90">
              Indonesia ↔ العربية • Umroh &amp; Haji
            </p>
          </div>
        </header>

        {/* Center Login Card */}
        <main className="flex-1 flex items-center justify-center px-4 py-6">
          <div className="w-full max-w-[375px] rounded-3xl bg-white/95 backdrop-blur-xs border border-emerald-100 shadow-[0_10px_30px_rgba(4,108,78,0.08)] p-6">
            <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-200/80 text-[#046C4E] flex items-center justify-center mb-4">
              <ShieldCheck className="w-6 h-6" />
            </div>

            <h2 className="text-[20px] font-bold text-emerald-950 tracking-tight">
              Verifikasi Akses Pembeli
            </h2>
            <p className="mt-1.5 text-[13px] leading-relaxed text-slate-600">
              Masukkan nomor WhatsApp / HP yang Anda daftarkan saat melakukan
              pembelian (boleh diawali{" "}
              <span className="font-semibold text-slate-800">08</span> atau{" "}
              <span className="font-semibold text-slate-800">628</span>).
            </p>

            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              <div>
                <label
                  htmlFor="buyer-phone"
                  className="block text-xs font-semibold text-emerald-900 mb-1.5"
                >
                  Nomor HP Terdaftar
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-emerald-600 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="buyer-phone"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    placeholder="Contoh: 081234567890 atau 6281234567890"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full h-12 pl-10 pr-4 rounded-xl bg-emerald-50/40 border border-emerald-200 text-[15px] font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:bg-white transition-all"
                    required
                  />
                </div>
              </div>

              {error && (
                <div
                  role="alert"
                  className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs leading-relaxed space-y-2.5"
                >
                  <p>{error}</p>
                  <a
                    href={buildWaLink(phone)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full py-2 px-3 rounded-lg bg-[#25D366] hover:bg-[#1EBE5D] text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-xs transition-colors"
                  >
                    <MessageCircle className="w-4 h-4 shrink-0" />
                    <span>Konfirmasi Aktivasi via WhatsApp</span>
                  </a>
                </div>
              )}

              <button
                type="submit"
                disabled={loading || !phone.trim()}
                className="w-full h-12 rounded-xl bg-gradient-to-r from-[#046C4E] to-[#0E9F6E] hover:from-[#03543F] hover:to-[#057A55] disabled:opacity-50 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-[0_4px_14px_rgba(4,108,78,0.25)] active:scale-[0.99] transition-all"
              >
                {loading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Memeriksa Nomor...</span>
                  </>
                ) : (
                  <>
                    <span>Masuk ke Translator</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>

            {/* Always-Visible Direct WhatsApp Help Box */}
            <div className="mt-5 pt-4 border-t border-emerald-100 text-center space-y-2">
              <p className="text-[11.5px] text-slate-500 leading-relaxed">
                Baru saja membeli dan nomor belum diaktifkan? Klik tombol di
                bawah untuk menghubungi admin:
              </p>
              <a
                href={buildWaLink(phone)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 w-full py-2.5 px-3.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200/80 text-emerald-900 font-semibold text-xs transition-colors"
              >
                <MessageCircle className="w-4 h-4 text-[#16A34A] shrink-0" />
                <span>Chat WhatsApp Admin (+{ADMIN_WA_NUMBER})</span>
              </a>
            </div>
          </div>
        </main>

        <footer className="py-4 px-4 text-center text-[11px] text-slate-500">
          Login hanya perlu dilakukan satu kali di perangkat ini.
        </footer>
      </div>
    </div>
  );
}
