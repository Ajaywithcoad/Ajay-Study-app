/* Ajay Academy Pro — Cloud Functions (Node 20, firebase-functions v2 API)
   Region must match js/config.js → functionsRegion.
   Secrets (set with `firebase functions:secrets:set NAME`):
     ANTHROPIC_API_KEY        — AI assistant (aiAssist)
     RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET — payments
   Nothing here has been run against your live project by the packager: deploy to a test project / emulator first. */
const { onCall, onRequest, HttpsError } = require('firebase-functions/v2/https');
const { onSchedule } = require('firebase-functions/v2/scheduler');
const { onDocumentCreated } = require('firebase-functions/v2/firestore');
const { setGlobalOptions } = require('firebase-functions/v2');
const { defineSecret } = require('firebase-functions/params');
const crypto = require('crypto');
const admin = require('firebase-admin');
admin.initializeApp();
const db = admin.firestore(); const FV = admin.firestore.FieldValue; const TS = admin.firestore.Timestamp;

const REGION = 'asia-south1';
setGlobalOptions({ region: REGION, maxInstances: 10 });
const ANTHROPIC_API_KEY = defineSecret('ANTHROPIC_API_KEY');
const RZP_ID = defineSecret('RAZORPAY_KEY_ID'), RZP_SECRET = defineSecret('RAZORPAY_KEY_SECRET'), RZP_WEBHOOK = defineSecret('RAZORPAY_WEBHOOK_SECRET');
const APPCHECK = process.env.ENFORCE_APPCHECK === 'true';
const callOpts = (extra = {}) => ({ enforceAppCheck: APPCHECK, ...extra });

/* ---------- helpers ---------- */
const need = req => { if (!req.auth) throw new HttpsError('unauthenticated', 'Login required.'); return req.auth.uid; };
const dayKey = (d = new Date()) => new Date(d.getTime() + 5.5 * 3600e3).toISOString().slice(0, 10);          // IST day
const weekKey = (d = new Date()) => { const t = new Date(d.getTime() + 5.5 * 3600e3); const day = (t.getUTCDay() + 6) % 7; t.setUTCDate(t.getUTCDate() - day); return t.toISOString().slice(0, 10); };
async function profile(uid) { const s = await db.collection('users').doc(uid).get(); if (!s.exists) throw new HttpsError('permission-denied', 'No profile.'); const p = s.data(); if (p.isBanned) throw new HttpsError('permission-denied', 'Account disabled.'); return p; }
const premiumActive = p => p.role === 'admin' || p.role === 'teacher' || (p.isPremium === true && (!p.premiumExpiry || p.premiumExpiry.toMillis() > Date.now()));
async function notify(uid, n) {
  await db.collection('users').doc(uid).collection('notifications').add({ read: false, createdAt: FV.serverTimestamp(), ...n });
  try {
    const u = (await db.collection('users').doc(uid).get()).data() || {}; const pref = (u.preferences || {}).notif || {}; if (pref[n.type] === false) return;
    const toks = (await db.collection('users').doc(uid).collection('fcmTokens').limit(10).get()).docs.map(d => d.data().token).filter(Boolean);
    if (toks.length) await admin.messaging().sendEachForMulticast({ tokens: toks, notification: { title: n.title, body: n.body || '' } });
  } catch (e) { console.warn('push failed', e.message); }
}

/* ---------- health ---------- */
exports.ping = onCall(callOpts(), req => { need(req); return { ok: true, region: REGION, time: Date.now() }; });

