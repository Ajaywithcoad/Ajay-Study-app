/* Ajay Academy Pro — deploy-time configuration (NO secrets here; these values are public by design).
   Fill in only what you actually use. Everything else degrades gracefully with a clear message. */
window.AA_CONFIG = {
  functionsRegion: "asia-south1",   // must match REGION in functions/index.js
  vapidKey: "",                     // Firebase Console > Project settings > Cloud Messaging > Web Push certificates (public key)
  razorpayKeyId: "",                // Razorpay *Key ID* only (never the secret)
  supportEmail: "",                 // shown in Help & Support
  appCheckSiteKey: ""               // optional: reCAPTCHA v3 site key if you enable App Check
};
