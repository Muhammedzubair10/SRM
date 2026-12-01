# SRM â€” Lite Implementation Audit

> **Update — 2026-12-01.** Two things changed after this audit was written; they are recorded here rather than by rewriting the document.
>
> 1. **Customer sign-in is now Google.** `POST /auth/google` verifies a Google Identity Services ID token server-side (`lib/backend/google.ts`:
>    RS256 against Google's JWKS, plus issuer, audience, expiry and verified-e-mail checks) and starts the same session the e-mail code did.
>    The e-mailed-code endpoints are kept but are unreachable from the UI until a sending domain is verified; the login screen is a split
>    editorial page with the official Google button. CSP allows `accounts.google.com` only when `NEXT_PUBLIC_GOOGLE_CLIENT_ID` is set.
> 2. **The visual system is new.** `app/srm-skin.css` loads after `globals.css` and replaces the black/gold identity with a warm bone canvas,
>    one terracotta accent, Instrument Serif display type + Outfit UI type, pill actions, a light translucent header and an espresso footer.
>    Sections 1–2 still describe structure and features accurately; read "black/gold" and "MSG91/email OTP" statements as historical.


**Audit date:** 30 November 2026 (Asia/Calcutta), facts verified up to **22:15 IST**. **Scope:** the working tree at `C:\Users\kmoha\SRM` only. **Method:** static reading of the files cited below; no build, install, test run, database connection or network call was performed by this audit, so every "passes"/"works" statement is a reading of code, not an observed result.

**Executive summary.** The repository is a single Next.js 15 (App Router, React 19, TypeScript, Tailwind v4) application containing a storefront, an admin CMS and a REST API in one deployable unit. The API is not a separate service: `/api/v1/[...path]` is a same-origin proxy that dispatches **in-process** into a hand-written router in `lib/backend/`, which talks to Supabase Postgres/Storage with the service-role key. Business invariants (stock, order totals, payment state, returns) live in 17 SQL migrations with row-locking Postgres functions, and Row Level Security is enabled with **zero** policies, so only the server can touch data. The client/API contract is defined once in Zod (`lib/api/schemas.ts`, 684 lines) and kept aligned with `openapi/openapi.yaml` (72 paths, 87 operations) by a unit test. The feature set is genuinely broad â€” per-size inventory, COD + Razorpay, cancellable orders, returns/refunds, size guides, print options, hero banners with images *and* FFmpeg-transcoded video, an email retry queue, CSV exports, Swagger UI. That breadth is what a "Lite" build must trim: three external services (Supabase, Resend, Razorpay), server-side FFmpeg, a 13,650-line stylesheet, and brand/domain/namespace literals spread across ~40 files. Two rebrands landed **while this audit was running** â€” a mechanical `ONE 2 1 EIGHT â†’ SRM` pass at 21:33 and the MSG91-SMS â†’ e-mailed-code sign-in migration between 21:39 and 22:05 â€” so Â§4 separates what is still hardcoded from what was fixed during the audit.

**Snapshot caveat (reproducibility).** The folder is not a Git repository (`git` reports "not a git repository"), and it changed under this audit. Observed drift: brand rename at 21:33; `0017_email_otp.sql` created 21:44; `lib/msg91-widget.ts` and its two tests deleted, `customerSchema.phone` made nullable, `.env.example` rewritten and `docs/privacy-policy.txt` rebranded before 22:10 (`node_modules/`, `.next/` and `node_modules/.vitest-cache/` now exist, so another process installed, built and ran tests). Where the tree contradicts itself, Â§9 names the contradiction rather than guessing intent.

---

## 1. Existing architecture

### 1.1 Runtime

| Concern | Choice | Evidence |
| --- | --- | --- |
| Framework | Next.js `^15.5.0`, App Router; `output: 'standalone'` only when `BUILD_STANDALONE=1` | `package.json`, `next.config.ts:10` |
| UI | React `^19.1.0` (RSC + client islands), `@tanstack/react-query ^5.104.5`, `lucide-react` | `package.json`, `components/providers/app-providers.tsx` |
| Language | TypeScript 5.8, `strict: true`, `noEmit`, alias `@/*` | `tsconfig.json`, `vitest.config.ts:5-9` |
| Styling | Tailwind v4 via `@tailwindcss/postcss` (`@import "tailwindcss"`) plus one 13,650-line stylesheet with `:root` tokens (`--ink: #161715`, `--accent: #ba8452`) | `postcss.config.mjs`, `app/globals.css:1-13` |
| Node | 24 (`engines.node: "24.x"`, `.nvmrc` = `24`) | `package.json:46-48`, `.nvmrc` |
| Validation | Zod v4 on the wire **and** for server env | `lib/env.ts`, `lib/api/schemas.ts` |
| Tests | Vitest 5, `environment: node`, `tests/unit/**/*.test.ts`, `server-only` aliased to an empty module | `vitest.config.ts`, `tests/unit/helpers/empty.ts` |
| Lint | ESLint 9 flat config, `--max-warnings=0` | `eslint.config.mjs`, `package.json:9` |
| Images | `images.unoptimized = true`; pre-optimised WebP in `public/images/**` | `next.config.ts:12` |

There is no ORM. Every read is a PostgREST builder call (`db().from('orders').select(...)`); every write that must be atomic is an RPC (`db().rpc('place_order', â€¦)`).

### 1.2 Request flow

```
browser (RSC payload / fetch to /api/v1/*)
   â”‚
   â”œâ”€ GET /docs, /api/v1/openapi.json ......... Swagger UI + spec (gated by ENABLE_API_DOCS)
   â”œâ”€ /api/webhooks/{razorpay,resend} ......... raw-body signature check â†’ rpc / email_log
   â”œâ”€ /api/internal/email-retry ............... x-email-retry-secret â†’ retry worker
   â”œâ”€ /api/revalidate ......................... x-revalidate-secret â†’ revalidateTag(tags)
   â”œâ”€ /api/health[?deep=1] .................... liveness / readiness (+ FFmpeg probe)
   â”‚
   â””â”€ /api/v1/[...path]  (nodejs, force-dynamic)
        â”œâ”€ sanitizeProxyPath(segments)         (â‰¤8 segments; no . / \ NUL)
        â”œâ”€ isSameOriginWrite(origin, host)     (writes only; no Origin â‡’ treated as non-browser)
        â”œâ”€ body cap 1,000,000 bytes
        â”œâ”€ forward only: cookie, content-type, accept, accept-language,
        â”‚                idempotency-key, x-csrf-token, user-agent
        â”œâ”€ resolveClientIp(headers, trustedProxy) â†’ x-forwarded-for (or "unverified")
        â””â”€ serverTransport(...)
             â”œâ”€ API_MODE=supabase â†’ handleBackendRequest(Request)   â† in-process
             â””â”€ API_MODE=live     â†’ fetch(API_BASE_URL + path)       â† external REST

handleBackendRequest (lib/backend/core.ts:137)
  â”œâ”€ route table match (method + regex built from '/products/:slug')
  â”œâ”€ CSRF: X-CSRF-Token == srm_csrf cookie (sha256 + timingSafeEqual)
  â”œâ”€ ctx.body(ZodSchema) â†’ 422 { error.fieldErrors }
  â”œâ”€ handler â†’ db()/rpc() with SUPABASE_SERVICE_ROLE_KEY (bypasses RLS)
  â””â”€ Set-Cookie (HttpOnly; SameSite=Lax; Secure when the site URL is https)
```

Server Components skip the HTTP proxy: `lib/api/server.ts` â†’ `serverTransport` dispatches **in-process** to the same `handleBackendRequest` (`lib/api/server-transport.ts:64-67`), with a small stale-while-revalidate map (`MAX_STALE_MS = 10 min`) because in-process dispatch defeats Next's fetch cache.

Three routes deliberately **bypass** the JSON proxy, because it buffers bodies as text and caps them at 1 MB: `app/api/v1/admin/uploads/route.ts` (multipart images), `.../banner-video/route.ts` and `.../banner-video/sessions/[id]/chunk/route.ts` (8 MB binary chunks). Each re-implements only the same-origin check and calls `handleBackendRequest(request)` directly, **without** `clientIp` â€” so `ctx.ip` is `unverified` inside them (no IP limits are applied there).

### 1.3 The layered `lib/api` client (Zod as the source of truth)

| File | Role |
| --- | --- |
| `lib/api/schemas.ts` (684 lines, 163 exported symbols) | Every request/response shape, enums and limits: `phoneSchema`, `emailSchema`, `otpCodeSchema`, `customerSchema` (now `{ id, email, phone?.nullish(), name }`, line 284), `sessionSchema`, admin input schemas, `safeUrl` for CMS media |
| `lib/api/http.ts` | `createCaller(transport)`: path+query, JSON body, `Idempotency-Key`, 2 retries **only** on GET, schema-parse of the response, `ApiError` mapping, never masks Next.js control-flow digests |
| `lib/api/browser-transport.ts` | Always `/api/v1`; one shared CSRF token (single in-flight promise), one retry on `csrf_invalid` |
| `lib/api/server-transport.ts` | In-process dispatch (supabase) or `fetch` (live); forwards cookies when `forwardCookies`; refuses redirects; `clearServerCache()` after writes |
| `lib/api/create-api.ts` + `repositories/*` (8) | `catalog, cart, orders, auth, reviews, content, wishlist, admin` facades |
| `lib/api/queries.ts` | React `cache()` wrappers so layout + page + `generateMetadata` make one upstream call per render |
| `lib/api/errors.ts` | `ApiError` with a shopper-safe `message`, `code`, `fieldErrors`, `requestId` |
| `lib/api/proxy.ts` | Pure, unit-tested proxy rules: path sanitising, same-origin writes, header allow-list, 1 MB cap |

`tests/unit/openapi-contract.test.ts` asserts the three-way agreement **route table â‡„ OpenAPI YAML â‡„ frontend repositories** by importing `backendRoutes()`.

### 1.4 Server-only secrets policy

* `lib/env.ts` is the only module that reads `process.env` for application config; it is a pure, memoised Zod parser with production-only guards (https, no placeholder host, Razorpay pair, Resend pair, `TRUSTED_PROXY`, `NEXT_PUBLIC_SITE_URL` required in staging/production).
* `import 'server-only'` guards `lib/site.ts`, `lib/api/server.ts`, `lib/api/server-transport.ts` and every `lib/backend/**` module.
* The service-role key is instantiated in exactly one place â€” `lib/backend/core.ts:20-33` (`clients()` â†’ `{ service, anon }`), exposed as `db()`. The anon key exists only to verify admin passwords through Supabase Auth (`authClient()`).
* No `NEXT_PUBLIC_*` variable exists except `NEXT_PUBLIC_SITE_URL`, and it is read server-side only (grep: appears in `lib/env.ts` and tests, never in `components/`).
* `.gitignore:14-15` ignores `.env*` except `.env.example`; no `.env`, `.env.local` or `.env.production` file exists in the tree.

### 1.5 Cookies, sessions and auth

| Purpose | Cookie (current) | Lifetime | Attributes |
| --- | --- | --- | --- |
| CSRF double-submit | `srm_csrf` | 8 h | `Path=/; HttpOnly; SameSite=Lax` (+`Secure` when the site URL is https) |
| Guest cart | `srm_cart` | 30 days | same |
| Customer session | `srm_session` | 7 days (`CUSTOMER_SESSION_SECONDS`) | same |
| Admin session | `srm_admin_session` (env `ADMIN_SESSION_COOKIE`) | 8 h (`ADMIN_SESSION_SECONDS`) | same |

Evidence: `lib/backend/core.ts:61` (`COOKIES`), `core.ts:157` (`setCookie`), `lib/backend/auth.ts:9-10`, `lib/env.ts:25`. Names were `o218_*` before the 21:33 rename; `scripts/brand-scan.mjs` records the mapping.

**Customer auth (current).** `POST /auth/otp/request` takes `{ email }`, applies `otp:<email>` 3/10 min and `otp-ip:<ip>` 15/h, inserts an `otp_requests` row, generates `OTP_CODE_LENGTH` digits, stores `sha256("<requestId>:<code>")` and sends the code via `sendOtpEmail()` (Resend, or Mailpit locally). `POST /auth/otp/verify` takes `{ requestId, email, code }`, enforces `attempts < 5`, compares hashes without early exit, deletes the row (single use), then finds **or creates** `customers` by e-mail and issues a 7-day session. Evidence: `lib/backend/routes/storefront.ts:444-496`, `lib/backend/otp.ts`, `lib/backend/integrations.ts` (`sendOtpEmail()`), `supabase/migrations/0017_email_otp.sql`, `lib/env.ts:46-49` (4â€“8 digits, default 6; TTL 60â€“3600 s, default 600).

**Admin auth.** `POST /admin/auth/login` â†’ Supabase Auth `signInWithPassword` with the anon key â†’ the user must exist in `admin_users` and be `active` â†’ random 32-byte token stored as sha256 in `admin_sessions` â†’ HttpOnly cookie. Authorisation is a per-area role map (`catalog`, `content`, `reviews`, `orders`, `leads`, `dashboard`, `settings`) in `lib/backend/auth.ts:28-36`. No MFA: `POST /admin/auth/mfa` always throws `400 mfa_not_enabled` (`routes/admin.ts:68`).

**Page guards.** `middleware.ts` only checks cookie *presence* for `/admin/*` and sets `noindex, no-store`; real authorisation is `app/admin/(console)/layout.tsx` calling `serverApi.admin.auth.me({ forwardCookies: true })`. Customer-only pages use `lib/auth/customer-guard.ts` (`/checkout` â†’ `307 /login?returnTo=%2Fcheckout`) with open-redirect-safe `lib/return-to.ts`.

### 1.6 File tree map (top level, one line each)

```
app/            routes only: (storefront)/ (public shop), admin/ (isolated CMS), api/ (proxy, uploads,
                openapi.json, webhooks, health, revalidate, internal/email-retry), docs/ (Swagger UI),
                sitemap.ts, robots.ts, layout.tsx, globals.css, fonts/*.ttf
components/     storefront/ (+ pages/), admin/, ui/, providers/ â€” presentational React only
lib/            domain + integration layer: api/ (client + Zod), backend/ (the server), auth/, hooks/,
                env.ts, site.ts, catalog.ts, inventory.ts, payments.ts, size-guide.ts, product-*.ts,
                security-headers.ts, upload-limits.ts, tracking-url.ts, return-to.ts, video-plan.ts,
                image-optimizer.ts, image-refs.ts, gallery-*.ts, hero-*.ts, colour-name.ts, format.ts
supabase/       migrations/0001..0017, seed.sql, apply_all.sql (combined), tests/*.sh (disposable Postgres)
tests/unit/     65 Vitest files (+ helpers/) â€” pure logic, route handlers with fake DBs, source guards
openapi/        openapi.yaml â€” OpenAPI 3.1, 72 paths / 87 operations, unique operationIds
scripts/        create-admin.mjs, smoke.mjs, copy-swagger.mjs, brand-scan.mjs, fix-*.mjs (in-flight)
public/         images/ (campaign, products), splash-screen.mp4, swagger/ (generated, gitignored)
docs/           ARCHITECTURE, BACKEND_INTEGRATION, SETUP, DEPLOYMENT, EMAIL_SETUP, REMAINING_WORK,
                IMPLEMENTATION_AND_QA, BASELINE_AND_VERIFICATION, VERCEL_PREVIEW, ORDER_FLOW_MANUAL_QA,
                API_TESTING, privacy-policy.txt, prototype/
.github/        workflows/ci.yml (lintâ†’typeâ†’testâ†’buildâ†’auditâ†’docker), workflows/deploy.yml (SSH to VPS)
Dockerfile, docker-compose.yml (dev + Mailpit), docker-compose.prod.yml, vercel.json (bom1, 30 s proxy)
```

### 1.7 Data model (36 tables, 17 functions, 2 buckets)

All tables live in `public`, all have RLS enabled with **no policies**, and all are revoked from `anon`/`authenticated` (`0001_init.sql:304-317`, `0002_backend_features.sql:106-113`, `0005:73-76`, `0014:98`, `0016:19-25`).

| Group | Tables | Notes |
| --- | --- | --- |
| Catalogue | `categories`, `products`, `product_variants`, `coupons`, `product_size_guides`, `product_print_options` | `product_variants.stock` is the only real inventory; `products.stock_display` âˆˆ `exact/status/low_stock` (0002) |
| Content / CMS | `store_settings` (single row `id=1`), `hero_slides`, `legal_pages`, `pincode_rules` | `store_settings.luxe_feature` jsonb (0011); `hero_slides` gains 6 media columns + `updated_at` (0010) |
| Customer | `customers`, `customer_sessions`, `otp_requests`, `customer_addresses`, `wishlist_items` | e-mail is the identity after 0017; `phone` is nullable but still `unique` from 0001 |
| Cart | `carts`, `cart_items` | the cart id lives in the `srm_cart` cookie |
| Orders | `orders`, `order_items`, `order_status_history`, `payments`, `idempotency_keys` | `orders.number` = `'SRM-' || nextval`; `stock_restored` makes restock idempotent |
| Returns | `returns`, `return_items`, `return_history`, `refunds` | one refund per return and per cancellation (partial unique indexes) |
| Inventory audit | `inventory_movements` | `delta`, `stock_after`, reason check |
| Email | `email_log`, `webhook_events` | `dedupe_key` unique; `claim_email_log` serialises workers (0009) |
| Engagement | `reviews`, `leads`, `lead_activity`, `newsletter_subscriptions` | reviews default to `pending` |
| Admin / abuse | `admin_users`, `admin_sessions`, `rate_events` | `rate_events` is the fixed-window store; nothing prunes it |

Functions: `place_order`, `restock_order`, `release_stale_orders`, `dashboard_stats`, `transition_order`, `settle_payment`, `save_product`, `save_product_with_size_guide`, `size_guide_valid`, `size_guide_complete`, `cancel_order_customer`, `create_return`, `process_return`, `claim_email_log`, `sweep_stale_email_sending`, `reorder_hero_slides`, plus the trigger function `snapshot_item_returnable`. All are `security definer`, granted to `service_role` only â€” `0003_service_role_grants.sql` exists because the first staging run hit `permission denied for table`.

Storage: `media` (public, 10 MiB after 0012, `image/jpeg|png|webp|avif`) and `banner-media` (public, 50 MiB after 0013, `video/mp4|webm`). Optional `pg_cron` job `release-stale-orders` every 15 minutes (`0001:491-497`).

### 1.8 Endpoint surface by audience (72 documented paths)

| Audience | Count | Paths |
| --- | --- | --- |
| Anonymous-capable | 25 | `/health`, `/ready`, `/csrf-token`, `/products`, `/products/{slug}`, `/products/{slug}/related`, `/products/{slug}/reviews` (GET), `/categories`, `/collections`, `/inventory/availability`, `/serviceability`, `/content/storefront`, `/content/pages/{slug}`, `/cart`, `/cart/items`, `/cart/items/{id}`, `/cart/coupon`, `/orders/{id}` + `/cancel` + `/returns` (token-accessed), `/newsletter/subscriptions`, `/leads`, `/auth/otp/request`, `/auth/otp/verify`, `/auth/logout` |
| Customer session required | 8 | `POST /orders`, `POST /payments/{id}/verify`, `/me`, `/me/orders`, `/me/wishlist`, `/me/wishlist/{productId}`, `/me/addresses`, `/me/addresses/{id}` |
| Admin session + role | 39 | everything under `/admin/*`: auth (4), dashboard (1), products (4), categories (2), print options (1), orders (3), returns (2), reviews (2), leads (3), content/settings (2), hero slides (5), luxe (1), pages (2), uploads (4), banner-video sessions/jobs (5) |

The admin block is more than half of the API surface, which is why most Â§6 removal candidates are admin routes; the anonymous block is the part a Lite build must keep intact.

---

## 2. Existing functional features

Legend: **Complete** = implemented end-to-end with the server as authority; **Partial** = works but lacks an admin surface, a migration or a paid dependency.

### 2.1 Storefront

| Feature | Where it lives | Status |
| --- | --- | --- |
| Home page | `app/(storefront)/page.tsx` â†’ `components/storefront/pages/home-page.tsx`; data from `GET /content/storefront` (`routes/storefront.ts:175`) | Complete |
| Hero carousel (image + video, desktop/mobile slots, pause/swipe) | `components/storefront/{hero-carousel,hero-media}.tsx`, `lib/hero-{media,nav,pause,timing}.ts`; DTO at `routes/storefront.ts:35-43` | Complete (video *upload* needs FFmpeg) |
| Luxe rail + "THE PRIVATE EDIT" band | `components/storefront/{luxe-rail,luxe-feature-band}.tsx`, `lib/luxe-feature.ts`; content from `store_settings.luxe_feature` (0011) | Complete |
| Collections (`all`, `best-sellers`, `new-arrivals`, `srm-luxe`, `layering-edit`) | `COLLECTIONS` const at `routes/storefront.ts:21-26`; page `collections/[slug]/page.tsx` | Complete, **hardcoded list** |
| Categories | `GET /categories`; `lib/catalog.ts:isStorefrontCategory` | Complete |
| Product detail: gallery, zoom, size guide, print, offer strip, share | `pages/product-detail-page.tsx`, `image-zoom-viewer.tsx`, `ui/size-guide-table.tsx`, `product-share.tsx`, `lib/{image-zoom,gallery-fit,gallery-nav,size-guide,product-print}.ts` | Complete |
| Search | overlay `search-overlay.tsx` + `search/page.tsx`; server `GET /products?q=` tokenised ILIKE over name/color/fit/category (`routes/storefront.ts:81-86`) | Complete (no relevance ranking) |
| Wishlist | guest list in `localStorage` (`lib/hooks/use-wishlist.ts`, key `srm:wishlist:v1`); server `GET/PUT/DELETE /me/wishlist` | Complete |
| Bag | `bag/page.tsx`; `GET/POST/PATCH/DELETE /cart*`; all totals priced server-side by `priceCart()` (`lib/backend/data.ts`) | Complete |
| Checkout | `checkout/page.tsx` (server guard) + `pages/checkout-page.tsx`; delivery validation `lib/checkout-validation.ts`; pincode `GET /serviceability`; `POST /orders` with mandatory `Idempotency-Key` | Complete (requires sign-in) |
| Cash on delivery | `POST /orders` (`paymentMethod: "cod"`), gated by `pincode_rules.cod_available` | Complete |
| Online payment (Razorpay) | `POST /orders` â†’ `createRazorpayOrder()` (`integrations.ts`), SDK payload, `lib/razorpay-client.ts`, `POST /payments/:id/verify`, webhook `app/api/webhooks/razorpay/route.ts` | Complete (needs keys) |
| Order confirmation / tracking | `order-confirmation/page.tsx`, `pages/order-confirmation.tsx`, `lib/payments.ts:confirmationPath`; access by `?token=` (sha256 lookup token or HMAC `trackingToken`) | Complete |
| Account | `account/page.tsx` + `pages/account-page.tsx`; `GET /me/orders`, `/me/addresses` (max 10), wishlist | Complete (no profile edit) |
| Sign-in | `login/page.tsx` + `pages/login-page.tsx` (6-digit code inputs); `POST /auth/otp/{request,verify}`, `POST /auth/logout` | Complete |
| Policies | `policies/[slug]` (CMS `legal_pages`), `policies/returns` (generated by `lib/format.ts:105-157`) | Complete |
| 404 / error | `[...rest]/page.tsx` â†’ `notFound()`; `not-found.tsx`, `error.tsx`, `global-error.tsx`, `ui/error-view.tsx` | Complete |
| Splash + route loader | `components/ui/moving-loader.tsx`, `storefront/shell.tsx`, `public/splash-screen.mp4` | Complete (video art is brand-specific) |
| SEO: metadata, JSON-LD, sitemap, robots | `app/layout.tsx`, `(storefront)/layout.tsx` (Organization + WebSite via `lib/site.ts:jsonLd`), `app/sitemap.ts` (live products, 200/page Ã— 50), `app/robots.ts` (production only) | Complete |

### 2.2 Admin CMS

| Feature | Where it lives | Status |
| --- | --- | --- |
| Admin login | `app/admin/login/page.tsx`, `components/admin/admin-login.tsx`, `POST /admin/auth/login` | Complete |
| Console shell + nav | `app/admin/(console)/layout.tsx`, `components/admin/{admin-shell,sidebar}.tsx` (Overview, Selling, Storefront, Configuration) | Complete |
| Overview KPIs | `components/admin/overview.tsx`, `GET /admin/dashboard/summary` â†’ `dashboard_stats()` | Complete |
| Products: variants, policies, stock-message modes, print, size guide | `components/admin/{products,size-guide-editor,number-input}.tsx`; `/admin/products*`, `bulk-flags`; `save_product` / `save_product_with_size_guide` | Complete |
| Categories & edits | `components/admin/collections.tsx`, `/admin/categories*`; reserved slugs `['all','best-sellers','new-arrivals','srm-luxe','layering-edit']` (`routes/admin.ts:229`) | Complete |
| Orders: list, filter, search, detail, transitions, tracking, CSV | `components/admin/orders.tsx`, `GET /admin/orders`, `GET /admin/orders/export.csv`, `PATCH /admin/orders/:id/status` â†’ `transition_order` | Complete |
| Returns & refunds | `PATCH /admin/returns/:id` â†’ `process_return`; UI inside `components/admin/orders.tsx` | Complete (needs 0005) |
| Reviews moderation | `components/admin/reviews.tsx`, `GET/PATCH /admin/reviews` | Complete |
| Leads / B2B enquiries + CSV | `components/admin/leads.tsx`, `GET/PATCH /admin/leads`, `GET /admin/leads/export.csv` | Complete |
| Content: hero banners (CRUD, duplicate, atomic reorder) | `components/admin/hero-banners.tsx`, `routes/hero-banners.ts` â†’ `reorder_hero_slides` | Complete |
| Banner **video** upload (chunked, resumable, transcode) | `components/admin/hero-video-uploader.tsx`; `lib/backend/video-{uploads,jobs,transcode}.ts`, `banner-storage.ts`, `lib/video-plan.ts` | Partial â€” requires FFmpeg on the host |
| Luxe band editor | `components/admin/luxe-feature.tsx`, `GET/PUT /admin/content/luxe-feature` | Complete (needs 0011) |
| Legal pages editor | `components/admin/legal-pages.tsx`, `GET /admin/pages`, `PUT/DELETE /admin/pages/:slug` | Complete |
| Store & SEO settings | `components/admin/settings.tsx`, `PUT /admin/content/settings` | Complete |
| Image uploads (magic-byte sniff, 10 MB, orphan cleanup) | `components/admin/image-uploader.tsx`, `POST/DELETE /admin/uploads`, `POST /admin/uploads/cleanup`; `sniffImage()` at `routes/admin.ts:544` | Complete |
| Coupons, pincode rules, customers | â€” | **Missing** (Table Editor only; `docs/REMAINING_WORK.md:23`) |

### 2.3 Platform

| Feature | Where | Status |
| --- | --- | --- |
| Liveness / readiness | `app/api/health/route.ts` (`deep=1` also probes DB and FFmpeg) | Complete |
| OpenAPI 3.1 + Swagger UI | `openapi/openapi.yaml`, `app/api/v1/openapi.json/route.ts`, `app/docs/route.ts`, `public/swagger/init.js`, `scripts/copy-swagger.mjs` | Complete (gated by `ENABLE_API_DOCS`) |
| Cache revalidation webhook | `app/api/revalidate/route.ts` (`x-revalidate-secret`, tag regex, â‰¤20 tags) | Complete |
| Email retry / crash recovery | `app/api/internal/email-retry/route.ts`, `lib/backend/email/{policy,retry,retry-supabase}.ts`, `claim_email_log` (0009) | Complete (needs a VPS cron) |
| Webhooks | `app/api/webhooks/razorpay/route.ts` (HMAC over raw body), `.../resend/route.ts` (Svix, 5-min replay window) | Complete |
| Rate limiting | `rateLimit()` (`core.ts:125`) â€” DB fixed window over `rate_events`, per bucket | Complete (see S3) |
| CSRF | `GET /csrf-token` + `X-CSRF-Token` on every non-GET, enforced centrally | Complete |
| Security headers / CSP | `lib/security-headers.ts` + `next.config.ts:15-29` | Complete |
| Sitemap / robots | `app/sitemap.ts`, `app/robots.ts` | Complete |
| JSON-LD | `(storefront)/layout.tsx`, `lib/site.ts:14` (escapes `<`, U+2028/9) | Complete |
| CSV hardening | `csvCell()` neutralises `= + - @` formula injection (`core.ts:102`) | Complete |
| Docker / ops | `Dockerfile` (node 24-alpine, non-root, ffmpeg+ffprobe+libx264+aac gate), `docker-compose.yml` (+ Mailpit), `docker-compose.prod.yml` (binds 127.0.0.1) | Complete |
| CI | `.github/workflows/ci.yml` (lint, typecheck, test, build, `npm audit --omit=dev --audit-level=high`, Docker build) | Complete |
| CD | `.github/workflows/deploy.yml` (SSH to Hostinger VPS, health-gated rollback) | Complete but see S13 |

### 2.4 What the 65 unit files pin

Grouped by the `describe()` each file opens with â€” the map to consult before deleting anything in Â§6.

| Area | Files | What it pins |
| --- | --- | --- |
| Env / network / headers | `env.test.ts`, `client-ip.test.ts`, `vercel-config.test.ts`, `security.test.ts` | Production guards (https, placeholder host, `TRUSTED_PROXY` refusal, key pairing), IPv4/IPv6 `/64` keying, proxy traversal, CSP with no SMS/CAPTCHA origin, HSTS, admin gate + open redirect |
| API / contract | `api-http.test.ts`, `openapi-contract.test.ts`, `openapi-stock-contract.test.ts`, `product-images-contract.test.ts` | GET-only retries, `$ref` resolution, route-table â‡„ YAML â‡„ repository agreement, product-input parity, the image-less-product regression |
| Auth / OTP | `checkout-auth.test.ts`, `otp-diagnostics.test.ts`, `otp-email-login.test.ts` | `returnTo` rules, request-row branches (`missing/expired/email_mismatch/attempts`), e-mailed-code login page wiring (asserts no token/widget leaks) |
| Admin UI logic | `admin-editor-polish`, `admin-number-wheel`, `admin-pagination`, `admin-products-empty-state`, `admin-topbar-mobile` | Numeric inputs ignore wheel scroll, page-window maths, empty states, mobile topbar (source-guard style) |
| Commerce | `payments.test.ts`, `product-policies-payments.test.ts`, `inventory-safety.test.ts`, `stock-modes.test.ts`, `stock-ui-and-kpi.test.ts`, `backend.test.ts` | Payment planning, per-product return/exchange/COD toggles, "no stock write without intent", one low-stock threshold, KPI counting, magic-byte rejection, HTML escaping |
| Email | `email-policy`, `email-retry`, `email-retry-store`, `late-payment-email`, `email-alerts`, `email-delivery`, `email-config-and-ui`, `email-docs`, `resend-webhook`, `nodemailer-mailpit` | Backoff/`uncertain` rules, reconciliation of missed status mails, Svix + Resend signatures, delivery tracking, `.env.example` â‡„ config, documented cron hygiene |
| Storefront UI logic | `product-card-frame`, `homepage-badges`, `product-detail-ui`, `product-gallery`, `image-zoom`, `gallery-fit`, `product-print`, `product-share`, `size-guide`, `colour-name`, `contact-settings`, `footer-email-note`, `optional-images`, `image-optimizer`, `checkout-and-admin-helpers` | Gallery/zoom maths, print taxonomy, share payloads and origins, size-guide validation, contact link normalisation, delivery-field validation |
| Hero / luxe | `hero-banners`, `hero-media`, `hero-nav`, `hero-pause`, `hero-single-banner`, `hero-timing`, `luxe-feature`, `luxe-feature-api` | Banner CRUD + atomic reorder, per-breakpoint media, swipe/pause/timing, luxe defaults and API round-trip |
| Uploads / video | `upload-limit`, `upload-session`, `storage-errors`, `video-transcode`, `video-storage-upload`, `video-upload-api`, `video-uploader-notices`, `video-ffmpeg.integration`, `video-e2e.integration` | 10 MB/50 MB caps, resumable chunk ordering, Storage error mapping, encode plans, output cap; the last two drive real FFmpeg |

The two `video-*.integration` files need FFmpeg and a writable temp dir; their behaviour under `npm test` is **not verified here**, and they are the first to delete if Â§6.3 is executed.

---

## 3. Features that depend on paid services

Prices and provider quotas are **not verified in this audit** (no dashboard access). "Cost model" states the model and only limits the repository itself asserts.

| Dependency | Env vars | Files that fail/refuse without it | What breaks for the user | Cost model |
| --- | --- | --- | --- | --- |
| **Supabase** (Postgres + Storage) | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_ANON_KEY` | `lib/env.ts:113-120` throws `EnvError` on first request; every `lib/backend/**` query; 17 migrations; buckets `media`, `banner-media` | App cannot start (`/api/health` â†’ 503 `misconfigured`, home page 500). Nothing degrades gracefully. | Free tier suits a small catalogue. `0013` states the **Free plan's project-wide per-file limit is 50 MB**; the default video output cap (45,000,000 B) sits just under it. Paid adds backups/PITR, storage, and no pause on inactivity. |
| **Resend** (transactional email **and sign-in**) | `RESEND_API_KEY`, `EMAIL_FROM` (required together, `env.ts:127`), `EMAIL_REPLY_TO`, `INTERNAL_NOTIFICATION_EMAIL`, `RESEND_WEBHOOK_SECRET`, `EMAIL_RETRY_SECRET` | `sendEmail()`/`attemptDelivery()` (queued mail) and `sendOtpEmail()` â†’ `503 email_not_configured` (both in `integrations.ts`) | Order/lead mail degrades to `skipped_unconfigured` â€” but **sign-in does not**: no e-mail â‡’ no session â‡’ `POST /orders` answers 401 â‡’ nobody can check out. `.env.example` now says exactly this. | Free tier: monthly quota + one verified domain. Metered per e-mail. A verified sending domain is mandatory. |
| **Razorpay** (online payments) | `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` (together), `RAZORPAY_WEBHOOK_SECRET` | `lib/backend/data.ts:38` `paymentMethods()` returns `['cod']` only; `POST /orders` rejects online with `409 payment_unavailable`; CSP omits Checkout origins (`security-headers.ts:16-20`) | UPI/Card disappear from checkout; COD still works. | Per-transaction MDR, no fixed fee; merchant account + KYC. |
| **MSG91** (India SMS OTP) | `MSG91_*` â€” **no longer read by `lib/env.ts`** | Residue only: `Dockerfile:20,29`, `docker-compose.prod.yml:7`, `.github/workflows/deploy.yml:51` (`MSG91_WIDGET_ENABLED`, now inert because `security-headers.ts` dropped the branch), one stale comment at `app/(storefront)/checkout/page.tsx:10`, and doc lines `ARCHITECTURE.md:74`, `SETUP.md:41`, `ORDER_FLOW_MANUAL_QA.md:3,147` | **Nothing at runtime** â€” the module and its endpoints were removed during this audit. | Prepaid credits per SMS + DLT registration. Cost avoided entirely once the residue is deleted. |
| **Vercel** | `VERCEL` (platform-set), `TRUSTED_PROXY=vercel`, `NEXT_PUBLIC_SITE_URL`, all app secrets per environment | `vercel.json` (`bom1`, 30 s proxy), `env.ts:130` (production requires a trusted proxy) | Hobby is non-commercial only (`docs/VERCEL_PREVIEW.md:12`). Hobby also caps request bodies (~4.5 MB), which breaks 10 MB image uploads and makes the FFmpeg pipeline impossible. | Hobby free, non-commercial; Pro per seat + usage. |
| **FFmpeg** (banner video) | `FFMPEG_PATH`, `FFPROBE_PATH`, `HERO_VIDEO_*` (`MAX_SOURCE_MB`, `MAX_OUTPUT_MB`, `MAX_DURATION_S`, `MAX_UPLOADS`, `JOB_TIMEOUT_S`, `CONCURRENCY`, `MAX_QUEUE`, `TMP_DIR`, `NICE`, `UPLOAD_IDLE_S`, `UPLOAD_MIN_KBPS`) | `lib/backend/video-transcode.ts:77-79` â†’ `503 media_processing_unavailable`; `Dockerfile:39-41` fails the **image build** without it; deep health reports `ffmpeg_missing` | Admin cannot upload banner video (images still work). On Vercel it can never be present. | Free software; the real cost is CPU and disk (code assumes ~1 vCPU, 1 encode, 8 MB chunks). |
| **Storage quotas** | â€” (bucket-level) | `media` 10,485,760 B (0012), `banner-media` 52,428,800 B (0013), app image cap 10 MB / 50 MB source (`lib/upload-limits.ts`), video output 45,000,000 B | Over-limit uploads map to `413` with the real numbers (`storage-errors.ts`, `banner-storage.ts:22-34`) | Bundled with Supabase; egress billed on paid plans. |
| **pg_cron** (optional) | â€” | `0001_init.sql:491-497`, wrapped in an exception block | Unpaid online orders keep reserved stock; nothing else changes. | Free Postgres extension. |
| **Mailpit** (local only) | `EMAIL_PROVIDER=mailpit`, `SMTP_HOST`, `SMTP_PORT` | refused when `APP_ENV=production` (`env.ts:126`) | Local inbox for QA; not a production dependency. | Free, self-hosted Docker. |
| **Cloudflare** (optional trusted proxy) | `TRUSTED_PROXY=cloudflare`, `TRUSTED_PROXY_SECRET` (â‰¥24 chars) | `lib/backend/client-ip.ts:63-71` | Without it, IP limits share one bucket. | Free plan suffices for the transform rule. |

---

## 4. Features that need modification for a white-label Lite build

1. **Brand strings still live in ~20 files.** `lib/site.ts:4` exports `BRAND_NAME = 'SRM'` but only `app/layout.tsx` consumes it (metadata). Everywhere else is a literal: `components/ui/{brand-mark,moving-loader,smart-image}.tsx`, `components/admin/{admin-shell,sidebar,admin-login}.tsx`, `components/storefront/{header,footer,side-menu,hero-carousel,hero-media}.tsx` and `pages/*`, `lib/format.ts:43` (mailto body), `lib/backend/integrations.ts` (e-mail `shell()`, subjects, `[SRM]` alert prefix, sign-in copy), `lib/product-share.ts:12` (`SHARE_BRAND`), `lib/luxe-feature.ts:10` (`imageAlt`), `app/docs/route.ts:10` (Swagger title), `supabase/seed.sql:7,11`, `0001_init.sql:84` (`store_settings.brand_name` default). **Why:** two sources of truth (constant vs DB setting) guarantee drift. **Fix:** one `lib/brand.ts` (or env-driven `BRAND_NAME`/`BRAND_TAGLINE`) consumed everywhere; delete the copies.

2. **Hardcoded production domain.** `lib/product-share.ts:11` `PRODUCTION_SITE_URL = 'https://srm.store'` is the fallback for shared links whenever `NEXT_PUBLIC_SITE_URL` is not a public https origin, so a resold build silently ships the previous client's domain. Also baked in: `docker-compose.prod.yml:8,15`, `.github/workflows/deploy.yml:52`, and six test files (Â§4.10). **Fix:** fall back to `getServerEnv().siteUrl` and fail closed rather than guessing.

3. **Client-specific cookie / storage namespace.** `srm_csrf`, `srm_cart`, `srm_session`, `srm_admin_session` (`core.ts:61`, `env.ts:25`), `srm:wishlist:v1` (`lib/hooks/use-wishlist.ts`), the `__srm_supabase__` / `__srm_video_jobs__` / `__srm_video_sessions__` globals, `x-srm-origin-secret` (`client-ip.ts:19`), `/tmp/srm-video` (`video-transcode.ts:33`), image tag `srm-web`. **Why:** two Lite builds sharing a hostname (or a staged cutover) collide on cookie names and on the Cloudflare transform header. **Fix:** one `COOKIE_PREFIX`/`APP_SLUG` derived from brand; document that renaming invalidates sessions.

4. **Brand-derived collection slug `srm-luxe` is hardcoded six times.** `COLLECTIONS` (`routes/storefront.ts:24`), the collection filter (`:77`), `RESERVED_CATEGORY_SLUGS` (`routes/admin.ts:229`), `LUXE_FEATURE_DEFAULTS.ctaHref` (`lib/luxe-feature.ts:13`), `lib/catalog.ts:20`, the footer/side-menu links, `seed.sql:31`, and the storefront's `collection-masthead-luxe` condition. **Fix:** one `LUXE_COLLECTION_SLUG` constant, with the reserved list derived from `COLLECTIONS`.

5. **Order numbers are branded inside SQL.** `'SRM-' || nextval('order_number_seq')` appears in `0001_init.sql:360`, `0002_backend_features.sql:155` and twice in `supabase/apply_all.sql`. **Why:** changing the prefix needs a migration that redefines `place_order`, or editing an applied migration (which breaks history discipline). **Fix:** read the prefix from `store_settings`, or generate the number in the application layer; at minimum ship a documented migration per resale.

6. **Customer identity is now e-mail, but the phone model is half-retired.** `0017` drops `phone NOT NULL`, adds `email_verified_at` and a partial unique index on `lower(email)`, and `customerSchema` now returns `phone: nullish()` (`schemas.ts:284`). Remaining: `customers.phone` is still `unique` from 0001 (one phone can never belong to two accounts), and checkout still validates a phone that is stored on the **order/address** only, never written back to `customers` â€” so `GET /me` will show `phone: null` for every new customer. **Fix:** decide whether phone is profile data (then write it at checkout) or purely per-order data (then drop the column constraint in a migration) and make `phoneSchema` usage match.

7. **MSG91 residue after the completed migration.** The runtime was replaced during this audit: `lib/msg91-widget.ts`, `tests/unit/{msg91-widget,otp-resend}.test.ts`, the `MSG91_*` block in `.env.example` and the CSP branch are all gone; `otp-email-login.test.ts` and `security.test.ts` now assert the *absence* of SMS/widget origins. What remains: `MSG91_WIDGET_ENABLED` in `Dockerfile:20,29`, `docker-compose.prod.yml:7` and `deploy.yml:51` (inert build args), a stale comment at `app/(storefront)/checkout/page.tsx:10`, and MSG91 prose in `docs/ARCHITECTURE.md:74`, `docs/SETUP.md:41`, `docs/ORDER_FLOW_MANUAL_QA.md:3,147`. **Fix:** delete the build args and the comment; correct the four doc lines.

8. **The Luxe visual language is not themable.** `app/globals.css` is 13,650 lines with 176 `luxe` occurrences and a single `:root` token block (`--ink`, `--accent: #ba8452`, `--accent-light`, `--paper`). **Why:** per-client colours/fonts cannot change without editing a huge stylesheet, and `luxe-rail.tsx` / `luxe-feature-band.tsx` / admin `luxe-feature.tsx` carry luxury-specific copy. **Fix:** promote the tokens to a small theme layer (or inject from settings), and gate the luxe sections behind a flag.

9. **The documented SQL bootstrap is incomplete.** `supabase/apply_all.sql` (the single-paste install path) contains 0001â€“0002 + seed but **not** `0017_email_otp.sql` (grep: no `email_verified_at`, no `email` in `otp_requests`). A deployer following the file gets an app whose sign-in fails at runtime. **Fix:** regenerate `apply_all.sql` from `migrations/*.sql` in order, or delete it and document `npx supabase db push`.

10. **Tests pin the current brand and domain.** `tests/unit/product-share.test.ts:5` (`SITE = 'https://srm.store'`, 22 assertions), `contact-settings.test.ts` (â‰ˆ20 `srm.store`/`'SRM'` assertions), `email-config-and-ui.test.ts:21-25,149-150`, `email-delivery.test.ts:26-28,69`, `email-docs.test.ts:62,72`, `footer-email-note.test.ts:21-26`, `helpers/{fake-hero,fake-luxe}-db.ts` (`brand_name: 'SRM'`). **Why:** a white-label build cannot change brand without failing its own suite. **Fix:** drive expectations from the brand module (`BRAND.name`, `BRAND.primaryDomain`) or move them into fixtures.

11. **Documentation still contradicts the code.** `docs/ARCHITECTURE.md:31-33,51,74` describes `API_MODE=live` as normal and lists MSG91 in `integrations.ts`; `docs/DEPLOYMENT.md:9-19,50` sets `API_MODE=live` for Vercel although the product runs `supabase`; `docs/BACKEND_INTEGRATION.md:10` repeats it; `docs/SETUP.md:41` still gives MSG91 dashboard steps under a Resend row; `docs/ORDER_FLOW_MANUAL_QA.md:3,147` says MSG91; `docs/IMPLEMENTATION_AND_QA.md:26` claims "59 tests" and `docs/BASELINE_AND_VERIFICATION.md:25` claims "73/73 (6 files)" while `tests/unit` holds 65; `docs/REMAINING_WORK.md:25` says MFA "can be added". **Fix:** mark the historical docs historical (as `BASELINE_AND_VERIFICATION.md:1` already does) and keep one current document per topic.

12. **The privacy policy is correct but not wired, and one section will go stale.** `docs/privacy-policy.txt` was rebranded and rewritten for e-mail sign-in during the audit (it describes the one-time code, `email_log` fields and a no-fixed-retention stance). Remaining: it is a `.txt` in `docs/`, not a row in `legal_pages`, so the footer/checkout links only appear once someone pastes it into Admin â†’ Legal pages; and its Razorpay paragraph becomes wrong if Â§6.1 removes online payments. **Fix:** publish it through the CMS as `privacy`, add a retention period, and re-word the payment section to match the shipping feature set.

---

## 5. Features that can be retained unchanged

Genuinely brand-agnostic and already carrying their weight; rewriting them adds risk without removing a dependency.

| Retain | Why |
| --- | --- |
| `lib/backend/core.ts` routing, CSRF, cookie handling, `rateLimit`, `csvCell` | Pure plumbing, unit-tested; only the cookie names and one global key are brand-derived (Â§4.3). |
| `lib/api/*` (schemas, caller, transports, repositories) | The Zod-contract pattern is the strongest part of the codebase and keeps OpenAPI honest. No brand content. |
| `lib/api/proxy.ts` + `app/api/v1/[...path]/route.ts` | The proxy is why there is **no CORS surface at all** (grep: zero `Access-Control-*` headers). |
| `lib/security-headers.ts` + `next.config.ts` header/cache blocks | CSP already narrows to Razorpay only when configured; removing it is a regression. |
| Postgres functions (`place_order`, `restock_order`, `release_stale_orders`, `transition_order`, `settle_payment`, `cancel_order_customer`, `create_return`, `process_return`, `save_product`, `save_product_with_size_guide`, `dashboard_stats`, `claim_email_log`, `sweep_stale_email_sending`, `reorder_hero_slides`) | Row locking, idempotent restock, refund-only-with-reference â€” the correctness core that makes a one-developer Lite build safe. |
| RLS-with-no-policies + `0003_service_role_grants.sql` | Simple and auditable: anon/authenticated can read and write nothing. |
| `lib/backend/email/{policy,retry,retry-supabase}.ts` + 0009 | Duplicate prevention (`uncertain` is never resent) is subtle, already pure and tested â€” and now load-bearing for sign-in codes. |
| Returns/refunds (0005) + `lib/backend/returns.ts` | Commercially necessary for clothing in India; the state machine is documented and enforced. |
| Per-size inventory + stock modes (`lib/inventory.ts`, 0004/0008) | Brand-independent, and `stockTextError` blocks false-scarcity claims â€” a trust feature. |
| `lib/checkout-validation.ts`, `lib/return-to.ts`, `lib/tracking-url.ts`, `lib/format.ts` URL helpers, `lib/colour-name.ts` | Pure, tested, no brand coupling beyond one mailto greeting. |
| Image upload path (`sniffImage`, caps, orphan cleanup, `storage-errors.ts`) | Magic-byte validation already blocks SVG-as-PNG; cleanup is conservative ("used by luxe band" needs revisiting only if Â§6.4 happens). |
| `scripts/smoke.mjs`, `create-admin.mjs`, `copy-swagger.mjs`, `.github/workflows/ci.yml` | Cheap to keep, expensive to recreate. |
| Docker (`Dockerfile`, `docker-compose*.yml`) | The only target where the FFmpeg/Storage pipeline actually runs; keep even if Vercel is primary. |

---

## 6. Features that should be removed from Lite

Conservative: remove only what eliminates a **paid dependency**, a **server-side binary**, or a **large attack/maintenance surface**.

| # | Remove | Exact files / routes / tests / env | Risk if kept |
| --- | --- | --- | --- |
| 1 | **Razorpay online payments** | `POST /payments/:id/verify` (`routes/storefront.ts:411-434`), the online branch in `POST /orders` (`:324-335`), `app/api/webhooks/razorpay/route.ts`, `lib/razorpay-client.ts`, `lib/payments.ts` (keep `confirmationPath`), `createRazorpayOrder()`/`verifyRazorpay*()` in `integrations.ts`, `online_payment_enabled` in `lib/product-payload.ts` + admin toggles, `tests/unit/payments.test.ts` and the payment parts of `product-policies-payments.test.ts`, `RAZORPAY_*`, CSP branches, Razorpay doc sections. **Keep** the `payments` table (COD writes it) and `settle_payment`. | Merchant KYC + reconciliation work; an unused payment webhook is a live money-moving endpoint; `payment_status` keeps states nobody exercises; the privacy policy keeps a provider disclosure for a provider you do not use. |
| 2 | **MSG91 build args + docs** | `Dockerfile:20,29`, `docker-compose.prod.yml:7`, `deploy.yml:51`, the comment at `app/(storefront)/checkout/page.tsx:10`, MSG91 lines in `ARCHITECTURE.md:74`, `SETUP.md:41`, `ORDER_FLOW_MANUAL_QA.md:3,147`. (The widget module, its tests and the env block are already gone.) | Inert flags that suggest SMS is still supported, and doc lines that send the next engineer down a dead path. |
| 3 | **Banner-video pipeline + FFmpeg** | `lib/backend/video-{uploads,jobs,transcode}.ts`, `banner-storage.ts`, `lib/video-plan.ts`, video branches in `lib/hero-media.ts`, `app/api/v1/admin/uploads/banner-video/**` (3 routes), video routes in `routes/hero-banners.ts:148-261`, `components/admin/hero-video-uploader.tsx`, 0010 video columns + `banner-media` bucket + 0013, 6 `video-*.test.ts` files, `HERO_VIDEO_*`/`FFMPEG_PATH`/`FFPROBE_PATH`, `Dockerfile:39-41`. Keep image banners. | FFmpeg cannot run on Vercel at all; on a 1-vCPU VPS it is a CPU/disk DoS surface (`/tmp` writes, 8 MB chunks) bounded only by small queues; ~1,200 lines and 6 tests for one homepage element. |
| 4 | **Luxe collection + "THE PRIVATE EDIT" band** | `COLLECTIONS` entry and filter (`routes/storefront.ts:24,77`), `srm-luxe` in `RESERVED_CATEGORY_SLUGS`, `lib/luxe-feature.ts`, `GET/PUT /admin/content/luxe-feature`, `components/storefront/{luxe-rail,luxe-feature-band}.tsx`, `components/admin/luxe-feature.tsx`, 0011, the luxe CSS block, seed banner #3, `store_settings.luxe_feature` / `products.luxe` references, `tests/unit/{luxe-feature,luxe-feature-api}.test.ts`, `helpers/fake-luxe-db.ts`. | It is the most brand-specific styling in the repo, forces `srm-luxe` into reserved lists, and every image-cleanup path must special-case `storedLuxeImage()` (`core.ts:211`) â€” a real source of "cannot delete image" bugs. |
| 5 | **B2B leads** (if Lite is D2C) | `POST /leads` (`routes/storefront.ts:543-566`), `GET/PATCH /admin/leads`, `GET /admin/leads/export.csv`, `components/admin/leads.tsx`, `leads` + `lead_activity`, the 0002 dedupe index, lead templates (`leadInternalEmail`/`leadAckEmail`/`sendLeadEmails` in `integrations.ts`), nav entry, lead parts of `contact-settings.test.ts`. | A second inbox product with CSV/PII export, dedupe logic and admin UI that a Lite store will not run. |
| 6 | **Email retry cron endpoint** (only on a Vercel-only deploy) | `app/api/internal/email-retry/route.ts`, `lib/backend/email/{retry,retry-supabase}.ts` runner, `EMAIL_RETRY_SECRET`, 0009 claim functions, `supabase/tests/db-email-retry.sh`, the cron section of `EMAIL_SETUP.md`. Replace with a Vercel Cron calling an idempotent function. | Needs a VPS cron, a second secret to distribute/rotate and `flock` discipline. **Do not remove on the Docker/Hostinger target** â€” there it is the only recovery path for a failed confirmation. |
| 7 | **Multi-role admin** | `AdminRole` union + `AREAS` map (`auth.ts:6,28-36`), `role` check constraint in `admin_users`, role picker in `admin-shell`/`admin-login`, the role argument of `scripts/create-admin.mjs`. Collapse to one `owner`. | A 4Ã—7 authorisation matrix that is not verified end-to-end; a Lite store has one operator. Keep the column, enforce `owner`. |
| 8 | **Single-request 95 MB video upload** | `POST /admin/uploads/banner-video` (`routes/hero-banners.ts:166-187`), `SINGLE_REQUEST_MAX`, its branch in `video-upload-api.test.ts`. | Two upload paths with different limits and failure modes for one feature; the admin UI already uses the chunked one. (Moot if Â§6.3 happens.) |
| 9 | **Swagger UI in production** | Keep `ENABLE_API_DOCS` off and exclude `public/swagger/**` + the `postinstall` copy from the production image; keep the route for local/staging. | Publishing 72 endpoints and schemas on the public internet for no user benefit; `docs/SETUP.md:46` already says it must be off or protected. |
| 10 | **`API_MODE=live` external-backend mode** | `lib/api/server-transport.ts:69-84`, `env.ts:20-22,121-123`, `API_BASE_URL`, `API_TIMEOUT_MS`, live-mode paragraphs in `DEPLOYMENT.md`/`ARCHITECTURE.md`/`BACKEND_INTEGRATION.md`, live cases in `tests/unit/env.test.ts`. | A second, unused integration path to keep type-correct and documented â€” and the reason the deployment docs contradict the runtime. |

---

## 7. Security concerns

Severity is impact Ã— likelihood for this codebase as read; no exploitation was attempted.

| # | Severity | Finding | Evidence | Remediation |
| --- | --- | --- | --- | --- |
| S1 | **High** | **Sign-in has a single point of failure: Resend.** `sendOtpEmail` throws `503 email_not_configured` when Resend is unset, and `POST /orders` requires a customer session â€” so an e-mail outage, an expired API key or an unverified domain closes checkout entirely. There is no fallback channel and no second login method for customers. | `sendOtpEmail()` in `integrations.ts`, `routes/storefront.ts:454-472`, checkout guard `lib/auth/customer-guard.ts`, `.env.example` (Resend section now marked REQUIRED for sign-in). | Monitoring on `/api/health?deep=1` plus a Resend-key alert (already in `alertAdmin`), a documented runbook for an expired key, and either an admin-assist path or a second provider behind the same `sendOtpEmail` interface. Treat the Resend domain as production infrastructure. |
| S2 | **High** | **Admin auth is password-only: no MFA, 8 h sessions, no revocation.** `POST /admin/auth/mfa` always returns `400 mfa_not_enabled`; expired rows are pruned only on login; changing a password does not invalidate existing sessions. Rate limits exist (5/15 min per e-mail, 30/15 min per IP). | `routes/admin.ts:52-68`, `auth.ts:10`, `admin.ts:64`. | Enable Supabase Auth TOTP for `owner`; shorten to 2â€“4 h; add "sign out all sessions"; keep the rate limits. |
| S3 | **High** | **IP rate limits collapse to one shared bucket by default.** With `TRUSTED_PROXY=none` every request is `UNVERIFIED_IP`, so all visitors share `otp-ip`, `order:<ip>`, `newsletter:<ip>`, `lead:<ip>`, `track:<ip>`. An attacker can exhaust the global bucket and block checkout/OTP for everyone while limits "stay enforced". | `env.ts:51` (default `none`), `client-ip.ts:63-71`, `.env.example` TRUSTED_PROXY block, `docs/VERCEL_PREVIEW.md:20` recommends `none` for testing. | Production already refuses `none` (`env.ts:130`) â€” keep that. Set `vercel`/`cloudflare` in staging and previews, and add per-account buckets for order/OTP that do not depend on IP. |
| S4 | **Medium** | **CSRF is a stateless double-submit, unbound to the session, with a fixed 8 h token.** It stops classic cross-site writes, but not an attacker who can execute script in the origin, and the token cannot be rotated on privilege change. `isSameOriginWrite` returns `true` when `Origin` is absent (deliberate, for non-browser clients). | `core.ts:53-57,169-172,157`; `proxy.ts:23-27`; `browser-transport.ts:16-52`. | Bind the token to the session (HMAC with the session hash), rotate on login, consider `SameSite=Strict` for `srm_csrf`, keep the origin check as defence in depth. |
| S5 | **Medium** | **Order-tracking links never expire and cannot be revoked.** `trackingToken = HMAC(serviceRoleKey, "track:<orderId>")` is deterministic for the life of the key and is embedded in every e-mail; possession grants full order read (contact, address, items). Rotating the key invalidates all links *and* is the database credential. | `core.ts:51-56`, `routes/storefront.ts:343-352` (`orderAccess`), `lib/backend/returns.ts` (`trackingUrl`). | Use a dedicated `TRACKING_SECRET`, add expiry (e.g. 90 days) and a revocation column; `track:<ip>` is already limited to 60/10 min. |
| S6 | **Medium** | **PII retained indefinitely, including inside idempotency records.** `idempotency_keys.response` stores the whole order JSON (name, phone, e-mail, address); `orders.contact`/`shipping_address` are jsonb; `email_log` keeps recipient + subject. `rate_events`, `otp_requests`, `customer_sessions`, `idempotency_keys` are never pruned (only expired `admin_sessions`, on login). No customer-deletion or export endpoint exists, and terms acceptance is validated but not persisted. | `0001_init.sql:236-241`, `routes/storefront.ts:265-270,338`, `core.ts:125-135`, `pages/checkout-page.tsx`. | Add a retention job (pg_cron) for `rate_events`/expired sessions/`otp_requests` > 24 h/`idempotency_keys` > 30 days; store a minimal idempotency response (order id + number); add `DELETE /me` + export; persist `acceptedTerms` (`orders.accepted_terms_at`) and align `docs/privacy-policy.txt` (which currently states no fixed retention period). |
| S7 | **Medium** | **PostgREST filter strings are built from user input.** Product search and admin order/lead search interpolate into `.or('name.ilike.%q%,â€¦')`. Sanitisation currently strips `,()"'` (`[^\p{L}\p{N} -]`), so injection is blocked â€” but safety rests on a regex, not on the query builder. | `routes/storefront.ts:81-86`; `routes/admin.ts:360-361,458-459`. | Funnel every term through one `ilikeTerm()` helper, add tests for `, ) \ %`, and prefer separate `.ilike()` chains. |
| S8 | **Medium** | **The trusted-proxy header is the only proof of origin.** With `TRUSTED_PROXY=cloudflare`, `CF-Connecting-IP` is trusted whenever `x-srm-origin-secret` matches; a direct-to-origin request that knows the secret can claim any IP and bypass per-IP limits. Comparison is timing-safe and a `null` secret is development-only. | `client-ip.ts:63-71`, `env.ts:129`, `docs/DEPLOYMENT.md:58-59`. | Keep the Cloudflare Tunnel/firewall (docs already require it), rotate both sides together, never log request headers; consider mTLS for a resale build. |
| S9 | **Medium** | **Upload capability is broader than the imagery needs.** Any `catalog` admin can write 10 MB files into a **public** bucket; validation is magic-byte only (JPEG/PNG/WebP/AVIF) with no re-encode, no AV scan and no dimension cap; `POST /admin/uploads/cleanup` walks the bucket tree. | `routes/admin.ts:541-574`, `0012`, `lib/upload-limits.ts`, CSP `media-src https:`. | Re-encode server-side, cap dimensions, and consider a private bucket + signed URLs if product art must not be enumerable. |
| S10 | **Low** | **`/docs` and `/api/v1/openapi.json` expose the full API surface** whenever `ENABLE_API_DOCS` is unset outside production â€” which includes staging and every preview. | `env.ts:151`, `app/docs/route.ts:8`, `openapi.json/route.ts:11`. | Set `ENABLE_API_DOCS=false` in staging/preview; better, gate behind an admin session. |
| S11 | **Low** | **CSP cannot mitigate XSS.** `script-src` includes `'unsafe-inline'` (Next bootstrap) and `'unsafe-eval'` in dev; `img-src`/`media-src` allow all `https:`. | `security-headers.ts:17-27`. | A documented trade-off (nonces force dynamic rendering). If Lite pages become static, move to nonce/hash CSP; otherwise rely on React escaping, which is used consistently (`linkifyText`, `esc()`). |
| S12 | **Low** | **Secrets hygiene is otherwise sound, with two gaps.** `REVALIDATE_SECRET`/`EMAIL_RETRY_SECRET` enforce `min(24)` and are compared via sha256 + `timingSafeEqual`; no credentials are committed (`.env*` ignored, CI uses `ci-placeholder`). But `/api/revalidate` accepts any tag matching a loose regex and purges cache, and no rotation schedule exists. | `env.ts:27,42`; `revalidate/route.ts:19-36`; `.gitignore:14-15`; `ci.yml:19-21`. | Restrict tags to a known set and log rejects; rotate secrets periodically. |
| S13 | **Low** | **Infrastructure disclosure in the deploy workflow.** `deploy.yml:2` still says "One2Oneight"; lines 77/85 hardcode the VPS IP `187.127.179.43`, its SSH host key and `/var/www/srm`; it deploys from `feature/supabase-api` on every push and on PRs. | `.github/workflows/deploy.yml`. | Move IP/host key to variables/secrets, deploy from a protected branch, rename the workflow. |
| S14 | **Info** | **No open CORS.** Zero `Access-Control-*` headers exist; the browser only talks same-origin through the proxy. `/api/health?deep=1` is unauthenticated and reports DB reachability + `ffmpeg_missing`. | grep; `app/api/health/route.ts:19-39`. | Keep it. If a mobile app is added, use an explicit allow-list. |

**Upload-route note:** the three dedicated upload handlers call `handleBackendRequest(request)` without `clientIp`, so `ctx.ip` is `unverified` inside them. They apply admin auth + CSRF but no rate limit; if a limit is added later it will silently share one bucket.

---

## 8. Proposed implementation plan

**P0 â†’ P1 â†’ P2** are hard prerequisites for a deployable Lite build; **P3/P4** can overlap with **P5**; **P6** only after one client has run on the result.

### P0 â€” Brand and configuration extraction
**Goal:** one module defines brand, domain and namespace; no literal `'SRM'`/`'srm.store'` outside it.

Files: new `lib/brand.ts` (name, tagline, domain fallback, cookie prefix, order prefix, luxe slug) plus optional `BRAND_NAME`/`COOKIE_PREFIX` in `lib/env.ts`; then replace the literals listed in Â§4.1â€“Â§4.5. Also rename `deploy.yml`'s `name:` and move `NEXT_PUBLIC_SITE_URL` out of `docker-compose.prod.yml`/`deploy.yml` into environment configuration.

**Acceptance:** `grep -R "ONE 2 1 EIGHT\|one21eight\|o218"` returns only `scripts/brand-scan.mjs` and historical docs; `grep -R "'SRM'"` returns only `lib/brand.ts`, tests driven by the module, and a documented SQL default. Session invalidation from the cookie-prefix change is expected and acceptable pre-launch.

### P1 â€” Finish the e-mailed sign-in work and delete the SMS residue
**Goal:** sign-in, session and checkout work end-to-end with no SMS provider and no stale docs.

Files: `Dockerfile:20,29`, `docker-compose.prod.yml:7`, `deploy.yml:51` (drop `MSG91_WIDGET_ENABLED`); `app/(storefront)/checkout/page.tsx:10` (comment); `supabase/apply_all.sql` (add `0017_email_otp.sql`, Â§4.9); Â§4.6's phone decision (`lib/api/schemas.ts:284-286`, `customers.phone` constraint in a new migration if phone becomes per-order data); `docs/{ARCHITECTURE,SETUP,DEPLOYMENT,BACKEND_INTEGRATION,ORDER_FLOW_MANUAL_QA,IMPLEMENTATION_AND_QA,REMAINING_WORK}.md` (Â§4.11).

**Acceptance:** request â†’ code (Mailpit locally, Resend in staging) â†’ verify â†’ `GET /me` returns `{ id, email, phone: null }` without a contract error â†’ `/checkout` renders; expired code, 6th wrong attempt, 4th send in 10 min and replaying a consumed request all fail with `422`/`429`; a fresh database built from `apply_all.sql` can sign a customer in.

### P2 â€” Database provisioning and migration discipline
**Goal:** a fresh Supabase project reproduces the app exactly.

Steps: create the project (Mumbai region), apply `0001`â€¦`0017` in order, then `seed.sql`; run `supabase/tests/db-stock-conflict.sh`, `db-email-retry.sh`, `db-hero-banners.sh` against a disposable Postgres 17 (they already create the roles and a fake `storage.buckets`); create the first admin (`ADMIN_PASSWORD=â€¦ npm run admin:create -- â€¦ owner`); verify `service_role` grants and that `anon` is denied.

**Acceptance:** 36 tables exist; `dashboard_stats(5)` returns JSON; `place_order` refuses a stale `expected_subtotal`; admin login works; `GET /api/health?deep=1` â†’ `{"status":"ok"}`.

### P3 â€” GitHub + deployment with an explicit env matrix
**Goal:** a preview URL a non-engineer can click.

| Variable | Preview | Production |
| --- | --- | --- |
| `APP_ENV` | `staging` | `production` |
| `API_MODE` | `supabase` | `supabase` |
| `NEXT_PUBLIC_SITE_URL` | preview https URL | final domain |
| `SUPABASE_*` | staging project | production project |
| `TRUSTED_PROXY` | `vercel` | `vercel` (or `cloudflare` + secret) |
| `ENABLE_API_DOCS` | `false` | unset |
| `RESEND_*`, `EMAIL_FROM` | optional (Mailpit locally) | **required** (sign-in) |
| `OTP_CODE_LENGTH`, `OTP_TTL_SECONDS` | unset (6 / 600) | unset or explicit |
| `RAZORPAY_*` | unset | only if Â§6.1 keeps online payments |
| `REVALIDATE_SECRET`, `EMAIL_RETRY_SECRET` | â‰¥24 random chars | different values |

Files: `vercel.json` (already `bom1`, 30 s proxy), `docs/DEPLOYMENT.md` (fix `API_MODE`), `docs/VERCEL_PREVIEW.md` (MSG91 line). Note Hobby limits: ~4.5 MB bodies and no FFmpeg â€” image uploads above 4 MB and all banner video are Vercel-incompatible.

**Acceptance:** preview builds with no secrets; after setting them `/api/health?deep=1` is 200, `/` renders live data, `/admin/login` works, `/robots.txt` disallows everything outside production.

### P4 â€” CI and smoke
Files: reuse `.github/workflows/ci.yml`; add a `smoke` job (`BASE_URL=â€¦ npm run smoke`, then the admin flow with `SMOKE_ADMIN_EMAIL`/`SMOKE_ADMIN_PASSWORD` against a QA project); rename `deploy.yml`.

**Acceptance:** `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` exit 0; `npm run smoke` prints the 14 public/security PASS lines; the full run creates and deletes only `QA SMOKE` rows.

### P5 â€” Lite trim
Execute Â§6 in order: (1) MSG91 build args/docs, (2) Razorpay â†’ COD only (also remove `online_payment_enabled` UI and CSP branches), (3) video pipeline + FFmpeg (keep image banners), (4) Luxe band + `srm-luxe`, (5) leads if D2C-only, (6) roles â†’ `owner`, (7) `API_MODE=live`. Then regenerate `openapi/openapi.yaml` and run the contract test.

**Acceptance:** `npm test` passes on the trimmed surface; `grep -Ri "razorpay\|ffmpeg\|msg91\|srm-luxe\|leads"` matches only columns/migrations kept for data compatibility; `nodemailer` can be dropped if Mailpit is dropped too.

### P6 â€” White-label theming for resale
**Goal:** a new client = new env + images + optional token override, no code edits.

Files: `lib/brand.ts` (from P0); a theme layer for `app/globals.css` (`--ink/--accent/--paper` moved out of the 13,650-line file or injected from `store_settings`); configurable font pairing in `app/layout.tsx`; `docs/WHITE_LABEL.md` with the checklist (domain, DNS, Resend domain, Supabase project, cookie prefix, order prefix, legal pages).

**Acceptance:** the same commit deployed twice with different `BRAND_*`/`THEME_*` renders a different name, palette and shared-link domain, with `npm test` still green because expectations come from the brand module.

**Dependency graph:** P0 blocks P1/P6 â†’ P1 blocks "checkout works" and therefore P4's smoke flow â†’ P2 blocks P3/P4 â†’ P5 depends on P1 (so the SMS docs/flags are already handled) and should land before P6.

---

## 9. Open questions / blockers

1. **No Supabase credentials exist in the tree** (`.env.local` absent; only `.env.example` placeholders). The app cannot start locally, and `docs/SETUP.md:3` references a staging project ref `ouvkqdubunymmzwzkkip` that I cannot verify is still live. *Blocking for P2/P3.*
2. **Is a Supabase project being provisioned for SRM, or is the old one reused?** Reuse means `0001`â€“`0016` are applied and `0017` is pending; a fresh project means all 17 plus `seed.sql`. This determines the P2 checklist and whether `apply_all.sql` needs fixing for anything but future installs.
3. **Which domain will be verified in Resend?** E-mailed sign-in calls Resend directly and throws `503 email_not_configured` when unset, so `RESEND_API_KEY` + a verified sending domain (`send.srm.store`?) are launch blockers, not nice-to-haves. Confirm `srm.store` DNS ownership and DMARC posture (`docs/EMAIL_SETUP.md:36-41`).
4. **Phone: profile data or per-order data?** 0017 makes e-mail the identity and phone nullable, but `customers.phone` is still `unique` and checkout still validates a phone that is never written back. Decide before P1 closes, then either migrate the constraint or populate the profile.
5. **OTP policy sign-off.** Code default is 6 digits / 600 s / 5 attempts / 3 sends per 10 min per address (`lib/env.ts:46-49`, `routes/storefront.ts:454-472`). Confirm 6 digits and 10 minutes are acceptable (the SMS-era docs said 4 digits and 5 minutes).
6. **Razorpay: keep or drop?** Â§6.1 recommends dropping. If online payment stays, a merchant account + KYC + webhook endpoint must exist before P3, and `settle_payment`/refund paths need a sandbox pass.
7. **Where will this run?** Vercel cannot host the current FFmpeg pipeline and caps bodies at ~4.5 MB; the Hostinger VPS path (`docker-compose.prod.yml`, `deploy.yml`) can. Choose before P5, otherwise video is removed for the wrong reason.
8. **Legal identity data is still unknown.** `docs/privacy-policy.txt` is now brand-correct and describes the e-mail code flow, but it is not published in `legal_pages`, states "we have not set a fixed retention period", and still discloses Razorpay. Seller name, GSTIN, address and grievance officer are not in the repo. *Blocking for a public launch, not for a technical build.*
9. **Cutover behaviour.** The cookie-prefix change in P0 logs every customer and admin out and orphans guest carts (`srm_cart` ids are DB rows, so they survive but are unreachable). Confirm this is acceptable â€” pre-launch it is.
10. **Unverified in this audit:** `npm run lint/typecheck/test/build` results (another process installed, built and ran Vitest during the audit; its outcome is unknown to me), live row counts, provider plans/prices, whether `0009`/`0011`/`0013`â€“`0017` are applied to staging, and whether the in-flight `scripts/fix-*.mjs` helpers left the tree type-correct. Treat P4's four commands as the first action of the implementation, not as a formality.