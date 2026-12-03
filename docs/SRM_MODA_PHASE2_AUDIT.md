# SRM Moda — Phase 2 Audit

**Date:** 2026-12-03 · **Branch:** `main` · **Code under test:** `6784fca` (Phase 2 implementation; the later documentation commit changes no
application file) · **State:** verified locally, **not deployed**.
**Source of truth:** [Phase 1 audit](./SRM_MODA_DESIGN_AUDIT.md) · [design system](./SRM_MODA_DESIGN_SYSTEM.md) · [Phase 1 report](./SRM_MODA_REDESIGN_REPORT.md)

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

All measurements come from a **local production build** (`next start`) driven through Chrome DevTools Protocol — never from production,
because Phase 2 is not deployed.

```
1440×900   /                              h1 "ELEVATED ESSENTIALS"   overflowX −15   dot ✓  wipe 8   lenis ✓
1440×900   /collections/all               h1 "Shop all"              overflowX −15   dot ✓  wipe 12  lenis ✓
1440×900   /products/essential-black-tee  h1 "Essential Black Tee"   overflowX −15   dot ✓  wipe 3   lenis ✓
390×844    all of the above               overflowX 0 on every route
```

Header geometry after the Phase 2 change: wordmark at the left padding edge (`left: 0` inside the gutter), the three routes centred
(`nav centre 713px` against a `720px` viewport centre — 7px, because the action cluster is wider than the wordmark), actions flush right,
nav type `15px / 600`, column gap `48.96px` desktop, `26.1px` tablet, hidden below 900px.

---

## 3. Inherited patterns Phase 2 removes

| Pattern | Where | Disposition |
|---|---|---|
| `SRM LUXE` stamp, two arrow buttons, auto-advance timer, triplicated track | `luxe-rail.tsx` | Component rewritten as a quiet strip with a ruled heading, native scroll-snap, and product links |
| Rounded search panel, pill suggestions, body-size input | `search-overlay` | Panel squared, input promoted to display type, suggestions become a ruled word list |
| Card-in-card on the bag | `.bag-summary` inside `.bag-*` | Rules and hairlines; one ink rule above the total |
| Pill quantity controls | `.quantity-control` | 44px square stepper inside one hairline frame |
| `01` / `02` on checkout | `.checkout-step` | Removed |
| Nested account cards | `.account-card` | Rule above the block, no box |
| Equal-weight detail stack | `.product-detail-panel` | Grouped: title → price → variants → purchase |
| Rules for deleted markup | `globals.css` | 42 rules removed, documented in the cleanup file |

---

## 4. Unreachable legacy rules found

The cleanup compared every selector in `globals.css` against every class token referenced in `components/` and `app/`. 42 rules whose
entire selector list pointed at markup that no longer exists were removed:

```
.category-card  .category-card-shade  .category-count  .category-card-copy  .category-grid
.campaign-split  .campaign-image  .campaign-copy  .campaign-stats
.service-card  .service-icon  .service-grid
.luxe-rail  .luxe-tile  .luxe-stamp
.menu-drawer  .form-step  .hero-caption  .hero-dots
```

`.hero-arrow` was **kept** — still rendered by the hero carousel (two arrow buttons, verified present after cleanup).

---

## 5. Risks identified and how they were handled

1. **Deleting live rules.** The first automated pass would have removed `.hero-arrow` because the guard tested the prefix list instead of
   actual usage. The file was restored from backup and the predicate corrected to "no class in this selector appears anywhere in the
   component sources". `.hero-arrow` survived the corrected pass.
2. **`@media` blocks.** The cleanup skips any rule whose selector begins with `@` and never enters a nested block, so responsive
   behaviour is untouched.
3. **Admin styling.** `globals.css` serves the admin console too. Every removed selector was checked against `components/admin` as well;
   none of the 42 is referenced there.
4. **Protected effects.** Verified after cleanup: pointer dot (`mix-blend-mode: difference`, ring at `scale(6.5)` over a product),
   hover wipe (`clip-path: inset(0px)` on hover), Lenis (`lenis` present, `lenis-stopped` while an overlay is open).

---

## 6. Pre-deployment verification gate

Performed against the local production build at `6784fca`. No production deploy, no push, no Supabase write, no order placed, no payment
setting touched.

### 6.1 Bag — **verified end to end**

| Step | Result |
|---|---|
| Select size `S`, *Add to bag* on `/products/essential-black-tee` | bag header `Your bag (1)`, 1 line |
| Totals after add | subtotal `₹899`, total `₹978` (₹899 + ₹79 shipping) |
| *Increase quantity* (`aria-label="Increase quantity"`) | qty `2`, subtotal `₹1,798`, total `₹1,798` — shipping drops to free above the ₹1,499 threshold, which is correct |
| *Decrease quantity* | qty `1`, subtotal `₹899`, total `₹978` |
| Checkout control | `href="/checkout"` |
| *Remove* (`.remove-item`) | `Your bag (0)`, zero lines, empty state rendered |
| Empty-state actions | `/collections/new-arrivals` and `/wishlist` |

Reads were taken 3.2s after each click, because the cart mutation is a network round trip; an earlier run that read at 1.6s showed the
previous quantity and is the reason this table is authoritative.

### 6.2 Checkout — **blocked, needs a decision**

`/checkout` answers **307 to sign-in** without a customer session. No test-customer credential exists in the repository, and this gate
forbids altering production Supabase data, so no account could be created and no existing account's password is known. The page is
therefore **styled and type-checked but not rendered**. See the report for the exact request.

### 6.3 Navigation regression — **verified, one pre-existing defect found**

36 internal destinations were extracted from `/`, `/collections/all`, a product page, `/bag` and `/login`, plus the twelve the removed
drawer used to offer, and each was requested:

```
destinations checked   36
non-200                 2   /policies/terms 404 · /policies/privacy 404
```

Both 404s are **pre-existing**: `legal_pages` holds no usable row for those slugs, and `components/storefront/footer.tsx` has an empty
diff against the Phase 1 commit. Nothing in Phase 2 caused them. They are recorded in the report as an outstanding defect rather than
silently fixed, because adding policy content is a business decision.

Every drawer destination still answers 200 without the drawer: home, all four collections, all eight category collections, wishlist,
bag, login, account, size guide. The bottom bar still carries Home, Shop, Saved, Bag and You.

### 6.4 Scope compliance

`git diff --name-only eb6cbb0..6784fca` contains only:

```
app/globals.css  app/srm-skin.css
components/storefront/{header,luxe-rail,mobile-bottom-nav}.tsx
docs/*.md
```

No `lib/`, no `supabase/`, no `app/api/`, no `components/admin/`. Backend, queries, auth, cart maths, checkout and payment behaviour are
untouched by construction, not by promise.
