// server/routes/tts.routes.cjs
// Free neural voices for the app, using Microsoft Edge's Read Aloud service
// (same approach as BiblefuelStudio). GET so the browser and any CDN can cache clips.
//
//   GET /api/tts?text=Hello&voice=coach&mood=excited  → audio/mpeg
//   GET /api/tts/voices                               → the voice list
//
// Clips are cached in memory and on disk, keyed by voice + prosody + text, so each
// fixed line (questions, coach lines) is only generated once per server.

const express = require("express");
const crypto = require("crypto");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { edgeSynthesize } = require("../lib/edge-tts-client.cjs");

const router = express.Router();

const ENABLED = (process.env.EDGE_TTS_ENABLED || "true").toLowerCase() !== "false";
const MAX_TEXT = 600;
const CACHE_DIR = process.env.TTS_CACHE_DIR || path.join(os.tmpdir(), "tiwaton-tts-cache");
const MEMORY_LIMIT_BYTES = 40 * 1024 * 1024;

// Character voices. Keys are what the client asks for; only these Edge voices are allowed.
const VOICES = {
  coach: { en: "en-GB-MaisieNeural", de: "de-DE-AmalaNeural" },     // young, upbeat guide
  narrator: { en: "en-GB-SoniaNeural", de: "de-DE-KatjaNeural" },    // warm storyteller
  hero: { en: "en-US-AnaNeural", de: "de-DE-AmalaNeural" },         // child character
  elder: { en: "en-GB-RyanNeural", de: "de-DE-ConradNeural" },       // older character
};

const MOODS = {
  neutral: { rate: "+0%", pitch: "+0Hz" },
  excited: { rate: "+8%", pitch: "+6Hz" },
  soft: { rate: "-10%", pitch: "-2Hz" },
  sarcastic: { rate: "-6%", pitch: "+0Hz" },
  system: { rate: "+0%", pitch: "+0Hz" },
};

// ---- caches ----
const memory = new Map(); // key -> Buffer (insertion order = LRU order)
let memoryBytes = 0;
const inflight = new Map(); // key -> Promise<Buffer>

try { fs.mkdirSync(CACHE_DIR, { recursive: true }); } catch { /* read-only fs: memory only */ }

function remember(key, buffer) {
  if (memory.has(key)) return;
  memory.set(key, buffer);
  memoryBytes += buffer.length;
  while (memoryBytes > MEMORY_LIMIT_BYTES && memory.size > 0) {
    const [oldKey, oldBuf] = memory.entries().next().value;
    memory.delete(oldKey);
    memoryBytes -= oldBuf.length;
  }
}

function recall(key) {
  const hit = memory.get(key);
  if (hit) {
    memory.delete(key);
    memory.set(key, hit);
    return hit;
  }
  try {
    const file = path.join(CACHE_DIR, `${key}.mp3`);
    if (fs.existsSync(file)) {
      const buffer = fs.readFileSync(file);
      remember(key, buffer);
      return buffer;
    }
  } catch { /* fall through to synthesis */ }
  return null;
}

async function synthesize(key, opts) {
  if (inflight.has(key)) return inflight.get(key);
  const job = edgeSynthesize(opts)
    .then((buffer) => {
      remember(key, buffer);
      fs.promises.writeFile(path.join(CACHE_DIR, `${key}.mp3`), buffer).catch(() => {});
      return buffer;
    })
    .finally(() => inflight.delete(key));
  inflight.set(key, job);
  return job;
}

// ---- simple per-IP rate limit (cache hits are free) ----
const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = Number(process.env.TTS_RATE_LIMIT || 90);
const hits = new Map();

function rateLimited(ip) {
  const now = Date.now();
  const entry = hits.get(ip);
  if (!entry || now - entry.start > WINDOW_MS) {
    hits.set(ip, { start: now, count: 1 });
    if (hits.size > 5000) hits.clear();
    return false;
  }
  entry.count += 1;
  return entry.count > MAX_PER_WINDOW;
}

router.get("/voices", (_req, res) => {
  res.json({ enabled: ENABLED, voices: Object.keys(VOICES), moods: Object.keys(MOODS) });
});

router.get("/", async (req, res) => {
  if (!ENABLED) return res.status(503).json({ error: "Neural voice disabled" });

  const text = String(req.query.text || "").replace(/\s+/g, " ").trim();
  if (text.length < 1) return res.status(400).json({ error: "text required" });
  if (text.length > MAX_TEXT) return res.status(413).json({ error: `text over ${MAX_TEXT} characters` });

  const lang = String(req.query.lang || "en").startsWith("de") ? "de" : "en";
  const character = VOICES[String(req.query.voice || "coach")] || VOICES.coach;
  const voice = character[lang];
  const prosody = MOODS[String(req.query.mood || "neutral")] || MOODS.neutral;

  const key = crypto
    .createHash("sha256")
    .update(`${voice}|${prosody.rate}|${prosody.pitch}|${text}`)
    .digest("hex")
    .slice(0, 40);

  let buffer = recall(key);
  if (!buffer) {
    if (rateLimited(req.ip)) return res.status(429).json({ error: "Too many voice requests" });
    try {
      buffer = await synthesize(key, { text, voice, rate: prosody.rate, pitch: prosody.pitch });
    } catch (error) {
      console.warn("[tts] synthesis failed:", error.message);
      return res.status(502).json({ error: "Voice service unavailable" });
    }
  }

  res.set({
    "Content-Type": "audio/mpeg",
    "Content-Length": String(buffer.length),
    // Same text + voice always gives the same audio, so browsers and CDNs can keep it.
    "Cache-Control": "public, max-age=31536000, immutable",
    ETag: `"${key}"`,
  });
  if (req.headers["if-none-match"] === `"${key}"`) return res.status(304).end();
  res.send(buffer);
});

module.exports = router;
