# SRM Moda — Phase 2 Report

**Date:** 2026-12-03 · **State:** implemented, built and browser-verified on a **local production build**. **Not deployed** — Phase 2
requires explicit authorisation before it reaches production.

Companions: [Phase 2 audit](./SRM_MODA_PHASE2_AUDIT.md) · [CSS cleanup](./SRM_MODA_CSS_CLEANUP.md) · [design system](./SRM_MODA_DESIGN_SYSTEM.md)

---

## 1. Masthead (the explicit request)

The wordmark now sits at the left edge, the three shop routes are centred, and the actions are flush right — a three-column grid rather
than the previous left cluster / logo / right cluster arrangement.

| Property | Value |
|---|---|
| Wordmark | `justify-self: start`, at the page gutter |
| Routes | `justify-self: center`, `gap: clamp(24px, 3.4vw, 56px)` |
| Route type | `15px`, weight `600`, tracking `-0.005em`, sentence case |
| Hover / current | a 1px rule grows from the left; the current route keeps it |
| Touch targets | every route and icon control ≥44px |
| Phone (<900px) | routes hidden, wordmark left, actions right; the bottom bar carries navigation |

Measured: `navFont 15px/600`, `navGap 48.96px` desktop · `26.1px` tablet · hidden on phone. Nav centre `713px` against a `720px`
viewport centre — the 7px offset is the difference in width between the action cluster and the wordmark. It reads as centred.

---

## 2. LuxeRail

Rebuilt, not restyled. The old block was a self-driving carousel: an `SRM LUXE` stamp, two arrow buttons, a 3.6s auto-advance, drag
handling, a triplicated track and a separate mobile grid — and every tile linked to the collection rather than to the product it showed.

The new block is a **quiet editorial strip**:

- ruled heading *The Luxe edit* with one *See the edit* link;
- one row of 176px tiles (140px on phone), name and price only, no card, no shadow;
- **native scroll container** with `scroll-snap`: wheel, trackpad, touch and keyboard all work, and nothing moves under the pointer;
- each tile links to **its own product**, which is what a shopper expects from a tile with a photograph and a price;
- no auto-advance, so no timer fights the pointer dot or Lenis.

It is deliberately lighter than the two product grids below it, so the homepage reads hero → edit → category index → best sellers
instead of three competing carousels.

---

## 3. Search overlay and search page

- Panel squared (radius `2px`), `min(860px, 100%)`, on paper with a hairline.
- The input is promoted to **display type** (`clamp(22px, 2.6vw, 30px)` Instrument Serif); the field's focus ring is a single ink rule
  along the bottom rather than a browser outline.
- Suggested searches are a ruled list of words, not pill chips.
- The results page heading is display type at `clamp(32px, 4.4vw, 56px)`; the results reuse the standard product grid.
- Empty state: a ruled block, a display heading, one sentence, one action — no illustration.

**Verified live:** overlay opens (panel `860px`, input `30px`), Lenis stops (`html.lenis-stopped`), **Escape closes it** and Lenis
resumes. Search field keyboard behaviour is unchanged.

---

## 4. Bag and account

- The bag's card-inside-card is gone: line items sit on hairlines, the summary is a rule and a total, the checkout button is the one
  filled element on the page.
- Quantity steppers are 44px squares inside a single hairline frame.
- Empty bag: a ruled block with a display heading and one route back into the catalogue.
- The account card is now a rule above a block rather than a box; the auth card keeps a surface but loses its shadow; inputs are 46px,
  the submit button 48px.

**Partially tested:** the empty bag and the empty account/login states were rendered and measured. Adding an item, changing a quantity
and removing it were **not** exercised — that needs a customer session and a populated cart, and this pass did not want to write to the
catalogue or the customer table.

---

## 5. Checkout and product detail

- Checkout cards lose their boxes and become ruled sections; the summary is an ink rule above the total; the `01`/`02` markers are gone;
  the terms gate and the disabled *Place order* behaviour are untouched.
- Product detail is grouped: display title → price at 22px with the compare-at struck through → variant, size, stock → purchase. Offer
  strip becomes an accent rule rather than a filled box; badges stop being pills; size targets are `48×44`; purchase buttons are 50px.

**Partially tested:** `/checkout` returns `307` to sign-in when no customer session exists (correct behaviour, pre-existing), so its
layout is styled and type-checked but **not visually verified with a signed-in customer**. Product detail was verified at three widths.

---

## 6. CSS cleanup

`app/globals.css` **13,660 → 13,379 lines**; 42 rules removed, all proven unreachable by cross-checking every selector against every
component source. `.hero-arrow` survived (an earlier version of the guard wrongly deleted it; the file was restored from backup and the
predicate corrected). Full detail in [SRM_MODA_CSS_CLEANUP.md](./SRM_MODA_CSS_CLEANUP.md).

No `!important` added. No `@media` block touched. Admin selectors untouched.

---

## 7. Protected features — verified after the changes

