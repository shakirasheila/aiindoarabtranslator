function normalizePhone(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("0")) return "62" + digits.slice(1);
  if (digits.startsWith("8")) return "62" + digits;
  return digits;
}

export default async function handler(req: any, res: any) {
  if (req.method !== "POST") {
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
    const normalized = normalizePhone(String(body.phone || ""));

    if (normalized.length < 9) {
      return res.status(400).json({
        ok: false,
        error: "Masukkan nomor HP / WhatsApp yang valid.",
      });
    }

    const supabaseUrl = (process.env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
    const supabaseKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();

    if (!supabaseUrl || !supabaseKey) {
      return res.status(500).json({
        ok: false,
        error: "Konfigurasi database server belum lengkap.",
      });
    }

    const response = await fetch(
      `${supabaseUrl}/rest/v1/allowed_phones?phone=eq.${encodeURIComponent(normalized)}&select=phone`,
      {
        method: "GET",
        headers: {
          apikey: supabaseKey,
          Authorization: `Bearer ${supabaseKey}`,
        },
      },
    );

    const text = await response.text();
    if (!response.ok) {
      return res.status(500).json({
        ok: false,
        error: `Gagal memeriksa database (${response.status}): ${text}`,
      });
    }

    const rows = text ? JSON.parse(text) : [];
    if (!Array.isArray(rows) || rows.length === 0) {
      return res.status(403).json({
        ok: false,
        error: "Nomor HP belum terdaftar. Silakan hubungi admin untuk aktivasi.",
      });
    }

    return res.status(200).json({ ok: true, phone: normalized });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}
