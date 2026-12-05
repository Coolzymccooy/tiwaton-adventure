#!/usr/bin/env node
// One-off: replace plain-text child PINs in children_index with hashes.
// The server also does this automatically each time it starts with
// FIREBASE_SERVICE_ACCOUNT set, so you normally don't need to run this.
//
//   node server/scripts/secure-children-index.cjs --dry-run   # report only
//   node server/scripts/secure-children-index.cjs             # apply

const path = require("path");
const fs = require("fs");
for (const envPath of [path.join(__dirname, "..", ".env"), path.join(__dirname, "..", "..", ".env")]) {
  if (fs.existsSync(envPath)) require("dotenv").config({ path: envPath });
}

const { getAdmin } = require("../lib/firebase-admin.cjs");
const { secureChildrenIndex } = require("../lib/secure-children-index.cjs");

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const admin = getAdmin();
  if (!admin) {
    console.error("No Firebase Admin credentials. Set FIREBASE_SERVICE_ACCOUNT first.");
    process.exit(1);
  }
  const { total, upgraded, alreadySafe } = await secureChildrenIndex(admin, { dryRun });
  console.log(`\n${total} records: ${upgraded} ${dryRun ? "to secure" : "secured"}, ${alreadySafe} already safe.`);
}

main().catch((error) => { console.error(error); process.exit(1); });
