import { useState, type FormEvent } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  KeyRound,
  Loader2,
  Phone,
  Plus,
  Search,
  ShieldAlert,
  Trash2,
  UserPlus,
} from "lucide-react";

interface BuyerRow {
  phone: string;
  customer_name?: string | null;
  created_at?: string;
}

export function AdminPanel() {
  const [pin, setPin] = useState("");
  const [authenticated, setAuthenticated] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [phones, setPhones] = useState<BuyerRow[]>([]);
  const [newPhone, setNewPhone] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [searchQuery, setSearchQuery] = useState("");

  const fetchList = async (adminPin: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/admin-phones", {
        method: "GET",
        headers: { "x-admin-pin": adminPin },
      });
      const data = (await res.json()) as {
        ok?: boolean;
        phones?: BuyerRow[];
        error?: string;
      };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "PIN Admin tidak valid.");
      }
      setPhones(data.phones ?? []);
      setAuthenticated(true);
    } catch (err) {
      setAuthenticated(false);
      setError(
        err instanceof Error ? err.message : "Gagal memuat daftar nomor.",
      );
    } finally {
      setLoading(false);
    }
  };

  const handlePinSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!pin.trim() || loading) return;
    void fetchList(pin.trim());
  };

  const handleAddPhone = async (e: FormEvent) => {
    e.preventDefault();
    if (!newPhone.trim() || saving) return;

    setSaving(true);
    setError(null);
    setSuccessMsg(null);

    try {
      const res = await fetch("/api/admin-phones", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-admin-pin": pin.trim(),
        },
        body: JSON.stringify({
          phone: newPhone.trim(),
          customerName: customerName.trim(),
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        phone?: string;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Gagal menyimpan nomor HP.");
      }
      setSuccessMsg(`Nomor ${data.phone ?? newPhone} berhasil diaktifkan.`);
      setNewPhone("");
      setCustomerName("");
      await fetchList(pin.trim());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menyimpan nomor.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (phoneToDelete: string) => {
    if (!window.confirm(`Hapus akses untuk nomor ${phoneToDelete}?`)) return;
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await fetch("/api/admin-phones", {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json",
          "x-admin-pin": pin.trim(),
        },
        body: JSON.stringify({ phone: phoneToDelete }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Gagal menghapus nomor.");
      }
      setSuccessMsg(`Akses nomor ${phoneToDelete} telah dicabut.`);
      await fetchList(pin.trim());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menghapus nomor.");
    }
  };

  const filteredPhones = phones.filter((item) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      item.phone.toLowerCase().includes(q) ||
      (item.customer_name ?? "").toLowerCase().includes(q)
    );
  });

  return (
    <div className="min-h-[100dvh] w-full bg-gradient-to-b from-[#E6F4EE] via-[#EFF7F3] to-[#E3F1EB] flex justify-center">
      <div className="w-full max-w-[480px] min-h-[100dvh] bg-[#FAFDFB] flex flex-col sm:border-x sm:border-emerald-200/80 sm:shadow-[0_20px_50px_rgba(4,108,78,0.12)]">
        {/* Top Admin Header */}
        <header className="h-16 px-4 bg-gradient-to-r from-[#046C4E] via-[#057A55] to-[#0E9F6E] text-white shadow-md flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center">
              <UserPlus className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-[15.5px] font-bold tracking-tight leading-tight">
                Admin — Input HP Pembeli
              </h1>
              <p className="text-[11px] text-emerald-100/90">
                AI Indoarab Translator Whitelist
              </p>
            </div>
          </div>

          <a
            href="/"
            className="px-2.5 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-semibold flex items-center gap-1 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>App</span>
          </a>
        </header>

        <main className="flex-1 p-4 space-y-4 overflow-y-auto">
          {!authenticated ? (
            <div className="mt-8 rounded-3xl bg-white border border-emerald-100 shadow-sm p-6">
              <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-200 text-[#046C4E] flex items-center justify-center mb-4">
                <KeyRound className="w-6 h-6" />
              </div>
              <h2 className="text-lg font-bold text-emerald-950">
                Masuk Panel Admin
              </h2>
              <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                Masukkan PIN Admin untuk mendaftarkan atau mengelola nomor HP
                pembeli.
              </p>

              <form onSubmit={handlePinSubmit} className="mt-4 space-y-3.5">
                <input
                  type="password"
                  inputMode="numeric"
                  placeholder="Masukkan ADMIN_PIN..."
                  value={pin}
                  onChange={(e) => setPin(e.target.value)}
                  className="w-full h-12 px-4 rounded-xl bg-emerald-50/40 border border-emerald-200 text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:bg-white"
                  required
                />

                {error && (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2">
                    <ShieldAlert className="w-4 h-4 shrink-0 text-rose-600" />
                    <span>{error}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading || !pin.trim()}
                  className="w-full h-11 rounded-xl bg-gradient-to-r from-[#046C4E] to-[#0E9F6E] disabled:opacity-50 text-white font-bold text-sm flex items-center justify-center gap-2"
                >
                  {loading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Memeriksa PIN...</span>
                    </>
                  ) : (
                    <span>Buka Panel Admin</span>
                  )}
                </button>
              </form>
            </div>
          ) : (
            <>
              {/* Add Buyer Form */}
              <div className="rounded-2xl bg-white border border-emerald-100 shadow-xs p-4">
                <h2 className="text-sm font-bold text-emerald-950 mb-3">
                  Daftarkan Nomor Pembeli Baru
                </h2>

                <form onSubmit={handleAddPhone} className="space-y-3">
                  <div>
                    <label className="block text-[11.5px] font-semibold text-emerald-900 mb-1">
                      Nomor HP / WhatsApp (Awalan 08 atau 628)
                    </label>
                    <div className="relative">
                      <Phone className="w-4 h-4 text-emerald-600 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="tel"
                        inputMode="tel"
                        placeholder="081234567890 atau 6281234567890"
                        value={newPhone}
                        onChange={(e) => setNewPhone(e.target.value)}
                        className="w-full h-11 pl-9 pr-3 rounded-xl bg-emerald-50/40 border border-emerald-200 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:bg-white"
                        required
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11.5px] font-semibold text-emerald-900 mb-1">
                      Nama Pembeli / Catatan (Opsional)
                    </label>
                    <input
                      type="text"
                      placeholder="Contoh: Ibu Siti - Lynk.id"
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl bg-emerald-50/40 border border-emerald-200 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:bg-white"
                    />
                  </div>

                  {error && (
                    <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs">
                      {error}
                    </div>
                  )}

                  {successMsg && (
                    <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>{successMsg}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={saving || !newPhone.trim()}
                    className="w-full h-11 rounded-xl bg-gradient-to-r from-[#046C4E] to-[#0E9F6E] hover:from-[#03543F] hover:to-[#057A55] disabled:opacity-50 text-white font-bold text-sm flex items-center justify-center gap-1.5"
                  >
                    {saving ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Menyimpan...</span>
                      </>
                    ) : (
                      <>
                        <Plus className="w-4 h-4" />
                        <span>Simpan &amp; Aktifkan Nomor</span>
                      </>
                    )}
                  </button>
                </form>
              </div>

              {/* Whitelist Table */}
              <div className="rounded-2xl bg-white border border-emerald-100 shadow-xs p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-emerald-950">
                    Daftar Nomor Aktif ({phones.length})
                  </h2>
                </div>

                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Cari nomor HP atau nama..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full h-9 pl-9 pr-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>

                {filteredPhones.length === 0 ? (
                  <p className="text-center text-xs text-slate-500 py-6">
                    Belum ada nomor terdaftar.
                  </p>
                ) : (
                  <ul className="divide-y divide-emerald-100/80">
                    {filteredPhones.map((item) => (
                      <li
                        key={item.phone}
                        className="py-2.5 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-slate-900 truncate">
                            +{item.phone}
                          </p>
                          {item.customer_name && (
                            <p className="text-[11.5px] text-slate-500 truncate">
                              {item.customer_name}
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleDelete(item.phone)}
                          aria-label={`Hapus ${item.phone}`}
                          className="p-2 rounded-lg text-rose-600 hover:bg-rose-50 transition-colors shrink-0"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </>
          )}
        </main>
      </div>
    </div>
  );
}
