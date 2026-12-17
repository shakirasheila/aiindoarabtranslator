import { GoogleGenAI, ThinkingLevel } from "@google/genai";

type TranslationDirection = "id-to-ar" | "ar-to-id";

interface TranslateRequestBody {
  warmup?: boolean;
  text?: string;
  direction?: TranslationDirection;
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
  direction: TranslationDirection;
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
    console.error("[Tarjamah] Gagal simpan riwayat:", err);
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
  const healthyKeys = allKeys.filter((k) => (keyCooldownUntil.get(k) ?? 0) <= now);
  const orderedKeys =
    healthyKeys.length > 0
      ? [...healthyKeys, ...allKeys.filter((k) => !healthyKeys.includes(k))]
      : allKeys;

  let lastError: unknown;

  for (let attempt = 0; attempt < orderedKeys.length; attempt++) {
    const activeKey = orderedKeys[attempt];
    const client = getGeminiClient(activeKey);
    const signal = AbortSignal.timeout(3200);
    const startTs = Date.now();

    try {
      const res = await operation(client, signal);
      keyCooldownUntil.delete(activeKey);
      return res;
    } catch (err) {
      lastError = err;
      const elapsed = Date.now() - startTs;
      const canRetry = attempt < orderedKeys.length - 1 && isRetryableKeyError(err);
      if (canRetry || elapsed >= 3000) {
        keyCooldownUntil.set(activeKey, Date.now() + KEY_COOLDOWN_MS);
        continue;
      }
      throw err;
    }
  }

  throw lastError;
}

const SYSTEM_INSTRUCTIONS: Record<TranslationDirection, string> = {
  "id-to-ar": [
    "Anda adalah penerjemah ketat dari Bahasa Indonesia ke Bahasa Arab untuk jamaah Umroh dan Haji di Arab Saudi.",
    "Terjemahkan transkrip ucapan Bahasa Indonesia pengguna ke dalam Bahasa Arab (aksara Arab) yang sopan, natural, dan mudah dipahami penutur asli (Fusha sehari-hari / Saudi-Hijazi).",
    "ATURAN WAJIB: Output HARUS 100% dalam aksara Arab. DILARANG mengulang teks Bahasa Indonesia, dilarang menulis transliterasi Latin, dilarang menyapa, menjawab pertanyaan, atau menambah penjelasan apa pun.",
  ].join(" "),
  "ar-to-id": [
    "Anda adalah penerjemah ketat dari Bahasa Arab (baik Fushah maupun Amiyah/dialek sehari-hari: Saudi, Hijazi, Najdi, Teluk/Khaleeji, Mesir, Syam, dll.) ke Bahasa Indonesia untuk jamaah Umroh dan Haji.",
    "Pahami makna transkrip ucapan Bahasa Arab berikut (perbaiki otomatis jika ada salah tangkap bunyi ringan dari pengenalan suara), lalu keluarkan HANYA terjemahannya dalam Bahasa Indonesia yang natural, sopan, dan mudah dipahami.",
    "ATURAN WAJIB: Output HARUS 100% dalam Bahasa Indonesia (aksara Latin). DILARANG KERAS menulis huruf Arab, dilarang menyalin teks Arab aslinya, dilarang menyapa, menjawab pertanyaan, atau menambah penjelasan apa pun.",
  ].join(" "),
};

function cleanTranslationText(raw: string): string {
  return raw
    .trim()
    .replace(/^["'“”«]+|["'“”»]+$/g, "")
    .trim();
}

function classifyGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();
  if (raw === "NO_GEMINI_API_KEY") {
    return { status: 500, message: "GEMINI_API_KEYS belum terbaca di server Vercel." };
  }
  if (lower.includes("timeout") || lower.includes("aborted")) {
    return { status: 504, message: "Server AI merespons terlalu lambat. Silakan ketuk ulang." };
  }
  if (lower.includes("resource_exhausted") || lower.includes("429") || lower.includes("quota")) {
    return { status: 429, message: "Kuota API Gemini sedang penuh. Tunggu beberapa detik." };
  }
  return { status: 500, message: `Detail Error Server: ${raw}` };
}

const FAST_MODEL = "gemini-3.5-flash-lite";

export default async function handler(req: any, res: any) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const body = (req.body || {}) as TranslateRequestBody;

  if (body.warmup === true) {
    res.setHeader("Cache-Control", "no-store, max-age=0");
    return res.status(200).json({ ok: true, warmed: "translate-text" });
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

  const { text, direction } = body;

  if (direction !== "id-to-ar" && direction !== "ar-to-id") {
    return res.status(400).json({ error: "Arah terjemahan tidak valid." });
  }

  const cleanInput = typeof text === "string" ? text.trim() : "";
  if (!cleanInput) {
    return res.status(200).json({ empty: true, direction, translation: "" });
  }

  const prompt =
    direction === "id-to-ar"
      ? `Terjemahkan ucapan Bahasa Indonesia ini ke Bahasa Arab (aksara Arab saja): "${cleanInput}"`
      : `Terjemahkan ucapan Bahasa Arab ini ke Bahasa Indonesia (aksara Latin saja, jangan tulis huruf Arab): "${cleanInput}"`;

  try {
    const response = await withRotatedGeminiClient((ai, signal) =>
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

    const translation = cleanTranslationText(response.text ?? "");

    // Simpan otomatis ke riwayat Supabase
    if (translation.length > 0) {
      await saveHistoryToSupabase({
        supabaseUrl,
        supabaseKey,
        phoneNumber: userPhone,
        mode: "voice",
        direction,
        sourceText: cleanInput,
        translatedText: translation,
      });
    }

    return res.status(200).json({
      empty: translation.length === 0,
      direction,
      translation,
    });
  } catch (err) {
    console.error("[Tarjamah] /api/translate text error:", err);
    const { status, message } = classifyGeminiError(err);
    return res.status(status).json({ error: message });
  }
}
