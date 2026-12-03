/* ============================================================
   Dokanly — Firebase config (YOUR own Google account)
   1. Go to https://console.firebase.google.com
   2. Create project -> Add app -> Web (</>) -> copy the config
   3. Paste it below, replacing the PASTE_ values.
   4. In Firebase console enable: Authentication (Email/Password + Google),
      Firestore Database, and Storage.
   5. Paste the Firestore rules from docs/SETUP-GUIDE.md
   Until you paste a real config, Dokanly works fully offline on this
   device in Local mode. After pasting, phone + web share the same data
   in real time.
   ============================================================ */
window.DOKANLY_FIREBASE_CONFIG = {
  apiKey: "PASTE_YOUR_API_KEY",
  authDomain: "PASTE_YOUR_PROJECT.firebaseapp.com",
  projectId: "PASTE_YOUR_PROJECT",
  storageBucket: "PASTE_YOUR_PROJECT.appspot.com",
  messagingSenderId: "PASTE_YOUR_SENDER_ID",
  appId: "PASTE_YOUR_APP_ID",
  shopId: "bagbul-bastralay"
};
