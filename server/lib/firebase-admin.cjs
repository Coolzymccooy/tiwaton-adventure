// server/lib/firebase-admin.cjs
// Firebase Admin is only needed for child sign-in. If no credentials are set,
// getAdmin() returns null and the child-login route answers 503, so the app
// keeps using its old sign-in path until the server is configured.
//
// Set FIREBASE_SERVICE_ACCOUNT to the service-account JSON (raw or base64).
// For local tests against the emulators, FIRESTORE_EMULATOR_HOST +
// FIREBASE_AUTH_EMULATOR_HOST + GCLOUD_PROJECT are enough.

let cached; // undefined = not tried yet, null = not configured

function parseServiceAccount(raw) {
  const text = raw.trim().startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8");
  const json = JSON.parse(text);
  if (json.private_key) json.private_key = json.private_key.replace(/\\n/g, "\n");
  return json;
}

function getAdmin() {
  if (cached !== undefined) return cached;
  try {
    const admin = require("firebase-admin");
    const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
    const usingEmulators = Boolean(process.env.FIRESTORE_EMULATOR_HOST && process.env.FIREBASE_AUTH_EMULATOR_HOST);

    if (raw) {
      const credentials = parseServiceAccount(raw);
      admin.initializeApp({ credential: admin.credential.cert(credentials), projectId: credentials.project_id });
    } else if (usingEmulators) {
      admin.initializeApp({ projectId: process.env.GCLOUD_PROJECT || "demo-tiwaton" });
    } else {
      cached = null;
      return cached;
    }
    cached = admin;
    console.log("[firebase-admin] ready for child sign-in");
  } catch (error) {
    console.error("[firebase-admin] could not start:", error.message);
    cached = null;
  }
  return cached;
}

module.exports = { getAdmin };
