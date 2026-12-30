# TEKA UNIVERSE — Iran-first features (v4)

Everything TEKA ships for the Iranian market, in one place. Each section lists
what a user sees, what the server enforces, and how to operate it.

---

## 1 · Payments — ZarinPal

### What the user sees

Settings → **Credits & usage** shows the balance prominently and three credit
packages as cards:

| Package | Credits | Price (Tomans) |
| --- | --- | --- |
| Starter | ۵۰۰ | ۵۰٬۰۰۰ |
| Plus (highlighted) | ۲٬۰۰۰ | ۱۵۰٬۰۰۰ |
| Pro | ۶٬۰۰۰ | ۴۰۰٬۰۰۰ |

Every price is written with Persian digits and the Persian thousands separator
«٬» (`۴۰۰٬۰۰۰ تومان`), produced by `frontend/src/lib/money.ts` — the single
formatter for every Toman figure in the product.

Pressing **خرید** calls `POST /api/v1/payments/create`, receives a gateway URL
and redirects. ZarinPal redirects back to:

- `/payment/success` — animated confirmation, the exact sentence
  «پرداخت با موفقیت انجام شد و اعتبار به حساب شما اضافه گردید.», the ZarinPal
  reference id and a link back to the wallet.
- `/payment/failed` — a reason-specific Persian message (canceled / failed /
  unknown / missing authority) with a retry button.

### What the server enforces (`server/src/payments.js`)

1. **The browser never decides the amount.** The request carries a `packageId`
   (or `planId`); the Toman amount comes from `server/src/pricing.js`. A
   client-sent `amount` is rejected with `422 amount_not_allowed`.
2. **A payment credits at most once.** `payments.authority` is `UNIQUE`, and the
   `pending → paid` flip is a conditional `UPDATE` inside the same transaction as
   the ledger grant (`idempotency_key = payment:<id>`). A replayed callback, a
   double click or a retry cannot double-credit.
3. **ZarinPal's "already verified" (code 101) is success** — if our row is still
   pending we complete it; otherwise we report the existing outcome.
4. **Nothing sensitive is logged.** Payment logs carry the payment id and gateway
   codes, never the merchant id or a token.

### Operating it

| Variable | Required | Meaning |
| --- | --- | --- |
| `ZARINPAL_MERCHANT_ID` | yes | Merchant UUID from the ZarinPal panel |
| `ZARINPAL_CALLBACK_URL` | yes | `https://<domain>/api/v1/payments/verify` |
| `ZARINPAL_SANDBOX` | no | `true` → sandbox gateway, no real money |
| `ZARINPAL_API_BASE` | no | gateway base override (tests / proxies) |
| `TEKA_PLAN_PRICE_PRO_TOMANS` | no | default `490000` |
| `TEKA_PLAN_PRICE_BUSINESS_TOMANS` | no | default `1900000` |

Without the first two the payments API answers `503 gateway_not_configured` and
the UI hides the buy buttons instead of failing in the browser.

Tests: `server/test/payments.test.mjs` (9) drives the whole path against a local
ZarinPal double — tampered amount, replayed callback, canceled payment, unknown
authority, gateway rejection and ownership.

---

## 2 · Signature Iranian business templates

Seven hand-authored Persian templates live in
`server/src/iran-templates.js` and are listed by the marketplace:

| Template | Conversion path |
| --- | --- |
| رستوران و کافه لوکس | reservation form → WhatsApp + floating WhatsApp |
| کلینیک و مطب پزشکی | appointment form → WhatsApp + Telegram |
| سالن زیبایی و آرایشگاه | booking form → WhatsApp + Instagram CTA |
| مشاور املاک حرفه‌ای | consultation form → WhatsApp + Telegram |
| فروشگاه اینستاگرامی | order form → WhatsApp + Telegram |
| آموزشگاه و دوره آنلاین | registration form → WhatsApp + Telegram |
| خدمات فنی و تعمیراتی | repair request → WhatsApp + Telegram |

Every template is a real `Manifest`: RTL (`theme.dir = "rtl"`), Persian
typography (Estedad display + Vazirmatn body), mobile-first, at least two
conversion elements and the Enamad trust badge in the footer. All seven are
validated with the same rules as engine output, both when listed and when
installed.

**Merchandising:** `GET /api/v1/marketplace/templates?lang=fa` puts them first;
every one carries the «پیشنهاد ویژه ایران» badge for all callers. The New Project
modal shows the badge and an RTL «فارسی» tag, and renders Persian rows RTL.