/* ---------- XP: server decides amounts, validates against stored data, dedupes by event id, daily cap ---------- */
const XP = { attempt: 20, lecture: 15, revision: 5, focus: 10 };
const DAILY_CAP = 300;
exports.awardXp = onCall(callOpts(), async req => {
  const uid = need(req); const { type, refId } = req.data || {};
  if (!XP[type] || typeof refId !== 'string' || !refId || refId.length > 80 || refId.includes('/')) throw new HttpsError('invalid-argument', 'Bad event.');
  const p = await profile(uid); const u = db.collection('users').doc(uid); let amount = XP[type];
  if (type === 'attempt') { const a = await u.collection('attempts').doc(refId).get(); if (!a.exists) throw new HttpsError('failed-precondition', 'Attempt not found.'); const d = a.data(); const tot = (d.correct || 0) + (d.wrong || 0); if (tot < 5) return { awarded: 0 }; amount = Math.min(50, 10 + Math.floor(Math.min(d.correct || 0, 60) / 2) + ((d.accuracy || 0) >= 80 ? 10 : 0)); }
  if (type === 'lecture') { const a = await u.collection('progress').doc(refId).get(); if (!a.exists || a.data().completed !== true) throw new HttpsError('failed-precondition', 'Lecture not completed.'); }
  if (type === 'revision') { const a = await u.collection('revisions').doc(refId).get(); if (!a.exists || a.data().done !== true) throw new HttpsError('failed-precondition', 'Revision not done.'); }
  if (type === 'focus') { const l = await u.collection('studyLog').doc(dayKey()).get(); const mins = (l.data() || {}).focusMin || 0; const used = (await u.collection('xpEvents').where('type', '==', 'focus').where('day', '==', dayKey()).get()).size; if (used >= Math.floor(mins / 25)) return { awarded: 0 }; }
  const evRef = u.collection('xpEvents').doc(`${type}_${refId}`), dRef = u.collection('xpDaily').doc(dayKey());
  const awarded = await db.runTransaction(async tx => {
    const [ev, dy, us] = await Promise.all([tx.get(evRef), tx.get(dRef), tx.get(u)]); if (ev.exists) return 0;
    const used = (dy.data() || {}).total || 0; const give = Math.max(0, Math.min(amount, DAILY_CAP - used)); if (give === 0) return 0;
    const xp = (us.data().xp || 0) + give; const wk = weekKey(); const w = us.data().weeklyXp || {}; const wxp = (w.week === wk ? w.xp || 0 : 0) + give;
    tx.set(evRef, { type, refId, amount: give, day: dayKey(), at: FV.serverTimestamp() }); tx.set(dRef, { total: (used + give) }, { merge: true });
    tx.update(u, { xp, level: Math.floor(Math.sqrt(xp / 100)) + 1, weeklyXp: { week: wk, xp: wxp } }); return give;
  });
  return { awarded };
});

/* ---------- AI assistant (provider key stays on the server) ---------- */
const MODES = {
  ask: 'Answer the student\'s question clearly and accurately for competitive-exam preparation.',
  simple: 'Explain the concept in very simple language with one everyday example, then a 2-line recap.',
  summary: 'Write a concise structured summary with the key points a student must remember.',
  notes: 'Create crisp revision notes: headings, bullet points, key terms, formulas and a mini checklist.',
  mcq: 'Create 5 practice MCQs with 4 options each, the correct answer and a one-line explanation for each.',
  flash: 'Create 8 flashcards. Format strictly as lines "Q: ..." then "A: ..." for every card.',
  plan: 'Suggest a realistic study plan based on what the student describes. Be specific and short.',
  evaluate: 'Evaluate this descriptive exam answer: structure, relevance, grammar, clarity, missing points, and an improved outline. Give a practice score out of 10 and state that it is NOT an official evaluation.',
  pdf: 'Answer ONLY from the provided document text. If the answer is not in it, say so.'
};
exports.aiAssist = onCall(callOpts({ secrets: [ANTHROPIC_API_KEY], timeoutSeconds: 90, memory: '512MiB' }), async req => {
  const uid = need(req); const p = await profile(uid); const { mode, prompt, context, language } = req.data || {};
  if (!MODES[mode] || typeof prompt !== 'string' || !prompt.trim() || prompt.length > 4000) throw new HttpsError('invalid-argument', 'Bad request.');
  const limit = p.role === 'admin' ? 1000 : premiumActive(p) ? 60 : 5; const ref = db.collection('users').doc(uid).collection('aiUsage').doc(dayKey());
  const used = await db.runTransaction(async tx => { const s = await tx.get(ref); const n = (s.data() || {}).n || 0; if (n >= limit) return -1; tx.set(ref, { n: n + 1 }, { merge: true }); return n + 1; });
  if (used < 0) throw new HttpsError('resource-exhausted', `Daily AI limit reached (${limit}). ${premiumActive(p) ? '' : 'Premium members get a higher limit.'}`);
  const lang = language === 'Hindi' ? 'Hindi (Devanagari)' : 'English';
  const system = `You are Ajay Academy's study assistant for Indian competitive exams. ${MODES[mode]} Reply in ${lang}. Be accurate; if unsure, say so. Do not claim to be an official examiner.`;
  const content = `${context ? 'Document / lecture text:\n' + String(context).slice(0, 14000) + '\n\n' : ''}Student input:\n${prompt}`;
  const r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': ANTHROPIC_API_KEY.value(), 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model: process.env.AI_MODEL || 'claude-sonnet-5-5', max_tokens: 1400, system, messages: [{ role: 'user', content }] }) });
  if (!r.ok) { await ref.set({ n: FV.increment(-1) }, { merge: true }); console.error('AI error', r.status, await r.text()); throw new HttpsError('unavailable', 'AI service error. Try again later.'); }
  const j = await r.json(); const text = (j.content || []).map(c => c.text || '').join('\n').trim();
  return { text, remaining: Math.max(0, limit - used) };
});

