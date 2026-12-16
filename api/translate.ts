import { GoogleGenAI, ThinkingLevel } from "@google/genai";

export const config = {
  runtime: "edge",
};

type TranslationDirection = "id-to-ar" | "ar-to-id";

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

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...sub);
  }
  return btoa(binary);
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
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 20000);

    try {
      const result = await operation(client, controller.signal);
      clearTimeout(timeoutId);
      return result;
    } catch (err) {
      clearTimeout(timeoutId);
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

function sanitizeMimeType(raw?: string | null): string {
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

function jsonResponse(payload: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store, max-age=0",
    },
  });
}

export default async function handler(req: Request): Promise<Response> {
  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405);
  }

  const contentTypeHeader = req.headers.get("content-type") || "";

  // Jalur pemanasan cepat (0 token Gemini)
  if (contentTypeHeader.includes("application/json")) {
    const body = (await req.json().catch(() => ({}))) as { warmup?: boolean };
    if (body.warmup === true) {
      return jsonResponse({ ok: true, warmed: "translate-edge" });
    }
  }

  // Verifikasi nomor HP pembeli di whitelist Supabase (cache 15 menit)
  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const userPhone = normalizePhone(req.headers.get("x-user-phone") || "");

  if (supabaseUrl && supabaseKey) {
    if (!userPhone) {
      return jsonResponse(
        { error: "Sesi login tidak valid. Silakan login ulang dengan nomor HP terdaftar." },
        401,
      );
    }

    const cachedUntil = verifiedPhoneCache.get(userPhone);
    const isCacheValid = cachedUntil !== undefined && Date.now() < cachedUntil;

    if (!isCacheValid) {
      try {
        const dbController = new AbortController();
        const dbTimer = setTimeout(() => dbController.abort(), 4000);
        const check = await fetch(
          `${supabaseUrl}/rest/v1/allowed_phones?phone=eq.${encodeURIComponent(userPhone)}&select=phone`,
          {
            headers: {
              apikey: supabaseKey,
              Authorization: `Bearer ${supabaseKey}`,
            },
            signal: dbController.signal,
          },
        );
        clearTimeout(dbTimer);

        const rows = check.ok ? await check.json() : [];
        if (!Array.isArray(rows) || rows.length === 0) {
          return jsonResponse(
            { error: "Akses ditolak. Nomor HP Anda tidak terdaftar." },
            403,
          );
        }
        verifiedPhoneCache.set(userPhone, Date.now() + PHONE_CACHE_TTL_MS);
      } catch {
        return jsonResponse(
          { error: "Gagal memverifikasi izin akses ke database." },
          500,
        );
      }
    }
  }

  if (getApiKeys().length === 0) {
    return jsonResponse(
      { error: "GEMINI_API_KEYS belum terbaca pada server Vercel." },
      500,
    );
  }

  const direction = req.headers.get("x-direction") as TranslationDirection | null;
  if (direction !== "id-to-ar" && direction !== "ar-to-id") {
    return jsonResponse({ error: "Arah terjemahan tidak valid." }, 400);
  }

  const audioBuffer = await req.arrayBuffer();
  if (!audioBuffer || audioBuffer.byteLength < 120) {
    return jsonResponse({ error: "Rekaman suara terlalu singkat atau kosong." }, 400);
  }

  const audioBase64 = arrayBufferToBase64(audioBuffer);
  const cleanMimeType = sanitizeMimeType(
    req.headers.get("x-audio-mime") || contentTypeHeader,
  );

  const prompt =
    direction === "id-to-ar"
      ? "Audio ini berisi ucapan Bahasa Indonesia. Terjemahkan maknanya langsung ke Bahasa Arab (aksara Arab saja, jangan ulangi Bahasa Indonesianya)."
      : "Audio ini berisi ucapan Bahasa Arab (Fushah atau dialek Amiyah Saudi/Hijazi/Teluk/Mesir/Syam). Terjemahkan maknanya langsung ke Bahasa Indonesia (aksara Latin saja, JANGAN tulis huruf Arab atau mengulang ucapan Arabnya).";

  const encoder = new TextEncoder();

  const readable = new ReadableStream({
    async start(controller) {
      const sendEvent = (payload: Record<string, unknown>) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
      };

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

          const cleanedPartial = cleanTranslationText(accumulated);
          if (
            cleanedPartial &&
            !SILENCE_MARKER.startsWith(cleanedPartial) &&
            !isWrongOutputScript(cleanedPartial, direction)
          ) {
            sendEvent({ type: "chunk", text: cleanedPartial });
          }
        }

        if (isSilence || !accumulated.trim()) {
          sendEvent({ type: "done", empty: true, translation: "" });
          controller.close();
          return;
        }

        let finalTranslation = cleanTranslationText(accumulated);

        if (finalTranslation && isWrongOutputScript(finalTranslation, direction)) {
          const corrected = await forceTranslateText(finalTranslation, direction);
          if (corrected && !corrected.includes(SILENCE_MARKER)) {
            finalTranslation = corrected;
          }
        }

        sendEvent({
          type: "done",
          empty: finalTranslation.length === 0,
          translation: finalTranslation,
        });
        controller.close();
      } catch (err) {
        console.error("[Tarjamah] /api/translate edge stream error:", err);
        const { message } = classifyGeminiError(err);
        sendEvent({ type: "error", error: message });
        controller.close();
      }
    },
  });

  return new Response(readable, {
    status: 200,
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
    },
  });
}
