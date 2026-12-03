# SRM Moda — Phase 2 Report

**Branch:** `main` · **Code under test:** `6784fca` · **State:** verified locally on a production build · **Deployed:** no
*(the documentation commit that follows carries no application change)*

Companions: [Phase 2 audit](./SRM_MODA_PHASE2_AUDIT.md) · [CSS cleanup](./SRM_MODA_CSS_CLEANUP.md) · [design system](./SRM_MODA_DESIGN_SYSTEM.md)

---

## 1. Masthead (the explicit request)

Wordmark at the left edge, the three shop routes centred, actions flush right — a three-column grid.

| Property | Value |
|---|---|
| Wordmark | `justify-self: start`, at the page gutter |
| Routes | `justify-self: center`, `gap: clamp(24px, 3.4vw, 56px)` |
| Route type | `15px`, weight `600`, tracking `-0.005em`, sentence case |
| Hover / current | a 1px rule grows from the left; the current route keeps it |
| Touch targets | every route and icon control ≥44px |
| Phone (<900px) | routes hidden; wordmark left, actions right; bottom bar carries navigation |

Measured: `15px/600`, gap `48.96px` desktop, `26.1px` tablet; nav centre `713px` against a `720px` viewport centre (the 7px is the
action cluster being wider than the wordmark).

---

## 2. LuxeRail

Rebuilt. The old block was a self-driving carousel: an `SRM LUXE` stamp, two arrows, a 3.6s auto-advance, drag handling, a triplicated
track and a separate mobile grid — and every tile linked to the collection rather than to the product it showed.

The new block is a quiet editorial strip: ruled heading *The Luxe edit* with one *See the edit* link; one row of 176px tiles (140px on
phone) with name and price only; a **native scroll container** with `scroll-snap`, so wheel, trackpad, touch and keyboard all work and
nothing moves under the pointer; each tile links to **its own product**.

**Live check:** the strip currently yields **one** tile (`/products/stone-oversized-hoodie`) because the Luxe collection holds one
product. The link destination is correct; the strip will fill as the collection grows.

---

## 3. Search overlay and search page

- Panel squared (radius `2px`), `min(860px, 100%)`, paper with a hairline.
- Input promoted to display type (`clamp(22px, 2.6vw, 30px)` Instrument Serif); focus is a single ink rule, not a browser outline.
- Suggestions are a ruled word list, not pill chips.
- Results page: display heading at `clamp(32px, 4.4vw, 56px)`; the standard product grid; ruled empty state with one action.

**Verified:** overlay opens (panel `860px`, input `30px`), `html.lenis-stopped` while open, **Escape closes it** and Lenis resumes.

---

## 4. Bag, account and checkout

- Bag: card-in-card gone — line items on hairlines, one ink rule above the total, one filled action.
- Quantity steppers are 44px squares inside a single hairline frame.
- Account: a rule above the block instead of a box; auth card keeps a surface but loses its shadow; inputs 46px, submit 48px.
- Checkout: cards become ruled sections; summary is an ink rule above the total; `01`/`02` markers gone; the terms gate and the
  disabled *Place order* are untouched.

**Checkout status: not rendered.** It answers `307` to sign-in without a customer session and no test credential was available — see §9.

---

## 5. Product detail

Grouped: display title → price at 22px with the compare-at struck through → variant, size, stock → purchase. The offer strip is an accent
rule rather than a filled box; badges stop being pills; sizes are `48×44`; purchase buttons are 50px. Gallery, thumbnails, arrows and
zoom are untouched.

---

## 6. CSS cleanup

`app/globals.css` **13,660 → 13,379 lines**; 42 rules removed, each proven unreachable by cross-checking every selector against every
component source. `.hero-arrow` survived (an earlier guard wrongly deleted it; restored from backup, predicate corrected). No
`!important` added; no `@media` touched; admin selectors untouched. Detail in [SRM_MODA_CSS_CLEANUP.md](./SRM_MODA_CSS_CLEANUP.md).

---

## 7. Protected features — verified after every change

| Feature | Evidence (1440×900 and 390×844, local build) |
|---|---|
| Pointer dot | `.srm-cursor` on every route; computed `mix-blend-mode: difference` |
| Dot ring over a product | `transform: matrix(6.5, 0, 0, 6.5, 0, 0)`, `data-state="product"` |
| Product hover wipe | hovered a card → `clip-path: inset(0px)`; alternates on 8 home cards, 12 collection cards, 3 detail images |
| Lenis | `html.lenis` everywhere; `lenis-stopped` while the overlay is open, cleared on Escape |
| Hero composition | paper band intact; **2 `.hero-arrow`** controls preserved |
| Collection masthead, 12-col staggered grid, ink closer | untouched |
| Palette, Instrument Serif + Outfit | untouched |

