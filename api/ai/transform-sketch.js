// Vercel function: kid-safe AI images through Cloudflare Workers AI.
//
// One endpoint, three modes:
//   transform – turn a sketch into a bright 3D-style picture (needs imageDataUrl)
//   cleanup   – redraw a sketch as clean line art (needs imageDataUrl)
//   coloring  – draw a colouring page from a topic (needs topic)
//
// Uses FLUX.2 [klein] (multipart form-data, input images under 512x512).
// The older Stable Diffusion img2img and Dreamshaper models were retired by
// Cloudflare in 2026 and now answer 403 "account is not allowed".

const MODELS = [
  "@cf/black-forest-labs/flux-2-klein-4b",
  "@cf/black-forest-labs/flux-2-klein-9b",
];
const REQUEST_TIMEOUT_MS = 50_000;
const MAX_IMAGE_DATA_URL_LENGTH = 6_000_000;
const MAX_TOPIC_LENGTH = 200;

const SAFE =
  " Child-friendly, cheerful and wholesome. No text, no watermark, nothing scary or violent.";

const PROMPTS = {
  transform:
    "Turn this child's sketch into a polished, bright, colourful 3D cartoon illustration. " +
    "Keep the same subject, shapes, layout and colours the child drew, on a clean light background." +
    SAFE,
  cleanup:
    "Redraw this child's sketch as clean black-and-white cartoon line art with thick, smooth outlines " +
    "on a plain white background. Keep the same subject and layout. No shading, no colour." +
    SAFE,
  coloring: (topic) =>
    `A simple colouring page for young children showing ${topic}. ` +
    "Thick clean black outlines on a plain white background, large open areas to colour in, no shading, no colour." +
    SAFE,
};

const ALLOWED_ORIGINS = [
  "https://tiwaton.segunalabi.co.uk",
  "https://tiwaton-adventure.vercel.app",
  "http://localhost:5173",
  "http://localhost:3000",
];

function applyCors(req, res) {
  const origin = String(req.headers.origin || "");
  const allowed =
    ALLOWED_ORIGINS.includes(origin) || /^https:\/\/tiwaton-adventure-[\w-]+\.vercel\.app$/.test(origin);
  if (allowed) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    res.setHeader("Access-Control-Allow-Credentials", "true");
  }
}

function getCloudflareConfig() {
  const accountId = String(process.env.CLOUDFLARE_ACCOUNT_ID || "").trim();
  const token = String(
    process.env.CLOUDFLARE_WORKERS_AI_TOKEN ||
      process.env.CLOUDFLARE_AI_API_TOKEN ||
      process.env.CLOUDFLARE_API_TOKEN ||
      ""
  ).trim();
  return accountId && token ? { accountId, token } : null;
}

function parseImageDataUrl(value) {
  if (typeof value !== "string" || value.length > MAX_IMAGE_DATA_URL_LENGTH) return null;
  const match = value.match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=\s]+)$/);
  if (!match) return null;
  return { mime: match[1], bytes: Buffer.from(match[2].replace(/\s/g, ""), "base64") };
}

function cleanTopic(value) {
  return String(value || "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/[^\p{L}\p{N} ,.'-]/gu, "")
    .trim()
    .slice(0, MAX_TOPIC_LENGTH);
}

async function runModel(config, model, { prompt, image }, signal) {
  const form = new FormData();
  form.append("prompt", prompt);
  form.append("width", "512");
  form.append("height", "512");
  if (image) {
    const ext = image.mime.split("/")[1];
    form.append("input_image_0", new Blob([image.bytes], { type: image.mime }), `sketch.${ext}`);
  }

  const url =
    `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(config.accountId)}` +
    `/ai/run/${model}`;
  const response = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${config.token}` },
    body: form,
    signal,
  });

  if (!response.ok) {
    const details = (await response.text().catch(() => "")).slice(0, 400);
    const err = new Error(`Cloudflare ${model} failed: ${response.status}`);
    err.status = response.status;
    err.details = details;
    throw err;
  }

  const contentType = String(response.headers.get("content-type") || "").toLowerCase();
  if (contentType.includes("application/json")) {
    const payload = await response.json();
    const image64 = payload?.result?.image || payload?.image;
    if (!image64) throw Object.assign(new Error("AI returned no image"), { status: 502 });
    if (/^data:image\//.test(image64)) return image64;
    return `data:image/jpeg;base64,${image64}`;
  }

  const bytes = Buffer.from(await response.arrayBuffer());
  if (!bytes.length) throw Object.assign(new Error("AI returned an empty image"), { status: 502 });
  return `data:${contentType.split(";")[0] || "image/png"};base64,${bytes.toString("base64")}`;
}

module.exports = async function handler(req, res) {
  applyCors(req, res);
  res.setHeader("Cache-Control", "no-store");

  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST, OPTIONS");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const config = getCloudflareConfig();
  if (!config) return res.status(503).json({ error: "AI image service is not configured" });

  let body = req.body;
  try {
    if (typeof body === "string") body = JSON.parse(body);
  } catch {
    return res.status(400).json({ error: "Invalid JSON" });
  }

  const mode = ["transform", "cleanup", "coloring"].includes(body?.mode) ? body.mode : "transform";
  let job;
  if (mode === "coloring") {
    const topic = cleanTopic(body?.topic);
    if (!topic) return res.status(400).json({ error: "A topic is required" });
    job = { prompt: PROMPTS.coloring(topic) };
  } else {
    const image = parseImageDataUrl(body?.imageDataUrl);
    if (!image) return res.status(400).json({ error: "A valid PNG, JPEG, or WebP image is required" });
    job = { prompt: PROMPTS[mode], image };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  let lastError = null;

  try {
    for (const model of MODELS) {
      try {
        const imageDataUrl = await runModel(config, model, job, controller.signal);
        return res.status(200).json({ imageDataUrl, provider: "cloudflare", model });
      } catch (error) {
        lastError = error;
        if (error?.name === "AbortError") break;
        console.error("[ai] Cloudflare image request failed", {
          mode,
          model,
          status: error.status,
          details: error.details,
        });
        // Quota is account-wide, so another model will not help.
        if (error.status === 429) break;
      }
    }
  } finally {
    clearTimeout(timer);
  }

  if (lastError?.name === "AbortError") {
    return res.status(504).json({ error: "AI image request timed out" });
  }
  if (lastError?.status === 429) {
    return res.status(429).json({ error: "AI image quota is temporarily exhausted" });
  }
  return res.status(502).json({ error: "AI image request failed" });
};

module.exports.config = { maxDuration: 60 };
