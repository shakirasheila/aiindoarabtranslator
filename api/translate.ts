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
  const keys = getApiKeys();
  if (keys.length === 0) {
    throw new Error("NO_GEMINI_API_KEY");
  }

  const startIndex = nextKeyIndex % keys.length;
  nextKeyIndex = (startIndex + 1) % keys.length;

  let lastError: unknown;

  for (let attempt = 0; attempt < keys.length; attempt++) {
    const keyIdx = (startIndex + attempt) % keys.length;
    const client = getGeminiClient(keys[keyIdx]);
    const signal = AbortSignal.timeout(15000);

    try {
      return await operation(client, signal);
    } catch (err) {
      lastError = err;
      const canRetry = attempt < keys.length - 1 && isRetryableKeyError(err);
      if (canRetry) {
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
        maxOutputTokens: 150,
        thinkingConfig: {
          thinkingLevel: ThinkingLevel.MINIMAL,
        },
        abortSignal: signal,
      },
    }),
  );

  return cleanTranslationText(retry.text ?? "");
}

function sendSseEvent(res: any, payload: Record<string, unknown>) {
  res.write(`data: ${JSON.stringify(payload)}\n\n`);
}

export default async function handler(req: any, res: any) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const body = (req.body || {}) as TranslateRequestBody;

  // Pemanasan container Vercel + koneksi Supabase secara paralel (0 token Gemini)
  if (body.warmup === true) {
    res.setHeader("Cache-Control", "no-store, max-age=0");
    const supabaseUrl = process.env.SUPABASE_URL;
    const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (supabaseUrl && supabaseKey) {
      await fetch(`${supabaseUrl}/rest/v1/allowed_phones?select=phone&limit=1`, {
        headers: {
          apikey: supabaseKey,
          Authorization: `Bearer ${supabaseKey}`,
        },
        signal: AbortSignal.timeout(3000),
      }).catch(() => {});
    }
    return res.status(200).json({ ok: true, warmed: "translate+db" });
  }

  // Verifikasi nomor HP pembeli di whitelist Supabase (cache 15 menit)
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

  // Aktifkan streaming HTTP (Server-Sent Events) agar kata pertama langsung tampil
  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  if (typeof res.flushHeaders === "function") {
    res.flushHeaders();
  }

  try {
    const stream = await withRotatedGeminiClient((ai, signal) =>
      ai.models.generateContentStream({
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
          maxOutputTokens: 150,
          thinkingConfig: {
            thinkingLevel: ThinkingLevel.MINIMAL,
          },
          abortSignal: signal,
        },
      }),
    );

    let accumulated = "";
    let isSilence = false;

    for await (const chunk of stream) {
      const piece = chunk.text ?? "";
      if (!piece) continue;
      accumulated += piece;

      if (accumulated.includes(SILENCE_MARKER)) {
        isSilence = true;
        break;
      }

      // Kirim potongan teks jika skripnya tidak jelas salah arah (tahan sementara jika masih penanda silence)
      const cleanedPartial = cleanTranslationText(accumulated);
      if (
        cleanedPartial &&
        !SILENCE_MARKER.startsWith(cleanedPartial) &&
        !isWrongOutputScript(cleanedPartial, direction)
      ) {
        sendSseEvent(res, { type: "chunk", text: cleanedPartial });
      }
    }

    if (isSilence || !accumulated.trim()) {
      sendSseEvent(res, { type: "done", empty: true, translation: "" });
      return res.end();
    }

    let finalTranslation = cleanTranslationText(accumulated);

    if (finalTranslation && isWrongOutputScript(finalTranslation, direction)) {
      const corrected = await forceTranslateText(finalTranslation, direction);
      if (corrected && !corrected.includes(SILENCE_MARKER)) {
        finalTranslation = corrected;
      }
    }

    sendSseEvent(res, {
      type: "done",
      empty: finalTranslation.length === 0,
      translation: finalTranslation,
    });
    return res.end();
  } catch (err) {
    console.error("[Tarjamah] /api/translate stream error:", err);
    const { message } = classifyGeminiError(err);
    sendSseEvent(res, { type: "error", error: message });
    return res.end();
  }
}
