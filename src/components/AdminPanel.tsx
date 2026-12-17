import { useState, useEffect, type FormEvent } from "react";
import {
  Activity,
  ArrowLeft,
  BarChart3,
  Camera,
  CheckCircle2,
  KeyRound,
  Loader2,
  Mic,
  Phone,
  Plus,
  Search,
  ShieldAlert,
  Trash2,
  UserPlus,
  Users,
} from "lucide-react";

interface BuyerRow {
  phone: string;
  customer_name?: string | null;
  created_at?: string;
}

type TrafficPeriod = "day" | "week" | "month" | "year" | "all";

interface TrafficUser {
  phone: string;
  total: number;
  lastActive: string;
}

interface TrafficLog {
  id: string;
  phone_number: string;
  mode: "voice" | "photo" | "text" | string;
  direction: string;
  source_text: string;
  translated_text: string;
  created_at: string;
}

interface ChartPoint {
  label: string;
  count: number;
}

interface TrafficData {
  totalAll: number;
  modeCount: {
    voice: number;
    photo: number;
    text: number;
  };
  chartData: ChartPoint[];
  topUsers: TrafficUser[];
  recentLogs: TrafficLog[];
}

const PERIOD_OPTIONS: { id: TrafficPeriod; label: string }[] = [
  { id: "day", label: "Hari Ini" },
  { id: "week", label: "7 Hari" },
  { id: "month", label: "Bulan Ini" },
  { id: "year", label: "Tahun Ini" },
  { id: "all", label: "Semua" },
];

