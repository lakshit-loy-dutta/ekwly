# Ekwly — Google Play Store Launch, ASO & Compliance Kit

> **Release Target:** `1.0.0` (`versionCode: 10000`) | **Application ID:** `com.ekwly.app`
> **Category:** Finance / Tools | **Pricing:** Free (Optional Pro Upgrades)

---

## 1. Mandatory Pre-Submission Engineering Blockers (Must Clear Before Upload)

Do **not** submit to Google Play or Apple App Store until every unchecked item is closed:

- [x] **`AUD-34`–`AUD-38` (Pre-Launch Security, Multiplayer & Offline Hardening):** Closed Friend QR `invite_token` IDOR, `razorpay-webhook` notes precedence + order verification, SHA-256 OTA verification, atomic `toggle_item_claim` RPC, offline room creation RPC queueing, PIN rate limiting, and trip-table grant tightening. _(Stages 7F–7H)_
- [ ] **`AUD-39` (Legal & Copy Sync):** Disclose OpenRouter zero-retention ephemeral OCR in `privacy.astro`; migrate `delete-account.astro` to `LegalLayout.astro`; unify `Hangouts` / `Vacations` & `7-Day Vacation Pass` copy across legal pages and UI. _(Stage 8A)_
- [ ] **`AUD-09` (Store Payments Policy):** Wire `VITE_NATIVE_STORE_BUILD` build-time distribution flag so direct Android APKs support Razorpay UPI checkout while Play Store / App Store builds gate native purchases until Play Billing / StoreKit 2 is enabled. _(Stage 8B)_
- [ ] **`AUD-10` (Direct APK Releases & Physical Device QA):** Automate signed `Ekwly.apk` publishing on `v*` tags (`build-native.yml`) and complete final physical Android 14–16 & iOS hardware QA (keyboard, camera, native OAuth, native share, 120Hz scroll, multiplayer sync). _(Stage 8B)_
- [ ] **Supabase Dashboard & AI Billing:** Confirm `com.ekwly.app://auth-callback` is set in Supabase Auth Redirect URLs, and switch Gemini / OpenRouter keys to Pay-As-You-Go once Pro revenue begins.
- [x] **`AUD-25` & `AUD-28` (Native Auth & Exports):** Wired PKCE `@capacitor/browser` deep-link callback and `@capacitor/filesystem` + `@capacitor/share` native export adapter. _(Stage 6A)_
- [x] **`AUD-06` (Account Deletion Disclosure Accuracy):** `sessions.host_id` & `trips.host_id` use `ON DELETE SET NULL` so shared math stays intact as promised in `delete-account.astro`. _(Stage 2 & Stage 5A)_

---

## 2. Store Listing Copy (ASO Optimized)

### App Name (28 / 30 chars)

```text
Ekwly: Bill Split, Tax & UPI
```

### Short Description (80 / 80 chars)

```text
Split bills, hangouts & vacations with AI scan, exact GST/VAT & 1-tap UPI QR.
```

### Full Description (4,000 chars max)

