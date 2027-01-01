import dotenv from "dotenv";
import express from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === "production";

// Dedicated v1beta audio client for gemini-3.5-transcribe and gemini-3.8-flash-lite-tts
const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: "v1beta",
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

const ALLOWED_AUDIO_MIMES = new Set([
  "audio/webm",
  "audio/mp4",
  "audio/mpeg",
  "audio/mp3",
  "audio/wav",
  "audio/x-wav",
  "audio/ogg",
  "audio/flac",
  "audio/aac",
]);

function normalizeMimeType(rawMime: string): string {
  const base = (rawMime || "").split(";")[0].trim().toLowerCase();
  if (ALLOWED_AUDIO_MIMES.has(base)) {
    return base === "audio/x-wav" ? "audio/wav" : base;
  }
  return "audio/webm";
}

function formatApiError(err: unknown): { status: number; message: string } {
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes("API_KEY_INVALID") || msg.includes("PERMISSION_DENIED") || msg.includes("403")) {
    return {
      status: 403,
      message: "کلید API در بخش Settings > Secrets معتبر نیست یا تنظیم نشده است.",
    };
  }
  if (msg.includes("RESOURCE_EXHAUSTED") || msg.includes("429")) {
    return {
      status: 429,
      message: "سقف استفاده از سرویس صوتی تکمیل شده است. لطفاً کمی بعد دوباره تلاش کنید.",
    };
  }
  return {
    status: 500,
    message: msg || "خطا در ارتباط با سرویس صوتی.",
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "12mb" }));

  // Persian Speech-to-Text endpoint (used by live browser simulator alongside Android TinyASR source)
  app.post("/api/stt", async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        return res.status(503).json({
          error: "سرویس تبدیل گفتار به متن در سرور پیکربندی نشده است (GEMINI_API_KEY یافت نشد).",
        });
      }

      const audioBase64 = typeof req.body?.audioBase64 === "string" ? req.body.audioBase64.trim() : "";
      const mimeType = normalizeMimeType(typeof req.body?.mimeType === "string" ? req.body.mimeType : "audio/webm");

      if (!audioBase64) {
        return res.status(400).json({ error: "داده صوتی دریافت نشد." });
      }
      if (audioBase64.length > 10_000_000) {
        return res.status(413).json({ error: "حجم فایل صوتی بیش از حد مجاز است." });
      }

      const interaction = await audioAi.interactions.create({
        model: "gemini-3.5-transcribe",
        input: [
          {
            type: "audio",
            data: audioBase64,
            mime_type: mimeType,
          },
          {
            type: "text",
            text: "Transcribe this Persian (Farsi) voice command verbatim into plain text with no quotes or explanation. If the speaker says the wake word Seed / سید, write سلام سید or سلام Seed. If they say Castbox, write کست باکس. Return only the spoken text.",
          },
        ],
        store: false,
      });

      const transcript = (interaction.output_text || "").trim();
      return res.json({ transcript });
    } catch (err) {
      console.error("STT error:", err);
      const formatted = formatApiError(err);
      return res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Persian Text-to-Speech endpoint (speaks responses such as «من در خدمتم»)
  app.post("/api/tts", async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        return res.status(503).json({
          error: "سرویس تبدیل متن به گفتار در سرور پیکربندی نشده است (GEMINI_API_KEY یافت نشد).",
        });
      }

      const text = typeof req.body?.text === "string" ? req.body.text.trim() : "";
      if (!text) {
        return res.status(400).json({ error: "متن برای خواندن خالی است." });
      }
      if (text.length > 400) {
        return res.status(400).json({ error: "طول متن بیش از حد مجاز است." });
      }

      const interaction = await audioAi.interactions.create({
        model: "gemini-3.8-flash-lite-tts",
        input: [
          {
            type: "text",
            text,
            annotations: [
              {
                type: "speech_metadata",
                style: "Calm, clear, polite Persian voice assistant",
              },
            ],
          },
        ],
        response_format: { type: "audio" },
        generation_config: {
          speech_config: [
            {
              voice: "Kore",
            },
          ],
        },
        store: false,
      });

      const audio = interaction.output_audio;
      if (!audio?.data) {
        return res.status(502).json({ error: "خروجی صوتی از سرویس دریافت نشد." });
      }

      return res.json({
        audioBase64: audio.data,
        mimeType: audio.mime_type || "audio/wav",
      });
    } catch (err) {
      console.error("TTS error:", err);
      const formatted = formatApiError(err);
      return res.status(formatted.status).json({ error: formatted.message });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("/{*splat}", (_req, res) => {
      const indexFile = path.join(distDir, "index.html");
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send("Build not found.");
      }
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Seed server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
