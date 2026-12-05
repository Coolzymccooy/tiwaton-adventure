// server/index.cjs
const express = require("express");
const cors = require("cors");
const fs = require("fs");
const path = require("path");

const loadEnv = (envPath) => {
  if (!envPath) return;
  try {
    if (fs.existsSync(envPath)) {
      require("dotenv").config({ path: envPath });
    }
  } catch (error) {
    console.warn("[env] failed to load", envPath, error.message);
  }
};

loadEnv(path.join(__dirname, ".env"));
loadEnv(path.resolve(__dirname, "..", ".env"));

const app = express();
// Render sits behind a proxy; trust it so req.ip is the real client (used by the TTS rate limit).
app.set("trust proxy", 1);

// base64 images are big → increase limits
app.use(express.json({ limit: "30mb" }));
app.use(express.urlencoded({ extended: true, limit: "30mb" }));

// ---- CORS ----
const allowedOrigins = (process.env.CORS_ORIGIN || "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: (origin, cb) => {
      if (!origin) return cb(null, true);
      if (allowedOrigins.length === 0) return cb(null, true);
      return cb(null, allowedOrigins.includes(origin));
    },
    credentials: true,
  })
);

// ---- health ----
app.get("/api/health", (_, res) => res.json({ ok: true }));

// ---- routes ----
const aiRouter = require("./routes/ai.routes.cjs");
const syncRouter = require("./routes/sync.routes.cjs");
const insightsRouter = require("./routes/insights.routes.cjs");
const ttsRouter = require("./routes/tts.routes.cjs");
const authRouter = require("./routes/auth.routes.cjs");
app.use("/api/ai", aiRouter);
app.use("/api/sync", syncRouter);
app.use("/api/insights", insightsRouter);
app.use("/api/tts", ttsRouter);
app.use("/api/auth", authRouter);

// ---- global error handler ----
app.use((err, req, res, next) => {
  const status = err.status || 500;
  console.error("[server] error:", {
    status,
    message: err.message,
    stack: err.stack,
    path: req.path,
  });
  res.status(status).json({ error: err.message || "Server error" });
});

// Hash any plain-text child PINs left in children_index. Runs on every start
// (safe to repeat), so hosts without a shell, like Render's free plan, need no manual step.
function secureChildIndexOnStart() {
  if ((process.env.SECURE_CHILD_INDEX_ON_START || "true").toLowerCase() === "false") return;
  const { getAdmin } = require("./lib/firebase-admin.cjs");
  const admin = getAdmin();
  if (!admin) return;
  const { secureChildrenIndex } = require("./lib/secure-children-index.cjs");
  secureChildrenIndex(admin, { log: () => {} })
    .then(({ total, upgraded }) => console.log(`[child-index] ${upgraded} of ${total} sign-in records secured on start`))
    .catch((error) => console.warn("[child-index] could not secure records on start:", error.message));
}

// ---- listen ----
const port = Number(process.env.PORT || 3600);
app.listen(port, () => {
  console.log(`[backend] listening on http://localhost:${port}`);
  secureChildIndexOnStart();
  console.log("[backend] env:", {
    hasGemini: Boolean(process.env.GEMINI_API_KEY),
    cors: process.env.CORS_ORIGIN || "",
    nodeEnv: process.env.NODE_ENV || "",
  });
});
