# SRM Moda — CSS Cleanup

**Date:** 2026-12-03 · **Files:** `app/globals.css`, `app/srm-skin.css`, `app/admin-skin.css`

A controlled pass, not a rewrite. Every removal below is backed by evidence: the selector was extracted from the legacy sheet, then
searched for in **every** `.ts`/`.tsx` under `components/` and `app/`. A rule was removed only when none of its classes appeared anywhere.

---

## 1. Method

1. **Collect usage.** Walk `components/` and `app/`, concatenate every source file, and tokenise it. This catches literal class names,
   template strings (`category-card-${index}`) and `cn()`/conditional class expressions alike.
2. **Extract selectors.** Parse `globals.css` line by line, tracking brace depth so a rule is read whole (including `@media` wrappers,
   which are never entered).
3. **Test each selector.** Split it into classes. A rule is dead only when *every* class it names belongs to a known dead prefix **and**
   *none* of those classes appears in the sources.
4. **Exclude `@` rules.** Any selector beginning with `@` is skipped, so keyframes and media queries are untouched.
5. **Verify.** Typecheck, lint, rebuild, then re-measure the protected effects in a browser.

---

## 2. Removed (42 rules, 281 lines)

| Group | Selectors | Why it is unreachable |
|---|---|---|
| Numbered category overlays | `.category-card`, `.category-card-1`…`.category-card-8`, `.category-card-shade`, `.category-card-copy`, `.category-count`, `.category-grid` | Phase 1 replaced the markup with `.category-index` / `.category-row` |
| Campaign split | `.campaign-split`, `.campaign-image`, `.campaign-image-label`, `.campaign-copy`, `.campaign-stats` | The markup has been commented out in `home-page.tsx` since before Phase 1 |
| Service cards | `.service-card`, `.service-icon`, `.service-grid` | Replaced by `.service-facts` / `.service-fact` |
| Luxe rail | `.luxe-rail`, `.luxe-rail-btn`, `.luxe-rail-track`, `.luxe-rail-item`, `.luxe-tile`, `.luxe-tile-name`, `.luxe-stamp` | `luxe-rail.tsx` was rewritten in Phase 2 |
| Side menu | `.menu-drawer`, `.menu-drawer *` | The drawer and its component were deleted |
| Removed details | `.form-step`, `.hero-caption`, `.hero-dots` | Markup deleted in earlier passes |

`app/globals.css`: **13,660 → 13,379 lines**.

---

## 3. Deliberately retained

| Kept | Reason |
|---|---|
| `.hero-arrow` | Still rendered. The first automated attempt deleted it; the guard was wrong, the file was restored from backup, and the corrected predicate kept it. Verified present: **2 arrows** on the homepage after cleanup. |
| Every `@media` block | Removing one risks a responsive regression that a desktop screenshot cannot catch. |
| Every `@keyframes` | Some are shared with admin and with the protected pointer/wipe effects. |
| Admin selectors (`.admin-*`, `.status-pill`, tables, forms) | The console shares `globals.css`. None of the removed selectors is referenced in `components/admin`. |
| `.product-card*`, `.checkout-*`, `.bag-*`, `.auth-*` | Live, and the Phase 2 layer overrides them rather than replacing them. |
| `app/srm-skin.css` (2,169 lines) | The design layer itself. It is the single source of truth for SRM tokens; nothing was removed from it. |

---

## 4. Specificity conflicts found (documented, not forced)

| Conflict | Status |
|---|---|
| `.collection-masthead:not(.collection-masthead-luxe) .collection-title-row h1` (3 classes) out-ranks the skin | **Resolved** in Phase 1 by matching specificity (`.collection-page .collection-masthead .collection-title-row h1`) |
| `.collection-title-row h1 { font: 500 clamp(...)/.96 var(--font-display) }` — shorthand resets family, weight, leading | Left in place; the skin re-declares all four properties. Documented as a trap rather than edited, because the shorthand is also the fallback when the skin fails to load. |
| `.checkout-summary h2 { letter-spacing: -.055em }` | Overridden in the skin (`.checkout-summary h2 { letter-spacing: -.012em }`). Kept for the no-skin fallback. |

No `!important` was added anywhere in this pass. The existing uses in the skin are limited to the label rule that guards against a
legacy ancestor forcing capitals.

---

## 5. What was *not* attempted

- **A bulk delete of `globals.css`.** The sheet still styles the admin console, the hero, the collection grid and every form. Pruning it
  properly means splitting it into a storefront sheet and an admin sheet first, then deleting by ownership — a refactor with real
  regression risk that deserves its own branch and its own round of screenshots.
- **Consolidating the two layers.** The Phase 2 rules were appended to `srm-skin.css` in clearly marked sections rather than folded into
  the Phase 1 rules, so the history stays legible. A future pass can merge them section by section.

Estimated remaining dead weight: roughly 400–800 lines of `globals.css` belong to sections that are only reachable on one of the two
surfaces. That pass needs the sheet split first.

---

## 6. Evidence the cleanup did not regress anything

After the removal, on the local production build:

```
tsc --noEmit                0 errors
eslint . --max-warnings=0   0 problems
vitest run                  1062 passed, 24 skipped
next build                  success
```

Browser, 1440×900 and 390×844:

```
/                            hero arrows 2 · wipe 8 · dot difference · lenis
/collections/all             wipe 12 · overflowX 0 (phone)
/products/essential-black-tee wipe 3
hover a card                 clip-path: inset(0px)      ← the wipe still runs
pointer over a card          scale(6.5) → the ring       ← the dot still expands
overlay open                 html.lenis-stopped         ← scroll still pauses
```
