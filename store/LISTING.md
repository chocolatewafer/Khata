# Store listing: copy and paste

Package / bundle ID: `app.khata.ledger` (permanent once uploaded)
Privacy policy: https://chocolatewafer.github.io/Khata/privacy.html
Support URL: https://github.com/chocolatewafer/Khata/issues

## Google Play

**App name:** Khata: Expense Tracker
**Short description:** Track spending from bank SMS. Personal and company ledgers, private and offline.
**Category:** Finance · App, free, no ads, no in-app purchases

**Full description**

Khata is a calm expense tracker that fills itself in from your bank SMS.

AUTOMATIC EXPENSE TRACKING FROM BANK SMS
Turn on bank SMS and Khata reads alerts from your bank and wallet as they arrive, works out the amount, shop and account, and adds each one as an expense or income. It can also add alerts from the last 90 days, so your history is there from day one. It understands alerts from many banks and wallets in India and Nepal. One-time passwords, offers and personal messages are ignored.

BUDGETS AND REPORTS
See where your money goes by category, account and month. Set budgets, savings goals and reminders for recurring bills.

A SEPARATE LEDGER FOR YOUR COMPANY
Debit, credit, petty cash and transfers, each one tap away. Keep track of investors, their shares, what they put in and what was paid back, with a monthly statement and running balance.

BRING EVERYTHING WITH YOU
Import accounts and history with one CSV template. Check every balance before anything is saved. Export or back up whenever you like.

PRIVATE BY DESIGN
No account, no ads and no tracking. SMS and everything you enter stay on your phone and are never sent or shared. Khata works offline.

Khata does not move money, give loans or connect to your bank.

**Graphics:** `play/icon-512.png`, `play/feature-graphic.png`, `play/1-home.png` to `play/6-import.png`

### First upload: keep the existing signing key
In **App signing**, choose to use your own key from a Java keystore instead of letting Google create one, and use the Khata release keystore. Otherwise the Play version can't update the app people installed from GitHub. This can't be changed later.

### App content forms

| Form | Answer |
|---|---|
| App access | All functionality is available without special access |
| Ads | No |
| Target audience | 18 and over |
| Data safety | No data collected, no data shared. SMS and entries are processed only on the device |
| Financial features | Personal finance / budgeting tool. No loans, payments, banking, crypto or investing |
| Government app, health, news | No |

**SMS permission declaration** (READ_SMS, RECEIVE_SMS)
- Use case: **SMS-based money management**
- Why it is core: "Khata is an expense tracker whose main feature is recording transactions from bank and wallet SMS. RECEIVE_SMS adds new alerts as they arrive, including when the app is closed. READ_SMS lets the user add alerts from the last 90 days. The SMS Retriever and User Consent APIs only cover one-time codes, so they can't do this. Messages are processed only on the device and never leave it. Messages that are not financial alerts are ignored."
- Video: a screen recording of Banks & SMS, the explanation, the Android permission question, and a bank SMS turning into an expense.

## App Store

**Name:** Khata: Expense Tracker
**Subtitle:** Personal and company ledger
**Category:** Finance · Free
**Keywords:** expense,budget,money,ledger,spending,company,accounts,investor,bills,savings,khata,rupee,cash
**Promotional text:** Import every account with one file, and keep your own money and your company's in two separate ledgers.

**Description**

Khata is a calm expense tracker for your own money and your company's.

QUICK TO USE
Add an expense in seconds. Paste a bank alert and Khata fills in the amount, shop and account.

BUDGETS AND REPORTS
See where your money goes by category, account and month. Set budgets, savings goals and reminders for recurring bills.

A SEPARATE LEDGER FOR YOUR COMPANY
Debit, credit, petty cash and transfers, each one tap away. Keep track of investors, their shares, what they put in and what was paid back, with a monthly statement and running balance.

BRING EVERYTHING WITH YOU
Import accounts and history with one CSV template. Check every balance before anything is saved. Export or back up whenever you like.

PRIVATE BY DESIGN
No account, no ads and no tracking. Everything you enter stays on your device. Khata works offline.

Khata does not move money, give loans or connect to your bank.

**App privacy:** Data Not Collected
**Encryption:** only exempt encryption (already declared in the app)
**Sign-in for review:** not needed
**Screenshots:** `iphone/` (6.9-inch), `ipad/` (13-inch)
**Review note:** "Khata stores everything on the device and has no server. To see it with data, open Preferences, Import accounts and history, download the template and fill it in, or tap + to add an entry. Company mode is the switch at the top of Home."
