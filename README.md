<div align="center">

<img src="public/icons/icon-192.png" width="96" height="96" alt="Khata logo" />

# Khata

**A calm, private expense tracker for India and Nepal.**
Log a purchase in two taps, let your bank's SMS alerts fill in the rest, and keep every rupee of data on your own device.

[**Open the app →**](https://chocolatewafer.github.io/Khata/) · [User guide](docs/USER-GUIDE.md) · [Architecture](docs/ARCHITECTURE.md) · [Changelog](CHANGELOG.md)

</div>

---

## Why Khata

*Khata* (खाता) is the ledger book every shop keeps. This one is yours.

- **Two taps to log an expense.** Tap **+**, type the amount on the keypad, tap **✓**. The category is already guessed from your habits.
- **Reads your bank and wallet alerts by itself on Android.** The Android app catches bank SMS and notifications from eSewa, Khalti, PhonePe, Google Pay and your bank's app, with one tap per app and no helper app. On the web: paste, share or auto-forward SMS from ~45 banks and wallets — eSewa, Khalti, IME Pay, Nabil, NIC Asia, Global IME, HDFC, SBI, ICICI, Axis, Kotak, Paytm and more. Amount, merchant, date and account are filled in; OTPs, offers, failed payments and duplicates are skipped.
- **A second ledger for your company.** Switch between Personal and Company with one tap. The company keeps its own accounts, debits, credits, statement with a running balance, investors, their shares and their payouts.
- **Private by design.** No account, no server, no tracking. Everything is stored in your browser (IndexedDB) and never leaves the device unless you export a backup.
- **Works offline.** Install it to your home screen and it opens like a native app, with or without a connection.
- **Feels native.** Apple-style design language — system font, line icons on softly tinted tiles, sheets, segmented controls, a floating glass tab bar — in a warm Paisa-inspired palette, with light and dark themes.

## Features

| | |
|---|---|
| **Fast entry** | On-screen keypad that does sums (`120+45`), pre-selected category, one-tap quick picks, Today/Yesterday, notes, labels, receipt photos, Undo everywhere |
| **Automation** | Android app: built-in SMS and bank-app notification capture, 90-day inbox import. Everywhere: bank/wallet SMS parsing (India + Nepal), auto-forwarding via MacroDroid / Tasker / iOS Shortcuts, share-to-app, CSV statement import, one AI-fillable template for all accounts and history, merchant rules, one-tap quick-add links |
| **Planning** | Budgets (daily/weekly/monthly/yearly, with rollover), savings goals, recurring bills and income that post themselves |
| **Company** | Debit, Credit, Transfer and Investor buttons on its home, ownership by share, profit share per investor, month statement (debit, credit, balance) with CSV export |
| **Money in motion** | Transfers, loans lent/borrowed, bill splitter, assets and net worth |
| **Insight** | Home summary, Activity search with filters, Reports by month/year/custom with category, account and label breakdowns, CSV and PDF export |
| **Reminders** | Daily "anything to log?" nudge, budget alerts at 80 % / 100 %, bills and loans due tomorrow, weekly backup reminder |
| **Extras** | Floating calculator pill, logging streak, hide-amounts mode, haptics, full backup/restore |

## Getting started

### Use it

Open **https://chocolatewafer.github.io/Khata/** and follow the three-step setup (country → your banks and wallets → reminders).
**Android app** (recommended on Android, reads alerts by itself): download `khata.apk` from [Releases](https://github.com/chocolatewafer/Khata/releases/latest), open it and allow the install.
To install the web app: **Android/desktop Chrome or Edge** → *Install app* from the menu or the banner; **iPhone** → Safari → *Share* → *Add to Home Screen*.

The [user guide](docs/USER-GUIDE.md) covers everything, including setting up automatic SMS capture.

### Run it locally

Requires Node.js 20+.

```bash
git clone https://github.com/chocolatewafer/Khata.git
cd Khata
npm install
npm run dev          # http://localhost:5173
```

| Command | What it does |
|---|---|
| `npm run dev` | Development server with hot reload |
| `npm test` | Unit tests (SMS parser, dates, reminders, quick-add links, icons) |
| `npm run typecheck` | TypeScript check |
| `npm run build` | Type-check and build to `dist/` (includes the offline service worker) |
| `npm run preview` | Serve the production build locally |
| `npm run android:sync` | Build the web app and copy it into the Android project (needs Node 24 for the Capacitor CLI) |
| `npm run android:apk` | The above, then build a debug APK (needs the Android SDK and JDK 21) |
| `npm run ios:sync` | Build the web app and copy it into the iPhone project (on a Mac) |
| `npm run icons` | Re-render the app icons from `scripts/icons.mjs` |

Notifications, offline mode and installing need HTTPS (or `localhost`).

## Deploying

Khata is a static site — host `dist/` anywhere.

- **GitHub Pages (this repo):** every push to `main` runs [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml), which tests, builds with `BASE=/Khata/` and publishes. A `404.html` copy of the app makes deep links such as `/Khata/silent_add` work.
- **Netlify / Cloudflare Pages:** build command `npm run build`, output `dist`. `public/_redirects` and `public/_headers` provide the SPA rewrite and security headers.
- **Vercel:** `vercel.json` provides the same.
- **Android app:** [`.github/workflows/android.yml`](.github/workflows/android.yml) builds the APK on every push (as a workflow artifact). Pushing a `v*` tag publishes it to Releases when it can be signed. Add the `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` and `ANDROID_KEY_PASSWORD` secrets to sign release builds.
- **Expo (EAS) builds:** `npx eas-cli build -p android --profile release` gives a signed APK and an AAB for Google Play, using a git-ignored `credentials.json`. `npx eas-cli build -p ios --profile ios-check` compiles the iPhone app without signing. Khata is a Capacitor app, so both run the steps in [`.eas/build/`](.eas/build/).
- **Any other path or domain:** set `BASE` at build time, e.g. `BASE=/money/ npm run build`. It defaults to `/`.

## Privacy

Khata has no backend. Transactions, settings and receipts live in your browser's storage on one device. Nothing is sent anywhere — not even analytics. That also means **clearing site data deletes your ledger**, so use *Preferences → Download backup* now and then (the app reminds you weekly).

## Limits worth knowing

- Indian and Nepali banks offer no free API for personal apps, so capture works from the alerts your bank already sends. The Android app reads them itself. A web app can't, so there you paste, share or auto-forward them. iPhone can't give any app access to SMS or other apps' notifications, so Shortcuts remains the route there.
- The Android app's SMS permission falls under Google Play's restricted-permission policy ("SMS-based money management" exception); it's distributed as an APK from Releases.
- The Android and iPhone apps schedule reminders with the phone. On the web they arrive in the background only on Android/desktop Chromium with the app installed; elsewhere they appear when you open it.
- On iPhone, automation links open in Safari, whose storage is separate from a home-screen app.
- Single currency per ledger; foreign-currency card charges are flagged for you to convert.

## Project docs

- [User guide](docs/USER-GUIDE.md) — how to use every feature, SMS automation setup, troubleshooting
- [Architecture](docs/ARCHITECTURE.md) — code layout, data model, SMS parser, service worker, testing
- [Design system](docs/DESIGN-SYSTEM.md) — tokens, components and their APIs
- [v3 plan and spec](docs/PLAN.md) — the design brief and acceptance checklist behind v3
- [Changelog](CHANGELOG.md)

## Credits

Made by **[Chocolate Wafer](https://github.com/chocolatewafer)**.
Layout inspired by [Paisa](https://paisa-tracker.app/) by Hemanth Savarala. Built with [React](https://react.dev), [Dexie](https://dexie.org), [Lucide](https://lucide.dev) icons and the [Inter](https://rsms.me/inter/) typeface.

## License

[MIT](LICENSE) © Chocolate Wafer
