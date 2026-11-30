# SRM — Lite Implementation Audit

**Audit date:** 30 November 2026 (Asia/Calcutta). **Scope:** the working tree at `C:\Users\kmoha\SRM` only. **Method:** static reading of the files named in this document; no build, install, test run, database connection or network call was performed, so every "passes"/"works" statement below is a reading of code, not an observed result.

**Executive summary.** The repository is a single Next.js 15 (App Router, React 19, TypeScript, Tailwind v4) application that contains a storefront, an admin CMS and a REST API in one deployable unit. The API is not a separate service: `/api/v1/[...path]` is a same-origin proxy that dispatches in-process into a hand-written router in `lib/backend/`, which talks to Supabase Postgres/Storage with the service-role key. Business invariants (stock, order totals, payment state, returns) live in 17 SQL migrations with row-locking Postgres functions and Row Level Security enabled with **zero** policies, so only the server can touch data. The client/API contract is defined once in Zod (`lib/api/schemas.ts`, 684 lines) and kept aligned with `openapi/openapi.yaml` (72 documented paths) by a unit test. The feature set is genuinely broad — per-size inventory, COD + Razorpay, cancellable orders, returns/refunds, size guides, print options, hero banner images *and* FFmpeg-transcoded video, an email retry queue, CSV exports, Swagger UI. That breadth is exactly what a "Lite" build must trim: three paid/external dependencies (Supabase, Resend, Razorpay) plus server-side FFmpeg, a 13,650-line single stylesheet, and brand/domain/namespace literals spread across ~40 files. Two rebrands landed **while this audit was running** (a mechanical `ONE 2 1 EIGHT → SRM` pass at 21:33 and an in-progress MSG91-SMS → e-mailed-code sign-in migration at 21:34–21:47), so §4 and §9 separate what is still hardcoded from what is merely stale.

**Snapshot caveat (important for reproducibility).** The folder is not a Git repository (`git status` → "not a git repository"), and files changed during the audit. Facts here reflect the tree as read between 21:26 and 21:55 IST. Evidence of the in-flight work: `scripts/brand-scan.mjs` (brand mapping table, created 21:32), `supabase/migrations/0017_email_otp.sql` (21:44), `scripts/fix-integrations.mjs` (21:43), `scripts/fix-backend-test.mjs` (21:47). Where the tree contradicts itself, §9 names the contradiction instead of guessing intent.

---

## 1. Existing architecture

### 1.1 Runtime

| Concern | Choice | Evidence |
| --- | --- | --- |
| Framework | Next.js `^15.5.0`, App Router, `output: 'standalone'` only when `BUILD_STANDALONE=1` | `package.json`, `next.config.ts:10` |
| UI | React `^19.1.0`, React Server Components + client islands, `@tanstack/react-query ^5.104.5`, `lucide-react` | `package.json`, `components/providers/app-providers.tsx` |
| Language | TypeScript 5.8, `strict: true`, `noEmit`, path alias `@/*` | `tsconfig.json`, `vitest.config.ts:5-9` |
| Styling | Tailwind v4 via `@tailwindcss/postcss` (`@import "tailwindcss"`) plus one 13,650-line stylesheet with `:root` tokens (`--ink: #161715`, `--accent: #ba8452`) | `postcss.config.mjs`, `app/globals.css:1-13` |
| Node | 24 (`engines.node: "24.x"`, `.nvmrc` = 24) | `package.json:46-48`, `.nvmrc` |
| Validation | Zod v4 on both the wire and server env | `lib/env.ts`, `lib/api/schemas.ts` |
| Tests | Vitest 5 (`environment: node`, `tests/unit/**/*.test.ts`), `server-only` aliased to an empty module | `vitest.config.ts`, `tests/unit/helpers/empty.ts` |
| Lint | ESLint 9 flat config, `next lint` no longer used; `--max-warnings=0` | `eslint.config.mjs`, `package.json:9` |
| Images | `images.unoptimized = true`; product/campaign art is pre-optimised WebP in `public/images/**` | `next.config.ts:12` |

There is no ORM. Every query is either a PostgREST builder call (`db().from('orders').select(...)`) or an RPC to a Postgres function (`db().rpc('place_order', …)`).

### 1.2 Request flow

```
browser (RSC payload / fetch to /api/v1/*)
   │
   ├─ GET /docs, /api/v1/openapi.json ......... Swagger UI + spec (gated by ENABLE_API_DOCS)
   ├─ /api/webhooks/{razorpay,resend} ......... raw-body signature check → db().rpc / email_log
   ├─ /api/internal/email-retry ............... x-email-retry-secret → retry worker
   ├─ /api/revalidate ......................... x-revalidate-secret → revalidateTag(tags)
   ├─ /api/health[?deep=1] .................... liveness / readiness (+ffmpeg probe)
   │
   └─ /api/v1/[...path]  (nodejs, force-dynamic)
        ├─ sanitizeProxyPath(segments)         (≤8 segments, no . / \ NUL)
        ├─ isSameOriginWrite(origin, host)     (writes only; no Origin ⇒ treated as non-browser)
        ├─ body cap 1,000,000 bytes
        ├─ forward only: cookie, content-type, accept, accept-language,
        │                idempotency-key, x-csrf-token, user-agent
        ├─ resolveClientIp(headers, trustedProxy) → x-forwarded-for (or "unverified")
        └─ serverTransport(...)
             ├─ API_MODE=supabase → handleBackendRequest(Request)   ← in-process
             └─ API_MODE=live     → fetch(API_BASE_URL + path)       ← external REST

handleBackendRequest (lib/backend/core.ts:137)
  ├─ route table match (method + regex from '/products/:slug' patterns)
  ├─ CSRF: X-CSRF-Token == o218→srm_csrf cookie (sha256 + timingSafeEqual)
  ├─ ctx.body(ZodSchema) → 422 { error.fieldErrors }
  ├─ handler → db()/rpc() with SUPABASE_SERVICE_ROLE_KEY (bypasses RLS)
  └─ Set-Cookie (HttpOnly; SameSite=Lax; Secure when site URL is https)
```

Server Components bypass the HTTP proxy: `lib/api/server.ts` → `serverTransport` dispatches **in-process** to the same `handleBackendRequest` (`lib/api/server-transport.ts:64-67`), with a small in-memory stale-while-revalidate cache (`MAX_STALE_MS = 10 min`) because in-process dispatch defeats Next's fetch cache.

Two upload paths deliberately **bypass** the JSON proxy because it buffers bodies as text and caps them at 1 MB:

* `app/api/v1/admin/uploads/route.ts` — multipart images.
* `app/api/v1/admin/uploads/banner-video/route.ts` and `.../sessions/[id]/chunk/route.ts` — video and 8 MB binary chunks.

All three re-implement only the same-origin check and then call `handleBackendRequest(request)` directly; they do **not** pass `clientIp`, so `ctx.ip` is `UNVERIFIED_IP` inside them (no IP rate limits are applied there).

### 1.3 The layered `lib/api` client (Zod as the source of truth)

| File | Role |
| --- | --- |
| `lib/api/schemas.ts` (684 lines, 163 exported symbols) | Every request/response shape, enums, limits (`MAX_LINE_QUANTITY = 20` is in `data.ts`), `phoneSchema`, `emailSchema`, `otpCodeSchema`, `sessionSchema`, admin input schemas |
| `lib/api/http.ts` | `createCaller(transport)`: builds path+query, JSON body, `Idempotency-Key`, 2 retries **only** for GET, parses the response with the endpoint schema, maps failures to `ApiError`, never masks Next.js control-flow digests |
| `lib/api/browser-transport.ts` | Always `/api/v1`; fetches one shared CSRF token (single in-flight promise) and retries once on `csrf_invalid` |
| `lib/api/server-transport.ts` | In-process dispatch (supabase) or `fetch` (live); forwards cookies when `forwardCookies`; refuses redirects; `clearServerCache()` on writes |
| `lib/api/create-api.ts` + `repositories/*` (8) | `catalog, cart, orders, auth, reviews, content, wishlist, admin` facades over the caller |
| `lib/api/queries.ts` | React `cache()` wrappers (`getStorefront`, `getProduct`, `getCategories`, `getLegalPage`) so a layout+page+metadata render makes one call |
| `lib/api/errors.ts` | `ApiError` with a shopper-safe `message`, `code`, `fieldErrors`, `requestId` |
| `lib/api/proxy.ts` | Pure, unit-tested proxy rules: path sanitising, same-origin writes, forwarded-header allow-list, 1 MB cap |

A contract test asserts the three-way agreement: **route table ⇄ OpenAPI YAML ⇄ frontend repository calls** (`tests/unit/openapi-contract.test.ts` imports `backendRoutes()` from `lib/backend` and parses `openapi/openapi.yaml`).

### 1.4 Server-only secrets policy

* `lib/env.ts` is the only module that reads `process.env` for application config; it is a pure, memoised Zod parser with production-only guards (https, no placeholder hosts, Razorpay pair, Resend pair, `TRUSTED_PROXY`).
* `import 'server-only'` guards `lib/site.ts`, `lib/api/server.ts`, `lib/api/server-transport.ts` and every `lib/backend/**` module.
* The service-role key is instantiated in exactly one place, `lib/backend/core.ts:20-33` (`clients()` → `{ service, anon }`), and the privileged client is exported as `db()`. The anon key exists only to verify admin passwords through Supabase Auth (`authClient()`).
* No `NEXT_PUBLIC_*` variable exists except `NEXT_PUBLIC_SITE_URL`, and it is read server-side only (grep confirms it appears in `lib/env.ts` and tests, nowhere in `components/`).
* `.gitignore` ignores `.env*` and keeps only `.env.example`; no `.env`, `.env.local` or `.env.production` file exists in the tree.

