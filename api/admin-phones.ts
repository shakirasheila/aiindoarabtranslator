function normalizePhone(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("0")) return "62" + digits.slice(1);
  if (digits.startsWith("8")) return "62" + digits;
  return digits;
}

function getStartDateISO(period: string): string | null {
  const now = new Date();
  if (period === "day") {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    return start.toISOString();
  }
  if (period === "week") {
    const start = new Date(now);
    start.setDate(now.getDate() - 6);
    start.setHours(0, 0, 0, 0);
    return start.toISOString();
  }
  if (period === "month") {
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    return start.toISOString();
  }
  if (period === "year") {
    const start = new Date(now.getFullYear(), 0, 1);
    return start.toISOString();
  }
  // period === "all" -> tidak ada batas tanggal awal
  return null;
}

function formatChartLabel(isoDate: string, period: string): string {
  const d = new Date(isoDate);
  if (period === "day") {
    return d.toLocaleTimeString("id-ID", {
      timeZone: "Asia/Jakarta",
      hour: "2-digit",
      hour12: false,
    }) + ":00";
  }
  if (period === "week") {
    return d.toLocaleDateString("id-ID", {
      timeZone: "Asia/Jakarta",
      day: "numeric",
      month: "short",
    });
  }
  if (period === "month") {
    return d.toLocaleDateString("id-ID", {
      timeZone: "Asia/Jakarta",
      day: "numeric",
    });
  }
  // year atau all -> tampilkan bulan & tahun singkat
  return d.toLocaleDateString("id-ID", {
    timeZone: "Asia/Jakarta",
    month: "short",
    year: period === "all" ? "2-digit" : undefined,
  });
}

export default async function handler(req: any, res: any) {
  try {
    const adminPin = (process.env.ADMIN_PIN || "").trim();
    const providedPin = String(req.headers["x-admin-pin"] || "").trim();

    if (!adminPin) {
      return res.status(500).json({
        ok: false,
        error: "ADMIN_PIN belum diatur di Environment Variables Vercel.",
      });
    }

    if (!providedPin || providedPin !== adminPin) {
      return res.status(401).json({
        ok: false,
        error: "PIN Admin salah.",
      });
    }

    const supabaseUrl = (process.env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
    const supabaseKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();

    if (!supabaseUrl || !supabaseKey) {
      return res.status(500).json({
        ok: false,
        error: "SUPABASE_URL atau SUPABASE_SERVICE_ROLE_KEY belum terbaca di Vercel.",
      });
    }

    const headers = {
      "Content-Type": "application/json",
      apikey: supabaseKey,
      Authorization: `Bearer ${supabaseKey}`,
      Prefer: "return=representation",
    };

    if (req.method === "GET") {
      const action = String(req.query?.action || "");

      // --- FITUR: Ambil Rekap Traffic, Chart & Riwayat ---
      if (action === "traffic") {
        const period = String(req.query?.period || "day");
        const startDate = getStartDateISO(period);

        const dateFilter = startDate
          ? `&created_at=gte.${encodeURIComponent(startDate)}`
          : "";

        const response = await fetch(
          `${supabaseUrl}/rest/v1/translation_history?select=id,phone_number,mode,direction,source_text,translated_text,created_at${dateFilter}&order=created_at.desc&limit=5000`,
          { method: "GET", headers },
        );

        const text = await response.text();
        if (!response.ok) {
          return res.status(response.status).json({
            ok: false,
            error: `Supabase GET traffic error (${response.status}): ${text}`,
          });
        }

        const rows = text ? JSON.parse(text) : [];
        const modeCount = { voice: 0, photo: 0, text: 0 };
        const userMap: Record<string, { phone: string; total: number; lastActive: string }> = {};
        const chartMap: Record<string, number> = {};

        // Urutkan kronologis (lama -> baru) khusus untuk pengelompokan chart
        const sortedAsc = [...rows].reverse();
        for (const item of sortedAsc) {
          const label = formatChartLabel(item.created_at, period);
          chartMap[label] = (chartMap[label] || 0) + 1;
        }

        for (const item of rows) {
          const m = String(item.mode || "text");
          if (m === "voice" || m === "photo" || m === "text") {
            modeCount[m]++;
          }

          const phone = String(item.phone_number || "unknown");
          if (!userMap[phone]) {
            userMap[phone] = {
              phone,
              total: 0,
              lastActive: item.created_at,
            };
          }
          userMap[phone].total++;
        }

        const chartData = Object.entries(chartMap).map(([label, count]) => ({
          label,
          count,
        }));

        const topUsers = Object.values(userMap).sort((a, b) => b.total - a.total);

        return res.status(200).json({
          ok: true,
          period,
          totalAll: rows.length,
          modeCount,
          chartData,
          topUsers,
          recentLogs: rows.slice(0, 30),
        });
      }

      // --- FITUR LAMA: Ambil Daftar Nomor HP ---
      const response = await fetch(
        `${supabaseUrl}/rest/v1/allowed_phones?select=phone,customer_name,created_at&order=created_at.desc`,
        { method: "GET", headers },
      );
      const text = await response.text();
      if (!response.ok) {
        return res.status(response.status).json({
          ok: false,
          error: `Supabase GET error (${response.status}): ${text}`,
        });
      }
      const rows = text ? JSON.parse(text) : [];
      return res.status(200).json({ ok: true, phones: rows });
    }

    if (req.method === "POST") {
      const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
      const normalized = normalizePhone(String(body.phone || ""));
      const customerName = String(body.customerName || "").trim();

      if (normalized.length < 9) {
        return res.status(400).json({
          ok: false,
          error: "Format nomor HP tidak valid.",
        });
      }

      const response = await fetch(`${supabaseUrl}/rest/v1/allowed_phones`, {
        method: "POST",
        headers: {
          ...headers,
          Prefer: "resolution=merge-duplicates,return=representation",
        },
        body: JSON.stringify({
          phone: normalized,
          customer_name: customerName || null,
        }),
      });

      const text = await response.text();
      if (!response.ok) {
        return res.status(response.status).json({
          ok: false,
          error: `Supabase POST error (${response.status}): ${text}`,
        });
      }

      return res.status(200).json({ ok: true, phone: normalized });
    }

    if (req.method === "DELETE") {
      const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
      const normalized = normalizePhone(String(body.phone || ""));

      if (!normalized) {
        return res.status(400).json({ ok: false, error: "Nomor HP kosong." });
      }

      const response = await fetch(
        `${supabaseUrl}/rest/v1/allowed_phones?phone=eq.${encodeURIComponent(normalized)}`,
        { method: "DELETE", headers },
      );

      const text = await response.text();
      if (!response.ok) {
        return res.status(response.status).json({
          ok: false,
          error: `Supabase DELETE error (${response.status}): ${text}`,
        });
      }

      return res.status(200).json({ ok: true });
    }

    return res.status(405).json({ ok: false, error: "Method not allowed" });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}
