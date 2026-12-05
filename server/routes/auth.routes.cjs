// server/routes/auth.routes.cjs
// Child sign-in. The server checks the child's name + PIN against children_index
// (which browsers can no longer read) and returns a Firebase custom token.
// The token carries { tenantId, childId }, which firestore.rules use to let the
// child read their profile and save their own progress from any device.
//
//   POST /api/auth/child-login  { name, pin, classCode? }
//     200 { token, tenantId, profile }
//     401 { code: "invalid" }        wrong name or PIN
//     429 { code: "rate_limited" }   too many wrong tries
//     503 { code: "not_configured" } no Firebase Admin credentials on the server

const express = require("express");
const { getAdmin } = require("../lib/firebase-admin.cjs");
const { hashPin, verifyPin, verifyLegacyPin } = require("../lib/pin-hash.cjs");

const router = express.Router();

const normalizeName = (name) => String(name || "").trim().toLowerCase().replace(/\s+/g, " ");

// ---- brute-force protection: PINs are short, so limit wrong guesses ----
const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILS_PER_IP = Number(process.env.CHILD_LOGIN_MAX_FAILS_IP || 20);
const MAX_FAILS_PER_NAME = Number(process.env.CHILD_LOGIN_MAX_FAILS_NAME || 8);
const failures = new Map(); // key -> { count, start }

function failCount(key) {
  const entry = failures.get(key);
  if (!entry) return 0;
  if (Date.now() - entry.start > WINDOW_MS) {
    failures.delete(key);
    return 0;
  }
  return entry.count;
}

function recordFailure(key) {
  const entry = failures.get(key);
  if (!entry || Date.now() - entry.start > WINDOW_MS) failures.set(key, { count: 1, start: Date.now() });
  else entry.count += 1;
  if (failures.size > 20000) failures.clear();
}

// Strip secrets before a profile goes back to the browser.
function safeProfile(data) {
  const { password, passwordHash, pin, recoveryKey, ...rest } = data || {};
  return rest;
}

async function findIndexRecord(db, name, classCode) {
  const key = normalizeName(name);
  if (!key || key.includes("/")) return null;
  if (classCode) {
    const scoped = await db.doc(`children_index/${key}_${String(classCode).trim().toLowerCase()}`).get();
    if (scoped.exists) return scoped;
  }
  const plain = await db.doc(`children_index/${key}`).get();
  return plain.exists ? plain : null;
}

router.post("/child-login", async (req, res) => {
  const admin = getAdmin();
  if (!admin) return res.status(503).json({ code: "not_configured" });

  const { name, pin, classCode } = req.body || {};
  if (!name || !pin || String(pin).length > 64 || String(name).length > 80) {
    return res.status(400).json({ code: "invalid" });
  }

  const ipKey = `ip:${req.ip}`;
  const nameKey = `name:${normalizeName(name)}`;
  if (failCount(ipKey) >= MAX_FAILS_PER_IP || failCount(nameKey) >= MAX_FAILS_PER_NAME) {
    return res.status(429).json({ code: "rate_limited" });
  }

  try {
    const db = admin.firestore();
    const indexSnap = await findIndexRecord(db, name, classCode);
    const record = indexSnap?.data();

    let ok = false;
    if (record?.passwordHash) ok = verifyPin(pin, record.passwordHash);
    else if (record?.password) ok = verifyLegacyPin(pin, record.password);

    if (!ok || !record.tenantId || !record.childId) {
      recordFailure(ipKey);
      recordFailure(nameKey);
      return res.status(401).json({ code: "invalid" });
    }

    // Upgrade old records: store the hash and drop the readable password.
    if (!record.passwordHash && record.password) {
      const update = { passwordHash: hashPin(record.password), password: admin.firestore.FieldValue.delete() };
      if (record.profile?.password) update["profile.password"] = admin.firestore.FieldValue.delete();
      indexSnap.ref.update(update).catch((e) => console.warn("[child-login] could not upgrade record:", e.message));
    }

    // Use the live child profile (it has the latest progress), not the index snapshot.
    const childSnap = await db.doc(`tenants/${record.tenantId}/children/${record.childId}`).get();
    if (!childSnap.exists || childSnap.data().active === false) {
      return res.status(401).json({ code: "invalid" });
    }

    const uid = `child_${record.tenantId}_${record.childId}`.slice(0, 128);
    const token = await admin.auth().createCustomToken(uid, {
      tenantId: record.tenantId,
      childId: record.childId,
      childLogin: true,
    });

    failures.delete(nameKey);
    res.json({ token, tenantId: record.tenantId, profile: safeProfile({ ...childSnap.data(), id: record.childId }) });
  } catch (error) {
    console.error("[child-login] failed:", error.message);
    res.status(500).json({ code: "error" });
  }
});

router.get("/child-login/status", (_req, res) => {
  res.json({ configured: Boolean(getAdmin()) });
});

module.exports = router;
