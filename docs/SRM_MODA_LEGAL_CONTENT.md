# SRM Moda — Legal Page Content Brief

**Status:** the shop has no published terms, privacy or returns *content* in `legal_pages`. `/policies/returns` renders from a built-in
page; `/policies/terms` and `/policies/privacy` return 404 and their links have been hidden from the interface until content exists.

This brief is a **structure to fill**, not legal advice, and nothing here should be published without the shop owner's written approval and
a review against Indian consumer-protection, IT and tax rules (the shop sells in INR to Indian addresses).

---

## 1. How the routing works

| Route | Source | Behaviour today |
|---|---|---|
| `/policies/returns` | application code (`returns-policy-page.tsx`) | renders |
| `/policies/terms` | `legal_pages` row with `slug = 'terms'` | **404** — no row |
| `/policies/privacy` | `legal_pages` row with `slug = 'privacy'` | **404** — no row |
| `/policies/{slug}` | any other `legal_pages` row | renders when the row exists |

The storefront already reads `legal_pages` in two places:

- **Footer** — maps whatever rows exist, so a published policy appears automatically, no code change needed.
- **Login / sign-up and checkout** — the terms sentence now renders "terms" and "privacy policy" as **plain text** when the row is absent,
  and as links when it exists. Same rule, no 404.

So the only work required to publish is **content**: insert a row with the right slug and title.

---

## 2. Content required — Terms of Sale

| Section | What it must state | Owner must supply |
|---|---|---|
| Seller identity | Legal entity name, registered address, GSTIN | entity name, address, GSTIN |
| Scope | What the terms cover; acceptance at checkout | confirmation |
| Products | Descriptions, colour/fit variance, availability | tolerance language |
| Pricing | Currency, taxes included/excluded, price-change policy | confirmation of "inclusive of all taxes" |
| Orders | Acceptance, refusal, cancellation rights | policy stance |
| Payment | UPI (scan-and-pay, manual verification), cash on delivery | confirmation of both methods and the manual UPI review window |
| Delivery | Dispatch window, courier, delivery estimate, failed-delivery handling | production/shipping timelines |
| Returns & exchanges | Window, condition, exclusions, who pays return shipping | exact policy (the site currently says 7 days, unworn) |
| Liability | Limits, force majeure | approval |
| Governing law | Jurisdiction and courts | city/state |
| Contact | Email, phone, hours | support email and hours |
| Changes | How updates are announced | approval |

## 3. Content required — Privacy Policy

| Section | What it must state | Owner must supply |
|---|---|---|
| Data collected | Name, e-mail, phone, address, order history, Google account identifier | confirmation |
| Why | Fulfilment, support, fraud prevention, marketing (separately consented) | purposes |
| Storage | Supabase (region), retention period | retention period |
| Sharing | Couriers, payment/UPI reference, e-mail provider (Resend) | processor list |
| Cookies | Session cookie, CSRF token, cart storage | confirmation |
| Rights | Access, correction, deletion, withdrawal of consent | request channel |
| Marketing | Newsletter consent and unsubscribe route | confirmation |
| Children | Minimum age policy | decision |
| Grievance officer | Name, contact, response window (required for Indian e-commerce) | name and contact |
| Changes | How updates are announced | approval |

## 4. Also worth publishing (not required for launch)

- **Shipping policy** — separate from returns; the footer currently links "Shipping & returns" to the returns page.
- **Bulk & custom orders** — the enquiry form collects business data; the terms should say a separate quotation governs those orders.

---

## 5. What has been changed in the interface

| File | Change |
|---|---|
| `components/storefront/pages/login-page.tsx` | Terms and privacy links render only when `legal_pages` has the row; otherwise the words are plain text. No dead link remains. |
| `components/storefront/footer.tsx` | Unchanged — it already maps only the rows that exist. |
| `components/storefront/pages/checkout-page.tsx` | Unchanged — the consent line already falls back to "I agree to the terms of sale." |

No legal wording was written, invented or implied by this change. The interface simply stops pointing at pages that were never written.

---

## 6. Publication checklist

1. Owner drafts or commissions the two policies against the tables above.
2. Legal review against Indian consumer-protection, IT Act/SPDI and GST rules.
3. Insert the rows: `legal_pages (slug, title, body)` with `slug = 'terms'` and `'privacy'`.
4. Reload the storefront — the footer, login and checkout links appear on their own.
5. Re-run the link sweep (`verify-links`) and confirm zero non-200 destinations.
