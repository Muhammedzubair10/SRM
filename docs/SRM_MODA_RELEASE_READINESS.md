# SRM Moda — Release Readiness

**Date:** 2026-12-03 · **Branch:** `main` · **Status:** ready except one verification gap and two owner decisions
**Not deployed · not pushed**

---

## 1. Release integrity

| Item | Value |
|---|---|
| Implementation commit | `6784fca` — design(storefront): Phase 2 |
| Verification documentation commit | `bd79181` — docs: pre-deployment verification gate |
| Release candidate tip | the commit that adds this report (documentation only; no application file) |
| Branch | `main`, local only — `git log origin/main..HEAD` shows the commits are unpushed |
| Working tree | clean after the release-documentation commit |
| Files that exist only locally | `docs/SRM_MODA_LEGAL_CONTENT.md`, this report |

`git diff --name-only eb6cbb0..6784fca` contains only storefront CSS, three storefront components and documentation. No `lib/`, no
`supabase/`, no `app/api/`, no `components/admin/`.

---

## 2. Checkout verification — **blocked, with the cause proven**

| Attempt | Result |
|---|---|
| Request `/checkout` unauthenticated | `307` → `/login?returnTo=/checkout` (the server-side guard) |
| Local Supabase stack (`supabase start`) | **cannot run** — Docker Desktop daemon is not running (`failed to connect to the docker API at npipe://…/dockerDesktopLinuxEngine`) |
| Browser-side session stub (CDP `Fetch` interception of `/me` and `/cart`) | **does not help** — the guard is server-side, so the document never reaches the checkout component |
| Write a test customer to Supabase | **not permitted** by this gate |

So the checkout layout remains **styled, type-checked and unit-covered, but not rendered**. Nothing about it has been claimed as verified.

### To unblock (either is enough)

1. **Start Docker Desktop** → `supabase start` → `supabase db reset` (applies migrations `0001`–`0023` and the seed) → create a test
   customer with a throwaway password → run the app with `SUPABASE_URL` pointed at `http://127.0.0.1:54321` → sign in → verify at three
   widths. Nothing touches production.
2. **Give me one test-customer password** for an account that already exists, and I verify against production **read-only** (browse and
   measure; no order, no settings write).

---

## 3. Legal pages — **fixed, no dead links remain**

`/policies/terms` and `/policies/privacy` return 404 because `legal_pages` holds no row for those slugs. Two hard-coded links existed:

- `components/storefront/pages/login-page.tsx` — the terms sentence on sign-in and sign-up.
- `components/storefront/footer.tsx` — already mapped only the rows that exist, so it was never the culprit.

The login sentence now renders **links when the policy exists and plain text when it does not**. No legal wording was written or implied.
`checkout-page.tsx` already fell back to "I agree to the terms of sale."

Verified on the rebuilt app, nine pages, every rendered internal destination:

```
visible destinations checked   32
non-200                        0
```

Content structure and the list of facts the owner must supply and approve: [SRM_MODA_LEGAL_CONTENT.md](./SRM_MODA_LEGAL_CONTENT.md).

---

## 4. LuxeRail behaviour — preserved as instructed

```
luxe tile destinations   /products/stone-oversized-hoodie → 200      (one product in the Luxe collection today)
see-the-edit href        /collections/srm-luxe
```

Each tile owns its product page; *See the edit* keeps the collection. No auto-advance, native scroll-snap, reduced-motion respected.

---

## 5. Regression checks

| Command | Result |
|---|---|
| `tsc --noEmit` | 0 errors |
| `eslint . --max-warnings=0` | 0 problems |
| `vitest run` | **1062 passed**, 24 skipped (68 files) |
| `next build` | success |

No test was modified.

### Browser, final build, three widths

| | desktop 1440 | tablet 768 | phone 390 |
|---|---|---|---|
| `/` | overflow −15 · dot ✓ · blend difference · wipe 8 · arrows **2** · lenis ✓ · nav flex | same, nav hidden | overflow **0** · bottom nav fixed |
| `/collections/all` | overflow −15 · wipe 12 · lenis ✓ | same | overflow **0** |
| `/products/essential-black-tee` | overflow −15 · wipe 3 · lenis ✓ | same | overflow **0** |

Exercised, not just observed:

```
hover a card        clip-path: inset(0px)          ← the wipe still runs
pointer on a card   product · scale(6.5)           ← the dot still opens into its ring
open the search     panel true · lenis-stopped true
press Escape        panel false · lenis-stopped false
```

Navigation: 3 centred routes on desktop, hidden below 900px, bottom bar fixed on phone; every destination the removed drawer used to offer
still answers 200.

---

## 6. Blockers before production

| # | Blocker | Owner action |
|---|---|---|
| 1 | Checkout never rendered | Start Docker for a local Supabase, **or** provide one test-customer password |
| 2 | Terms / privacy content does not exist | Approve content from the brief, then insert the two `legal_pages` rows |
| 3 | Deploy authorisation | Say go, and `6784fca` is pushed |

## 7. Known, accepted differences from the pre-Phase-2 site

1. Mobile drawer removed (your instruction); every destination retained elsewhere.
2. Luxe tiles open their own product; *See the edit* keeps the collection (your instruction this round).
3. Luxe auto-advance removed.

Nothing else in navigation or interaction changed.