### 1.5 Cookies, sessions and auth

| Purpose | Cookie name (current) | Lifetime | Attributes |
| --- | --- | --- | --- |
| CSRF double-submit | `srm_csrf` | 8 h | `Path=/; HttpOnly; SameSite=Lax` (+`Secure` on https) |
| Guest cart | `srm_cart` | 30 days | same |
| Customer session | `srm_session` | 7 days (`CUSTOMER_SESSION_SECONDS`) | same |
| Admin session | `srm_admin_session` (env `ADMIN_SESSION_COOKIE`) | 8 h (`ADMIN_SESSION_SECONDS`) | same |

Evidence: `lib/backend/core.ts:61` (`COOKIES`), `core.ts:157` (`setCookie`), `lib/backend/auth.ts:9-10`, `lib/env.ts:25`. Names were `o218_*` before the 21:33 rename; `scripts/brand-scan.mjs` records that mapping.

**Customer auth (current):** e-mailed numeric code. `POST /auth/otp/request` takes `{ email }`, applies `otp:<email>` 3/10 min and `otp-ip:<ip>` 15/h, inserts an `otp_requests` row, generates `OTP_CODE_LENGTH` digits, stores `sha256("<requestId>:<code>")`, and sends the code through `sendOtpEmail()` (Resend or Mailpit). `POST /auth/otp/verify` takes `{ requestId, email, code }`, enforces `attempts < 5`, compares hashes in constant time, deletes the request row (single use), then finds **or creates** `customers` by e-mail and issues a 7-day session. Evidence: `lib/backend/routes/storefront.ts:444-496`, `lib/backend/otp.ts`, `lib/backend/integrations.ts:269-303`, `supabase/migrations/0017_email_otp.sql`.

**Admin auth:** `POST /admin/auth/login` → Supabase Auth `signInWithPassword` using the anon key → row must exist in `admin_users` and be `active` → random 32-byte token stored as sha256 in `admin_sessions` → HttpOnly cookie. Authorisation is a per-area role map (`catalog`, `content`, `reviews`, `orders`, `leads`, `dashboard`, `settings`) in `lib/backend/auth.ts:28-36`. There is no MFA: `POST /admin/auth/mfa` always throws `400 mfa_not_enabled` (`routes/admin.ts:68`).

**Page-level guards:** `middleware.ts` only checks cookie *presence* for `/admin/*` and sets `noindex, no-store`; real authorisation is the server component `app/admin/(console)/layout.tsx` calling `serverApi.admin.auth.me({ forwardCookies: true })`. Customer-only pages use `lib/auth/customer-guard.ts` (`/checkout` → `307 /login?returnTo=%2Fcheckout`), with open-redirect-safe `lib/return-to.ts`.

### 1.6 File tree map (top level, one line each)

```
app/            routes only: (storefront)/ (public shop), admin/ (isolated CMS), api/ (proxy, uploads,
                openapi.json, webhooks, health, revalidate, internal/email-retry), docs/ (Swagger UI),
                sitemap.ts, robots.ts, layout.tsx, globals.css, fonts/*.ttf
components/     storefront/ (+ pages/), admin/, ui/, providers/ — presentational React only
lib/            domain + integration layer: api/ (client+Zod), backend/ (the server), auth/, hooks/,
                env.ts, site.ts, catalog.ts, inventory.ts, payments.ts, size-guide.ts, product-*.ts,
                security-headers.ts, upload-limits.ts, tracking-url.ts, return-to.ts, video-plan.ts,
                image-optimizer.ts, gallery-*.ts, hero-*.ts, colour-name.ts, format.ts
supabase/       migrations/0001..0017, seed.sql, apply_all.sql (combined), tests/*.sh (disposable Postgres)
tests/unit/     65 Vitest files (+ helpers/) — pure logic, route handlers with fake DBs, source guards
openapi/        openapi.yaml — OpenAPI 3.1, 72 paths / 87 operations, unique operationIds
scripts/        create-admin.mjs, smoke.mjs, copy-swagger.mjs, brand-scan.mjs, fix-*.mjs (in-flight)
public/         images/ (campaign, products), splash-screen.mp4, swagger/ (generated, gitignored)
docs/           ARCHITECTURE, BACKEND_INTEGRATION, SETUP, DEPLOYMENT, EMAIL_SETUP, REMAINING_WORK,
                IMPLEMENTATION_AND_QA, BASELINE_AND_VERIFICATION, VERCEL_PREVIEW, ORDER_FLOW_MANUAL_QA,
                API_TESTING, privacy-policy.txt, prototype/
.github/        workflows/ci.yml (lint→type→test→build→audit→docker), workflows/deploy.yml (SSH to VPS)
Dockerfile, docker-compose.yml (dev+Mailpit), docker-compose.prod.yml, vercel.json (bom1, 30 s proxy)
```

### 1.7 Data model (36 tables, 17 functions, 2 buckets)

All tables live in schema `public`, all have RLS enabled and **no policies**, and all are revoked from `anon`/`authenticated` (`0001_init.sql:304-317`, `0002_backend_features.sql:106-113`, `0005:73-76`, `0014:98`, `0016:19-25`).

| Group | Tables | Notes |
| --- | --- | --- |
| Catalogue | `categories`, `products`, `product_variants`, `coupons`, `product_size_guides`, `product_print_options` | `product_variants.stock` is the only real inventory; `products.stock_display` ∈ `exact/status/low_stock` (0002) |
| Content / CMS | `store_settings` (single row `id=1`), `hero_slides`, `legal_pages`, `pincode_rules` | `store_settings.luxe_feature` jsonb (0011); `hero_slides` gains 6 media columns + `updated_at` (0010) |
| Customer | `customers`, `customer_sessions`, `otp_requests`, `customer_addresses`, `wishlist_items` | `customers.email` becomes the identity (0017); `phone` becomes nullable |
| Cart | `carts`, `cart_items` | cart id lives in the `srm_cart` cookie |
| Orders | `orders`, `order_items`, `order_status_history`, `payments`, `idempotency_keys` | `orders.number` = `'SRM-' || nextval`; `stock_restored` makes restock idempotent |
| Returns | `returns`, `return_items`, `return_history`, `refunds` | one refund per return / per cancellation (partial unique indexes) |
| Inventory audit | `inventory_movements` | `delta`, `stock_after`, reason check |
| Email | `email_log`, `webhook_events` | `dedupe_key` unique; `claim_email_log` serialises workers (0009) |
| Engagement | `reviews`, `leads`, `lead_activity`, `newsletter_subscriptions` | reviews are moderated (`pending` default) |
| Admin / abuse | `admin_users`, `admin_sessions`, `rate_events` | `rate_events` is the fixed-window store; nothing prunes it |

Functions: `place_order`, `restock_order`, `release_stale_orders`, `dashboard_stats`, `transition_order`, `settle_payment`, `save_product`, `save_product_with_size_guide`, `size_guide_valid`, `size_guide_complete`, `cancel_order_customer`, `create_return`, `process_return`, `claim_email_log`, `sweep_stale_email_sending`, `reorder_hero_slides`, plus the trigger function `snapshot_item_returnable`. All are `security definer` and granted to `service_role` only (`0003_service_role_grants.sql` exists because the first staging run hit `permission denied for table`).

Storage: `media` (public, 10 MiB after 0012, `image/jpeg|png|webp|avif`) and `banner-media` (public, 50 MiB after 0013, `video/mp4|webm`). Optional `pg_cron` job `release-stale-orders` every 15 minutes (`0001:491-497`).

---

## 2. Existing functional features

Status legend: **Complete** = implemented end-to-end with the server as authority; **Partial** = works but missing an admin surface, a migration, or a paid dependency; **In-flight** = code and schema were being changed during this audit.

### 2.1 Storefront

