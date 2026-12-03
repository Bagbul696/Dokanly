# Dokanly — Setup Guide (BAGBUL BASTRALAY)

Dokanly is your own shop management app: Android APK + web app + online store website, all sharing the same data. You own the code and the data.

## What you received
- `dokanly.apk` — installable Android app (if included in this package)
- `www/` — the web app / PWA source (same app, runs in any browser)
- `android/` — full Android source (Capacitor)
- `tests/` — automated tests + `sample-products.xlsx` to try Excel import
- This guide

## Step 1 — Try it immediately (no setup)
1. Install `dokanly.apk` on your Android phone (allow "install from unknown sources" if asked), OR open `www/index.html` in a browser, OR host `www/` free (Step 4).
2. First screen: create the **Owner** account (your name, mobile 9734984453, a password). Shop name is prefilled: BAGBUL BASTRALAY.
3. The product list starts **empty**. Add products one by one, or use **Products → Import from Excel**. Try it first with `tests/sample-products.xlsx` — it has deliberate errors (one missing price, one duplicate barcode) so you can see the error highlighting, then delete those test products or restore a clean backup.
4. Download the Excel template from Products screen and fill your real products in that format.

Everything works offline on the phone. Data is saved on the device until you connect Firebase (Step 2).

## Step 2 — Connect YOUR Firebase (real-time sync + Google login + daily backup)
1. Go to https://console.firebase.google.com → **Add project** → name it e.g. `dokanly-bagbul` → Create.
2. In the project, click the **Web (</>)** icon → register app name `Dokanly` → copy the `firebaseConfig` values shown.
3. Open `www/js/firebase-config.js` and paste your values (replace every `PASTE_...`). Keep `shopId: "bagbul-bastralay"`.
4. Firebase console → **Authentication → Get started** → enable **Email/Password** and **Google**.
5. **Firestore Database → Create database** → Start in production mode → choose a location near India (e.g. asia-south1).
6. Firestore → **Rules** → paste the contents of `firestore.rules` from this package → Publish.
7. **Storage → Get started** (for future logo/photo storage).
8. Rebuild/redeploy (Step 3/4) or simply re-upload the `www` folder. Open the app — the top badge changes from "Local" to "Firebase". Now phone + computer share the same data in real time, Google sign-in works, and a daily backup marker is saved to Firebase. Manual backup/restore is in **More → Backup**.

## Step 3 — Build the Android APK yourself
Option A (easiest, free, no computer setup): GitHub Actions
1. Create a GitHub repo (e.g. `dokanly`) and upload this whole folder.
2. GitHub → **Actions** tab → "Build Dokanly APK" runs automatically.
3. When it finishes, download the `dokanly-apk` artifact → install `app-debug.apk` on your phone.

Option B (on a computer): install Node.js 20+ and Android Studio, then:
```
npm install
npx cap sync android
cd android && ./gradlew assembleDebug
```
APK: `android/app/build/outputs/apk/debug/app-debug.apk`

## Step 4 — Put the web app + online store online (free)
- **Firebase Hosting:** install Firebase CLI (`npm i -g firebase-tools`), `firebase login`, `firebase init hosting` (public folder: `www`), `firebase deploy`. You get `https://your-project.web.app`.
- **Netlify Drop:** go to app.netlify.com/drop and drag the `www` folder — instant live link.
- **Online store website:** in the app go to **More → Online Store**, set title/delivery/WhatsApp number, tap **Download Website File**, upload that `index.html` to Firebase Hosting or Netlify Drop. Share the link on WhatsApp/Facebook. Customers order on WhatsApp; you confirm the order by making the bill in Dokanly (stock reduces automatically).

## Step 5 — Daily use checklist
- Billing: search/scan/voice → cart → discount/GST → payment (cash/UPI QR/card/split/due) → Save → Print or WhatsApp.
- Print: Settings → print size 58mm/80mm/A4. Bluetooth thermal printers work through the phone's print service; for PDF use Print → Save as PDF.
- Baki: customers' dues, WhatsApp reminder in Bangla, receive payments.
- Coins: Settings → Coin System. Default: earn 5 coins per ₹100, 1 coin = ₹0.50, redeem from 20 coins, max 50% of a bill. Set a per-product coin bonus in the product form. Customers see "+coins" on the website too.
- Loyalty stamps: every purchase = 1 stamp; the 6th purchase gets a gift (shown on the bill).
- Staff: More → Users → add staff. Staff cannot delete bills, change prices, or see profit.
- Safety: Settings → PIN lock; More → Backup regularly.

## Data safety notes
- Never share your Firebase project password. The `apiKey` in firebase-config.js is a public web key by design; your data is protected by the Firestore rules + login.
- Keep a manual backup file every week (More → Backup → Backup Now) in Google Drive.
