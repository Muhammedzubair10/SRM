# SRM Moda — Design Audit

**Date:** 2026-12-03 · **Site:** https://srm-moda.vercel.app · **Repo:** `Muhammedzubair10/SRM` (main)

This audit compares the deployed storefront with the One 2 1 Eight codebase it was forked from, names the inherited visual patterns
precisely (by selector, not by impression), and sets the scope of the redesign. Backend, API contracts, auth, cart, orders, inventory,
payments and the admin console are explicitly out of scope: the work is visual only.

---

## 1. How the site is built today

| Layer | File | Role |
|---|---|---|
| Legacy base | `app/globals.css` (~12,000 lines) | The One 2 1 Eight stylesheet. Every inherited pattern lives here. |
| Storefront skin | `app/srm-skin.css` (~1,500 lines) | The SRM catalogue layer, loaded after the base and overriding it. |
| Admin skin | `app/admin-skin.css` | Separately designed console. Untouched by this work. |

Because the skin loads **after** the legacy base, an override only wins when its specificity is equal or higher. Two inherited rules have
already been caught beating the skin this way:

- `.collection-masthead:not(.collection-masthead-luxe) .collection-title-row h1` (three classes) pinned the collection title at 55px.
- `.collection-title-row h1 { font: 500 clamp(42px,6vw,76px)/.96 }` carries a **shorthand `font`** that silently resets the skin's
  `font-weight`, `line-height` and family.

Any further work has to account for both.

---

## 2. Inherited patterns, by name

Each row is a pattern still visible on the deployed site, with the selector that produces it.

| # | Inherited pattern | Selector(s) | Why it reads as "the template" |
|---|---|---|---|
| 1 | Numbered overlay category cards — full-bleed photo, gradient shade, `01`…`08`, "EXPLORE ↗" | `.category-card`, `.category-card-1…8`, `.category-card-shade`, `.category-count` | The eight-card fan is the template's signature; the numbering is decoration, not information. |
| 2 | Three equal service cards, each stamped `01 / DELIVERY` | `.service-grid`, `.service-card`, `.service-card > span` | A three-column card row with ordinal labels is the most recognisable generic-2020 e-commerce block. |
| 3 | Campaign split with a stat triplet `01 / 02 / 03` | `.campaign-split`, `.campaign-stats` | Currently commented out in `home-page.tsx`, but the CSS still ships. |
| 4 | Enquiry form stamped `01 — 03` | `.seller-form-card`, `.form-step` | Ordinal scaffolding on a form that has no steps. |
| 5 | Tracked uppercase eyebrows over every section | `.eyebrow { letter-spacing: .18em; text-transform: uppercase }` | "THE PIECES THAT STAY IN ROTATION" — shouted labels above headings. |
| 6 | Section heading = eyebrow + title + description + text link, always in that order | `.section-heading` | Four-part boilerplate repeated five times on the homepage. |
| 7 | Display type with `letter-spacing: -.055em` | `.order-summary h2`, `.checkout-summary h2` and others | Tighter than the typeface supports; words collide at small sizes. |
| 8 | `999px` pills on buttons and chips | `.button`, `.filter-button`, `.product-badge` | Rounded-pill everything, unrelated to the garment photography. |
| 9 | Marquee announcement strip with duplicated track | `.announcement`, `.announcement-track` | The scrolling promo bar. |
| 10 | Luxe rail with arrow buttons and a "LUXE" stamp | `.luxe-rail`, `.luxe-rail-btn`, `.luxe-stamp` | A second, differently-styled product rail above the first product section. |
| 11 | Card-in-card nesting on the bag and account screens | `.bag-summary`, `.account-card` | Elevation used where a rule would do. |

Patterns 1, 2, 4, 5 and 6 are the five that make the homepage read as the same site. They are the primary target.

---

## 3. Screen-by-screen

### Homepage (`/`)

Current order: hero → LuxeRail → category cards → best sellers → *(campaign, commented out)* → new arrivals → luxe feature band →
service cards → enquiry form → footer.

- **Composition:** five sections, each opening with the same four-part heading. Every section is a full-bleed stack with no shared
  grid, so the page reads as a list of blocks rather than an edit.
- **Hierarchy:** the hero is the only asymmetric moment. Everything below is centred, equal-width, equal-weight.
- **Density:** high — seven content blocks before the footer.
- **Inventory used:** hero slides, 8 categories, 12 products, store settings (shipping threshold, contact, UPI). All real.

### Header (`site-header`)

Wordmark left, nav centre, four icon actions right, over a scrolling marquee. 64px tall, bone background, no rule. The marquee competes
with the wordmark for the first read.

