import { GoogleGenAI } from "@google/genai";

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

export default async function handler(req: any, res: any) {
  res.setHeader("Cache-Control", "no-store, max-age=0");

  // Mode normal (untuk warm-up ringan 0 token)
  if (req.query?.check !== "keys") {
    return res.status(200).json({ ok: true, ts: Date.now() });
  }

  // Mode diagnosa key: buka /api/ping?check=keys di browser
  const keys = getApiKeys();
  const results = await Promise.all(
    keys.map(async (key, index) => {
      const masked = `${key.slice(0, 6)}...${key.slice(-4)}`;
      const t0 = Date.now();
      try {
        const ai = new GoogleGenAI({ apiKey: key });
        const response = await ai.models.generateContent({
          model: "gemini-3.5-flash-lite",
          contents: "Balas 1 kata: OK",
          config: { abortSignal: AbortSignal.timeout(8000) },
        });
        return {
          urutan: index + 1,
          key: masked,
          status: "SEHAT",
          waktuMs: Date.now() - t0,
          balasan: (response.text ?? "").trim(),
        };
      } catch (err) {
        return {
          urutan: index + 1,
          key: masked,
          status: "BERMASALAH",
          waktuMs: Date.now() - t0,
          error: err instanceof Error ? err.message : String(err),
        };
      }
    }),
  );

  return res.status(200).json({
    totalKeys: keys.length,
    hasil: results,
  });
}
