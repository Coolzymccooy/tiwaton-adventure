#!/usr/bin/env node
// One-off: replace plain-text child PINs in children_index with hashes.
// Run once after the server has FIREBASE_SERVICE_ACCOUNT, and BEFORE publishing
// the new firestore.rules (they reject index records that still hold `password`).
//
//   node server/scripts/secure-children-index.cjs --dry-run   # report only
//   node server/scripts/secure-children-index.cjs             # apply
//
// Reads credentials the same way as the server (server/.env or the environment).

const path = require("path");
const fs = require("fs");
for (const envPath of [path.join(__dirname, "..", ".env"), path.join(__dirname, "..", "..", ".env")]) {
  if (fs.existsSync(envPath)) require("dotenv").config({ path: envPath });
}

const { getAdmin } = require("../lib/firebase-admin.cjs");
const { hashPin } = require("../lib/pin-hash.cjs");

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const admin = getAdmin();
  if (!admin) {
    console.error("No Firebase Admin credentials. Set FIREBASE_SERVICE_ACCOUNT first.");
    process.exit(1);
  }
  const db = admin.firestore();
  const snap = await db.collection("children_index").get();
  let upgraded = 0, alreadySafe = 0;

  let batch = db.batch();
  let pending = 0;
  for (const docSnap of snap.docs) {
    const data = docSnap.data();
    const hasPlain = typeof data.password === "string" || typeof data.profile?.password === "string";
    if (!hasPlain) { alreadySafe++; continue; }

    const update = { password: admin.firestore.FieldValue.delete() };
    if (!data.passwordHash) update.passwordHash = hashPin(data.password || data.profile?.password || "123");
    if (data.profile && "password" in data.profile) update["profile.password"] = admin.firestore.FieldValue.delete();
    upgraded++;
    console.log(`${dryRun ? "[dry run] would secure" : "securing"} ${docSnap.id}`);
    if (!dryRun) {
      batch.update(docSnap.ref, update);
      if (++pending === 400) { await batch.commit(); batch = db.batch(); pending = 0; }
    }
  }
  if (!dryRun && pending) await batch.commit();
  console.log(`\n${snap.size} records: ${upgraded} ${dryRun ? "to secure" : "secured"}, ${alreadySafe} already safe.`);
}

main().catch((error) => { console.error(error); process.exit(1); });