---

## 8. Files modified in Phase 2

`components/storefront/header.tsx` (rewritten) · `components/storefront/luxe-rail.tsx` (rewritten) ·
`components/storefront/mobile-bottom-nav.tsx` (Shop icon) · `app/srm-skin.css` (Phase 2 layer) · `app/globals.css` (42 rules removed) ·
`docs/SRM_MODA_PHASE2_AUDIT.md`, `docs/SRM_MODA_CSS_CLEANUP.md`, `docs/SRM_MODA_PHASE2_REPORT.md`.

No backend file, schema, migration, test or admin component was modified.

---

## 9. Verification matrix

Local production build (`next start`), routes visited. **D** 1440×900 · **T** 768×1024 · **M** 390×844.

| Route | D | T | M | Overflow (M) | Notes |
|---|---|---|---|---|---|
| `/` | ✓ | ✓ | ✓ | 0 | hero, Luxe strip, 8 category rows, dot, lenis |
| `/collections/all` | ✓ | ✓ | ✓ | 0 | 13 cards, 12 alternates |
| `/collections/new-arrivals` | ✓ | ✓ | ✓ | 0 | — |
| `/collections/:slug` (all 8 categories) | ✓ | — | — | 0 | HTTP 200 for every slug |
| `/products/essential-black-tee` | ✓ | ✓ | ✓ | 0 | gallery, sizes, add to bag |
| `/search?q=tee` | ✓ | ✓ | ✓ | 0 | results grid |
| `/bag` | ✓ | ✓ | ✓ | 0 | add → + → − → remove, empty state |
| `/login` | ✓ | ✓ | ✓ | 0 | split layout |
| `/reset-password` | ✓ | ✓ | ✓ | 0 | token guard message |
| `/account` | ✓ | ✓ | ✓ | 0 | renders sign-in when signed out (expected) |
| `/size-guide` | ✓ | ✓ | ✓ | 0 | — |
| `/policies/returns` | ✓ | ✓ | ✓ | 0 | canonical policy route |
| `/checkout` | ✗ | ✗ | ✗ | — | `307` → sign-in; **not rendered** |

### Checks

| Command | Result |
|---|---|
| `tsc --noEmit` | 0 errors |
| `eslint . --max-warnings=0` | 0 problems |
| `vitest run` | **1062 passed**, 24 skipped (68 files) |
| `next build` | success |

No test was modified to pass.

---

## 10. Functional regressions

**None observed.** Three differences from the previous version are deliberate and stated for a decision:

1. **Luxe tile destination** changed from `/collections/srm-luxe` to `/products/<slug>` — a tile showing one product's photograph and
   price should open that product. *See the edit* still points at the collection. One-line revert if you prefer the old behaviour.
2. **Luxe auto-advance removed** — motion without user intent, and it moved content under the pointer dot. Manual scrolling is unchanged.
3. **The mobile drawer is gone** (removed in the previous pass at your instruction). Every destination it offered still answers 200
   without it; the bottom bar carries Home, Shop, Saved, Bag and You.

### Pre-existing defect found (not caused by Phase 2)

`/policies/terms` and `/policies/privacy` both return **404**. `components/storefront/footer.tsx` has an empty diff against the Phase 1
commit, and `legal_pages` holds no usable row for those slugs. Fixing it means writing policy content — a business decision, not a
styling one.

---

## 11. Product photography that still needs a proper shoot

| Issue | Detail |
|---|---|
| Mixed framing | Collar height differs between products, so the 3:4 plate shows more or less torso. |
| Background mismatch | A few frames are warmer than the paper canvas `#FAF8F3`, so the image well reads as a grey box beside them. |
| Inconsistent model distance | Black and navy garments read smaller at the same size. |
| Detail shots | Magnification varies, so "detail" is not a consistent register. |
| Single-image product | `logo-test-tee` has one image: no hover wipe, and it looks different in the grid. |

Recommendation: one shoot, fixed camera height, one light temperature, consistent crop (collar to hem, 12% margin). No product record,
image URL or storage object was changed.

---

## 12. Remaining work / decisions requested

1. **Checkout verification needs a test-customer credential.** Provide the password for an existing test account, or authorise creating a
   throwaway customer in production Supabase (this gate forbade writes). Everything else about checkout is styled and type-checked.
2. **Authorise the production deploy** of `6784fca`.
3. **Luxe tile destination** — confirm `/products/<slug>` (current) or revert to the collection link.
4. **Policy pages** — decide whether to write terms/privacy content or remove the links until they exist.
5. Splitting `globals.css` into storefront and admin sheets, then deleting by ownership, remains the prerequisite for deeper pruning.
