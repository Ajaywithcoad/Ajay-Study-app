# Ajay Academy Pro — merged final project

This package merges all the files you uploaded into one project:

* **Base = the newer package** (`index.html`, `script.js`, `EXAM_MENTOR.html`, rules). The older copies (`index_1.html`, `Script.js`, `EXAM_MENTOR_1.html`, old `Style.css`, old `Sw.js`) were compared; the newer files already contained everything in them, so they were not duplicated. The old `Style.css` (your original design) is kept as `style.css` with the new styles appended.
* **Missing files that your `index.html` referenced were created**: `js/academy-features.js`, `functions/index.js`, `style.css` additions, icons. `NEET_ATTENDENCE.html` and `logo.png` were not in your upload — the EXAM_MENTOR page replaces the attendance page, and the service worker no longer requires them.
* Existing data model kept: `content` fields (`cat, sub, sec, chap, lang, title, link, notes, dpp, order, isPremiumOnly`) and `users/{uid}/…` subcollections. No collections renamed.

> **Honest status:** the code was syntax-checked and run through an automated smoke test with a *fake* Firebase (`tests/smoke.js`: all 19 student hubs, all 12 admin tabs, the 4 question types, shuffle, resume state, results). It was **not** deployed or tested against your real Firebase project, a payment gateway or an AI provider. See `docs/FEATURE_STATUS.md` for what is complete, what needs setup, and what is not built (e.g. live classes, signed video streaming, in-app PDF annotation).

## What changed in the existing code (bug fixes)
1. Free students could not use **search** (an unfiltered Firestore query is denied by the rules) → fixed.
2. YouTube **playlist import stopped at 50 videos** → now paginates (up to 500).
3. A brand-new/banned user could not read their own profile document under the old rules → fixed (clear "account disabled" flow).
4. `admin()` rules allowed any admin write to anything and had no audit → now every sensitive action writes `adminLogs`; teacher role added with draft-only uploads.
5. `isPremiumOnly` missing on old content hid it from free users → Admin → Backup & data → **Run migration** (or `scripts/migrate-content.js`).
6. Service worker cached wrong paths (`/logo.png`, `/NEET_ATTENDENCE.html`) → rewritten with offline fallback.

## Setup (in order)
1. **Back up Firestore first** (`gcloud firestore export gs://BUCKET/backups/$(date +%F)`).
2. Firebase Console → Authentication → enable **Email/Password**.
3. Publish rules + indexes: `firebase deploy --only firestore:rules,firestore:indexes,storage`. Test with the Emulator Suite first.
4. Make yourself admin: sign up normally, then in Firestore `users/{your-uid}` set `role` = `admin` (console only — never from the app).
5. Open the site → Admin Control Center → **Backup & data → Run migration**, then **Plans & exams** to set marking schemes and plan prices.
6. (Optional but recommended) Cloud Functions: Node 20, Blaze plan.
   ```
   cd functions && npm install
   firebase functions:secrets:set ANTHROPIC_API_KEY          # AI assistant
   firebase functions:secrets:set RAZORPAY_KEY_ID            # payments
   firebase functions:secrets:set RAZORPAY_KEY_SECRET
   firebase functions:secrets:set RAZORPAY_WEBHOOK_SECRET
   firebase deploy --only functions
   ```
   Region is `asia-south1`; keep it identical in `js/config.js`. Razorpay webhook URL: the `razorpayWebhook` function URL, events `payment.captured`, `order.paid`, `payment.failed`.
7. `js/config.js`: add `razorpayKeyId` (public Key ID only) and, for push, the Web-Push `vapidKey`.
8. Google Cloud → restrict the Firebase web API key to your domains. Set **App Check** later and then `ENFORCE_APPCHECK=true` in `functions/.env`.
9. Deploy: `firebase deploy --only hosting` or drag the folder to Netlify (publish dir `.`; `netlify.toml` included). Serve over HTTPS — never `file://`.

## What works without Cloud Functions
Everything except: AI assistant, XP awards, leaderboards, online payments, certificates, account self-deletion, scheduled publishing/reminders, push. Admins can still grant premium manually from Admin → Students.

## Admin / teacher guide
* **Upload tab** — the original uploader (single item, bulk JSON, YouTube playlist) plus: draft/schedule, premium flag, topic, difficulty, year, section, question type, marks.
* **Content** — browse by exam/subject, drag to reorder, edit with history, archive/restore, rename chapter, premium toggle per chapter, approve teacher drafts.
* **Question bank** — import JSON/CSV/Excel with validation preview and duplicate skipping; export; per-question analytics; random paper builder.
* **Students** — search/filter, premium days, ban, role (teacher + assigned exams), bulk actions, per-student progress, export, reset.
* **Website** — maintenance mode, feature switches, announcements, banners, FAQ, testimonials, contact/footer/SEO, privacy & terms text (replace the template text with reviewed text).
* **Plans & exams** — plan prices (server-enforced), coupons, marking/cutoffs per exam.

### Question formats
JSON array or CSV header: `q,a,b,c,d,ans,expl,type,topic,difficulty,year,section,marks,negativeMarks,tolerance,image,chap`
`type`: `mcq` (ans a–d) · `msq` (ans `a,c`) · `nat` (ans number, optional `tolerance`) · `tf` (ans true/false).

## Security model (summary)
Students can edit only name/goals/preferences/profile data. `role`, `isPremium`, `premiumExpiry`, `isBanned`, `xp`, `level` can only be changed by an admin (rules) or Cloud Functions (Admin SDK). Premium is activated only after a server-verified payment. API keys live only in Functions secrets. **Known limit:** premium *video/PDF links* are hidden from non-premium users by Firestore rules, but once a premium user has a YouTube/Drive link they can share it; true protection needs signed, short-lived streaming (Cloud Storage signed URLs or a video host with tokens) — not included.

## Tests
`cd tests && npm install && node smoke.js` — see `BUILD_VALIDATION.txt` for the last run. Manual acceptance checklist: register → login → logout → reset password → dashboard → open lecture (resume works) → take mock (refresh mid-test, resume) → wrong answers in Mistake Bank → notes/flashcards → doubt with attachment → admin grant premium → free vs premium content → mobile layout → airplane mode (offline page) → Emulator rules tests for student vs admin vs teacher.

## Backups
`gcloud firestore export` on a schedule (Cloud Scheduler) for full backups; Admin → Backup exports site content as JSON.