Tests: `server/test/iran-templates.test.mjs` (6).

---

## 3 · Iran-native blocks in the Studio

| Block | What it does |
| --- | --- |
| **واتساپ شناور** | Fixed WhatsApp action with the site's number and a prefilled message (`wa.me`), position and colour editable |
| **تلگرام شناور** | Fixed Telegram action (`t.me/<username>` or `+<number>`), same controls |
| **فرم هوشمند تماس** | Name + phone + message with a delivery channel: WhatsApp (prefilled deep link), Telegram (server endpoint, token at rest) or phone-only |
| **نماد اعتماد الکترونیکی** | The Enamad badge as a plain anchor + image, with placement guidance |

Notes that matter in production:

- **Floating actions render inline inside the editor** (fully editable) and stay
  `position:fixed` on the published site. A viewport-fixed element inside the
  scaled canvas iframe is both hard to select and composited unreliably.
- **The Telegram bot token never enters the manifest.** The inspector posts it to
  `POST /api/v1/contact-channels`, where it is AES-256-GCM encrypted with
  `TEKA_TOKEN_KEY`; the block stores only the returned channel id. The generated
  page calls `POST /api/v1/contact/:id/submit`, and the server signs the Bot API
  call. Tests: `server/test/contact.test.mjs` (5), including "the token is
  encrypted at rest".
- **The Enamad `<script>` is never executed inside the editor iframe** (that
  iframe is same-origin with the app session). The renderer extracts only the
  image and link URLs. Until the owner pastes their own snippet the block shows an
  honest placeholder — no invented third-party URL.
- Adding one of these blocks to a Persian project gives Persian copy by default
  (`createBlock(type, "fa")`).

---

## 4 · Typography

| Family | Role | Source |
| --- | --- | --- |
| **Estedad** | Persian display (default for `fa` sites) | jsDelivr, variable weight |
| **Vazirmatn** | Persian body + app chrome | Google Fonts (app) / jsDelivr (sites) |
| **Shabnam** | Alternative Persian text face | jsDelivr |

All are loaded with `font-display: swap`, and the display face is preloaded on
first paint. Generated pages only request Google Fonts for Latin families, so a
Persian theme never points at a font that does not exist there.

The inspector's theme panel has a live font picker; every option renders a Persian
sample line in the real face. Dependency validation allows jsDelivr **only** for
`.woff2` files — scripts and images from any other host are still rejected.

---

## 5 · RTL rules the codebase follows

- The workspace sets `dir` from the account language, so a Persian account gets a
  genuinely RTL product (logical properties throughout: `ms-auto`, `start-*`,
  `end-*`, `text-start`).
- Commerce surfaces (credits, plans, payment results) are explicitly `dir="rtl"`
  with Persian type, so they read correctly even inside an English account.
- Directional icons flip with `rtl:rotate-180`; floating actions use
  `inset-inline-end/start`, so "bottom-right" becomes the bottom-left corner on an
  RTL site — which is where Iranian users expect the WhatsApp button.
- Generated sites collapse the navigation and rescale display type below 720px.

---

## 6 · End-to-end path (the acceptance walkthrough)

1. A Persian browser registers → the account starts with `locale=fa`, so the
   workspace is RTL from the first paint.
2. Settings → Credits shows the balance and the three Toman packages. **خرید**
   opens ZarinPal; the callback lands on the animated success page and the wallet
   shows the new balance (granted exactly once, visible in the ledger as
   «Credit purchase»).
3. New project → Templates lists «رستوران و کافه لوکس» first with the
   «پیشنهاد ویژه ایران» badge. Installing creates an owned project with a real
   RTL manifest.
4. The Studio opens it in a mobile-first RTL canvas: reservation form, floating
   WhatsApp action, working hours, Enamad badge in the footer.
5. Export produces a single-file static site with Estedad headlines, Vazirmatn
   body copy, a working `wa.me` link and no external scripts.

---

## 7 · Test map

| Suite | Covers |
| --- | --- |
| `server/test/payments.test.mjs` | money invariants against a gateway double |
| `server/test/contact.test.mjs` | encrypted Telegram token + public submit |
| `server/test/iran-templates.test.mjs` | registry, validity, RTL, conversion, ordering, install |
| `frontend/src/test/money.test.ts` | Persian digits and the «٬» separator |
| `frontend/src/test/engine.test.ts` | the Persian engine default (Estedad + Vazirmatn) |
