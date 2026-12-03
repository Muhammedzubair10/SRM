# SRM Moda — Redesign Report

**Deployed:** https://srm-moda.vercel.app · **Commit:** `5499dfb` · **Date:** 2026-12-03
**Scope:** storefront UI only. No backend, schema, API contract, auth, cart, order, inventory, payment or admin change.

Companion documents: [design audit](./SRM_MODA_DESIGN_AUDIT.md) · [design system](./SRM_MODA_DESIGN_SYSTEM.md)

---

## 1. Inherited elements removed

| Inherited pattern | Where it was | What replaced it |
|---|---|---|
| Eight numbered photo-overlay cards (`01`…`08` + "EXPLORE ↗" over a gradient shade) | Homepage, `category-section` | A **ruled category index**: number, name in display type at 24–38px, a 72×48 thumbnail, an arrow. Hover shifts the row 12px and turns the number, name and arrow to the accent. |
| Three equal cards stamped `01 / DELIVERY`, `02 / PEACE OF MIND`, `03 / HERE TO HELP` | Homepage, `service-section` | One **ruled facts band**: `Delivery`, `Returns`, `Support` as three columns divided by hairlines, no elevation, no ordinals. |
| `01 — 03` step stamp on a form with no steps | Homepage, enquiry form | Removed. |
| `01` / `02` step markers above checkout cards | Checkout | Removed (`.checkout-step`). The card order already carries the sequence. |
| Shouted eyebrows — 43 strings in capitals | 18 components | Sentence case throughout: "The pieces that stay in rotation" → *The pieces that stay in rotation*, "BUY NOW" → *Buy now*, "SIZE GUIDE" → *Size guide*. |
| Tracked, uppercase label styling | `.eyebrow` | Body face, 12px, **untracked**, sentence case. Verified live: `textTransform: none`, `letterSpacing: normal`. |
| Pills on badges and buttons | `.discount-badge`, `.product-badge` | Square, hairline-free marks; the button radius is `2px`. |
| Scrolling announcement marquee | Header | Held still, one quiet line on ink. |
| Card-in-card elevation on the summary panels | Bag, checkout | Hairline and surface tone instead. |

Still shipping but inert: the legacy `.campaign-split` / `.campaign-stats` CSS. The markup is already commented out in
`home-page.tsx`; the rules are unreachable. Removing them is a later cleanup, not a visual fix.

---

## 2. New visual components

1. **Category index** (`.category-index`, `.category-row`) — a contents-page list; a four-column grid of index, name, thumbnail, arrow.
   The whole block is scannable in one pass, which the eight-card fan was not.
2. **Facts band** (`.service-facts`, `.service-fact`) — three facts separated by vertical rules, each with a taupe label and one sentence.
3. **Card hierarchy** — `.product-card-info` is a grid of name → price → meta, with the price in tabular figures and a reduced price
   in the accent. The colour-dot row is retired.
4. **Detail panel grouping** — `.product-detail-panel` h1 in display serif at 28–42px, price at 22px, labels at 12px, size targets
   `48×44`, purchase buttons 50px.
5. **Header refinements** — 68px (60px phone), the active destination marked with an inset rule rather than a pill, every icon control
   at least 44×44.

---

## 3. Preserved exactly as asked

These were explicitly protected and verified in the browser after deploy:

| Feature | Evidence |
|---|---|
| Pointer dot, its trail, its ring, its invert | `.srm-cursor` present on every page; `mix-blend-mode: difference` on the layer |
| Product hover wipe (second photo, left → right) | `.product-card-image-alt` present on 8 homepage cards and 12 of 13 collection cards |
| Lenis smooth scroll | unchanged; still pauses for overlays |
| Hero composition (plate + paper band) | `.hero-content` present, headline/sentence/action inside the fold |
| Collection masthead, staggered grid, ink closer | untouched this pass |
| Admin console | no change |

---

## 4. Files changed

**New**