/* ---------- payments (Razorpay) ---------- */
async function grantPremium(uid, plan, payment) {
  const u = db.collection('users').doc(uid); const s = await u.get(); const cur = s.data().premiumExpiry && s.data().isPremium ? s.data().premiumExpiry.toMillis() : 0;
  const start = Math.max(Date.now(), cur); const exp = new Date(start + plan.days * 864e5);
  await u.update({ isPremium: true, premiumExpiry: TS.fromDate(exp) });
  await db.collection('adminLogs').add({ actorUid: 'system', actor: 'payments', action: 'grant_premium_payment', details: { uid, plan: plan.id, paymentId: payment }, at: FV.serverTimestamp() });
  await notify(uid, { type: 'premium', title: 'Premium activated', body: `${plan.name} active until ${exp.toLocaleDateString('en-IN')}` });
}
async function settle(orderId, paymentId, amountPaise) {
  const ref = db.collection('payments').doc(orderId);
  const res = await db.runTransaction(async tx => { const s = await tx.get(ref); if (!s.exists) return null; const d = s.data(); if (d.status === 'paid') return { done: true }; if (amountPaise != null && Math.round(d.amount * 100) !== amountPaise) throw new Error('amount mismatch'); tx.update(ref, { status: 'paid', paymentId, paidAt: FV.serverTimestamp() }); return { d }; });
  if (!res || res.done) return !!res; const d = res.d; const plans = (await db.collection('settings').doc('plans').get()).data() || {}; const plan = (plans.plans || []).find(x => x.id === d.planId); if (!plan) throw new Error('plan missing');
  await grantPremium(d.uid, plan, paymentId); if (d.coupon) await db.collection('coupons').doc(d.coupon).update({ used: FV.increment(1) }).catch(() => null); return true;
}
exports.createOrder = onCall(callOpts({ secrets: [RZP_ID, RZP_SECRET] }), async req => {
  const uid = need(req); const p = await profile(uid); const { planId, coupon } = req.data || {};
  const plans = ((await db.collection('settings').doc('plans').get()).data() || {}).plans || []; const plan = plans.find(x => x.id === planId);
  if (!plan || plan.price == null) throw new HttpsError('invalid-argument', 'Plan not available.');
  let price = Number(plan.price), couponId = null;
  if (coupon) { const c = await db.collection('coupons').doc(String(coupon).trim().toUpperCase()).get(); const d = c.data();
    if (!c.exists || !d.active || (d.expiresAt && d.expiresAt.toMillis() < Date.now()) || (d.maxUses && (d.used || 0) >= d.maxUses)) throw new HttpsError('failed-precondition', 'Coupon is not valid.'); price = Math.max(1, Math.round(price * (100 - Math.min(90, d.percent || 0)) / 100)); couponId = c.id; }
  const r = await fetch('https://api.razorpay.com/v1/orders', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Basic ' + Buffer.from(RZP_ID.value() + ':' + RZP_SECRET.value()).toString('base64') }, body: JSON.stringify({ amount: price * 100, currency: 'INR', receipt: `${uid.slice(0, 10)}_${Date.now()}`, notes: { uid, planId } }) });
  if (!r.ok) { console.error('razorpay', await r.text()); throw new HttpsError('unavailable', 'Payment gateway error.'); }
  const o = await r.json(); await db.collection('payments').doc(o.id).set({ uid, email: p.email || '', planId, planName: plan.name, amount: price, coupon: couponId, status: 'created', orderId: o.id, createdAt: FV.serverTimestamp() });
  return { orderId: o.id, amount: o.amount, currency: o.currency, planName: plan.name };
});
exports.verifyPayment = onCall(callOpts({ secrets: [RZP_SECRET] }), async req => {
  const uid = need(req); const { orderId, paymentId, signature } = req.data || {}; if (![orderId, paymentId, signature].every(x => typeof x === 'string')) throw new HttpsError('invalid-argument', 'Bad data.');
  const exp = crypto.createHmac('sha256', RZP_SECRET.value()).update(orderId + '|' + paymentId).digest('hex'); const a = Buffer.from(exp), b = Buffer.from(signature);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) throw new HttpsError('permission-denied', 'Signature mismatch.');
  const o = await db.collection('payments').doc(orderId).get(); if (!o.exists || o.data().uid !== uid) throw new HttpsError('permission-denied', 'Order not yours.');
  await settle(orderId, paymentId, null); return { ok: true };
});
exports.razorpayWebhook = onRequest({ secrets: [RZP_WEBHOOK] }, async (req, res) => {
  const sig = req.get('X-Razorpay-Signature') || ''; const exp = crypto.createHmac('sha256', RZP_WEBHOOK.value()).update(req.rawBody).digest('hex');
  const a = Buffer.from(exp), b = Buffer.from(sig); if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return res.status(400).send('bad signature');
  try { const ev = req.body; const pay = ev.payload && ev.payload.payment && ev.payload.payment.entity;
    if (ev.event === 'payment.captured' || ev.event === 'order.paid') { const ent = pay || {}; await settle(ent.order_id || (ev.payload.order && ev.payload.order.entity.id), ent.id, ent.amount); }
    else if (ev.event === 'payment.failed' && pay) await db.collection('payments').doc(pay.order_id).set({ status: 'failed', failedAt: FV.serverTimestamp(), reason: (pay.error_description || '').slice(0, 200) }, { merge: true });
    res.send('ok'); } catch (e) { console.error(e); res.status(500).send('error'); }
});