```text
Split restaurant bills, group hangouts, and multi-day vacations in under 20 seconds — fair to the very last rupee.

Most bill-splitting apps divide the final total evenly or dump taxes into a single pot. When your group orders food, mocktails, and drinks together, non-drinkers end up subsidizing high bar taxes and service charges.

Ekwly is engineered specifically for Indian dining, cafe hops, hangouts, and group vacations. Powered by AI Magic Bill Scanning, a Universal Multi-Rate Tax & Discount Engine, Shared Hangouts & Vacations, a private @username Friends circle, and instant UPI QR settlement, Ekwly routes every rupee of Food GST, Bar VAT, Service Charge, and discounts strictly to the people who ordered those items.

✦ WHY EKWLY IS DIFFERENT

1. AI MAGIC BILL SCANNER (OCR)
• Snap a photo of any paper restaurant bill.
• Ekwly’s AI Vision extracts every dish, quantity, unit price, tax bracket, service charge, POS round-off, and discount in seconds — verified against the printed Grand Total.
• Zero cloud photo storage: your receipt photo is processed in-memory and discarded immediately for complete privacy.

2. EXACT INDIAN GST, BAR VAT & SERVICE CHARGE ROUTING
• Route Food GST (5%), Bar/Liquor VAT, Aerated/Sin GST (28%), and Exempt MRP items independently on the same bill.
• Supports cascading Service Charges, independent Service Charges taxed under Food GST, or untaxed Service Charges.
• Unsure how a restaurant taxed the Service Charge? Type the printed Grand Total and Ekwly’s Auto-Detect Solver matches the POS formula automatically.

3. 3-LAYER SIMULTANEOUS DISCOUNTS & OFFERS
• Layer 1 (Item & Category Offers): Apply Happy Hour or 50% off Dessert strictly to specific dishes.
• Layer 2 (Selective Pre-Tax Restaurant Discounts): Apply 10%–25% off Food while excluding Alcohol/MRP items in 1 tap.
• Layer 3 (Post-Tax App & Bank Coupons): Subtract Swiggy Dineout, Zomato Gold, or bank coupons after taxes while conserving every paisa.

4. SHARED HANGOUTS & MULTI-DAY VACATIONS
• Hangouts (One Running Tab): Track cafe hops, day plans, dinners, and late-night cabs with no midnight split.
• Vacations (Day-by-Day): Organize multi-day getaways and holidays with itemized Venue Bills and 5-second multi-payer Quick Expenses in one consolidated Group Ledger.
• Settle the entire group in the fewest possible UPI transfers and export a complete PDF Statement or Bento Summary Card.

5. PRIVATE @USERNAME CIRCLE, SAVED SQUADS & LIVE MULTIPLAYER
• Add friends privately by exact @username, friend code, or Friend QR — no public directory scraping.
• Save regular groups ("Flatmates", "Friday Crew") synced across your devices and launch a split in 1 tap.
• Run solo on one phone ("Designated Treasurer") or share a live Invite QR so friends can tap their own dishes in real time.

6. INSTANT UPI LINKS, PER-PERSON UPI QRS & BILATERAL LEDGER
• Show amount-prefilled UPI QR codes on your phone screen or embedded on shareable Receipt Cards and PDFs.
• Global Ledger automatically nets out opposing balances across all bills, hangouts, and vacations.
• Moving from another app? Import your historical Splitwise CSV in 1 tap.

✦ 100% FREE FOREVER CORE
• Unlimited bills, hangouts, vacations, items, and members
• Full Multi-Rate Tax & 3-Layer Discount Engine
• Private Friends circle, Saved Squads, Global Netted Ledger, UPI QR & PDF Exports
• 3 Free AI Magic Receipt Scans every calendar month + Personal Spend Trends

Note: Ekwly is a collaborative bill calculation and expense ledger utility. Ekwly does not hold funds or process money transfers; all UPI payments occur directly between users via their installed UPI apps using standard NPCI upi://pay links.
```

---

## 3. Graphic Assets & 6-Frame Screenshot Storyboard

| Asset                 | Dimensions                                | Source                                                                                         |
| :-------------------- | :---------------------------------------- | :--------------------------------------------------------------------------------------------- |
| **Hi-Res App Icon**   | `512 × 512` PNG                           | `public/icon-512.png`                                                                          |
| **Feature Graphic**   | `1024 × 500` PNG                          | Regenerate via `node scripts/generate-brand-assets.mjs` -> `brand-kit/export-png-and-gif.html` |
| **Phone Screenshots** | `1080 × 1920` or `1080 × 2400` (4–6 PNGs) | Capture from device/emulator using the 6 frames below                                          |

1. **Receipt-First Live Split (`ThermalReceiptCard.tsx`):** _Split Group Bills in 15 Seconds_
2. **AI Magic Bill Scanner (`MagicScanner.tsx`):** _Snap Any Receipt with Live Verified OCR_
3. **Zero-Jargon Tax & Service Charge Solver (`ServiceChargeSheet.tsx`):** _Route Food GST & Bar Taxes Fairly_
4. **Shared Hangouts & Vacations (`TripWorkspace.tsx`):** _One Tab for Hangouts, Day-by-Day for Vacations_
5. **Instant UPI QR & Receipt Card (`CollectionTray.tsx`):** _Collect Instantly via Pre-Filled UPI QR_
6. **Personal Insights & Netted Ledger (`Analytics.tsx` / `Ledger.tsx`):** _Track Savings, Tax Overhead & Net Balances_

---

## 4. Play Console Compliance Questionnaire

- **Privacy Policy URL:** [https://lakshit-loy-dutta.github.io/ekwly/privacy](https://lakshit-loy-dutta.github.io/ekwly/privacy)
- **Account & Data Deletion URL:** [https://lakshit-loy-dutta.github.io/ekwly/delete-account](https://lakshit-loy-dutta.github.io/ekwly/delete-account)
- **In-App Deletion Path:** _Top-Right Avatar -> Edit Profile (Pencil) -> Delete Account Permanently (Type `DELETE`)_.
- **Data Safety:**
  - Encrypted in transit: `Yes` (HTTPS/TLS, `cleartext: false`).
  - Deletion mechanism provided: `Yes`.
  - Collected (not shared for ads): Name, `@username` & Email (Account Management), Optional UPI VPA (App Functionality), Receipt Photos (**Ephemeral In-Memory Processing Only via Google Gemini / OpenRouter fallback — zero persistent storage**).
- **Financial Features Declaration:** _My app does not provide any financial products or services_ (peer-to-peer bill calculator; payments happen externally via NPCI `upi://pay`).
- **Reviewer Access:** Reviewers can tap **"Try without an account"** on the sign-in screen for immediate access without login, or sign in with Google / Email Magic Link.
