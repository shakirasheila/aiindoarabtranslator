function normalizePhone(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("0")) return "62" + digits.slice(1);
  if (digits.startsWith("8")) return "62" + digits;
  return digits;
}

export default async function handler(req: any, res: any) {
  if (req.method !== "GET") {
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  try {
    const supabaseUrl = (process.env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
    const supabaseKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();

    if (!supabaseUrl || !supabaseKey) {
      return res.status(500).json({
        ok: false,
        error: "Konfigurasi database belum terbaca.",
      });
    }

    const userPhone = normalizePhone(String(req.headers["x-user-phone"] || ""));
    if (!userPhone) {
      return res.status(401).json({
        ok: false,
        error: "Sesi login tidak valid. Silakan login ulang.",
      });
    }

    const headers = {
      "Content-Type": "application/json",
      apikey: supabaseKey,
      Authorization: `Bearer ${supabaseKey}`,
    };

    const response = await fetch(
      `${supabaseUrl}/rest/v1/translation_history?phone_number=eq.${encodeURIComponent(userPhone)}&select=id,mode,direction,source_text,translated_text,created_at&order=created_at.desc&limit=100`,
      { method: "GET", headers, signal: AbortSignal.timeout(4000) },
    );

    const text = await response.text();
    if (!response.ok) {
      return res.status(response.status).json({
        ok: false,
        error: `Gagal memuat riwayat (${response.status}): ${text}`,
      });
    }

    const rows = text ? JSON.parse(text) : [];
    return res.status(200).json({ ok: true, history: rows });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}
