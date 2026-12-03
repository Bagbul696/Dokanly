# Dokanly — Free Shop Management App (Billing, Baki Khata, Stock, Online Store)

**Download:** Android APK from [GitHub Releases](https://github.com/Bagbul696/Dokanly/releases) · Web app works in any mobile/computer browser.

Free billing & shop management app for small shops in India (West Bengal): POS billing, baki khata (credit ledger), stock management, IMEI/warranty tracking, customer coin rewards, Excel product import, WhatsApp bill sharing, and a Shopify-style online store website — in English, with Bangla switch. Built for BAGBUL BASTRALAY, free for every shopkeeper.

Keywords: shop management app, billing app, baki khata, khata book, POS, stock management, small business app, dokan hisab, online store, West Bengal, Murshidabad, Domkal.

Professional shop management for a small shop in West Bengal: **Android APK + web app/PWA + Shopify-style online store website**, all sharing the same data in real time through your own Firebase.

## Highlights
- English language (Bangla switch available in-app) · ₹ INR · maroon & gold, big buttons
- Fast POS billing: search (Bangla/English), camera barcode scan, voice search, GST on/off, ₹/% discount, cash/UPI QR/card/split/due, hold & resume, returns/exchange, 58/80mm + A4 print, WhatsApp bill share
- Products start **empty** — add your own or import from Excel (.xls/.xlsx/.csv) with column matching, error preview, duplicate handling (skip/update stock/replace), auto barcode, auto categories; export back to Excel anytime
- Stock auto-reduce, low-stock alerts, stock value, barcode labels, adjustments with reason
- IMEI/serial + warranty end date on bills; search sales by IMEI, bill no, phone
- Baki khata with WhatsApp due reminders in Bangla
- **Customer coin system**: earn coins per ₹100 (you set the rate) + per-product coin bonus; redeem coins for discounts (you set value, minimum, max %)
- Loyalty stamps: gift on the 6th purchase
- Purchases & supplier dues, daily expenses, dashboard & fast reports (day/week/month/custom), PDF/Excel export
- Owner/staff roles (staff can't delete bills, change prices, or see profit), activity log, PIN lock, backup/restore, automatic daily Firebase backup
- **Online store website builder**: professional storefront from your products, cart, WhatsApp ordering, delivery charge & COD settings
- **Extensions**: turn built-in features on/off; add your own offers, custom product fields, menu links and webhooks — no code needed
- **You can maintain it yourself**: in-app Bangla Help, editable theme/colours/texts, update checker, GitHub Actions auto-builds the APK

## Support Dokanly

Dokanly is free. If it helps your shop, you can support future updates here: https://bagbul696.github.io/Dokanly/#donate

UPI donation: **9734984453@upi** (QR code on the donate page). Crypto donation option is ready in Dokanly Admin Panel → Settings; add only a public wallet address there.

## Quick start
1. Install `dokanly.apk` (or open `www/index.html`), create the Owner account.
2. Products → Import from Excel (try `tests/sample-products.xlsx` first).
3. Connect your Firebase: `docs/SETUP-GUIDE.md`.
4. Build APK / publish website: `docs/SETUP-GUIDE.md`, maintain it yourself: `docs/MAINTENANCE-BANGLA.md`, extensions: `docs/EXTENSIONS.md`.

## Develop
```
npm install
npm test          # 15 tests: Excel import, billing, coins, extensions, reports
npx cap sync android
cd android && ./gradlew assembleDebug
```
## 📸 Screenshots

### Mobile App
| Dashboard | Billing | Products |
|---|---|---|
| ![Mobile Dashboard](docs/screenshots/mobile-home.png) | ![Mobile Billing](docs/screenshots/mobile-billing.png) | ![Mobile Products](docs/screenshots/mobile-products.png) |

### Computer (Web)
| Dashboard | Billing | Reports |
|---|---|---|
| ![PC Dashboard](docs/screenshots/pc-dashboard.png) | ![PC Billing](docs/screenshots/pc-billing.png) | ![PC Reports](docs/screenshots/pc-reports.png) |

## 🔄 Automatic Sync (Web + APK)
Dokanly web and Android app share the **same data in real time** through Firebase on your own Google account. Make a bill on the phone and it appears on the computer instantly; add a product on the computer and it shows on the phone. Works offline too — changes sync automatically when internet returns. The header shows **● Synced ✓** when everything is up to date. Setup: see [docs/SETUP-GUIDE.md](docs/SETUP-GUIDE.md).
