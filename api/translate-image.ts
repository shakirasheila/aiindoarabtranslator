import { GoogleGenAI, ThinkingLevel } from "@google/genai";

interface TranslateImageRequestBody {
  warmup?: boolean;
  imageBase64?: string;
  mimeType?: string;
}

export interface PhotoTarjimResult {
  arabicText: string;
  transliteration: string;
  translation: string;
  context: string;
}

const clientCache = new Map<string, GoogleGenAI>();
const verifiedPhoneCache = new Map<string, number>();
const PHONE_CACHE_TTL_MS = 15 * 60 * 1000;
let nextKeyIndex = 0;

function normalizePhone(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("0")) return "62" + digits.slice(1);
  if (digits.startsWith("8")) return "62" + digits;
  return digits;
}

function getApiKeys(): string[] {
  const keys: string[] = [];
  const seen = new Set<string>();
  const addKey = (raw: string | undefined) => {
    if (!raw) return;
    const cleaned = raw.trim().replace(/^["']|["']$/g, "").trim();
    if (cleaned && !seen.has(cleaned)) {
      seen.add(cleaned);
      keys.push(cleaned);
    }
  };
  if (process.env.GEMINI_API_KEYS) {
    for (const part of process.env.GEMINI_API_KEYS.split(",")) {
      addKey(part);
    }
  }
  addKey(process.env.GEMINI_API_KEY);
  return keys;
}

function getGeminiClient(apiKey: string): GoogleGenAI {
  let client = clientCache.get(apiKey);
  if (!client) {
    client = new GoogleGenAI({ apiKey });
    clientCache.set(apiKey, client);
  }
  return client;
}

function isRetryableKeyError(err: unknown): boolean {
  const status =
    typeof err === "object" && err !== null && "status" in err
      ? Number((err as { status?: unknown }).status)
      : NaN;
  if ([429, 401, 403, 503, 504].includes(status)) return true;

  const lower = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    lower.includes("429") ||
    lower.includes("503") ||
    lower.includes("504") ||
    lower.includes("timeout") ||
    lower.includes("aborted") ||
    lower.includes("resource_exhausted") ||
    lower.includes("quota") ||
    lower.includes("rate limit") ||
    lower.includes("api_key_invalid") ||
    lower.includes("permission_denied") ||
    lower.includes("403") ||
    lower.includes("401")
  );
}

async function withRotatedGeminiClient<T>(
  operation: (ai: GoogleGenAI, signal: AbortSignal) => Promise<T>,
): Promise<T> {
  const keys = getApiKeys();
  if (keys.length === 0) throw new Error("NO_GEMINI_API_KEY");

  const startIndex = nextKeyIndex % keys.length;
  nextKeyIndex = (startIndex + 1) % keys.length;
  let lastError: unknown;

  for (let attempt = 0; attempt < keys.length; attempt++) {
    const keyIdx = (startIndex + attempt) % keys.length;
    const client = getGeminiClient(keys[keyIdx]);
    const signal = AbortSignal.timeout(18000);

    try {
      return await operation(client, signal);
    } catch (err) {
      lastError = err;
      if (attempt < keys.length - 1 && isRetryableKeyError(err)) {
        continue;
      }
      throw err;
    }
  }
  throw lastError;
}

const SYSTEM_INSTRUCTION = `Anda adalah asisten Foto Tarjim khusus jamaah Umroh dan Haji di Arab Saudi.
Tugas Anda membaca teks berbahasa Arab pada foto (papan petunjuk jalan, rambu masjid, nama pintu, kaligrafi, doa, menu, label obat, atau pengumuman) lalu memberikan penjelasan ringkas dan akurat dalam format JSON valid.

ATURAN OUTPUT JSON (WAJIB IKUTI PERSIS):
{
  "hasArabicText": true,
  "arabicText": "Teks Arab asli yang terbaca pada foto dengan HARAKAT LENGKAP agar mudah dibaca",
  "transliteration": "Cara baca aksara Latin yang mudah dilafalkan orang Indonesia",
  "translation": "Terjemahan Bahasa Indonesia yang jelas, natural, dan akurat",
  "context": "Penjelasan konteks praktis maksimal 1-2 kalimat singkat untuk jamaah (misal: fungsi rambu, lokasi umum, atau makna doa/kaligrafi)"
}

ATURAN KHUSUS:
- Jika pada foto tidak ada tulisan Arab yang jelas atau gambar terlalu buram, isi "hasArabicText": false dan kosongkan field string lainnya.
- Jangan menulis markdown \`\`\`json di luar objek JSON, keluarkan JSON murni saja.
- Pastikan bagian "context" tetap padat (maksimal 25 kata) agar cepat dibaca di HP.`;

export default async function handler(req: any, res: any) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const body = (req.body || {}) as TranslateImageRequestBody;

  // Jalur pemanasan cepat (0 token Gemini) untuk membangunkan container Vercel
  if (body.warmup === true) {
    res.setHeader("Cache-Control", "no-store, max-age=0");
    return res.status(200).json({ ok: true, warmed: "translate-image" });
  }

  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const userPhone = normalizePhone(String(req.headers["x-user-phone"] || ""));

  if (supabaseUrl && supabaseKey) {
    if (!userPhone) {
      return res.status(401).json({
        error: "Sesi login tidak valid. Silakan login ulang dengan nomor HP terdaftar.",
      });
    }

    const cachedUntil = verifiedPhoneCache.get(userPhone);
    if (cachedUntil === undefined || Date.now() >= cachedUntil) {
      try {
        const check = await fetch(
          `${supabaseUrl}/rest/v1/allowed_phones?phone=eq.${encodeURIComponent(userPhone)}&select=phone`,
          {
            headers: {
              apikey: supabaseKey,
              Authorization: `Bearer ${supabaseKey}`,
            },
            signal: AbortSignal.timeout(4000),
          },
        );
        const rows = check.ok ? await check.json() : [];
        if (!Array.isArray(rows) || rows.length === 0) {
          return res.status(403).json({
            error: "Akses ditolak. Nomor HP Anda tidak terdaftar.",
          });
        }
        verifiedPhoneCache.set(userPhone, Date.now() + PHONE_CACHE_TTL_MS);
      } catch {
        return res.status(500).json({
          error: "Gagal memverifikasi izin akses ke database.",
        });
      }
    }
  }

  const { imageBase64, mimeType } = body;

  if (!imageBase64 || typeof imageBase64 !== "string" || imageBase64.length < 200) {
    return res.status(400).json({ error: "File foto tidak valid atau kosong." });
  }

  const safeMime =
    mimeType === "image/png" || mimeType === "image/webp" ? mimeType : "image/jpeg";

  try {
    const response = await withRotatedGeminiClient((ai, signal) =>
      ai.models.generateContent({
        model: "gemini-3.5-flash-lite",
        contents: [
          {
            inlineData: {
              mimeType: safeMime,
              data: imageBase64,
            },
          },
          {
            text: "Baca teks Arab pada foto ini, beri harakat lengkap, transliterasi Latin, terjemahan Indonesia, dan konteks singkatnya dalam format JSON.",
          },
        ],
        config: {
          systemInstruction: SYSTEM_INSTRUCTION,
          responseMimeType: "application/json",
          maxOutputTokens: 320,
          thinkingConfig: {
            thinkingLevel: ThinkingLevel.MINIMAL,
          },
          abortSignal: signal,
        },
      }),
    );

    const raw = (response.text ?? "").trim();
    const cleaned = raw.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
    const parsed = JSON.parse(cleaned) as {
      hasArabicText?: boolean;
      arabicText?: string;
      transliteration?: string;
      translation?: string;
      context?: string;
    };

    if (!parsed.hasArabicText || !parsed.translation?.trim()) {
      return res.status(200).json({
        empty: true,
        error: "Tulisan Arab tidak terbaca jelas pada foto. Coba ambil foto lebih dekat dan fokus.",
      });
    }

    return res.status(200).json({
      empty: false,
      result: {
        arabicText: (parsed.arabicText ?? "").trim(),
        transliteration: (parsed.transliteration ?? "").trim(),
        translation: (parsed.translation ?? "").trim(),
        context: (parsed.context ?? "").trim(),
      } satisfies PhotoTarjimResult,
    });
  } catch (err) {
    console.error("[FotoTarjim] /api/translate-image error:", err);
    const rawMsg = err instanceof Error ? err.message : String(err);
    return res.status(500).json({
      error: `Gagal membaca foto: ${rawMsg}`,
    });
  }
}