/* ---------- certificates ---------- */
exports.issueCertificate = onCall(callOpts(), async req => {
  const uid = need(req); const p = await profile(uid); const { exam, subject, chapter } = req.data || {}; if (![exam, subject, chapter].every(x => typeof x === 'string' && x)) throw new HttpsError('invalid-argument', 'Bad data.');
  const items = (await db.collection('content').where('cat', '==', exam).where('sub', '==', subject).get()).docs.filter(d => d.data().chap === chapter && ['Lecture', 'OneShot'].includes(d.data().sec));
  if (!items.length) throw new HttpsError('failed-precondition', 'No lectures found for this chapter.');
  const prog = await Promise.all(items.map(d => db.collection('users').doc(uid).collection('progress').doc(d.id).get())); if (!prog.every(s => s.exists && s.data().completed === true)) throw new HttpsError('failed-precondition', 'Complete every lecture in the chapter first.');
  const key = crypto.createHash('sha1').update([uid, exam, subject, chapter].join('|')).digest('hex').slice(0, 10).toUpperCase(); const ref = db.collection('certificates').doc('AA-' + key);
  const s = await ref.get(); if (s.exists) return { id: ref.id }; await ref.set({ uid, name: p.name || '', course: `${exam} › ${subject} › ${chapter}`, issuedAt: FV.serverTimestamp() }); return { id: ref.id };
});
exports.verifyCertificate = onCall(callOpts(), async req => {
  const id = String((req.data || {}).id || '').trim().toUpperCase(); if (!/^AA-[A-F0-9]{10}$/.test(id)) return { valid: false };
  const s = await db.collection('certificates').doc(id).get(); if (!s.exists) return { valid: false }; const d = s.data(); return { valid: true, name: d.name, course: d.course, date: d.issuedAt.toDate().toLocaleDateString('en-IN') };
});

/* ---------- account deletion ---------- */
exports.deleteMyAccount = onCall(callOpts({ timeoutSeconds: 300 }), async req => {
  const uid = need(req);
  await admin.firestore().recursiveDelete(db.collection('users').doc(uid));
  for (const c of ['doubts']) { const q = await db.collection(c).where('ownerUid', '==', uid).get(); await Promise.all(q.docs.map(d => admin.firestore().recursiveDelete(d.ref))); }
  try { await admin.storage().bucket().deleteFiles({ prefix: `users/${uid}/` }); await admin.storage().bucket().deleteFiles({ prefix: `doubts/${uid}/` }); } catch (e) { console.warn(e.message); }
  await admin.auth().deleteUser(uid); return { ok: true };
});