| Feature | Where it lives | Status |
| --- | --- | --- |
| Home page | `app/(storefront)/page.tsx` → `components/storefront/pages/home-page.tsx`; data from `GET /content/storefront` (`routes/storefront.ts:175`) | Complete |
| Hero carousel (images + video, desktop/mobile slots, pause/swipe) | `components/storefront/hero-carousel.tsx`, `hero-media.tsx`, `lib/hero-media.ts`, `hero-nav.ts`, `hero-pause.ts`, `hero-timing.ts`; DTO in `routes/storefront.ts:35-43` | Complete (video needs FFmpeg only for *uploading*) |
| Luxe rail + "THE PRIVATE EDIT" band | `components/storefront/luxe-rail.tsx`, `luxe-feature-band.tsx`, `lib/luxe-feature.ts`; content from `store_settings.luxe_feature` (0011) | Complete |
| Collections (`best-sellers`, `new-arrivals`, `srm-luxe`, `layering-edit`, `all`) | `COLLECTIONS` const in `routes/storefront.ts:21-26`; page `collections/[slug]/page.tsx` | Complete, **hardcoded list** |
| Categories | `GET /categories`; `lib/catalog.ts:isStorefrontCategory` | Complete |
| Product detail: gallery, arrows, zoom, size guide, print, offer strip, share | `components/storefront/pages/product-detail-page.tsx`, `image-zoom-viewer.tsx`, `ui/size-guide-table.tsx`, `product-share.tsx`, `lib/image-zoom.ts`, `gallery-fit.ts`, `gallery-nav.ts`, `lib/size-guide.ts`, `lib/product-print.ts` | Complete |
| Search | overlay `components/storefront/search-overlay.tsx` + `search/page.tsx`; server `GET /products?q=` tokenised ILIKE over name/color/fit/category (`routes/storefront.ts:81-86`) | Complete (no relevance ranking) |
| Wishlist | guest list in `localStorage` (`lib/hooks/use-wishlist.ts`, key `srm:wishlist:v1`); server `GET/PUT/DELETE /me/wishlist` | Complete |
| Bag | `bag/page.tsx`; `GET/POST/PATCH/DELETE /cart*`; all totals priced server-side by `priceCart()` in `lib/backend/data.ts` | Complete |
| Checkout | `checkout/page.tsx` (server guard) + `pages/checkout-page.tsx`; delivery validation `lib/checkout-validation.ts`; pincode `GET /serviceability`; `POST /orders` with mandatory `Idempotency-Key` | Complete (requires sign-in) |
| Cash on delivery | `POST /orders` with `paymentMethod: "cod"`; `pincode_rules.cod_available` gate | Complete |
| Online payment (Razorpay) | `POST /orders` → `createRazorpayOrder` (`integrations.ts:245`), SDK payload, `lib/razorpay-client.ts`, `POST /payments/:id/verify`, webhook `app/api/webhooks/razorpay/route.ts` | Complete (needs keys) |
| Order confirmation / tracking | `order-confirmation/page.tsx`, `pages/order-confirmation.tsx`, `lib/payments.ts:confirmationPath`; access by `?token=` (sha256 lookup token or HMAC `trackingToken`) | Complete |
| Account | `account/page.tsx` + `pages/account-page.tsx`; `GET /me/orders`, `/me/addresses` (max 10), wishlist | Complete (no profile edit) |
| Sign-in | `login/page.tsx` + `pages/login-page.tsx` (6-digit code, 8 boxes); `POST /auth/otp/{request,verify}`, `/auth/logout` | In-flight (see §9) |
| Policies | `policies/[slug]` (CMS `legal_pages`), `policies/returns` (generated from product/settings rules in `lib/format.ts:105-157`) | Complete |
| 404 / error | `[...rest]/page.tsx` → `notFound()`; `not-found.tsx`, `error.tsx`, `global-error.tsx`, `ui/error-view.tsx` | Complete |
| Splash + route loader | `components/ui/moving-loader.tsx`, `storefront/shell.tsx`; `public/splash-screen.mp4` | Complete (video splash is brand art) |
| SEO: metadata, JSON-LD, sitemap, robots | `app/layout.tsx`, `(storefront)/layout.tsx` (Organization+WebSite JSON-LD via `lib/site.ts:jsonLd`), `app/sitemap.ts` (live products, 200/page × 50), `app/robots.ts` (production only) | Complete |

### 2.2 Admin CMS

| Feature | Where it lives | Status |
| --- | --- | --- |
| Admin login | `app/admin/login/page.tsx`, `components/admin/admin-login.tsx`, `POST /admin/auth/login` | Complete |
| Console shell + nav | `app/admin/(console)/layout.tsx`, `components/admin/admin-shell.tsx`, `sidebar.tsx` (4 groups: Overview, Selling, Storefront, Configuration) | Complete |
| Overview KPIs (orders, revenue, series, deltas, low stock, recent) | `components/admin/overview.tsx`, `GET /admin/dashboard/summary` → `dashboard_stats()` | Complete |
| Products: create/edit, per-size stock, policies, stock-message modes, print, size guide | `components/admin/products.tsx`, `size-guide-editor.tsx`, `number-input.tsx`; `GET/POST/PUT/DELETE /admin/products`, `PUT /admin/products/:id`, `bulk-flags`; `save_product` / `save_product_with_size_guide` RPCs | Complete |
| Categories & edits | `components/admin/collections.tsx`, `GET/POST/PUT/DELETE /admin/categories`; reserved slugs `['all','best-sellers','new-arrivals','srm-luxe','layering-edit']` (`routes/admin.ts:229`) | Complete |
| Orders: list, filter, search, detail, transitions, tracking, CSV | `components/admin/orders.tsx`, `GET /admin/orders`, `GET /admin/orders/export.csv`, `PATCH /admin/orders/:id/status` → `transition_order` | Complete |
| Returns & refunds | `PATCH /admin/returns/:id` → `process_return`; UI in `components/admin/orders.tsx` | Complete (needs migration 0005) |
| Reviews moderation | `components/admin/reviews.tsx`, `GET/PATCH /admin/reviews` | Complete |
| Leads / B2B enquiries + CSV | `components/admin/leads.tsx`, `GET/PATCH /admin/leads`, `GET /admin/leads/export.csv` | Complete |
| Content: hero banners (CRUD, duplicate, atomic reorder) | `components/admin/hero-banners.tsx`, `routes/hero-banners.ts` (`reorder_hero_slides`) | Complete |
| Banner **video** upload (chunked, resumable, transcode) | `components/admin/hero-video-uploader.tsx`; `lib/backend/video-uploads.ts`, `video-jobs.ts`, `video-transcode.ts`, `banner-storage.ts`, `lib/video-plan.ts` | Partial — requires FFmpeg on the host |
| Luxe band editor | `components/admin/luxe-feature.tsx`, `GET/PUT /admin/content/luxe-feature` | Complete (needs 0011) |
| Legal pages editor | `components/admin/legal-pages.tsx`, `GET /admin/pages`, `PUT/DELETE /admin/pages/:slug` | Complete |
| Store & SEO settings | `components/admin/settings.tsx`, `PUT /admin/content/settings` | Complete |
| Image uploads (magic-byte sniff, 10 MB, orphan cleanup) | `components/admin/image-uploader.tsx`, `POST /admin/uploads`, `DELETE /admin/uploads`, `POST /admin/uploads/cleanup`; `sniffImage()` in `routes/admin.ts:544` | Complete |
| Coupons, pincode rules, customers | — | **Missing** (Table Editor only; `docs/REMAINING_WORK.md:23`) |

### 2.3 Platform

| Feature | Where | Status |
| --- | --- | --- |
| Liveness / readiness | `app/api/health/route.ts` (`deep=1` also probes DB and FFmpeg) | Complete |
| OpenAPI 3.1 + Swagger UI | `openapi/openapi.yaml`, `app/api/v1/openapi.json/route.ts`, `app/docs/route.ts`, `public/swagger/init.js`, `scripts/copy-swagger.mjs` | Complete (gated by `ENABLE_API_DOCS`) |
| Cache revalidation webhook | `app/api/revalidate/route.ts` (`x-revalidate-secret`, tag regex, ≤20 tags) | Complete |
| Email retry / crash recovery | `app/api/internal/email-retry/route.ts`, `lib/backend/email/retry.ts`, `retry-supabase.ts`, `policy.ts`; SQL `claim_email_log` (0009) | Complete (needs VPS cron) |
| Webhooks | `app/api/webhooks/razorpay/route.ts` (HMAC over raw body), `.../resend/route.ts` (Svix, 5-min replay window) | Complete |
| Rate limiting | `rateLimit()` in `core.ts:125` — DB fixed window over `rate_events`, per bucket | Complete (see §7 for the shared-bucket caveat) |
| CSRF | `GET /csrf-token` + `X-CSRF-Token` on every non-GET, enforced centrally in `handleBackendRequest` | Complete |
| Security headers / CSP | `lib/security-headers.ts` + `next.config.ts:15-29` | Complete |
| Sitemap / robots | `app/sitemap.ts`, `app/robots.ts` | Complete |
| JSON-LD | `(storefront)/layout.tsx`, `lib/site.ts:14` (escapes `<`, U+2028/9) | Complete |
| CSV export hardening | `csvCell()` neutralises `= + - @` formula injection (`core.ts:102`) | Complete |
| DLL / ops | `Dockerfile` (node 24-alpine, non-root, ffmpeg+ffprobe+libx264+aac gate), `docker-compose.yml` (+Mailpit), `docker-compose.prod.yml` (127.0.0.1 only) | Complete |
| CI | `.github/workflows/ci.yml` (lint, typecheck, test, build, `npm audit --omit=dev --audit-level=high`, Docker build) | Complete |
| CD | `.github/workflows/deploy.yml` (SSH to Hostinger VPS, health-gated rollback) | Complete but see §7 |

### 2.4 What the 65 unit files actually pin

Grouped by the `describe()` each file opens with; this is the map to consult before deleting anything in §6.

