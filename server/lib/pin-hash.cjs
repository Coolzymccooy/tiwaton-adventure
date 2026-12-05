// server/lib/pin-hash.cjs
// Child PINs are stored as PBKDF2-SHA256 hashes: "pbkdf2$<iterations>$<salt b64>$<hash b64>".
// services/pin-hash.ts produces the same format in the browser (Web Crypto), so
// parents can write hashed PINs directly and the server can verify them.
// PINs are compared case-insensitively, as the app always has.

const crypto = require("crypto");

const ITERATIONS = 100_000;
const KEY_LENGTH = 32;

const normalizePin = (pin) => String(pin ?? "").trim().toLowerCase();

function hashPin(pin) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.pbkdf2Sync(normalizePin(pin), salt, ITERATIONS, KEY_LENGTH, "sha256");
  return `pbkdf2$${ITERATIONS}$${salt.toString("base64")}$${hash.toString("base64")}`;
}

function verifyPin(pin, stored) {
  const parts = String(stored || "").split("$");
  if (parts.length !== 4 || parts[0] !== "pbkdf2") return false;
  const iterations = Number(parts[1]);
  if (!Number.isInteger(iterations) || iterations < 1000 || iterations > 2_000_000) return false;
  const salt = Buffer.from(parts[2], "base64");
  const expected = Buffer.from(parts[3], "base64");
  const actual = crypto.pbkdf2Sync(normalizePin(pin), salt, iterations, expected.length, "sha256");
  return expected.length > 0 && crypto.timingSafeEqual(actual, expected);
}

/** Constant-time check for records that still hold a plain-text password. */
function verifyLegacyPin(pin, plain) {
  const a = crypto.createHash("sha256").update(normalizePin(pin)).digest();
  const b = crypto.createHash("sha256").update(normalizePin(plain)).digest();
  return crypto.timingSafeEqual(a, b);
}

module.exports = { hashPin, verifyPin, verifyLegacyPin, normalizePin };
