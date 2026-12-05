// server/lib/secure-children-index.cjs
// Replace plain-text child PINs in children_index with hashes. Safe to run any
// number of times: records that are already hashed are left alone.

const { hashPin } = require("./pin-hash.cjs");

async function secureChildrenIndex(admin, { dryRun = false, log = console.log } = {}) {
  const db = admin.firestore();
  const snap = await db.collection("children_index").get();
  let upgraded = 0;
  let alreadySafe = 0;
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
    log(`${dryRun ? "[dry run] would secure" : "securing"} ${docSnap.id}`);
    if (!dryRun) {
      batch.update(docSnap.ref, update);
      if (++pending === 400) { await batch.commit(); batch = db.batch(); pending = 0; }
    }
  }
  if (!dryRun && pending) await batch.commit();
  return { total: snap.size, upgraded, alreadySafe };
}

module.exports = { secureChildrenIndex };