| Area | Files | What it pins |
| --- | --- | --- |
| Env / secrets | `env.test.ts`, `client-ip.test.ts`, `vercel-config.test.ts`, `security.test.ts` | Production guards (https, placeholder host, `TRUSTED_PROXY` refusal, Razorpay/Resend pairing), client-IP normalisation (`/64` keying, IPv4-mapped), proxy path traversal, CSP/HSTS, origin checks, JSON-LD escaping |
| API layer / contract | `api-http.test.ts`, `openapi-contract.test.ts`, `openapi-stock-contract.test.ts`, `product-images-contract.test.ts` | GET-only retries, `$ref` resolution, 72-path route-table ⇄ YAML ⇄ repository agreement, product-input schema parity, the "image-less product" regression |
| Auth / OTP | `checkout-auth.test.ts`, `otp-diagnostics.test.ts`, `otp-resend.test.ts`, `msg91-widget.test.ts` | `returnTo` open-redirect rules, request-row branches (`missing/expired/email_mismatch/attempts`), MSG91 SDK parsing — **the last two are now stale** (§4.7) |
| Admin UI logic | `admin-editor-polish.test.ts`, `admin-number-wheel.test.ts`, `admin-pagination.test.ts`, `admin-products-empty-state.test.ts`, `admin-topbar-mobile.test.ts` | Wheel-scroll guard on numeric inputs, page-window maths, empty states, mobile topbar (source-guard style) |
| Commerce | `payments.test.ts`, `product-policies-payments.test.ts`, `inventory-safety.test.ts`, `stock-modes.test.ts`, `stock-ui-and-kpi.test.ts`, `backend.test.ts` | Payment planning, per-product return/exchange/COD toggles, "no stock write without intent", single low-stock threshold, KPI counting, magic-byte upload rejection, HTML escaping |
| Returns / email policy | `email-policy.test.ts`, `email-retry.test.ts`, `email-retry-store.test.ts`, `late-payment-email.test.ts`, `email-alerts.test.ts`, `email-delivery.test.ts`, `email-config-and-ui.test.ts`, `email-docs.test.ts`, `resend-webhook.test.ts`, `nodemailer-mailpit.test.ts` | Backoff/`uncertain` rules, reconciliation of missed status mails, Resend/Svix signatures, delivery tracking, `.env.example` ⇄ email config, documented cron hygiene |
| Storefront UI logic | `home-page`/`product-card-frame`, `product-detail-ui`, `product-gallery`, `image-zoom`, `gallery-fit`, `product-print`, `product-share`, `size-guide`, `homepage-badges`, `colour-name`, `contact-settings`, `footer-email-note`, `optional-images`, `image-optimizer`, `checkout-and-admin-helpers` | Gallery/zoom maths, print taxonomy, share payloads and origins, size-guide validation, contact link normalisation, delivery-field validation |
| Hero / luxe | `hero-banners.test.ts`, `hero-media.test.ts`, `hero-nav.test.ts`, `hero-pause.test.ts`, `hero-single-banner.test.ts`, `hero-timing.test.ts`, `luxe-feature.test.ts`, `luxe-feature-api.test.ts` | Banner CRUD + reorder atomicity, which media each breakpoint receives, swipe/pause/timing rules, luxe defaults and API round-trip |
| Uploads / video | `upload-limit.test.ts`, `upload-session.test.ts`, `storage-errors.test.ts`, `video-transcode.test.ts`, `video-storage-upload.test.ts`, `video-upload-api.test.ts`, `video-uploader-notices.test.ts`, `video-ffmpeg.integration.test.ts`, `video-e2e.integration.test.ts` | 10 MB/50 MB caps, resumable chunk ordering, Storage error mapping, encode plans, output cap, and the two integration files that drive real FFmpeg |

Two files (`video-ffmpeg.integration`, `video-e2e.integration`) need FFmpeg and a writable temp dir; `npm test` behaviour for them is **not verified** here, and they are the first files to delete if §6.3 is executed.

---

## 3. Features that depend on paid services

Prices and provider quotas are **not verified in this audit** (no dashboard access). The "cost model" column states the model and only the limits that the repository itself asserts.