- `docs/SRM_MODA_DESIGN_AUDIT.md`
- `docs/SRM_MODA_DESIGN_SYSTEM.md`
- `docs/SRM_MODA_REDESIGN_REPORT.md` (this file)

**Modified**

| File | Change |
|---|---|
| `app/srm-skin.css` | Redesign layer: spacing/aspect/radius tokens, taupe, category index, facts band, header, card hierarchy, detail panel, checkout markers, footer |
| `components/storefront/pages/home-page.tsx` | Category section and facts band rebuilt; unused icons dropped |
| `components/storefront/pages/product-detail-page.tsx` | Sentence case (structure untouched) |
| `components/storefront/pages/checkout-page.tsx`, `bag-page.tsx`, `account-page.tsx`, `login-page.tsx`, `collection-page.tsx`, `search-page.tsx`, `wishlist-page.tsx`, `size-guide-page.tsx`, `returns-policy-page.tsx`, `order-confirmation.tsx` | Sentence case for labels and buttons |
| `components/storefront/product-card.tsx`, `product-grid.tsx`, `search-overlay.tsx`, `side-menu.tsx`, `luxe-rail.tsx`, `upi-payment.tsx` | Sentence case |
| `tests/unit/product-detail-ui.test.ts`, `tests/unit/size-guide.test.ts` | Assertions follow the new sentence case, and one stale double-encoded en dash is pinned to the real character |

No logic was rewritten. Every edit is a class, a string, or a token.

---

## 5. Validation

| Check | Result |
|---|---|
| `tsc --noEmit` | 0 errors |
| `eslint . --max-warnings=0` | 0 problems |
| `vitest run` | **1062 passed**, 24 skipped (68 files) |
| `next build` | success |
| Deploy | READY, `5499dfb` |

### Live verification, three widths, three routes

| Viewport | Route | Horizontal overflow | Numbered cards | Category rows | Facts | Step markers |
|---|---|---|---|---|---|---|
| 1440×900 | `/` | −15 (scrollbar) | 0 | 8 | 3 | 0 |
| 1440×900 | `/collections/all` | −15 | 0 | 0 | 0 | 0 |
| 1440×900 | `/login` | −15 | 0 | 0 | 0 | 0 |
| 768×1024 | `/` | −15 | 0 | 8 | 3 | 0 |
| 768×1024 | `/collections/all` | −15 | 0 | 0 | 0 | 0 |
| 768×1024 | `/login` | −15 | 0 | 0 | 0 | 0 |
| 390×844 | `/` | **0** | 0 | 8 | 3 | 0 |
| 390×844 | `/collections/all` | **0** | 0 | 0 | 0 | 0 |
| 390×844 | `/login` | **0** | 0 | 0 | 0 | 0 |

Also verified live: `textTransform: none`, `letterSpacing: normal` on labels; Outfit resolves as the body face; the pointer dot is mounted
on all three routes; the alternate-image layer exists on 8 of 8 homepage cards and 12 of 13 collection cards (the thirteenth is the
single-image demo product).

---

## 6. Functional regressions

**None found.** Two test suites failed during the pass, both because their assertions pinned the old capitalised copy
(`BUY NOW`, `A FEW GOOD RULES`) and one stale double-encoded en dash. The assertions were updated to the shipped strings; no product
logic changed.

Routes, queries, schemas, cart, checkout, UPI flow, Google sign-in, password reset, admin console and SEO metadata are untouched.

---

## 7. What is still open

1. **Homepage second pass.** The rail (`LuxeRail`) still sits directly under the hero with its own arrow controls — it predates the
   redesign and is the next inherited block to fold into the index language.
2. **Legacy CSS.** ~12,000 lines of `globals.css` remain loaded under the skin. Pruning it would cut the stylesheet by roughly 70% and
   remove the specificity traps documented in the audit.
3. **Search overlay and search page** received sentence case only; their layouts are still the template's.
4. **Bag and account** keep card-in-card surfaces; the audit recommends rules instead.
5. **Product photography.** The strongest remaining gap is not CSS: the catalogue would benefit from a consistent shoot (same distance,
   same light, collar at the same height).
