-- ─────────────────────────────────────────────────────────────────────────────
-- 0020 — the catalogue, carried over from the previous store build
--
-- The product photography in `public/images/products/` is the original catalogue: eleven pieces, four views each. This inserts them as live
-- products with per-size stock so the storefront, the bag, checkout and the admin all have real data to work with. It never overwrites a
-- product the owner has edited: everything is ON CONFLICT DO NOTHING on the slug (and the SKU for sizes). Idempotent: safe to re-run.
-- ─────────────────────────────────────────────────────────────────────────────

insert into public.products (slug, name, category_id, price, compare_at, color, color_hex, images, fit, material, description, best_seller, new_arrival, luxe, status)
select
  v.slug, v.name, c.id, v.price, v.compare_at, v.color, v.color_hex, v.images, v.fit, v.material, v.description,
  v.best_seller, v.new_arrival, v.luxe, 'active'
from (values
  ('essential-black-tee', 'Essential Black Tee', 't-shirt', 899, 1299, 'Black', '#1b1b1b',
   array['/images/products/black-tee-front.webp', '/images/products/black-tee-angle.webp', '/images/products/black-tee-back.webp', '/images/products/black-tee-detail.webp'],
   'Regular fit', '240 GSM combed cotton',
   'The tee that earns its place: a heavier combed cotton that holds its shape, a clean crew neck and a hem that stays put through the day.',
   true, false, false),
  ('ivory-crew-tee', 'Ivory Crew Tee', 't-shirt', 899, 0, 'Ivory', '#efe9df',
   array['/images/products/ivory-tee-front.webp', '/images/products/ivory-tee-angle.webp', '/images/products/ivory-tee-back.webp', '/images/products/ivory-tee-detail.webp'],
   'Regular fit', '240 GSM combed cotton',
   'A warm off-white that reads softer than stark white. Same weight as the black tee, so it layers under a shirt without bulk.',
   false, false, false),
  ('sage-regular-tee', 'Sage Regular Tee', 'regular-fit', 899, 0, 'Sage', '#9aa88f',
   array['/images/products/sage-tee-front.webp', '/images/products/sage-tee-angle.webp', '/images/products/sage-tee-back.webp', '/images/products/sage-tee-detail.webp'],
   'Regular fit', '240 GSM combed cotton',
   'A muted green that works with denim, stone and black. Cut straight through the body with a slightly longer hem.',
   false, true, false),
  ('longline-white-tee', 'Longline White Tee', 'drop-shoulder', 1099, 1499, 'White', '#f6f4ef',
   array['/images/products/longline-white-front.webp', '/images/products/longline-white-angle.webp', '/images/products/longline-white-back.webp', '/images/products/longline-white-detail.webp'],
   'Oversized drop shoulder', '250 GSM heavyweight jersey',
   'Dropped shoulders and a longline body for an easy drape. Styled best with the hem out.',
   false, true, false),
  ('charcoal-crew-sweatshirt', 'Charcoal Crew Sweatshirt', 'sweatshirt', 1799, 2299, 'Charcoal', '#4a4b48',
   array['/images/products/charcoal-sweatshirt-front.webp', '/images/products/charcoal-sweatshirt-angle.webp', '/images/products/charcoal-sweatshirt-back.webp', '/images/products/charcoal-sweatshirt-detail.webp'],
   'Relaxed fit', '380 GSM brushed fleece',
   'Brushed on the inside, smooth on the outside, with ribbed cuffs that grip without pinching.', true, false, false),
  ('ecru-crew-sweatshirt', 'Ecru Crew Sweatshirt', 'sweatshirt', 1799, 0, 'Ecru', '#e9e2d4',
   array['/images/products/ecru-sweatshirt-front.webp', '/images/products/ecru-sweatshirt-angle.webp', '/images/products/ecru-sweatshirt-back.webp', '/images/products/ecru-sweatshirt-detail.webp'],
   'Relaxed fit', '380 GSM brushed fleece',
   'The warmer neutral of the two sweatshirts. Pairs with sand joggers and dark track pants alike.',
   false, false, false),
  ('stone-oversized-hoodie', 'Stone Oversized Hoodie', 'hoodie', 2199, 2799, 'Stone', '#8d8577',
   array['/images/products/stone-hoodie-front.webp', '/images/products/stone-hoodie-angle.webp', '/images/products/stone-hoodie-back.webp', '/images/products/stone-hoodie-detail.webp'],
   'Oversized fit', '420 GSM loopback cotton fleece',
   'A heavyweight hoodie with a double-layer hood, a deep kangaroo pocket and a fit that hangs off the shoulder.',
   true, false, true),
  ('navy-pique-polo', 'Navy Piqué Polo', 'polo', 1499, 0, 'Navy', '#2b3442',
   array['/images/products/navy-polo-front.webp', '/images/products/navy-polo-angle.webp', '/images/products/navy-polo-back.webp', '/images/products/navy-polo-detail.webp'],
   'Regular fit', 'Cotton piqué knit',
   'A polo that behaves: a soft collar that keeps its line and three buttons you will actually use.',
   false, false, false),
  ('olive-pique-polo', 'Olive Piqué Polo', 'polo', 1499, 1899, 'Olive', '#6b6f4c',
   array['/images/products/olive-polo-front.webp', '/images/products/olive-polo-angle.webp', '/images/products/olive-polo-back.webp', '/images/products/olive-polo-detail.webp'],
   'Regular fit', 'Cotton piqué knit',
   'The same piqué in a deep olive. Wear it with the sand jogger for a softer look.',
   false, true, false),
  ('black-track-pant', 'Black Track Pant', 'track-pant', 1699, 2199, 'Black', '#1e1e1e',
   array['/images/products/black-trackpant-front.webp', '/images/products/black-trackpant-angle.webp', '/images/products/black-trackpant-back.webp', '/images/products/black-trackpant-detail.webp'],
   'Straight leg', 'Poly-cotton twill with mesh lining',
   'An elastic waist with an internal drawcord, side pockets and a straight leg that falls clean over a shoe.',
   true, false, false),
  ('sand-fleece-jogger', 'Sand Fleece Jogger', 'joggers', 1599, 0, 'Sand', '#c9bda6',
   array['/images/products/sand-jogger-front.webp', '/images/products/sand-jogger-angle.webp', '/images/products/sand-jogger-back.webp', '/images/products/sand-jogger-detail.webp'],
   'Tapered fit', 'Brushed cotton fleece',
   'Tapered through the leg with a ribbed cuff, so it stays where you put it.',
   false, false, false),
  ('olive-cargo-pant', 'Olive Cargo Pant', 'joggers', 1899, 2399, 'Olive', '#5f6149',
   array['/images/products/olive-cargo-angle.webp', '/images/products/olive-cargo-front.webp', '/images/products/olive-cargo-back.webp', '/images/products/olive-cargo-detail.webp'],
   'Relaxed fit', 'Cotton ripstop',
   'Roomy through the leg with two bellow pockets. Built for a day that involves sitting on the floor.',
   false, true, false)
) as v(slug, name, category_slug, price, compare_at, color, color_hex, images, fit, material, description, best_seller, new_arrival, luxe)
join public.categories c on c.slug = v.category_slug
on conflict (slug) do nothing;

-- Five sizes for every piece. Stock per size is deterministic from the slug, so a re-run is a no-op and the numbers look hand-counted rather
-- than uniform.
insert into public.product_variants (product_id, sku, size, stock, sort_order)
select
  p.id,
  'SRM-' || upper(replace(p.slug, '-', '')) || '-' || s.size,
  s.size,
  6 + ((length(p.slug) * 3 + s.sort_order * 5) % 22),
  s.sort_order
from public.products p
cross join (values ('S', 1), ('M', 2), ('L', 3), ('XL', 4), ('XXL', 5)) as s(size, sort_order)
where p.slug in (
  'essential-black-tee', 'ivory-crew-tee', 'sage-regular-tee', 'longline-white-tee', 'charcoal-crew-sweatshirt',
  'ecru-crew-sweatshirt', 'stone-oversized-hoodie', 'navy-pique-polo', 'olive-pique-polo', 'black-track-pant',
  'sand-fleece-jogger', 'olive-cargo-pant'
)
on conflict (sku) do nothing;