### Hero (`hero-carousel`, `hero-slide`, `hero-content`)

Already redesigned: full-bleed plate with the headline, sentence and one action on a paper band along the bottom edge. **Keep as is** —
it is the strongest screen on the site and no longer resembles the template.

### Product cards (`product-card`)

- 3:4 plate, square corners, caption underneath — already close to the intended identity.
- **Weakness:** the hierarchy inside the caption is flat. Name, colour, size count and price all sit within 1–2 px of each other in weight
  and size, so the eye has nothing to land on. The compare-at price is visible but quiet.
- The hover wipe (second photograph, `clip-path` left→right) is good and stays.

### Product detail (`/products/[slug]`)

- Gallery left, panel right; gallery has arrows, thumbnails, mobile dots, zoom.
- Panel carries: eyebrow, badge, rating, price, tax note, offer strip, attributes, colour, print, size, stock note, fit suggestion, two CTAs.
- **Weakness:** eleven stacked blocks with little grouping, and the price row is the same weight as everything around it.
- Inherited `letter-spacing` on the panel heading.

### Collection (`/collections/[slug]`)

Already redesigned: split masthead, twelve-column grid with a wide opener, ink closing band with the category index.
**Keep.**

### Search (`/search`, overlay)

Overlay with suggestions; results page reuses the product grid. Inherited eyebrow and pill styling remain.

### Bag (`/bag`) and checkout (`/checkout`)

- Bag: line items with card-in-card summary.
- Checkout: two columns, numbered step markers `01`/`02`, terms gate, UPI panel.
- Inherited: `-.055em` tracking on headings, `999px` pills, `.checkout-step` ordinals.

### Account and login (`/account`, `/login`, `/reset-password`)

Split story/panel layout, card on the right. Google button now renders in English. Inherited `auth-*` rules were already replaced.

### Mobile

- Fixed bottom nav with four actions over the content.
- Category cards collapse to a single column of tall overlays — heavy and repetitive.
- No horizontal overflow measured.
- Touch targets: icon buttons are 40px; several are below the 44px recommendation.

---

## 4. What is genuinely SRM already

These are **not** inherited and must survive the redesign:

1. **Paper/ink palette** — `#FAF8F3` paper, `#16130F` ink, one terracotta action colour.
2. **Instrument Serif display + Outfit body** pairing.
3. **Hairline rules** instead of borders and shadows.
4. **Tabular figures** on prices.
5. **The hero composition** (full-bleed plate, headline on a paper band).
6. **The pointer dot** — trailing dot, inverting via `mix-blend-mode: difference`, opening to a ring over a product. *Do not touch.*
7. **The product hover wipe** — second photograph revealed by `clip-path` from the left edge. *Do not touch.*
8. **Lenis smooth scroll** with overlay pausing.
9. **Collection page** — split masthead, twelve-column staggered grid, ink closing band.
10. **Admin console** — separately designed; no branding defect.

---

## 5. Accessibility findings

| Finding | Severity | Where |
|---|---|---|
| Icon buttons at 40×40 below the 44px target | Medium | `.icon-button` in header, gallery, drawers |
| Section eyebrows are 12px tracked capitals | Low | `.eyebrow` |
| Ordinal labels (`01 / DELIVERY`) carry meaning in decoration only | Low | service cards |
| Contrast of muted text on paper (`#7a7166` on `#faf8f3`) ≈ 4.6:1 | Pass (AA) | body meta |
| Ink band text on ink (`#e8e1d6` on `#16130f`) ≈ 13:1 | Pass (AAA) | footer, closer |
| Focus ring on inputs uses `outline`, not border | Pass | forms |
| Reduced-motion honoured for reveal, Lenis, dot, wipe | Pass | global |

---

## 6. Redesign scope

**In scope (visual only):**

- Homepage composition and all five of its sections.
- Header, announcement strip, mobile bottom nav.
- Product card caption hierarchy.
- Product detail page grouping and price hierarchy.
- Bag, checkout, search, account, login finishing.
- Footer.

**Out of scope:**

- Every backend route, schema, migration and query.
- Admin console.
- The six SRM features listed in §4.
- Copy that is factual (prices, thresholds, policy text) — restyled, never rewritten.

---

## 7. Success criteria

1. No section on the homepage uses a numbered overlay card, a three-equal-card row, or an ordinal stamp.
2. The page reads top-to-bottom as one edit: shared grid, shared rules, one heading treatment.
3. Product card can be understood in a glance: name → price → availability.
4. All existing routes, data and flows work unchanged.
5. `tsc`, `eslint`, `vitest` and `next build` pass; no horizontal overflow at 390/768/1440.