| Feature | Evidence (local build, 1440×900 and 390×844) |
|---|---|
| Pointer dot | `.srm-cursor` present on every route; computed `mix-blend-mode: difference` |
| Dot ring over a product | hovered a card → `transform: matrix(6.5, 0, 0, 6.5, 0, 0)`, `data-state="product"` |
| Product hover wipe | hovered a card → `clip-path: inset(0px)` (fully open); alternate layer present on 8 home cards, 12 collection cards, 3 detail images |
| Lenis | `html.lenis` on every route; `lenis-stopped` while the search overlay is open, removed on Escape |
| Hero composition | `.hero-content` band intact; **2 `.hero-arrow` controls** preserved |
| Collection masthead, 12-col staggered grid, ink closer | untouched this phase |
| Palette, Instrument Serif + Outfit | untouched |

---

## 8. Files modified

| File | Change |
|---|---|
| `components/storefront/header.tsx` | Rewritten: wordmark left, routes centred, actions right; 15px/600 routes |
| `components/storefront/luxe-rail.tsx` | Rewritten as the Luxe strip |
| `components/storefront/mobile-bottom-nav.tsx` | Shop icon `Menu` → `LayoutGrid` (the drawer it opened no longer exists) |
| `app/srm-skin.css` | Phase 2 layer: masthead, Luxe strip, search, bag, account, checkout, product detail |
| `app/globals.css` | 42 unreachable rules removed |
| `docs/SRM_MODA_PHASE2_AUDIT.md` | New |
| `docs/SRM_MODA_CSS_CLEANUP.md` | New |
| `docs/SRM_MODA_PHASE2_REPORT.md` | New (this file) |

No backend file, schema, migration, test or admin component was modified in this phase.

---

## 9. Verification matrix

Routes actually visited on the local build. **D** = 1440×900, **T** = 768×1024, **M** = 390×844.

| Route | D | T | M | Overflow (M) | Notes |
|---|---|---|---|---|---|
| `/` | ✓ | ✓ | ✓ | 0 | hero, strip, 8 category rows, 8 cards, dot, lenis |
| `/collections/all` | ✓ | ✓ | ✓ | 0 | 13 cards, 12 alternate images |
| `/collections/new-arrivals` | ✓ | ✓ | ✓ | 0 | — |
| `/products/essential-black-tee` | ✓ | ✓ | ✓ | 0 | gallery intact |
| `/search?q=tee` | ✓ | ✓ | ✓ | 0 | results grid |
| `/bag` | ✓ | ✓ | ✓ | 0 | empty state |
| `/login` | ✓ | ✓ | ✓ | 0 | split layout |
| `/reset-password` | ✓ | ✓ | ✓ | 0 | token guard message |
| `/account` | ✓ | ✓ | ✓ | 0 | renders sign-in when signed out (expected) |
| `/size-guide` | ✓ | ✓ | ✓ | 0 | — |
| `/policies/returns` | ✓ | ✓ | ✓ | 0 | canonical policy route |
| `/checkout` | ✗ | ✗ | ✗ | — | `307` to sign-in without a customer session |

Earlier in the session the same routes were also exercised against the deployed Phase 1 build; this table reports only the Phase 2 local
build.

---

## 10. Checks

| Command | Result |
|---|---|
| `tsc --noEmit` | 0 errors |
| `eslint . --max-warnings=0` | 0 problems |
| `vitest run` | **1062 passed**, 24 skipped (68 files) |
| `next build` | success |

No test was modified in Phase 2.

---

## 11. Functional regressions

**None observed.** Two things are worth stating plainly rather than burying:

1. **Luxe tile destination changed** from `/collections/srm-luxe` to `/products/<slug>`. This is a presentation decision — the tile
   shows one product's photograph and price, so it should open that product. The *See the edit* link still goes to the collection. If you
   prefer the old behaviour, it is a one-line revert.
2. **Auto-advance removed.** The rail no longer scrolls itself every 3.6 seconds. That was motion without user intent, and it moved
   content under the pointer dot. Manual scrolling is unchanged.

---

## 12. Product photography that still needs a proper shoot

The catalogue carries 12 products × 4 views. Reviewing the actual files in `public/images/products/` and the stored URLs:

| Issue | Detail |
|---|---|
| Mixed framing | Some views are cropped closer than others; the collar sits at a different height between products, so the 3:4 plate shows more or less torso. |
| Background mismatch | A few frames are warmer than the paper canvas `#FAF8F3`, which makes the image well read as a grey box next to them. |
| Inconsistent model distance | Black and navy garments are shot slightly further back, which reads as a smaller garment at the same size. |
| Detail shots | The zoomed fabric frames vary in magnification, so the "detail" image is not a consistent register. |
| Single-image product | `logo-test-tee` has one image, so it has no hover wipe and looks different in the grid. |

**Recommendation:** one shoot with a fixed camera height, one light temperature, a consistent crop (collar to hem, 12% margin), and the
same garment-to-frame ratio across all 12 products. No product record, image URL or storage object was changed in this phase.

---

## 13. Remaining work

| Item | Status |
|---|---|
| Deploy Phase 2 | **Awaiting authorisation** |
| Checkout visual verification with a signed-in customer | Not done — needs a customer session |
| Bag interactions (add, quantity, remove) | Not exercised — needs a populated cart |
| Splitting `globals.css` into storefront and admin sheets, then deleting by ownership | Not started; documented as the prerequisite for further pruning |
| Product photography | Needs a shoot, not code |
| `logo-test-tee` | Demo product; delete when no longer needed |
