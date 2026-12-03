# SRM Moda — Phase 2 Audit

**Date:** 2026-12-03 · **Branch:** `main` at `eb6cbb0` + working tree · **Source of truth:**
[Phase 1 audit](./SRM_MODA_DESIGN_AUDIT.md) · [design system](./SRM_MODA_DESIGN_SYSTEM.md) · [Phase 1 report](./SRM_MODA_REDESIGN_REPORT.md)

Phase 1 removed the numbered category overlays, the three stamped service cards and the shouted labels. This audit covers what was
still inherited **after** Phase 1, page by page, and what Phase 2 changes.

---

## 1. What Phase 1 left in place

| Area | Remaining template signature |
|---|---|
| Masthead | Hamburger trigger (now removed), the wordmark sat between a left menu cluster and the actions, so the navigation never had a settled centre. |
| LuxeRail | The most template-like block on the site: a `SRM LUXE` stamp, two arrow buttons, a 3.6-second auto-advance, drag handling, a duplicated track (`products × 3`) and a separate mobile grid. Every tile linked to the collection, never to the product in the tile. |
| Search overlay | Rounded panel, pill suggestion chips, an input at body size, and a separate "search page" whose heading had no hierarchy. |
| Bag | Card-in-card: a summary card inside a page card, pill quantity controls, a shadowed checkout button. |
| Account / auth | Cards nested inside cards; the account page reused login layout wholesale. |
| Checkout | Steps stamped `01` / `02` (removed), a summary card, boxes around every group. |
| Product detail | Eleven stacked blocks of equal weight; price the same size as the metadata around it. |
| Legacy CSS | 13,660 lines in `app/globals.css`, including rules for markup deleted in Phase 1. |

---

## 2. Evidence gathered

All measurements below were taken from a **local production build** (`next start`, port 4311) driven through Chrome DevTools Protocol —
not from production, because Phase 2 is not deployed.

```
1440×900   /                              h1 "ELEVATED ESSENTIALS"   overflowX −15   dot ✓  wipe 8   lenis ✓
1440×900   /collections/all               h1 "Shop all"              overflowX −15   dot ✓  wipe 12  lenis ✓
1440×900   /products/essential-black-tee  h1 "Essential Black Tee"   overflowX −15   dot ✓  wipe 3   lenis ✓
390×844    all of the above               overflowX 0 on every route
```

Header geometry after the Phase 2 change: wordmark at the left padding edge (`left: 0` inside the 88px gutter), the three routes centred
(`nav centre 713px` against a `720px` viewport centre — 7px off because the action cluster is wider than the wordmark), actions flush at
the right edge, nav type `15px / 600`, column gap `48.96px` desktop, `26.1px` tablet, hidden below 900px.

---

## 3. Inherited patterns Phase 2 removes

| Pattern | Where | Disposition |
|---|---|---|
| `SRM LUXE` stamp, two arrow buttons, auto-advance timer, triplicated track | `luxe-rail.tsx` | Component rewritten as a quiet strip with a ruled heading, native scroll-snap, and product links |
| Rounded search panel, pill suggestions, body-size input | `search-overlay` | Panel squared, input promoted to display type, suggestions become a ruled word list |
| Card-in-card on the bag | `.bag-summary` inside `.bag-*` | Rules and hairlines; one ink rule above the total |
| Pill quantity controls | `.qty-control` | 44px square stepper inside one hairline frame |
| `01` / `02` on checkout | `.checkout-step` | Removed |
| Nested account cards | `.account-card` | Rule above the block, no box |
| Equal-weight detail stack | `.product-detail-panel` | Grouped: title → price → variants → purchase |
| Rules for deleted markup | `globals.css` | 42 rules removed, documented in the cleanup file |

---

## 4. Unreachable legacy rules found

The cleanup pass compared every selector in `globals.css` against every class token referenced in `components/` and `app/`. 42 rules
whose entire selector list pointed at markup that no longer exists were removed:

```
.category-card  .category-card-shade  .category-count  .category-card-copy  .category-grid
.campaign-split  .campaign-image  .campaign-copy  .campaign-stats
.service-card  .service-icon  .service-grid
.luxe-rail  .luxe-tile  .luxe-stamp
.menu-drawer  .form-step  .hero-caption  .hero-dots
```

`.hero-arrow` was **kept** — it is still rendered by the hero carousel (two arrow buttons, verified present).

---

## 5. Risks identified and how they were handled

1. **Deleting live rules.** The first automated pass would have removed `.hero-arrow` because the guard tested the prefix list instead of
   actual usage. The file was restored from a backup and the predicate corrected to "no class in this selector appears anywhere in the
   component sources". `.hero-arrow` survived the corrected pass.
2. **`@media` blocks.** The cleanup skips any rule whose selector begins with `@` and never rewrites nested blocks, so responsive
   behaviour is untouched.
3. **Admin styling.** `globals.css` serves the admin console too. Every removed selector was checked against `components/admin` as well;
   none of the 42 is referenced there.
4. **Protected effects.** Verified after cleanup: pointer dot (`mix-blend-mode: difference`, ring at `scale(6.5)` over a product),
   hover wipe (`clip-path: inset(0px)` on hover), Lenis (`lenis` class present, `lenis-stopped` while an overlay is open).

---

## 6. Scope of Phase 2

Visual only. No route, query, schema, migration, auth, cart, order, inventory, payment or admin change. No product record or image
URL touched. Work is **not deployed** — the local build is staged for authorisation.
