# AJAY ACADEMY PRO — शुरुआत कैसे करें

1. ZIP extract करें। `README.md` और `docs/FEATURE_STATUS.md` पहले पढ़ें (क्या बन गया, क्या नहीं — साफ़ लिखा है)।
2. `index.html` को double-click करके न खोलें; `npx serve .` या Firebase Hosting का इस्तेमाल करें।
3. **सबसे पहले Firestore का backup लें**, फिर rules/indexes publish करें: `firebase deploy --only firestore:rules,firestore:indexes,storage`
4. Authentication में Email/Password चालू करें। पहला account बनाकर Firestore में `users/{uid}.role = "admin"` खुद console से करें।
5. साइट खोलें → Admin → **Backup & data → Run migration** (पुराने content को free users को दिखाने के लिए ज़रूरी)।
6. AI, Payment, Push, Leaderboard, Certificate के लिए `functions/` deploy करना होगा (README में steps हैं)। बिना इसके बाकी सब चलेगा।
7. `js/config.js` में Razorpay Key ID (सिर्फ़ public) और VAPID key भरें। Secret keys कभी frontend में न डालें।

**ज़रूरी:** मैं आपके live Firebase पर कुछ deploy/test नहीं कर सकता था। Automated smoke test पास है, पर real Firebase, payment और AI का test आपको करना होगा।
