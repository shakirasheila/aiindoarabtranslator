import "dotenv/config";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import { GoogleGenAI, ThinkingLevel } from "@google/genai";

type TranslationDirection = "id-to-ar" | "ar-to-id";

interface TranslateRequestBody {
  audioBase64?: string;
  mimeType?: string;
  direction?: TranslationDirection;
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === "production";

// Cached GoogleGenAI clients keyed by API key string (server-side only)
const clientCache = new Map<string, GoogleGenAI>();
let nextKeyIndex = 0;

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

  // Fallback to single GEMINI_API_KEY when GEMINI_API_KEYS is unset (or as final backup)
  addKey(process.env.GEMINI_API_KEY);

  return keys;
}

function getGeminiClient(apiKey: string): GoogleGenAI {
  let client = clientCache.get(apiKey);
  if (!client) {
    client = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
    clientCache.set(apiKey, client);
  }
  return client;
}

function isRetryableKeyError(err: unknown): boolean {
  const status =
    typeof err === "object" && err !== null && "status" in err
      ? Number((err as { status?: unknown }).status)
      : NaN;

  if (status === 429 || status === 401 || status === 403 || status === 503) {
    return true;
  }

  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();
  return (
    lower.includes("429") ||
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
  operation: (ai: GoogleGenAI) => Promise<T>,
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

    try {
      return await operation(client);
    } catch (err) {
      lastError = err;
      const canRetry = attempt < keys.length - 1 && isRetryableKeyError(err);
      if (canRetry) {
        console.warn(
          `[Tarjamah] API Key #${keyIdx + 1}/${keys.length} gagal (limit kuota/error kunci), beralih ke key berikutnya...`,
        );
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
      message:
        "GEMINI_API_KEYS / GEMINI_API_KEY belum dikonfigurasi pada server. Silakan atur di panel Settings > Secrets.",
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
      message:
        "Semua kunci API Gemini tidak valid atau belum aktif. Periksa pengaturan di panel Settings > Secrets.",
    };
  }
  if (lower.includes("resource_exhausted") || lower.includes("429") || lower.includes("quota")) {
    return {
      status: 429,
      message:
        "Seluruh kuota API Gemini sementara tercapai. Tunggu beberapa detik lalu coba lagi.",
    };
  }
  return {
    status: 500,
    message: "Gagal menerjemahkan audio. Periksa koneksi internet Anda lalu coba lagi.",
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
    // Expected Indonesian (Latin), but model echoed Arabic script
    return arabicChars > latinChars;
  }
  // Expected Arabic script, but model echoed Indonesian (Latin)
  return latinChars > arabicChars;
}

async function forceTranslateText(
  text: string,
  direction: TranslationDirection,
): Promise<string> {
  const prompt =
    direction === "ar-to-id"
      ? `Terjemahkan teks Bahasa Arab (Fushah/Amiyah) berikut ke dalam Bahasa Indonesia yang natural dan sopan. Balas HANYA dengan hasil terjemahan Bahasa Indonesia (tanpa huruf Arab): ${text}`
      : `Terjemahkan teks Bahasa Indonesia berikut ke dalam Bahasa Arab yang sopan dan natural untuk percakapan di Arab Saudi. Balas HANYA dengan teks aksara Arab: ${text}`;

  const retry = await withRotatedGeminiClient((ai) =>
    ai.models.generateContent({
      model: "gemini-3.5-flash-lite",
      contents: prompt,
      config: {
        systemInstruction: SYSTEM_INSTRUCTIONS[direction],
        thinkingConfig: {
          thinkingLevel: ThinkingLevel.MINIMAL,
        },
      },
    }),
  );

  return cleanTranslationText(retry.text ?? "");
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: "10mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({
      ok: true,
      model: "gemini-3.5-flash-lite",
      keyCount: getApiKeys().length,
    });
  });

  app.post("/api/translate", async (req, res) => {
    if (getApiKeys().length === 0) {
      res.status(500).json({
        error:
          "GEMINI_API_KEYS / GEMINI_API_KEY belum dikonfigurasi pada server. Silakan atur di panel Settings > Secrets.",
      });
      return;
    }

    const body = req.body as TranslateRequestBody;
    const { audioBase64, mimeType, direction } = body;

    if (direction !== "id-to-ar" && direction !== "ar-to-id") {
      res.status(400).json({ error: "Arah terjemahan tidak valid." });
      return;
    }

    if (!audioBase64 || typeof audioBase64 !== "string" || audioBase64.length < 100) {
      res.status(400).json({
        error: "Rekaman suara terlalu singkat atau kosong.",
      });
      return;
    }

    const cleanMimeType = sanitizeMimeType(mimeType);
    const prompt =
      direction === "id-to-ar"
        ? "Audio ini berisi ucapan Bahasa Indonesia. Terjemahkan maknanya langsung ke Bahasa Arab (aksara Arab saja, jangan ulangi Bahasa Indonesianya)."
        : "Audio ini berisi ucapan Bahasa Arab (Fushah atau dialek Amiyah Saudi/Hijazi/Teluk/Mesir/Syam). Terjemahkan maknanya langsung ke Bahasa Indonesia (aksara Latin saja, JANGAN tulis huruf Arab atau mengulang ucapan Arabnya).";

    try {
      const response = await withRotatedGeminiClient((ai) =>
        ai.models.generateContent({
          model: "gemini-3.5-flash-lite",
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
          },
        }),
      );

      const rawText = (response.text ?? "").trim();
      if (!rawText || rawText.includes(SILENCE_MARKER)) {
        res.json({ empty: true, direction, translation: "" });
        return;
      }

      let translation = cleanTranslationText(rawText);

      // Safeguard: if model transcribed the source audio instead of translating it,
      // immediately run a fast text-only translation pass so source audio is never echoed.
      if (translation && isWrongOutputScript(translation, direction)) {
        const corrected = await forceTranslateText(translation, direction);
        if (corrected && !corrected.includes(SILENCE_MARKER)) {
          translation = corrected;
        }
      }

      res.json({
        empty: translation.length === 0,
        direction,
        translation,
      });
    } catch (err) {
      console.error("[Tarjamah] /api/translate error:", err);
      const { status, message } = classifyGeminiError(err);
      res.status(status).json({ error: message });
    }
  });

  if (IS_PROD) {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  } else {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  }

  const server = http.createServer(app);
  server.listen(PORT, "0.0.0.0", () => {
    console.log(`[Tarjamah] Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("[Tarjamah] Fatal startup error:", err);
  process.exit(1);
});