| Dependency | Env vars | Files that fail/refuse without it | What breaks for the user | Cost model |
| --- | --- | --- | --- | --- |
| **Supabase** (Postgres + Storage) | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_ANON_KEY` | `lib/env.ts:113-120` throws `EnvError` at first request; every `lib/backend/**` query; 17 migrations; Storage buckets `media`, `banner-media` | App cannot start (`/api/health` → 503 `misconfigured`, home page 500). Nothing else degrades gracefully. | Free tier works for a small catalogue. Migration `0013` states the **Free plan's project-wide per-file limit is 50 MB**; the app default video output cap (45,000,000 B) is deliberately just under it. Paid plan needed for backups/point-in-time recovery, more storage, no pausing on inactivity. |
| **Resend** (transactional email) | `RESEND_API_KEY`, `EMAIL_FROM` (required together, `env.ts:127`), `INTERNAL_NOTIFICATION_EMAIL`, `EMAIL_REPLY_TO`, `RESEND_WEBHOOK_SECRET`, `EMAIL_RETRY_SECRET` | `lib/backend/integrations.ts:139-158` (queued mail), `:269-303` (`sendOtpEmail`), `:66` endpoint | **Now also sign-in.** Orders/leads still save (`skipped_unconfigured`), but `sendOtpEmail` throws `503 email_not_configured`, so no customer can sign in, and `POST /orders` requires a customer — **nobody can check out**. | Free tier has a monthly email quota and one verified domain; paid tiers raise volume and retention. Model: per-email metering, not per-seat. |
| **Razorpay** (online payments) | `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` (together), `RAZORPAY_WEBHOOK_SECRET` | `lib/backend/data.ts:38` `paymentMethods()` returns `['cod']` only; `POST /orders` rejects online with `409 payment_unavailable`; CSP omits Checkout origins (`security-headers.ts:16-20`) | UPI/Card options disappear from checkout; COD still works. | Per-transaction MDR (percentage + GST), no fixed fee. Merchant account + KYC required. |
| **MSG91** (India SMS OTP) | `MSG91_AUTH_KEY`, `MSG91_WIDGET_ID`, `MSG91_WIDGET_TOKEN_AUTH` — **no longer read by `lib/env.ts`** | Residual only: `.env.example:41-46`, `Dockerfile:20,29`, `docker-compose.prod.yml:7`, `lib/msg91-widget.ts` (imported only by two tests), `tests/unit/{msg91-widget,otp-resend}.test.ts` | Nothing at runtime. The dependency was replaced by e-mailed codes during this audit. | Prepaid credits, charged per SMS; DLT registration required in India. Cost avoided entirely once the residue is deleted. |
| **Vercel** | `VERCEL` (platform-set), `TRUSTED_PROXY=vercel`, `NEXT_PUBLIC_SITE_URL`, all app secrets per environment | `vercel.json` (`bom1`, 30 s proxy), `env.ts:130` requires a trusted proxy in production | Without Pro the deployment is not licensed for commercial use (`docs/VERCEL_PREVIEW.md:12`). Hobby also caps request bodies (~4.5 MB), which breaks 10 MB image uploads (`docs/VERCEL_PREVIEW.md:33`) and makes the FFmpeg pipeline impossible. | Hobby free but non-commercial; Pro per seat/month plus usage. |
| **FFmpeg** (banner video) | `FFMPEG_PATH`, `FFPROBE_PATH`, `HERO_VIDEO_*` (`MAX_SOURCE_MB`, `MAX_OUTPUT_MB`, `MAX_DURATION_S`, `MAX_UPLOADS`, `JOB_TIMEOUT_S`, `CONCURRENCY`, `MAX_QUEUE`, `TMP_DIR`, `NICE`, `UPLOAD_IDLE_S`, `UPLOAD_MIN_KBPS`) | `lib/backend/video-transcode.ts:77-79` → `503 media_processing_unavailable`; `Dockerfile:39-41` fails the **image build** without it; deep health reports `ffmpeg_missing` | Admin cannot upload banner video (images still work). On Vercel it can never be present. | Free software; the cost is CPU + disk. The code assumes ~1 vCPU, 1 concurrent encode, 8 MB chunks. |
| **Storage quotas** | — (bucket-level) | `media` = 10,485,760 B (0012), `banner-media` = 52,428,800 B (0013), app image cap 10 MB / 50 MB source (`lib/upload-limits.ts`), video output 45,000,000 B default | Upload over the bucket limit → mapped `413` with the real numbers (`lib/backend/storage-errors.ts`, `banner-storage.ts:22-34`) | Bundled with Supabase; egress billed on paid plans. |
| **pg_cron** (optional) | — | `0001_init.sql:491-497` wrapped in an exception block | Unpaid online orders keep their reserved stock; nothing else changes. | Free Postgres extension (Supabase). |
| **Mailpit** (local only) | `EMAIL_PROVIDER=mailpit`, `SMTP_HOST`, `SMTP_PORT` | refused when `APP_ENV=production` (`env.ts:126`) | Local inbox for QA; not a production dependency. | Free, self-hosted Docker. |
| **Cloudflare** (optional trusted proxy) | `TRUSTED_PROXY=cloudflare`, `TRUSTED_PROXY_SECRET` (≥24 chars) | `lib/backend/client-ip.ts:63-71` | Without it, IP limits share one bucket. | Free plan sufficient for the transform rule. |

---

## 4. Features that need modification for a white-label Lite build

1. **Brand strings live in ~20 files, not in one config.** `lib/site.ts:4` exports `BRAND_NAME` but only `app/layout.tsx` uses it (metadata). Everything else is a literal: `components/ui/brand-mark.tsx`, `components/ui/moving-loader.tsx` (splash `aria-label` and loader text), `components/ui/smart-image.tsx` (fallback monogram), `components/admin/{admin-shell,sidebar,admin-login}.tsx`, `components/storefront/{header,footer,side-menu,hero-media,hero-carousel}.tsx`, `components/storefront/pages/*`, `lib/format.ts:43` (mailto body), `lib/backend/integrations.ts` (email `shell()`, subjects, alert prefix `[SRM]`, sign-in copy), `lib/product-share.ts:12` (`SHARE_BRAND`), `lib/luxe-feature.ts:10` (`imageAlt`), `app/docs/route.ts:10` (Swagger title), `supabase/seed.sql:7,11`, `supabase/migrations/0001_init.sql:84` (`store_settings.brand_name` default). **Rationale:** two sources of truth (constant vs `store_settings.brand_name`) guarantee drift. **Fix:** one `lib/brand.ts` (or env-driven `BRAND_NAME`/`BRAND_TAGLINE`) consumed by all of the above; delete the literal copies.

2. **Hardcoded production domain.** `lib/product-share.ts:11` `PRODUCTION_SITE_URL = 'https://srm.store'` is the fallback for shared links whenever `NEXT_PUBLIC_SITE_URL` is not a public https origin — it silently ships the *previous* client's domain. Also baked in: `docker-compose.prod.yml:8,15`, `.github/workflows/deploy.yml:52`, and 5 test files (see item 10). **Rationale:** a resold build would share links pointing at `srm.store`. **Fix:** make the fallback `getServerEnv().siteUrl` and fail closed instead of guessing.

3. **Client-specific cookie / storage namespace.** `srm_csrf`, `srm_cart`, `srm_session`, `srm_admin_session` (`core.ts:61`, `env.ts:25`), `srm:wishlist:v1` (`lib/hooks/use-wishlist.ts`), `__srm_supabase__` / `__srm_video_jobs__` / `__srm_video_sessions__` globals, `x-srm-origin-secret` header (`client-ip.ts:19`), `/tmp/srm-video` (`video-transcode.ts:33`), Docker image `srm-web`. **Rationale:** two Lite builds sharing a domain (or a staged cutover) would collide on the same cookie names and the same Cloudflare transform header. **Fix:** a single `COOKIE_PREFIX`/`APP_SLUG` (default derived from brand) used everywhere; document that renaming invalidates existing sessions.

4. **Brand-derived collection slug `srm-luxe` is hardcoded in six places.** `COLLECTIONS` (`routes/storefront.ts:24`), the collection filter (`:77`), `RESERVED_CATEGORY_SLUGS` (`routes/admin.ts:229`), `LUXE_FEATURE_DEFAULTS.ctaHref` (`lib/luxe-feature.ts:13`), `lib/catalog.ts:20` (`COLLECTION_SLUGS`), footer/side-menu links, `seed.sql:31`, and the storefront's `collection-masthead-luxe` condition. **Rationale:** renaming the client breaks the collection or silently 404s the band's CTA. **Fix:** make it a config constant (`LUXE_COLLECTION_SLUG`) and keep the reserved list derived from `COLLECTIONS`.

5. **Order numbers are branded inside SQL functions.** `'SRM-' || nextval('order_number_seq')` appears in `0001_init.sql:360`, `0002_backend_features.sql:155`, and twice in `supabase/apply_all.sql`. **Rationale:** changing the prefix for a new client requires a *new migration that redefines `place_order`*, or editing an already-applied migration (which breaks checksum/history discipline). **Fix:** either accept the prefix as a `store_settings` value read by `place_order`, or generate the number in the application layer; at minimum add a documented migration for each resale.

6. **Customer identity is mid-migration from phone to e-mail.** `customers.phone` was `not null unique` (0001); `0017_email_otp.sql` drops `not null`, adds `email_verified_at`, a partial unique index on `lower(email)`, and `otp_requests.email`. But `lib/api/schemas.ts:283` still declares `customerSchema.phone: phoneSchema` (a required 10-digit Indian mobile), while `/auth/otp/verify` now creates a customer with **no phone** (`routes/storefront.ts:489`). **Rationale:** any first-time e-mail sign-up returns `phone: null`, the client's `sessionSchema` parse fails, and `createCaller` turns it into a generic 502 — nobody new can sign in, and checkout requires sign-in. **Fix:** make `phone` nullable in `customerSchema` (and wherever order/contact DTOs assume it), keep phone required only in the checkout address, and add a test that verifies a brand-new e-mail produces a valid session.

7. **MSG91 residue that is no longer part of the product.** `lib/msg91-widget.ts` (128 lines, correct but unused except in tests), `tests/unit/msg91-widget.test.ts`, `tests/unit/otp-resend.test.ts`, the `MSG91_*` block in `.env.example:41-46`, `MSG91_WIDGET_ENABLED` in `Dockerfile:20,29` and `docker-compose.prod.yml:7`, plus the MSG91 statements in `docs/{ARCHITECTURE,SETUP,EMAIL_SETUP,ORDER_FLOW_MANUAL_QA,VERCEL_PREVIEW}.md` and `README.md:41`. **Rationale:** dead code plus stale docs is the main source of wrong decisions in the next phase (it already misled this audit's starting brief). **Fix:** delete the widget module and its two tests, delete the env block and build args, correct the docs.

8. **The Luxe visual language is not themable.** `app/globals.css` is 13,650 lines with 176 `luxe` occurrences and a single `:root` token block (`--ink: #161715`, `--accent: #ba8452`, `--accent-light`, `--paper`, …). **Rationale:** per-client colours/fonts cannot be changed without editing a huge stylesheet, and the luxe components (`luxe-rail.tsx`, `luxe-feature-band.tsx`, admin `luxe-feature.tsx`) carry luxury-specific copy. **Fix:** if the band is kept, promote the tokens to a small `theme.css` (or CSS variables injected from settings) and gate the luxe sections behind a flag.

9. **`.env.example` no longer describes the app.** It documents `MSG91_*` (unused) and omits the two variables the new auth path needs: `OTP_CODE_LENGTH` (4–8, default 6) and `OTP_TTL_SECONDS` (60–3600, default 600), both read in `lib/env.ts:46-49`. It also still says Swagger is "on by default outside production" (correct) but not that staging therefore exposes the full API. **Rationale:** a new deployer will configure the wrong variables. **Fix:** regenerate the file from `rawSchema` and add a unit test that asserts every schema key appears in `.env.example` (the repo already has a pattern for this in `tests/unit/email-config-and-ui.test.ts:58`).

10. **Tests pin the current brand and domain.** `tests/unit/product-share.test.ts:5` (`SITE = 'https://srm.store'`, 22 assertions), `contact-settings.test.ts` (≈20 `srm.store` / `'SRM'` assertions), `email-config-and-ui.test.ts:21-25,149-150`, `email-delivery.test.ts:26-28,69`, `email-docs.test.ts:62,72`, `footer-email-note.test.ts:21-26`, and `helpers/{fake-hero,fake-luxe}-db.ts` (`brand_name: 'SRM'`). **Rationale:** a white-label build cannot change brand without failing its own suite. **Fix:** drive expectations from the same brand module the app uses (`BRAND.primaryDomain`, `BRAND.name`), or move these to fixtures.

11. **Stale documentation that contradicts the code.** `docs/ARCHITECTURE.md:31-33,51` still describes `API_MODE=live` as the normal path and MSG91 sign-in; `docs/DEPLOYMENT.md:9-19` sets `API_MODE=live` for Vercel although the product runs `API_MODE=supabase`; `docs/ORDER_FLOW_MANUAL_QA.md` says "4-digit" and "MSG91"; `docs/IMPLEMENTATION_AND_QA.md:26` claims "59 tests" and `docs/BASELINE_AND_VERIFICATION.md:25` claims "73/73 (6 files)" while `tests/unit` now holds 70 files; `docs/REMAINING_WORK.md:25` says MFA "can be added". **Rationale:** the audit trail is part of the deliverable when reselling; wrong numbers erode trust. **Fix:** mark historical docs as historical (as `BASELINE_AND_VERIFICATION.md:1` already does) and keep exactly one current document per topic.

12. **`docs/privacy-policy.txt` still names the old company and domain.** Line 1: `ONE 2 1 EIGHT ("we", "us") runs the online menswear store at https://one21eight.com`; lines 19, 27, 57, 69 reference `one21eight@gmail.com` and `orders@send.one21eight.com`. **Rationale:** it is a legal artefact and it also pre-dates the move from phone to e-mail identity, so the data-collection description is wrong regardless of branding. **Fix:** rewrite from the actual data model (`customers.email/phone`, `orders.contact`, `email_log`, `idempotency_keys`), have counsel review, publish via `legal_pages`.

---

## 5. Features that can be retained unchanged

These are genuinely brand-agnostic and already prove their worth; rewriting them adds risk without reducing dependencies.

| Retain | Why |
| --- | --- |
| `lib/backend/core.ts` routing + CSRF + cookie + `rateLimit` + `csvCell` | Pure plumbing with no brand strings except the cookie names (item 3 above) and one `GLOBAL_KEY`; unit-tested; replacing it means re-deriving CSRF and cookie semantics. |
| `lib/api/*` (schemas, http caller, transports, repositories) | The Zod-contract pattern is the strongest part of the codebase and is what keeps OpenAPI honest. No brand content. |
| `lib/api/proxy.ts` + `app/api/v1/[...path]/route.ts` | Same-origin proxy is the reason there is no CORS surface at all (grep: zero `Access-Control-*` headers). |
| `lib/security-headers.ts` + `next.config.ts` header/caching blocks | The CSP already narrows to Razorpay only when configured; removing it would be a regression. |
| Postgres business functions: `place_order`, `restock_order`, `release_stale_orders`, `transition_order`, `settle_payment`, `cancel_order_customer`, `create_return`, `process_return`, `save_product`, `save_product_with_size_guide`, `dashboard_stats`, `claim_email_log`, `sweep_stale_email_sending`, `reorder_hero_slides` | Row locking, idempotent restock, refund-only-with-reference. This is the correctness core; it is also what makes the Lite build safe with one developer. |
| RLS-with-no-policies model + `0003_service_role_grants.sql` | Simple and auditable: anon/authenticated can read/write nothing; only the server acts. |
| `lib/backend/email/{policy,retry,retry-supabase}.ts` + `0009` | Duplicate-prevention (`uncertain` is never resent) is subtle and already encoded in pure functions with tests. It is required for e-mailed OTP to be reliable. |
| Returns/refunds model (`0005`) + `lib/backend/returns.ts` | Legal/commercial necessity in India for a clothing store; the state machine is documented and enforced. |
| Per-size inventory + stock-message modes (`lib/inventory.ts`, `0004`/`0008`) | Independent of branding; the false-scarcity guard (`stockTextError`) is a genuine trust feature. |
| `lib/checkout-validation.ts`, `lib/return-to.ts`, `lib/tracking-url.ts`, `lib/format.ts` (URL normalisers), `lib/colour-name.ts` | Pure, tested, no brand coupling except one mailto greeting string. |
| Image upload (`sniffImage`, size caps, orphan cleanup, `storage-errors.ts`) | Magic-byte validation already blocks the obvious SVG-as-PNG trick; cleanup logic is careful about "used by luxe band" (revisit if luxe is removed). |
| `scripts/smoke.mjs`, `scripts/create-admin.mjs`, `scripts/copy-swagger.mjs`, `.github/workflows/ci.yml` | Operational assets that are cheap to keep and expensive to recreate. |
| Docker (`Dockerfile`, `docker-compose*.yml`) | The only deployment target where the FFmpeg/Storage pipeline actually works; keep even if Vercel is the primary. |

---

## 6. Features that should be removed from Lite

Recommendation is conservative: remove only what reduces a **paid dependency**, a **server-side binary**, or a **large attack/maintenance surface**. Column "risk if kept" explains the cost of leaving it in.

| # | Remove | Exact files / routes / tests / env | Risk if kept |
| --- | --- | --- | --- |
| 1 | **Razorpay online payments** | `POST /payments/:id/verify` (`routes/storefront.ts:411-434`), `POST /orders` online branch (`:324-335`), `app/api/webhooks/razorpay/route.ts`, `lib/razorpay-client.ts`, `lib/payments.ts` (keep only `confirmationPath`), `lib/backend/integrations.ts:243-267`, `lib/product-payload.ts` `online_payment_enabled`, admin products payment toggles, `tests/unit/payments.test.ts`, `tests/unit/product-policies-payments.test.ts` (payment parts), env `RAZORPAY_*`, CSP Razorpay branches, `docs` Razorpay sections. Keep the `payments` table (COD writes it) and `settle_payment`. | Merchant KYC + recurring reconciliation work; an unused payment webhook is a live, signature-verified, money-moving endpoint; `orders.payment_status` gains states nobody exercises. |
| 2 | **MSG91 residue** | `lib/msg91-widget.ts`, `tests/unit/msg91-widget.test.ts`, `tests/unit/otp-resend.test.ts`, `.env.example:41-46`, `Dockerfile:20,29`, `docker-compose.prod.yml:7`, MSG91 paragraphs in 5 docs + `README.md:41`. | Dead 128-line client SDK wrapper, two failing/stale tests, and documentation that sends the next engineer down a dead path. |
| 3 | **Banner-video pipeline + FFmpeg** | `lib/backend/video-{uploads,jobs,transcode}.ts`, `lib/backend/banner-storage.ts`, `lib/video-plan.ts`, `lib/hero-media.ts` video branches, `app/api/v1/admin/uploads/banner-video/**` (3 route files), video routes in `routes/hero-banners.ts:148-261`, `components/admin/hero-video-uploader.tsx`, `migrations/0010` video columns + `banner-media` bucket + `0013`, 6 video tests (`video-*.test.ts`), `HERO_VIDEO_*` + `FFMPEG_PATH`/`FFPROBE_PATH`, `Dockerfile:39-41`. Keep image banners. | FFmpeg cannot run on Vercel at all; on a 1-vCPU VPS it is a CPU/disk DoS surface (`/tmp` writes, 8 MB chunks) guarded only by small queues; it adds ~1,200 lines and 6 tests to maintain for one homepage element. |
| 4 | **Luxe collection + "THE PRIVATE EDIT" band** | `COLLECTIONS` entry + filter branch (`routes/storefront.ts:24,77`), `srm-luxe` in `RESERVED_CATEGORY_SLUGS`, `lib/luxe-feature.ts`, `GET/PUT /admin/content/luxe-feature`, `components/storefront/{luxe-rail,luxe-feature-band}.tsx`, `components/admin/luxe-feature.tsx`, `migration 0011`, luxe CSS block, seed banner #3, `store_settings.luxe_feature` and `products.luxe` references, `tests/unit/{luxe-feature,luxe-feature-api}.test.ts`, `tests/unit/helpers/fake-luxe-db.ts`. | It is the strongest brand-specific styling in the repo, forces the `srm-luxe` slug into reserved lists, and every image-cleanup path has to special-case `storedLuxeImage()` (`core.ts:211`) — a real source of "cannot delete image" bugs. |
| 5 | **B2B leads** (if Lite is D2C) | `POST /leads` (`routes/storefront.ts:543-566`), `GET/PATCH /admin/leads`, `GET /admin/leads/export.csv`, `components/admin/leads.tsx`, `leads` + `lead_activity` tables, `0002` dedupe index, lead email templates (`integrations.ts:221-232`), `pdf`-era nav entry, `tests/unit/contact-settings.test.ts` lead parts. | A second inbox product, CSV/PII export, dedupe logic and admin UI for a feature a Lite store will not run. |
| 6 | **Email retry cron endpoint** (Vercel-only deployment) | `app/api/internal/email-retry/route.ts`, `lib/backend/email/retry-supabase.ts` + `retry.ts` runner, `EMAIL_RETRY_SECRET`, `0009` claim functions, `supabase/tests/db-email-retry.sh`, cron section of `docs/EMAIL_SETUP.md`. Replace with a Vercel Cron hitting an idempotent internal function if retries are wanted. | Requires a VPS cron + secret distribution + `flock` discipline; on serverless it is dead weight and a second secret to rotate. **Do not remove on the Docker/Hostinger target** — there it is the only recovery mechanism for a failed confirmation. |
| 7 | **Multi-role admin** | `AdminRole` union + `AREAS` map (`auth.ts:6,28-36`), `role` in `admin_users` check constraint, role picker in `components/admin/{admin-shell,admin-login}.tsx`, `scripts/create-admin.mjs` role argument. Collapse to a single `owner`. | Four roles × seven areas is an authorisation matrix nobody tests end-to-end (only `admin.ts` guards are unit-covered indirectly); a Lite store has one operator. Keep the column for future use, enforce `owner` only. |
| 8 | **Single-request 95 MB video upload** | `POST /admin/uploads/banner-video` (`routes/hero-banners.ts:166-187`), `SINGLE_REQUEST_MAX`, its test branch in `video-upload-api.test.ts`. | Two upload paths with different limits and failure modes for the same feature; the admin UI already uses the chunked one. (Moot if item 3 is done.) |
| 9 | **Swagger UI in production** | Keep `ENABLE_API_DOCS` off and exclude `public/swagger/**` + `scripts/copy-swagger.mjs` postinstall from the production image; keep the route for local/staging. | Publishing 72 endpoints and their schemas to the internet for no user benefit; `docs/SETUP.md:46` already concedes it must be off or protected. |
| 10 | **`API_MODE=live` external-backend mode** | `lib/api/server-transport.ts:69-84`, `env.ts:20-22,121-123`, `API_BASE_URL`, `API_TIMEOUT_MS`, live-mode branches in `docs/DEPLOYMENT.md`/`ARCHITECTURE.md`, `tests/unit/env.test.ts` live cases, `openapi/openapi.yaml` `servers` note. | A second, unused integration path that must be kept type-correct and documented, and it is what makes the deployment docs contradict the runtime. |

---

## 7. Security concerns

Severity is my assessment of impact × likelihood **for this codebase as read**; no exploitation was attempted.

| # | Severity | Finding | Evidence | Remediation |
| --- | --- | --- | --- | --- |
| S1 | **High** | **E-mailed sign-in cannot complete for new customers** (correctness/availability, security-adjacent because it forces operators to disable the guard). | `0017_email_otp.sql` creates customers without a phone; `routes/storefront.ts:489` returns `phone: null`; `lib/api/schemas.ts:283` requires `phone` matching `/^[6-9]\d{9}$/`; client parses `sessionSchema`. | Make `phone` `.nullish()` in `customerSchema`, return a consistent DTO, add a route test for first-time verify, then re-check `requireCustomer` consumers. |
| S2 | **High** | **Admin auth is password-only, 8 h, no MFA, no revocation.** | `routes/admin.ts:52-68` (`mfa_not_enabled`), `auth.ts:10` (`ADMIN_SESSION_SECONDS`), only expired rows deleted on login (`admin.ts:64`). | Enable Supabase Auth TOTP for `owner`; shorten to 4 h; add a "sign out all sessions" action; rate-limit already exists (`admin-login` 5/900 per e-mail, 30/900 per IP). |
| S3 | **High** | **IP rate limits collapse to one shared bucket by default.** `TRUSTED_PROXY` defaults to `none`; then every request is `UNVERIFIED_IP`, so all visitors share `otp-ip`, `order:<ip>`, `newsletter:<ip>`, `lead:<ip>`, `track:<ip>`. An attacker can exhaust the global bucket (denial of checkout/OTP) while the limits "stay enforced". | `lib/env.ts:51` default `none`; `lib/backend/client-ip.ts:63-71`; `.env.example:78`; preview guidance recommends `none` (`docs/VERCEL_PREVIEW.md:20`). | Production already refuses `none` (`env.ts:130`) — keep that. For staging/preview set `TRUSTED_PROXY=vercel` (Vercel) or `cloudflare` + secret, and add per-account buckets for order/OTP that do not depend on IP. |
| S4 | **Medium** | **CSRF is a stateless double-submit, unbound to the session, with an 8 h fixed token.** It stops classic cross-site writes but not an attacker who can run script in the origin (any XSS), and the cookie is `HttpOnly` so the token is only obtainable from `GET /csrf-token`. `isSameOriginWrite` returns `true` when `Origin` is absent (deliberate, for non-browser clients). | `core.ts:53-57,169-172,157`; `proxy.ts:23-27`; `browser-transport.ts:16-52`. | Bind the token to the session id (HMAC with the session token), rotate on login, use `SameSite=Strict` for `srm_csrf` (no cross-site GET needs it), and keep the origin check as defence in depth. |
| S5 | **Medium** | **Order-tracking links never expire and cannot be revoked.** `trackingToken = HMAC(serviceRoleKey, "track:<orderId>")` — deterministic for the life of the key, embedded in every e-mail, and grants full order read (contact, address, items) with no expiry. Rotating the key invalidates every link *and* is the DB credential. | `core.ts:51-56`, `routes/storefront.ts:343-352` (`orderAccess`). | Use a dedicated `TRACKING_SECRET`, add an expiry (e.g. 90 days) and a `revoked_at`, and rate-limit already exists (`track:<ip>` 60/600). |
| S6 | **Medium** | **PII retained indefinitely, including inside idempotency records.** `idempotency_keys.response` stores the entire order JSON (name, phone, e-mail, address); `orders.contact`/`shipping_address` are jsonb; `email_log` keeps recipient + subject; `otp_requests`, `customer_sessions`, `rate_events`, `admin_sessions` and `idempotency_keys` are never pruned (only `admin_sessions` expired rows, on login). There is no customer-deletion or export endpoint, and the terms checkbox is not persisted beyond validation. | `0001_init.sql:236-241`, `routes/storefront.ts:265-270,338`, `core.ts:125-135`, `app/(storefront)/checkout/page.tsx` (`acceptedTerms`). | Add a retention job (pg_cron) deleting `rate_events`/expired sessions/`otp_requests` > 24 h and `idempotency_keys` > 30 days; store a minimal idempotency response (order id + number) instead of the full DTO; add `DELETE /me` + data export; persist consent (`orders.accepted_terms_at`) and reflect it in the privacy policy (§4.12). |
| S7 | **Medium** | **PostgREST filter strings are built from user input.** `products?q=` and admin order/lead search interpolate into `.or('name.ilike.%q%,…')`. Sanitisation currently strips `,()"'` (`[^\p{L}\p{N} -]`), so injection is blocked — but the safety depends on a regex, not on the query builder. | `routes/storefront.ts:81-86`; `routes/admin.ts:360-361,458-459`. | Escape/whitelist at one helper (e.g. `ilikeTerm()`), add tests that feed `,`, `)`, `\`, `%`, and prefer `.textSearch` or separate `.ilike()` chains. |
| S8 | **Medium** | **Trusted-proxy secret is the only proof of origin; if it leaks, per-IP limits are forgeable.** With `TRUSTED_PROXY=cloudflare`, `CF-Connecting-IP` is trusted whenever `x-srm-origin-secret` matches. A direct-to-origin request that knows the secret can claim any IP (bypassing OTP/order limits). The secret is compared with `timingSafeEqual` (good), and `null` secret is allowed only in development. | `client-ip.ts:63-71`, `env.ts:129`, `docs/DEPLOYMENT.md:58-59`. | Keep the Cloudflare Tunnel/firewall (docs already say so), rotate both sides together, and never log request headers; consider mTLS instead of a shared header for a resale build. |
| S9 | **Medium** | **Upload capabilities are broader than image needs.** Any `catalog`-role admin can write 10 MB files into a **public** bucket; validation is magic-byte only (JPEG/PNG/WebP/AVIF), no re-encode, no AV, no dimension limits; `POST /admin/uploads/cleanup` walks the bucket tree. | `routes/admin.ts:541-574`, `0012_storage_image_upload_limit.sql`, `lib/upload-limits.ts`, `next.config.ts` (`media-src https:`). | Re-encode server-side (already exists client-side in `lib/image-optimizer.ts`), cap dimensions, and consider a private bucket + signed URLs if product art should not be enumerable. |
| S10 | **Low** | **`/docs` and `/api/v1/openapi.json` expose the whole API surface** whenever `ENABLE_API_DOCS` is unset outside production — which includes staging and every Vercel preview. | `env.ts:151`, `app/docs/route.ts:8`, `app/api/v1/openapi.json/route.ts:11`. | Explicitly `ENABLE_API_DOCS=false` in staging/preview env; better, gate behind admin session or basic auth. |
| S11 | **Low** | **CSP cannot mitigate XSS.** `script-src` includes `'unsafe-inline'` (Next.js bootstrap) and `'unsafe-eval'` in dev; `img-src`/`media-src` allow all `https:`. | `security-headers.ts:17-27`. | Documented trade-off (nonces force dynamic rendering). If Lite pages are static, move to nonce/hash-based CSP; otherwise accept and rely on React escaping (which is used consistently: `linkifyText`, `esc()`). |
| S12 | **Low** | **Secrets handling is otherwise sound but has two gaps.** `REVALIDATE_SECRET` and `EMAIL_RETRY_SECRET` enforce `min(24)` and are compared via sha256+`timingSafeEqual` (good); however `/api/revalidate` accepts arbitrary tag strings matching a loose regex and purges cache, and the secret has no rotation story. No committed credentials were found (`.env*` ignored; CI uses `ci-placeholder`). | `env.ts:27,42`; `app/api/revalidate/route.ts:19-36`; `.gitignore:14-15`; `ci.yml:19-21`. | Restrict tags to a known set (`products`, `content`, `page:*`, `product:*`) and log invalid attempts; rotate secrets on a schedule. |
| S13 | **Low** | **Infrastructure disclosure in the deploy workflow.** `deploy.yml:2` still says "One2Oneight", and lines 77/85 hardcode the VPS IP `187.127.179.43`, its SSH host key and `/var/www/srm`. It deploys from `feature/supabase-api` on every push. | `.github/workflows/deploy.yml`. | Move IP/host key into repo variables/secrets, deploy from a protected branch, rename the workflow. |
| S14 | **Info** | **No open CORS.** Zero `Access-Control-*` headers exist; the browser only talks same-origin through the proxy. Health (`/api/health?deep=1`) is unauthenticated and reports DB reachability + `ffmpeg_missing` (minor fingerprinting). | grep for `Access-Control` → none; `app/api/health/route.ts:19-39`. | Keep it that way; if a mobile app is ever added, add an explicit allow-list rather than `*`. |

**Upload-route note:** the three dedicated upload handlers call `handleBackendRequest(request)` without `clientIp`, so `ctx.ip` is `unverified` inside them. They apply admin auth + CSRF but no rate limit; if a future change adds one, it will silently share a single bucket.

---

## 8. Proposed implementation plan

Order matters: **P0 → P1 → P2** are hard prerequisites for a deployable Lite build; **P3/P4** can overlap with **P5**; **P6** is only after one client has run on the result.

### P0 — Brand and configuration extraction
**Goal:** one place defines brand, domain and namespace; no literal `'SRM'`/`'srm.store'` outside it.

Files: new `lib/brand.ts` (name, tagline, domain fallback, cookie prefix, order prefix, luxe slug) + `lib/env.ts` (optional `BRAND_NAME`, `COOKIE_PREFIX`, `PUBLIC_SITE_URL_ALIAS`), then replace literals in `components/ui/{brand-mark,moving-loader,smart-image}.tsx`, `components/admin/{admin-shell,sidebar,admin-login}.tsx`, `components/storefront/{header,footer,side-menu,hero-carousel,hero-media}.tsx` and `pages/*`, `lib/format.ts:43`, `lib/backend/integrations.ts`, `lib/product-share.ts:11-12`, `lib/luxe-feature.ts:10`, `app/docs/route.ts:10`, `supabase/seed.sql:7,11`, `docs/privacy-policy.txt`; rename `.github/workflows/deploy.yml`'s `name:`; move `NEXT_PUBLIC_SITE_URL` out of `docker-compose.prod.yml`/`deploy.yml` into env.

**Acceptance:** `rg "ONE 2 1 EIGHT|one21eight|o218"` returns only `scripts/brand-scan.mjs` and historical docs; `rg "'SRM'"` returns only `lib/brand.ts`, tests driven by the module, and SQL defaults documented in a migration comment. Sessions are expected to be invalidated by the cookie-prefix change (acceptable pre-launch).

### P1 — Finish e-mailed OTP (Resend) and delete MSG91
**Goal:** sign-in works end-to-end with no SMS provider.

Files: `lib/api/schemas.ts:283` (nullable phone) and any consumer that assumes it; `lib/backend/routes/storefront.ts:444-496` (already email-based — verify `/auth/otp/config` removal and error codes); `lib/backend/otp.ts`; `lib/backend/integrations.ts:269-303`; delete `lib/msg91-widget.ts`, `tests/unit/msg91-widget.test.ts`, `tests/unit/otp-resend.test.ts`; update `tests/unit/{env,backend,security}.test.ts` (they still assert MSG91 trio rules that `env.ts` no longer has); `.env.example` (remove `MSG91_*`, add `OTP_CODE_LENGTH`, `OTP_TTL_SECONDS`); `Dockerfile`, `docker-compose.prod.yml`, `deploy.yml` (drop `MSG91_WIDGET_ENABLED`); add `0017_email_otp.sql` to `supabase/apply_all.sql`; rewrite the MSG91 paragraphs in `README.md`, `docs/{ARCHITECTURE,SETUP,EMAIL_SETUP,ORDER_FLOW_MANUAL_QA,VERCEL_PREVIEW}.md`.

**Acceptance:** request → code in Mailpit/Resend → verify → `/me` returns a customer whose `phone` may be `null`; expired code, 6th wrong attempt, 4th send in 10 min and a second verification of the same request all fail with `422`/`429`; checkout reachable after sign-in.

### P2 — Database provisioning and migration discipline
**Goal:** a fresh Supabase project reproduces the app exactly.

Steps: create project (Mumbai), apply `0001`…`0017` in order, then `seed.sql`; run `supabase/tests/db-stock-conflict.sh`, `db-email-retry.sh`, `db-hero-banners.sh` against a disposable Postgres 17 (they already create roles + a fake `storage.buckets`); `ADMIN_PASSWORD=… npm run admin:create -- … owner`; verify `service_role` grants (`0003`) and that anon is denied.
**Acceptance:** `select count(*)` matches 36 tables; `dashboard_stats(5)` returns JSON; `place_order` refuses a stale `expected_subtotal`; admin login works; `GET /api/health?deep=1` → `{"status":"ok"}`.

### P3 — GitHub + deployment with an explicit env matrix
**Goal:** a preview URL that a non-engineer can click.

| Variable | Preview | Production |
| --- | --- | --- |
| `APP_ENV` | `staging` | `production` |
| `API_MODE` | `supabase` | `supabase` |
| `NEXT_PUBLIC_SITE_URL` | preview https URL | final domain |
| `SUPABASE_*` | staging project | production project |
| `TRUSTED_PROXY` | `vercel` | `vercel` (or `cloudflare` + secret) |
| `ENABLE_API_DOCS` | `false` | unset |
| `RESEND_*`, `EMAIL_FROM` | optional (Mailpit locally) | **required** (sign-in depends on it) |
| `RAZORPAY_*` | unset | only if P5 keeps online payments |
| `REVALIDATE_SECRET`, `EMAIL_RETRY_SECRET` | ≥24 random chars | different values |

Files: `vercel.json` (already `bom1`, 30 s proxy), `docs/DEPLOYMENT.md` (fix `API_MODE=live`), `docs/VERCEL_PREVIEW.md` (fix MSG91 line). Note the Hobby limits: ~4.5 MB bodies and no FFmpeg — image uploads above 4 MB and all banner video are Vercel-incompatible (`docs/VERCEL_PREVIEW.md:33`).
**Acceptance:** preview builds with no secrets; after setting them, `/api/health?deep=1` is 200, `/` renders live data, `/admin/login` works, `/robots.txt` disallows everything outside production.

### P4 — CI and smoke
Files: reuse `.github/workflows/ci.yml`; add a `smoke` job that runs after a preview deploy and calls `BASE_URL=… npm run smoke`, then the admin flow with `SMOKE_ADMIN_EMAIL`/`SMOKE_ADMIN_PASSWORD` if a dedicated QA project exists; rename `deploy.yml`.
**Acceptance:** `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` all exit 0; `npm run smoke` prints 14 PASS for the public/security set; full run creates and deletes only `QA SMOKE` rows.

### P5 — Lite trim (drop dependencies, not features people use)
Execute §6 in this order: (1) delete MSG91 residue if P1 left any, (2) remove Razorpay and collapse checkout to COD (also delete `online_payment_enabled` UI + CSP branches), (3) remove the video pipeline + FFmpeg (keep image banners), (4) remove the Luxe band + `srm-luxe`, (5) remove leads if D2C-only, (6) collapse admin roles to `owner`, (7) drop `API_MODE=live`.
Then regenerate `openapi/openapi.yaml` and run `tests/unit/openapi-contract.test.ts`; delete the tests listed in §6.
**Acceptance:** `npm test` passes with the trimmed surface; `rg "razorpay|ffmpeg|msg91|luxe|lead"` returns only migrations/columns kept for data compatibility; `package.json` dependencies no longer include `nodemailer` (only needed by Mailpit) if Mailpit is dropped too.

### P6 — White-label theming for resale
**Goal:** a new client = new env + new images + optional CSS token override, no code edits.
Files: `lib/brand.ts` already central (P0); add `store_settings` overrides for typography/colour or a `THEME_*` env block consumed by `app/globals.css` (move `--ink/--accent/--paper` into a generated `:root`); make `app/layout.tsx` font choice configurable; document a `docs/WHITE_LABEL.md` with the checklist (domain, DNS, Resend domain, Supabase project, cookie prefix, order prefix, legal pages).
**Acceptance:** a second deployment of the same commit with different `BRAND_*`/`THEME_*` env renders a different name, colours and shared-link domain, with `npm test` still green because expectations come from the brand module.

**Dependency graph:** P0 blocks P1/P6 → P1 blocks “checkout works” and therefore P4’s smoke flow → P2 blocks P3/P4 → P5 depends on P1 (so the SMS tests are already gone) and should land before P6 (theming a feature set you are about to delete wastes work).

---

## 9. Open questions / blockers

1. **No Supabase credentials exist in the tree** (`.env.local` absent; only `.env.example` placeholders). The app cannot start locally, and `docs/SETUP.md:3` references a staging project ref `ouvkqdubunymmzwzkkip` that I cannot verify is still live. *Blocking for P2/P3.*
2. **Is a Supabase project (and plan) being provisioned for SRM, or is the old one being reused?** Reuse means migrations `0001`–`0016` are already applied and `0017` is pending; a fresh project means all 17 plus `seed.sql`. *Determines the P2 checklist.*
3. **Resend is now mandatory, not optional.** E-mailed sign-in calls Resend directly and throws `503 email_not_configured` when unset, so without `RESEND_API_KEY` + a verified sending domain nobody can sign in and therefore nobody can check out. Which domain will be verified (`send.srm.store`?), and does `srm.store` DNS actually belong to this project? *Blocking for launch.*
4. **MSG91 → e-mail is mid-flight.** The code and `0017` are consistent, but `customerSchema.phone` still requires a phone (S1), `.env.example` and five docs still describe SMS, and three test files still assert the MSG91 config. Confirm the intent (delete SMS entirely) before P1 finishes it. *Decision needed.*
5. **OTP length is now configurable (4–8, default 6)** — `OTP_CODE_LENGTH` in `lib/env.ts:47`. The "4 vs 6" question is therefore answered in code (6) but the old docs/tests still say 4; confirm 6 digits and a 10-minute `OTP_TTL_SECONDS` are acceptable to the client (SMS-era copy said 5 minutes).
6. **Razorpay: keep or drop?** §6 recommends dropping for Lite. If online payment is required, a merchant account + KYC + webhook endpoint must exist before P3, and the `payments`/`settle_payment`/refund flow must be tested in sandbox. *Blocking only for the online-payment variant.*
7. **Where will this run?** Vercel cannot host the current FFmpeg banner-video pipeline and caps bodies at ~4.5 MB; the Hostinger VPS path (`docker-compose.prod.yml`, `deploy.yml`) can. Choose one before P5 decides the video question, otherwise the feature will be removed for the wrong reason.
8. **Legal/identity data is stale.** `docs/privacy-policy.txt` still names ONE 2 1 EIGHT / `one21eight.com` / `one21eight@gmail.com`, and does not describe e-mail sign-in, `email_log`, or idempotency records. Seller name, GSTIN, address, grievance officer and retention periods are unknown. *Blocking for a public launch, not for a technical build.*
9. **What happens to existing sessions/carts on cutover?** Renaming `srm_*` → a new prefix (P0) logs every customer and admin out and orphans guest carts (`srm_cart` ids are DB rows, so they survive but are unreachable). Confirm this is acceptable (pre-launch it is).
10. **Unverified in this audit:** `npm run lint/typecheck/test/build` results, the real row counts in any live database, current provider plans/quotas and prices, whether `0009`/`0011`/`0013`/`0014`/`0015`/`0016`/`0017` have actually been applied to the staging project, and whether the two `scripts/fix-*.mjs` helpers left the tree type-correct. The in-flight `MSG91` test files are the most likely first failure; treat `npm test` as the first action of P1, not as a formality.
