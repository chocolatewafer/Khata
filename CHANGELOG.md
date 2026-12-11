# Changelog

## 4.1.1 — December 2026

- Phone apps keep their own safety copy of both ledgers and put it back if the phone damages the stored data, for example when it loses power during a save. Before, Khata would have opened empty.
- Khata explains what it reads, and why, before Android asks for SMS or notification access.
- Privacy policy, linked from About.

## 4.1.0 — December 2026

- **Import accounts and history:** download one CSV template, have an AI fill it from your statements, and upload it. It brings in accounts with balances, spending, income and transfers, plus investors, shares and payouts for a company.
- Copy ready-made instructions for the AI. They include your account and category names, never amounts.
- Before anything is saved you see every account's final balance and any row that couldn't be trusted, with the reason. Entries already in Khata are skipped, and the whole import can be undone right after.
- Paste the AI's answer as text if it doesn't give you a file.

## 4.0.0 — December 2026

**Company mode**
- A second ledger for your company, one tap away on Home and in the sidebar. It has its own accounts, categories, budgets, recurring items and reports. Personal and company money never mix.
- Debit, Credit, Transfer and Investor buttons right on the company's home.
- Investors: what each put in, what was paid back, their share of the company and of the profit so far. Investments count towards the balance, never as income.
- Statement: every entry of a month with debit, credit and running balance, for all accounts or one, with CSV export.
- Bank alerts go to whichever ledger holds that account.

**New look**
- New logo: the K of Khata drawn as an open ledger.
- Calmer Home, deeper espresso balance card, softly tinted icons, clearer small text, even spacing.
- Shorter animations, screens loaded ahead of time and lists drawn as you scroll. Activity has no 500-entry limit any more.
- The floating calculator is off by default (Preferences). The add sheet's keypad already does sums.

**Apps**
- iPhone project added. Android gets a themed icon, a proper splash screen and scheduled reminders.
- The Back button closes the open sheet or dialog first, and asks before dropping what you typed.
- Exports and backups are saved to Documents/Khata on Android. Before, nothing happened.

**Fixes**
- Backups cover both ledgers, are checked before anything is replaced, and leave out damaged rows.
- Amounts keep their paise. `NPR.`, `INR.` and `Rs.500` are read; fees and OTP advice are no longer mistaken for the amount or an OTP.
- Two different payments with the same reference are both kept; the same payment seen by two apps is kept once.
- Deleting an account and moving its entries keeps its opening balance. Resuming a paused recurring item no longer posts the gap.
- The add sheet works on a phone held sideways.

## 3.1.0 — December 2026

**Khata for Android: alerts file themselves, no helper app**
- New Android app (Capacitor) with bank-alert capture built in. MacroDroid, Tasker and forwarding links aren't needed there any more.
- **Bank SMS:** one switch. New alerts are read as they arrive, even while Khata is closed. OTPs, offers and personal messages are ignored.
- **Bank and wallet apps:** Khata finds eSewa, Khalti, PhonePe, Google Pay, Paytm, YONO SBI, HDFC, ICICI, Nabil, NIC Asia and other bank apps on the phone. One tap switches an app on and links it as an account. Only the apps you switch on are read.
- **Add past alerts:** reads the last 90 days of bank SMS into the usual review list.
- When one payment arrives twice (the bank's SMS and the wallet's notification), it's recorded once.
- Alerts captured while Khata is closed wait on the phone and are filed when you next open it, with an optional quiet notification.
- Foreign-currency alerts are set aside for you to enter the amount.
- The ledger is excluded from Android cloud backup; use the in-app backup.
- The web app links to the Android app and keeps its MacroDroid, Shortcuts and share-sheet setups.

## 3.0.0 — October 2026

A ground-up redesign and a hardening pass.

**Design**
- Apple-style design language in a warm Paisa-inspired palette: system font with bundled Inter, line icons on coloured tiles (no emoji), large titles with a collapsing glass nav bar, iOS sheets with drag-to-dismiss, segmented controls with a sliding thumb, inset grouped lists, floating glass tab bar, iPadOS-style sidebar on desktop.
- Light and dark themes, reduced-motion support, focus management in sheets and dialogs, 44 px touch targets.
- Checked at ten screen sizes from 320 px phones to 1920 px desktops, plus landscape.

**Faster entry**
- New keypad add sheet: **+ → amount → ✓** (2 taps), category pre-selected from your habits, live sums, desktop keyboard entry.
- One-tap quick picks with Undo, on Home and in the add sheet.
- Floating, draggable calculator pill with "Add as expense".
- Swipe-to-delete, context menus, Undo on deletes, confirm before discarding unsaved input.

**Smarter SMS and statements**
- Reads the transaction amount, not the balance or card limit.
- Rejects promos by structure while keeping real alerts that mention offers or EMIs; understands "Debit", withdrawals, reversals; ignores card-bill acknowledgements; flags foreign-currency charges.
- Duplicate detection by bank reference number or full message text (two identical purchases in a day both count).
- Stricter bank/wallet detection with SMS sender codes; UPI handles no longer mis-tag alerts.
- Better merchant names (UPI paths, "for …", "from …"), real calendar date checks, dates without a year, month/day fallback.
- Statements: `Cr`/`Dr`/bracketed amounts, semicolon and tab files, count of unreadable rows.
- Editable import preview: amount, account (required) and category per row.

**Reliability and safety**
- Recurring items keep their day of month and can't double-post across tabs; deleted accounts are skipped.
- Budget rollover counts whole periods only, with no cap.
- Quick-add links carry a private key; other links ask first; reloads never re-add; refused inside iframes.
- Deleting an account offers to move its transactions; deleting a category explains the effect.
- Backups exclude internal reminder state, validate receipt images and report clear errors; restore re-runs recurring and reminders.
- Turning on reminders no longer hangs without a service worker; the worker can't create an empty database and serves the app on 404.
- Configurable base path; GitHub Pages deployment with `404.html` fallback; host configs for Netlify, Cloudflare Pages and Vercel.

## 2.0.0

Installable offline web app with bundled fonts and generated icons, onboarding, Nepal and India banks and wallets, SMS auto-forwarding, local notifications, receipt photos, quick picks, logging streak, About page.

## 1.0.0

First version: accounts, categories, transactions, budgets, goals, recurring, loans, bill splitter, assets, labels, reports, SMS paste, CSV import, rules, quick-add links, backup and restore.