export function AdminPanel() {
  const [pin, setPin] = useState("");
  const [authenticated, setAuthenticated] = useState(false);
  const [activeTab, setActiveTab] = useState<"users" | "traffic">("users");

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [phones, setPhones] = useState<BuyerRow[]>([]);
  const [newPhone, setNewPhone] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [searchQuery, setSearchQuery] = useState("");

  // State khusus Tab Traffic
  const [period, setPeriod] = useState<TrafficPeriod>("day");
  const [traffic, setTraffic] = useState<TrafficData | null>(null);
  const [trafficLoading, setTrafficLoading] = useState(false);
  const [trafficError, setTrafficError] = useState<string | null>(null);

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

  const fetchTraffic = async (adminPin: string, selectedPeriod: TrafficPeriod) => {
    setTrafficLoading(true);
    setTrafficError(null);
    try {
      const res = await fetch(
        `/api/admin-phones?action=traffic&period=${encodeURIComponent(selectedPeriod)}`,
        {
          method: "GET",
          headers: { "x-admin-pin": adminPin },
        },
      );
      const data = (await res.json()) as {
        ok?: boolean;
        totalAll?: number;
        modeCount?: { voice: number; photo: number; text: number };
        chartData?: ChartPoint[];
        topUsers?: TrafficUser[];
        recentLogs?: TrafficLog[];
        error?: string;
      };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Gagal memuat data traffic.");
      }
      setTraffic({
        totalAll: data.totalAll ?? 0,
        modeCount: data.modeCount ?? { voice: 0, photo: 0, text: 0 },
        chartData: data.chartData ?? [],
        topUsers: data.topUsers ?? [],
        recentLogs: data.recentLogs ?? [],
      });
    } catch (err) {
      setTrafficError(
        err instanceof Error ? err.message : "Gagal memuat data traffic.",
      );
    } finally {
      setTrafficLoading(false);
    }
  };

  useEffect(() => {
    if (authenticated && activeTab === "traffic") {
      void fetchTraffic(pin.trim(), period);
    }
  }, [authenticated, activeTab, period, pin]);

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

  const activePeriodLabel =
    PERIOD_OPTIONS.find((p) => p.id === period)?.label ?? "Hari Ini";

  const maxChartCount =
    traffic && traffic.chartData.length > 0
      ? Math.max(...traffic.chartData.map((d) => d.count), 1)
      : 1;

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
                Admin — Panel Kontrol
              </h1>
              <p className="text-[11px] text-emerald-100/90">
                AI Indoarab Translator Whitelist &amp; Traffic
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
                Masukkan PIN Admin untuk mendaftarkan nomor HP pembeli atau
                memantau traffic penggunaan.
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
              {/* Navigasi Tab Utama */}
              <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-emerald-100/70 border border-emerald-200/70">
                <button
                  type="button"
                  onClick={() => setActiveTab("users")}
                  className={`h-10 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                    activeTab === "users"
                      ? "bg-white text-[#046C4E] shadow-xs"
                      : "text-emerald-800/80 hover:text-emerald-950"
                  }`}
                >
                  <Users className="w-4 h-4" />
                  <span>Daftar Nomor</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("traffic")}
                  className={`h-10 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                    activeTab === "traffic"
                      ? "bg-white text-[#046C4E] shadow-xs"
                      : "text-emerald-800/80 hover:text-emerald-950"
                  }`}
                >
                  <Activity className="w-4 h-4" />
                  <span>Traffic &amp; Riwayat</span>
                </button>
              </div>

              {activeTab === "users" ? (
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
              ) : (
                <div className="space-y-4">
                  {/* Filter Waktu */}
                  <div className="flex flex-wrap gap-1.5">
                    {PERIOD_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setPeriod(opt.id)}
                        className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                          period === opt.id
                            ? "bg-[#046C4E] border-[#046C4E] text-white"
                            : "bg-white border-emerald-200 text-emerald-900 hover:bg-emerald-50"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  {trafficError && (
                    <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2">
                      <ShieldAlert className="w-4 h-4 shrink-0 text-rose-600" />
                      <span>{trafficError}</span>
                    </div>
                  )}

                  {trafficLoading ? (
                    <div className="rounded-2xl bg-white border border-emerald-100 p-8 flex flex-col items-center justify-center gap-2 text-emerald-700">
                      <Loader2 className="w-6 h-6 animate-spin" />
                      <p className="text-xs font-medium">Memuat data traffic...</p>
                    </div>
                  ) : traffic ? (
                    <>
                      {/* Kartu Ringkasan */}
                      <div className="grid grid-cols-2 gap-3">
                        <div className="rounded-2xl bg-white border border-emerald-100 p-3.5 shadow-xs">
                          <p className="text-[11px] font-medium text-slate-500">
                            Total Terjemahan
                          </p>
                          <p className="text-2xl font-bold text-emerald-950 mt-0.5">
                            {traffic.totalAll}
                          </p>
                        </div>
                        <div className="rounded-2xl bg-white border border-emerald-100 p-3.5 shadow-xs">
                          <p className="text-[11px] font-medium text-slate-500">
                            User Aktif
                          </p>
                          <p className="text-2xl font-bold text-emerald-950 mt-0.5">
                            {traffic.topUsers.length}
                          </p>
                        </div>
                        <div className="rounded-2xl bg-white border border-emerald-100 p-3.5 shadow-xs flex items-center gap-2.5">
                          <div className="w-9 h-9 rounded-xl bg-emerald-50 text-[#046C4E] flex items-center justify-center shrink-0">
                            <Mic className="w-4 h-4" />
                          </div>
                          <div>
                            <p className="text-[11px] text-slate-500">Mode Suara</p>
                            <p className="text-lg font-bold text-emerald-950 leading-tight">
                              {traffic.modeCount.voice}
                            </p>
                          </div>
                        </div>
                        <div className="rounded-2xl bg-white border border-emerald-100 p-3.5 shadow-xs flex items-center gap-2.5">
                          <div className="w-9 h-9 rounded-xl bg-emerald-50 text-[#046C4E] flex items-center justify-center shrink-0">
                            <Camera className="w-4 h-4" />
                          </div>
                          <div>
                            <p className="text-[11px] text-slate-500">Mode Foto</p>
                            <p className="text-lg font-bold text-emerald-950 leading-tight">
                              {traffic.modeCount.photo}
                            </p>
                          </div>
                        </div>
                      </div>

                      {/* Diagram Batang Traffic */}
                      <div className="rounded-2xl bg-white border border-emerald-100 shadow-xs p-4 space-y-3">
                        <div className="flex items-center justify-between">
                          <h2 className="text-sm font-bold text-emerald-950 flex items-center gap-1.5">
                            <BarChart3 className="w-4 h-4 text-[#046C4E]" />
                            <span>Grafik Penggunaan ({activePeriodLabel})</span>
                          </h2>
                        </div>

                        {traffic.chartData.length === 0 ? (
                          <p className="text-xs text-slate-500 py-6 text-center">
                            Belum ada data grafik untuk periode ini.
                          </p>
                        ) : (
                          <div className="flex items-end gap-2 h-40 pt-6 pb-1 overflow-x-auto">
                            {traffic.chartData.map((point) => {
                              const heightPercent = Math.max(
                                Math.round((point.count / maxChartCount) * 100),
                                8,
                              );
                              return (
                                <div
                                  key={point.label}
                                  className="flex flex-col items-center justify-end h-full min-w-[36px] flex-1"
                                >
                                  <span className="text-[10px] font-bold text-emerald-900 mb-1">
                                    {point.count}
                                  </span>
                                  <div
                                    className="w-full max-w-[28px] rounded-t-lg bg-gradient-to-t from-[#046C4E] to-[#0E9F6E] transition-all duration-300"
                                    style={{ height: `${heightPercent}%` }}
                                    title={`${point.label}: ${point.count}x`}
                                  />
                                  <span className="text-[10px] text-slate-500 mt-1.5 whitespace-nowrap">
                                    {point.label}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      {/* Rekap User Paling Aktif */}
                      <div className="rounded-2xl bg-white border border-emerald-100 shadow-xs p-4 space-y-2.5">
                        <h2 className="text-sm font-bold text-emerald-950">
                          Aktivitas per Nomor ({activePeriodLabel})
                        </h2>
                        {traffic.topUsers.length === 0 ? (
                          <p className="text-xs text-slate-500 py-3 text-center">
                            Belum ada aktivitas pada periode ini.
                          </p>
                        ) : (
                          <ul className="divide-y divide-emerald-100/80 max-h-48 overflow-y-auto">
                            {traffic.topUsers.map((u) => (
                              <li
                                key={u.phone}
                                className="py-2 flex items-center justify-between text-xs"
                              >
                                <span className="font-bold text-slate-800">
                                  +{u.phone}
                                </span>
                                <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-[#046C4E] font-semibold">
                                  {u.total}x pakai
                                </span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>

                      {/* Log Riwayat Terbaru */}
                      <div className="rounded-2xl bg-white border border-emerald-100 shadow-xs p-4 space-y-2.5">
                        <h2 className="text-sm font-bold text-emerald-950">
                          Riwayat Terjemahan Terbaru
                        </h2>
                        {traffic.recentLogs.length === 0 ? (
                          <p className="text-xs text-slate-500 py-3 text-center">
                            Belum ada riwayat pada periode ini.
                          </p>
                        ) : (
                          <div className="divide-y divide-emerald-100/80 max-h-72 overflow-y-auto">
                            {traffic.recentLogs.map((log) => (
                              <div key={log.id} className="py-2.5 space-y-1 text-xs">
                                <div className="flex items-center justify-between text-[11px] text-slate-500">
                                  <span className="font-bold text-slate-800">
                                    +{log.phone_number}
                                  </span>
                                  <span>
                                    {log.mode === "photo" ? "FOTO" : "SUARA"} •{" "}
                                    {new Date(log.created_at).toLocaleString("id-ID", {
                                      day: "2-digit",
                                      month: "short",
                                      hour: "2-digit",
                                      minute: "2-digit",
                                    })}
                                  </span>
                                </div>
                                <p className="text-slate-700 line-clamp-2">
                                  {log.source_text}
                                </p>
                                <p className="text-[#046C4E] font-medium line-clamp-2">
                                  {log.translated_text}
                                </p>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </>
                  ) : null}
                </div>
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
