// Optional CLI alternative to Admin → Backup & data → "Run migration".
// Adds isPremiumOnly:false to legacy content docs. Usage: GOOGLE_APPLICATION_CREDENTIALS=key.json node scripts/migrate-content.js
const admin = require('firebase-admin'); admin.initializeApp(); const db = admin.firestore();
(async () => { const s = await db.collection('content').get(); let n = 0, b = db.batch(), c = 0;
  for (const d of s.docs) { if (d.data().isPremiumOnly === undefined) { b.update(d.ref, { isPremiumOnly: false }); n++; if (++c === 400) { await b.commit(); b = db.batch(); c = 0; } } }
  if (c) await b.commit(); console.log(`Updated ${n} of ${s.size} documents.`); })();