/* ---------- scheduled jobs ---------- */
exports.refreshLeaderboard = onSchedule({ schedule: 'every 60 minutes', timeZone: 'Asia/Kolkata' }, async () => {
  const pick = d => { const x = d.data(); return { uid: d.id, name: (x.name || 'Student').split(' ')[0] + ' ' + ((x.name || '').split(' ')[1] || '').slice(0, 1), xp: x.xp || 0, level: x.level || 1, hide: !!(x.profileData && x.profileData.hideFromLeaderboard) }; };
  const all = (await db.collection('users').orderBy('xp', 'desc').limit(120).get()).docs.map(pick).filter(e => !e.hide && e.xp > 0).slice(0, 50).map(({ hide, ...e }) => e);
  await db.collection('leaderboards').doc('alltime').set({ entries: all, updatedAt: FV.serverTimestamp() });
  const wk = weekKey(); const wsnap = await db.collection('users').where('weeklyXp.week', '==', wk).orderBy('weeklyXp.xp', 'desc').limit(120).get();
  const weekly = wsnap.docs.map(d => ({ ...pick(d), xp: d.data().weeklyXp.xp })).filter(e => !e.hide).slice(0, 50).map(({ hide, ...e }) => e);
  await db.collection('leaderboards').doc('weekly').set({ entries: weekly, week: wk, updatedAt: FV.serverTimestamp() });
});
exports.publishScheduledDrafts = onSchedule({ schedule: 'every 15 minutes', timeZone: 'Asia/Kolkata' }, async () => {
  const snap = await db.collection('contentDrafts').where('publishAt', '<=', TS.now()).limit(300).get(); const due = snap.docs.filter(d => d.data().status === 'draft'); if (!due.length) return;
  const b = db.batch(); due.forEach(d => { const { status, createdBy, publishAt, ...rest } = d.data(); b.set(db.collection('content').doc(), { ...rest, order: rest.order || Date.now(), scheduledPublish: true }); b.delete(d.ref); }); await b.commit();
});
exports.dailyReminders = onSchedule({ schedule: '0 17 * * *', timeZone: 'Asia/Kolkata' }, async () => {
  const soon = TS.fromMillis(Date.now() + 3 * 864e5); const exp = await db.collection('users').where('isPremium', '==', true).where('premiumExpiry', '<=', soon).limit(300).get();
  for (const d of exp.docs) { if (d.data().premiumExpiry.toMillis() > Date.now()) await notify(d.id, { type: 'premium', title: 'Premium expires soon', body: `Your premium ends on ${d.data().premiumExpiry.toDate().toLocaleDateString('en-IN')}. Renew to keep access.` }); }
  const recent = await db.collection('users').where('lastActive', '>=', TS.fromMillis(Date.now() - 14 * 864e5)).limit(500).get();
  for (const d of recent.docs) { const pref = (d.data().preferences || {}).notif || {}; if (pref.goal === false) continue; await notify(d.id, { type: 'goal', title: 'Time to study 📚', body: 'Reach today\'s goals and keep your streak alive.' }); }
});

/* ---------- triggers ---------- */
exports.onDoubtComment = onDocumentCreated('doubts/{id}/comments/{cid}', async e => {
  const c = e.data.data(); const d = (await db.collection('doubts').doc(e.params.id).get()).data(); if (!d || d.ownerUid === c.ownerUid) return;
  await notify(d.ownerUid, { type: 'doubts', title: 'New reply to your doubt', body: `${c.authorName || 'Someone'}: ${String(c.text).slice(0, 100)}` });
  if (c.isStaff) await db.collection('doubts').doc(e.params.id).update({ answered: true }).catch(() => null);
});
exports.onAnnouncement = onDocumentCreated('announcements/{id}', async e => { const a = e.data.data(); try { await admin.messaging().send({ topic: 'all', notification: { title: a.title || 'Ajay Academy', body: String(a.message || '').slice(0, 140) } }); } catch (x) { console.warn(x.message); } });
exports.onTokenAdded = onDocumentCreated('users/{uid}/fcmTokens/{id}', async e => { try { await admin.messaging().subscribeToTopic(e.data.data().token, 'all'); } catch (x) { console.warn(x.message); } });
