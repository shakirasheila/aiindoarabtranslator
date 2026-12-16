import { GoogleGenAI, ThinkingLevel } from "@google/genai";

type TranslationDirection = "id-to-ar" | "ar-to-id";

interface TranslateRequestBody {
  warmup?: boolean;
  audioBase64?: string;
  mimeType?: string;
  direction?: TranslationDirection;
}

const clientCache = new Map<string, GoogleGenAI>();
const verifiedPhoneCache = new Map<string, number>();
// Menyimpan key yang sedang bermasalah/limit agar langsung dilewati selama 2 menit
const keyCooldownUntil = new Map<string, number>();

const PHONE_CACHE_TTL_MS = 15 * 60 * 1000;
const KEY_COOLDOWN_MS = 2 * 60 * 1000;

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

  if ([429, 401, 403, 503, 504].includes(status)) {
    return true;
  }

  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();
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
    lower.includes("api key") ||
    lower.includes("permission_denied") ||
    lower.includes("unauthenticated") ||
    lower.includes("403") ||
    lower.includes("401")
  );
}

async function withRotatedGeminiClient<T>(
  operation: (ai: GoogleGenAI, signal: AbortSignal) => Promise<T>,
): Promise<T> {
  const allKeys = getApiKeys();
  if (allKeys.length === 0) {
    throw new Error("NO_GEMINI_API_KEY");
  }

  const now = Date.now();
  // Prioritaskan key yang sedang tidak dalam masa istirahat (cooldown)
  const healthyKeys = allKeys.filter((k) => (keyCooldownUntil.get(k) ?? 0) <= now);
  const orderedKeys =
    healthyKeys.length > 0
      ? [...healthyKeys, ...allKeys.filter((k) => !healthyKeys.includes(k))]
      : allKeys;

  let lastError: unknown;

  for (let attempt = 0; attempt < orderedKeys.length; attempt++) {
    const activeKey = orderedKeys[attempt];
    const client = getGeminiClient(activeKey);
    // Timeout 15 detik agar cukup untuk koneksi + pemrosesan audio tanpa memutus key sehat
    const signal = AbortSignal.timeout(15000);
    const startTs = Date.now();

    try {
      const res = await operation(client, signal);
      // Jika berhasil, pastikan status cooldown bersih
      keyCooldownUntil.delete(activeKey);
      return res;
    } catch (err) {
      lastError = err;
      const elapsed = Date.now() - startTs;
      const canRetry = attempt < orderedKeys.length - 1 && isRetryableKeyError(err);
      if (canRetry || elapsed >= 14500) {
        // Tandai key ini sedang lambat/limit selama 2 menit ke depan
        keyCooldownUntil.set(activeKey, Date.now() + KEY_COOLDOWN_MS);
        continue;
      }
      throw err;
    }
  }

  throw lastError;
}

const SILENCE_MARKER = "__SILENCE__";

const SYSTEM_INSTRUCTIONS: Record<TranslationDirection, string> = {
  "id-to-ar": [
    "Anda adalah penerjemah lisan ketat dari Bahasa Indonesia ke Bahasa Arab untuk jamaah Umroh dan Haji di Arab Saudi.",
    "Dengarkan audio Bahasa Indonesia dari pengguna, lalu keluarkan HANYA terjemahannya dalam Bahasa Arab (aksara Arab) yang sopan, natural, dan mudah dipahami penutur asli (Fusha sehari-hari / Saudi-Hijazi).",
    "ATURAN WAJIB: Output HARUS 100% dalam aksara Arab. DILARANG mengulang teks Bahasa Indonesia, dilarang menulis transliterasi Latin, dilarang menyapa, menjawab pertanyaan, atau menambah penjelasan apa pun.",
    `Jika audio kosong, hanya suara bising, atau tidak ada ucapan manusia yang jelas, balas tepat dengan: ${SILENCE_MARKER}`,
  ].join(" "),
  "ar-to-id": [
    "Anda adalah penerjemah lisan ketat dari Bahasa Arab (baik Fushah maupun Amiyah/dialek sehari-hari: Saudi, Hijazi, Najdi, Teluk/Khaleeji, Mesir, Syam, dll.) ke Bahasa Indonesia untuk jamaah Umroh dan Haji.",
    "Dengarkan audio Bahasa Arab dari pengguna, pahami maknanya meskipun menggunakan logat Amiyah, lalu keluarkan HANYA terjemahannya dalam Bahasa Indonesia yang natural, sopan, dan mudah dipahami.",
    "ATURAN WAJIB: Output HARUS 100% dalam Bahasa Indonesia (aksara Latin). DILARANG KERAS menulis huruf Arab, dilarang menyalin atau mengulang ucapan Arab aslinya, dilarang menyapa, menjawab pertanyaan, atau menambah penjelasan apa pun.",
    `Jika audio kosong, hanya suara bising, atau tidak ada ucapan manusia yang jelas, balas tepat dengan: ${SILENCE_MARKER}`,
  ].join(" "),
};

function sanitizeMimeType(raw?: string): string {
  if (!raw || typeof raw !== "string") return "audio/webm";
  const base = raw.split(";")[0].trim().toLowerCase();
  const allowed = new Set([
    "audio/webm",
    "audio/mp4",
    "audio/m4a",
    "audio/x-m4a",
    "audio/aac",
    "audio/ogg",
    "audio/mpeg",
    "audio/wav",
    "audio/3gpp",
  ]);
  if (allowed.has(base)) {
    return base === "audio/x-m4a" || base === "audio/m4a" ? "audio/mp4" : base;
  }
  return "audio/webm";
}

function classifyGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();
  if (raw === "NO_GEMINI_API_KEY") {
    return {
      status: 500,
      message: "GEMINI_API_KEYS belum terbaca di server Vercel.",
    };
  }
  if (lower.includes("timeout") || lower.includes("aborted")) {
    return {
      status: 504,
      message: "Server AI merespons terlalu lambat. Silakan ketuk ulang untuk mencoba lagi.",
    };
  }
  if (
    lower.includes("api_key_invalid") ||
    lower.includes("permission_denied") ||
    lower.includes("403") ||
    lower.includes("401") ||
    lower.includes("api key")
  ) {
    return {
      status: 403,
      message: `API Key ditolak oleh Google: ${raw}`,
    };
  }
  if (lower.includes("resource_exhausted") || lower.includes("429") || lower.includes("quota")) {
    return {
      status: 429,
      message: "Kuota API Gemini sedang penuh. Tunggu beberapa detik lalu coba lagi.",
    };
  }
  return {
    status: 500,
    message: `Detail Error Server: ${raw}`,
  };
}

function cleanTranslationText(raw: string): string {
  return raw
    .trim()
    .replace(/^["'“”«]+|["'“”»]+$/g, "")
    .trim();
}

function isWrongOutputScript(
  text: string,
  direction: TranslationDirection,
): boolean {
  const arabicChars = (text.match(/[\u0600-\u06FF]/g) ?? []).length;
  const latinChars = (text.match(/[A-Za-z]/g) ?? []).length;
  if (direction === "ar-to-id") {
    return arabicChars > latinChars;
  }
  return latinChars > arabicChars;
}

const FAST_MODEL = "gemini-3.5-flash-lite";

async function forceTranslateText(
  text: string,
  direction: TranslationDirection,
): Promise<string> {
  const prompt =
    direction === "ar-to-id"
      ? `Terjemahkan teks Bahasa Arab (Fushah/Amiyah) berikut ke dalam Bahasa Indonesia yang natural dan sopan. Balas HANYA dengan hasil terjemahan Bahasa Indonesia (tanpa huruf Arab): ${text}`
      : `Terjemahkan teks Bahasa Indonesia berikut ke dalam Bahasa Arab yang sopan dan natural untuk percakapan di Arab Saudi. Balas HANYA dengan teks aksara Arab: ${text}`;

  const retry = await withRotatedGeminiClient((ai, signal) =>
    ai.models.generateContent({
      model: FAST_MODEL,
      contents: prompt,
      config: {
        systemInstruction: SYSTEM_INSTRUCTIONS[direction],
        thinkingConfig: {
          thinkingLevel: ThinkingLevel.MINIMAL,
        },
        abortSignal: signal,
      },
    }),
  );

  return cleanTranslationText(retry.text ?? "");
}

export default async function handler(req: any, res: any) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const body = (req.body || {}) as TranslateRequestBody;

  if (body.warmup === true) {
    res.setHeader("Cache-Control", "no-store, max-age=0");
    return res.status(200).json({ ok: true, warmed: "translate" });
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
    const isCacheValid = cachedUntil !== undefined && Date.now() < cachedUntil;

    if (!isCacheValid) {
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

  if (getApiKeys().length === 0) {
    return res.status(500).json({
      error: "GEMINI_API_KEYS belum terbaca pada server Vercel.",
    });
  }

  const { audioBase64, mimeType, direction } = body;

  if (direction !== "id-to-ar" && direction !== "ar-to-id") {
    return res.status(400).json({ error: "Arah terjemahan tidak valid." });
  }

  if (!audioBase64 || typeof audioBase64 !== "string" || audioBase64.length < 100) {
    return res.status(400).json({
      error: "Rekaman suara terlalu singkat atau kosong.",
    });
  }

  const cleanMimeType = sanitizeMimeType(mimeType);
  const prompt =
    direction === "id-to-ar"
      ? "Audio ini berisi ucapan Bahasa Indonesia. Terjemahkan maknanya langsung ke Bahasa Arab (aksara Arab saja, jangan ulangi Bahasa Indonesianya)."
      : "Audio ini berisi ucapan Bahasa Arab (Fushah atau dialek Amiyah Saudi/Hijazi/Teluk/Mesir/Syam). Terjemahkan maknanya langsung ke Bahasa Indonesia (aksara Latin saja, JANGAN tulis huruf Arab atau mengulang ucapan Arabnya).";

  try {
    const response = await withRotatedGeminiClient((ai, signal) =>
      ai.models.generateContent({
        model: FAST_MODEL,
        contents: [
          {
            inlineData: {
              mimeType: cleanMimeType,
              data: audioBase64,
            },
          },
          {
            text: prompt,
          },
        ],
        config: {
          systemInstruction: SYSTEM_INSTRUCTIONS[direction],
          thinkingConfig: {
            thinkingLevel: ThinkingLevel.MINIMAL,
          },
          abortSignal: signal,
        },
      }),
    );

    const rawText = (response.text ?? "").trim();
    if (!rawText || rawText.includes(SILENCE_MARKER)) {
      return res.status(200).json({ empty: true, direction, translation: "" });
    }

    let translation = cleanTranslationText(rawText);

    if (translation && isWrongOutputScript(translation, direction)) {
      const corrected = await forceTranslateText(translation, direction);
      if (corrected && !corrected.includes(SILENCE_MARKER)) {
        translation = corrected;
      }
    }

    return res.status(200).json({
      empty: translation.length === 0,
      direction,
      translation,
    });
  } catch (err) {
    console.error("[Tarjamah] /api/translate error:", err);
    const { status, message } = classifyGeminiError(err);
    return res.status(status).json({ error: message });
  }
}
