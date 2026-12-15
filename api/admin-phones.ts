function normalizePhone(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("0")) return "62" + digits.slice(1);
  if (digits.startsWith("8")) return "62" + digits;
  return digits;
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
