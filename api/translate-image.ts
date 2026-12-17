import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";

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
const keyCooldownUntil = new Map<string, number>();

const PHONE_CACHE_TTL_MS = 60 * 60 * 1000;
const KEY_COOLDOWN_MS = 2 * 60 * 1000;

function normalizePhone(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("0")) return "62" + digits.slice(1);
  if (digits.startsWith("8")) return "62" + digits;
  return digits;
}

async function saveHistoryToSupabase(payload: {
  supabaseUrl?: string;
  supabaseKey?: string;
  phoneNumber: string;
  mode: "voice" | "photo" | "text";
  direction: "id-to-ar" | "ar-to-id";
  sourceText: string;
  translatedText: string;
}) {
  if (!payload.supabaseUrl || !payload.supabaseKey || !payload.phoneNumber || !payload.translatedText) {
    return;
  }
  try {
    const cleanUrl = payload.supabaseUrl.trim().replace(/\/+$/, "");
    await fetch(`${cleanUrl}/rest/v1/translation_history`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: payload.supabaseKey.trim(),
        Authorization: `Bearer ${payload.supabaseKey.trim()}`,
      },
      body: JSON.stringify({
        phone_number: payload.phoneNumber,
        mode: payload.mode,
        direction: payload.direction,
        source_text: payload.sourceText,
        translated_text: payload.translatedText,
      }),
      signal: AbortSignal.timeout(3000),
    });
  } catch (err) {
    console.error("[FotoTarjim] Gagal simpan riwayat:", err);
  }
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
  const allKeys = getApiKeys();
  if (allKeys.length === 0) throw new Error("NO_GEMINI_API_KEY");

  const now = Date.now();
  const healthyKeys = allKeys.filter((k) => (keyCooldownUntil.get(k) ?? 0) <= now);
  const orderedKeys =
    healthyKeys.length > 0
      ? [...healthyKeys, ...allKeys.filter((k) => !healthyKeys.includes(k))]
      : allKeys;

  let lastError: unknown;

  for (let attempt = 0; attempt < orderedKeys.length; attempt++) {
    const activeKey = orderedKeys[attempt];
    const client = getGeminiClient(activeKey);
    const signal = AbortSignal.timeout(5500);
    const startTs = Date.now();

    try {
      const res = await operation(client, signal);
      keyCooldownUntil.delete(activeKey);
      return res;
    } catch (err) {
      lastError = err;
      const elapsed = Date.now() - startTs;
      const canRetry = attempt < orderedKeys.length - 1 && isRetryableKeyError(err);
      if (canRetry || elapsed >= 5200) {
        keyCooldownUntil.set(activeKey, Date.now() + KEY_COOLDOWN_MS);
        continue;
      }
      throw err;
    }
  }
  throw lastError;
}

const SYSTEM_INSTRUCTION =
  "Anda adalah asisten Foto Tarjim untuk jamaah Umroh/Haji. Baca tulisan Arab utama pada foto, berikan harakat secukupnya agar mudah dibaca, transliterasi Latin, terjemahan Bahasa Indonesia yang akurat, serta konteks praktis singkat (maksimal 15 kata). Jika tidak ada tulisan Arab yang jelas, set hasArabicText ke false.";

export default async function handler(req: any, res: any) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const body = (req.body || {}) as TranslateImageRequestBody;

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
            text: "Terjemahkan teks Arab pada foto ini secara ringkas.",
          },
        ],
        config: {
          systemInstruction: SYSTEM_INSTRUCTION,
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              hasArabicText: { type: Type.BOOLEAN },
              arabicText: { type: Type.STRING },
              transliteration: { type: Type.STRING },
              translation: { type: Type.STRING },
              context: { type: Type.STRING },
            },
            required: [
              "hasArabicText",
              "arabicText",
              "transliteration",
              "translation",
              "context",
            ],
          },
          maxOutputTokens: 240,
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

    const result: PhotoTarjimResult = {
      arabicText: (parsed.arabicText ?? "").trim(),
      transliteration: (parsed.transliteration ?? "").trim(),
      translation: (parsed.translation ?? "").trim(),
      context: (parsed.context ?? "").trim(),
    };

    // Simpan otomatis hasil Foto Tarjim ke riwayat Supabase
    await saveHistoryToSupabase({
      supabaseUrl,
      supabaseKey,
      phoneNumber: userPhone,
      mode: "photo",
      direction: "ar-to-id",
      sourceText: result.arabicText,
      translatedText: result.translation,
    });

    return res.status(200).json({
      empty: false,
      result,
    });
  } catch (err) {
    console.error("[FotoTarjim] /api/translate-image error:", err);
    const rawMsg = err instanceof Error ? err.message : String(err);
    return res.status(500).json({
      error: `Gagal membaca foto: ${rawMsg}`,
    });
  }
}
