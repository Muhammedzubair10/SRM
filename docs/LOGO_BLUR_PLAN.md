# Hiding supplier brand marks on product photos — plan

**Question:** when an admin uploads a t-shirt photo, the logo of the brand that made or supplied it is visible. It must not reach the
storefront. How do we guarantee that without breaking the upload flow?

**Status:** proposal only. Nothing below is implemented.

---

## 1. What "hidden" has to mean

| Requirement | Why |
| --- | --- |
| The **served** image never contains the mark | A blur applied in the browser and uploaded as a "processed" file can be skipped; the guarantee has to live on the server. |
| The **original** is not publicly reachable | Otherwise the mark is one URL away. Keep it in a private bucket. |
| An image cannot be **published** until it is cleared | "Blurred later" never happens. The product save must refuse an uncleared image. |
| The result is **auditable** | White-label resale: showing a supplier's trademark can be a real problem. Store who cleared it and when. |
| It works for **any** supplier, logo shape and colour | A hard-coded list of brands will always be one supplier behind. |

## 2. Options considered

| # | Approach | Catches | Fails | Cost / effort |
| --- | --- | --- | --- | --- |
| A | **Manual mask editor** — admin drags boxes over the mark, server renders the blur | Anything the admin sees | Admin must notice it (they usually do — it is their product) | No running cost. ~2–3 days. |
| B | **OCR text detection** (tesseract) → blur wordmarks | "NIKE", "ADIDAS" printed flat | Graphic-only marks, stylised type, curved/rotated text; false positives on care labels and printed garment text | ~4–5 days + a worker (tesseract is not on Vercel) |
| C | **Vision model** (Gemini / GPT-4o) → bounding boxes | Graphic marks, odd angles | ~85–95% recall; per-image cost; images leave your infrastructure; non-deterministic | ~2 days. ~₹0.2–0.8 per image. |
| D | **Template matching** (ORB/SIFT against a library of known marks) | The exact marks you enrolled | Perspective, scale, colourways, new suppliers | ~3 days + maintaining a template library |
| E | **A + C** — model pre-fills boxes, admin confirms, server blurs | Everything A catches, with far less clicking | Same as A (a human still confirms) | ~3–4 days. Optional per-image cost. |

**Recommendation: ship A first, then add C as a "find logo" button inside A.** A is exact and free; C turns 20 seconds of dragging into
one click for the 90% case, while the human confirmation keeps the guarantee. B and D are not worth it here — they solve a harder problem
(general detection) with worse reliability than a person looking at their own product photo.

## 3. How it would work (design for A)

1. **Upload** (`POST /api/v1/admin/uploads`) validates and stores the original in a **private** bucket `media-originals`, and creates a row in
   `image_assets` with `logo_cleared_at = null`.
2. The admin editor shows the image with a canvas overlay: drag rectangles, resize, delete. Masks are stored as **normalised coordinates**
   (0–1) so the image can be re-rendered at any size later.
3. **Apply** (`POST /api/v1/admin/uploads/:id/masks`) renders the derivative server-side with `sharp`:
   - mode `blur` — Gaussian, σ ≈ 6% of the shorter side of the box;
   - mode `pixelate` — 14 px blocks (reads as deliberate redaction, survives JPEG);
   - mode `fill` — sampled background colour, for small marks on plain fabric.
   Then it strips EXIF, re-encodes to WebP (quality 82), uploads to the public `media` bucket, and sets `logo_cleared_at = now()` plus
   `cleared_by = admin id`.
4. **Publish gate:** product create/update refuses an image whose asset is not cleared (422 with "clear the logo first"). The storefront only
   ever receives the derivative URL.
5. **Same gate for** category tiles, hero banners and the Luxe band — any upload path, not just products.
6. **Re-processing:** because masks are normalised, changing the blur strength later re-renders every asset without redoing the work.

### Why `sharp` and not the browser

`sharp` ships prebuilt libvips binaries and runs on Vercel's Node runtime (it is the standard Next.js image library). Rendering server-side
means a crafted request cannot publish an untouched file. It also gives EXIF stripping and WebP encoding for free. Fallback if the bundle
size ever matters: a small `@napi-rs/canvas`-free pipeline, or moving the render to the existing VPS worker (the one that runs ffmpeg).

## 4. Data model (migration sketch)

```sql
create table public.image_assets (
  id            uuid primary key default gen_random_uuid(),
  original_path text not null,          -- private bucket
  public_path   text,                   -- derivative actually served
  masks         jsonb not null default '[]',   -- [{x,y,w,h,mode}] normalised
  logo_cleared_at timestamptz,
  cleared_by    uuid references public.admin_users(id) on delete set null,
  created_at    timestamptz not null default now()
);
```

## 5. Effort and sequencing

| Phase | Work | Days |
| --- | --- | --- |
| P1 | Private originals bucket, `image_assets`, upload returns an asset id, publish gate | 1 |
| P2 | Server render endpoint + `sharp` + WebP/EXIF, masks persisted | 1 |
| P3 | Editor UI in the admin (canvas overlay, add/resize/delete, preview) | 1–2 |
| P4 | Wire the gate into products, categories, banners, Luxe band | 0.5 |
| P5 *(optional)* | "Find logo" button calling a vision model to pre-fill masks | 1–2 |

**Acceptance criteria**

- A product cannot be published while any of its images has `logo_cleared_at` null → verified by an API test.
- The original object is not reachable without a signed URL → verified by fetching its public URL and expecting 403/404.
- A blurred derivative of a test image no longer OCRs the brand name → verified with a throwaway OCR check.
- Re-rendering with a different intensity produces a new file and updates the reference.

## 6. What I need from you

1. **Go / no-go** on A-first, with C as the optional "find logo" button.
2. **Sample images** — 2–3 real t-shirt photos with the logo visible, so I can tune blur strength to something that looks intentional
   rather than smudged.
3. **Brands involved** (if it is always the same supplier, D becomes viable as a cheap add-on later).
4. Whether a **watermark/overlay** is acceptable instead of blurring when a logo is large and central — sometimes the photo is unusable
   after redaction and the honest answer is "reshoot with a clean sample".
