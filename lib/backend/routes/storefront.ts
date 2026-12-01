/* eslint-disable @typescript-eslint/no-explicit-any -- database rows are validated by the API schemas at the HTTP boundary */
import 'server-only';
import {
  addCartItemSchema, applyCouponSchema, createOrderRequestSchema, createReviewRequestSchema, leadRequestSchema, newsletterRequestSchema, otpRequestSchema,
  cancelOrderRequestSchema, createReturnRequestSchema, googleSignInSchema, loginSchema, signupSchema, otpVerifySchema, pincodeSchema, savedAddressInputSchema, updateCartItemSchema, upiProofSubmissionSchema, verifyPaymentRequestSchema,
} from '@/lib/api/schemas';
import { CUSTOMER_SESSION_SECONDS, currentCustomer, requireCustomer } from '@/lib/backend/auth';
import {
  COOKIES, HttpError, bannerVideoUrl, db, imageUrl, isUnique, isUuid, json, must, newToken, pageParams, rateLimit, route, safeEqual, sha256, trackingToken, type Ctx,
} from '@/lib/backend/core';
import {
  MAX_LINE_QUANTITY, ORDER_SELECT, PRODUCT_SELECT, applyCoupon, sizeGuidesFor, availability, getSettingsRow, loadOrder, orderMailData, paymentMethods, priceCart, reviewStats, selectRelated,
  toLuxeFeature, toOrder, toProducts, toSettings, limitedAvailabilityMessage, rowStockMode, type Row,
} from '@/lib/backend/data';
import { isCancellable, presentOrders, trackingUrl } from '@/lib/backend/returns';
import { checkOtpRequest, generateOtpCode, hashOtpCode, logOtp, noteRateLimit, noteValidationFailure, otpCodeMatches, type OtpRequestRow } from '@/lib/backend/otp';
import { verifyGoogleIdToken } from '@/lib/backend/google';
import { burnPasswordCheck, hashPassword, verifyPassword } from '@/lib/backend/passwords';
import { uploadPaymentProof } from '@/lib/backend/payment-proof';
import { buildUpiIntent, isValidUtr, normaliseUtr } from '@/lib/upi';
import { shouldSendConfirmation } from '@/lib/backend/email/policy';
import { createRazorpayOrder, sendLeadEmails, sendOtpEmail, sendOrderEmail, sendReturnEmail, verifyRazorpayPayment } from '@/lib/backend/integrations';
import { getServerEnv } from '@/lib/env';

const COLLECTIONS = [
  { slug: 'best-sellers', title: 'Best sellers', description: 'The pieces customers come back for.' },
  { slug: 'new-arrivals', title: 'New arrivals', description: 'The latest fits and fresh colour stories.' },
  { slug: 'srm-luxe', title: 'SRM LUXE', description: 'Elevated textures, refined details and quieter statements.' },
  { slug: 'layering-edit', title: 'The layering edit', description: 'Considered layers for every day.' },
];
const LAYERING_CATEGORIES = ['hoodie', 'sweatshirt', 'drop-shoulder'];
const DAY = 86_400;

const categoryDto = (r: Row) => ({ id: r.id, name: r.name, slug: r.slug, image: imageUrl(r.image), active: r.active });
/**
 * Rows written before migration 0010 have none of the media columns: every one defaults to the old behaviour (image slots, own mobile image).
 * An empty stored value stays empty (a video without a poster) instead of becoming the bucket's base URL.
 */
export const heroDto = (r: Row) => ({
  id: r.id, kicker: r.kicker, title: r.title, body: r.body,
  desktopImage: r.desktop_image ? imageUrl(r.desktop_image) : '', mobileImage: r.mobile_image ? imageUrl(r.mobile_image) : '',
  cta: r.cta, href: r.href, active: r.active,
  desktopMediaType: r.desktop_media_type === 'video' ? 'video' : 'image', desktopVideo: bannerVideoUrl(r.desktop_video ?? ''),
  mobileMediaType: r.mobile_media_type === 'video' ? 'video' : 'image', mobileVideo: bannerVideoUrl(r.mobile_video ?? ''),
  useDesktopOnMobile: r.use_desktop_on_mobile === true, altText: r.alt_text ?? '',
  sortOrder: Number(r.sort_order ?? 0), updatedAt: r.updated_at ?? '',
});

// ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ health ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬

route('GET', '/health', () => ({ status: 'ok' }));
route('GET', '/ready', async () => {
  const { error } = await db().from('store_settings').select('id').limit(1);
  if (error) return json({ status: 'unavailable', database: 'unreachable' }, 503);
  return { status: 'ok', database: 'ok' };
});
route('GET', '/csrf-token', ctx => {
  const token = ctx.cookies[COOKIES.csrf] || newToken(24);
  ctx.setCookie(COOKIES.csrf, token, 60 * 60 * 8);
  return { token };
});

// ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ catalogue ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬

route('GET', '/products', async ({ url }) => {
  const { page, pageSize } = pageParams(url);
  const sp = url.searchParams;
  const settings = await getSettingsRow();
  const categories = must(await db().from('categories').select('id, slug, name'), 'categories') as Row[];
  const sort = sp.get('sort') ?? 'featured';

  let query = db().from('products').select(PRODUCT_SELECT, { count: 'exact' }).eq('status', 'active');
  const ids = (sp.get('ids') ?? '').split(',').filter(isUuid).slice(0, 100);
  if (sp.get('ids')) query = query.in('id', ids.length ? ids : ['00000000-0000-0000-0000-000000000000']);
  const category = sp.get('category');
  if (category) query = query.eq('category_id', categories.find(c => c.slug === category)?.id ?? '00000000-0000-0000-0000-000000000000');
  const collection = sp.get('collection');
  if (collection) {
    if (collection === 'best-sellers') query = query.eq('best_seller', true);
    else if (collection === 'new-arrivals') query = query.eq('new_arrival', true);
    else if (collection === 'srm-luxe') query = query.eq('luxe', true);
    else if (collection === 'layering-edit') query = query.in('category_id', categories.filter(c => LAYERING_CATEGORIES.includes(c.slug)).map(c => c.id));
    else return { items: [], total: 0, page, pageSize };
  }
  const text = (sp.get('q') ?? '').slice(0, 100).toLowerCase().split(/\s+/).map(t => t.replace(/[^\p{L}\p{N}-]/gu, '')).filter(Boolean);
  for (const raw of text) {
    const token = raw.length > 3 ? raw.replace(/s$/, '') : raw;
    const matchingCategories = categories.filter(c => c.name.toLowerCase().includes(token)).map(c => c.id);
    query = query.or([`name.ilike.%${token}%`, `color.ilike.%${token}%`, `fit.ilike.%${token}%`, ...(matchingCategories.length ? [`category_id.in.(${matchingCategories.join(',')})`] : [])].join(','));
  }

  if (sort === 'rating') {
    const rows = must(await query.limit(500), 'products') as Row[];
    const products = await toProducts(rows, settings);
    products.sort((a, b) => b.rating - a.rating || b.reviewCount - a.reviewCount);
    return { items: products.slice((page - 1) * pageSize, page * pageSize), total: products.length, page, pageSize };
  }
  if (sort === 'price-low') query = query.order('price', { ascending: true });
  else if (sort === 'price-high') query = query.order('price', { ascending: false });
  else if (sort === 'new') query = query.order('new_arrival', { ascending: false }).order('created_at', { ascending: false });
  else query = query.order('best_seller', { ascending: false }).order('created_at', { ascending: false });
  const { data, error, count } = await query.order('id').range((page - 1) * pageSize, page * pageSize - 1);
  if (error) { console.error('[backend] products', error.message); throw new HttpError(500, 'server_error', 'Something went wrong.'); }
  return { items: await toProducts((data ?? []) as Row[], settings), total: count ?? 0, page, pageSize };
});

async function activeProduct(slug: string): Promise<Row> {
  const { data } = await db().from('products').select(PRODUCT_SELECT).eq('slug', slug).eq('status', 'active').maybeSingle();
  if (!data) throw new HttpError(404, 'not_found', 'Product not found.');
  return data;
}

route('GET', '/products/:slug', async ({ params }) => {
  const [row, settings] = await Promise.all([activeProduct(params.slug), getSettingsRow()]);
  const product = (await toProducts([row], settings))[0]!;
  // The product's own size guide, only when it is enabled (a disabled or missing guide means the storefront shows the generic one).
  const guide = (await sizeGuidesFor([row.id])).get(row.id);
  return guide?.enabled ? { ...product, sizeGuide: guide } : product;
});

route('GET', '/products/:slug/related', async ({ params, url }) => {
  const product = await activeProduct(params.slug);
  const limit = Math.min(12, Math.max(1, Math.floor(Number(url.searchParams.get('limit'))) || 4));
  const settings = await getSettingsRow();
  const base = () => db().from('products').select(PRODUCT_SELECT).eq('status', 'active').neq('id', product.id);
  const [same, others] = await Promise.all([base().eq('category_id', product.category_id).limit(48), base().order('best_seller', { ascending: false }).order('created_at', { ascending: false }).limit(48)]);
  const rows = selectRelated(product, [...(must(same, 'related') as Row[]), ...(must(others, 'related') as Row[])], limit);
  const items = await toProducts(rows, settings);
  return { items, total: items.length, page: 1, pageSize: limit };
});

route('GET', '/products/:slug/reviews', async ({ params }) => {
  const product = await activeProduct(params.slug);
  const rows = must(await db().from('reviews').select('id, author, rating, title, body, created_at, verified_purchase').eq('product_id', product.id).eq('status', 'published').order('created_at', { ascending: false }), 'reviews') as Row[];
  const stat = (await reviewStats([product.id])).get(product.id);
  return {
    summary: { average: stat ? Math.round((stat.sum / stat.count) * 10) / 10 : 0, count: stat?.count ?? 0, distribution: stat?.distribution ?? { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0 } },
    items: rows.map(r => ({ id: r.id, author: r.author, rating: r.rating, title: r.title, body: r.body, createdAt: r.created_at, verifiedPurchase: r.verified_purchase })),
  };
});

route('POST', '/products/:slug/reviews', async ctx => {
  const customer = await requireCustomer(ctx);
  const product = await activeProduct(ctx.params.slug);
  const input = await ctx.body(createReviewRequestSchema);
  await rateLimit(`review:${customer.id}`, 5, 3600);
  const { data: purchased } = await db().from('order_items').select('id, orders!inner(customer_id, status)').eq('product_id', product.id).eq('orders.customer_id', customer.id).in('orders.status', ['confirmed', 'processing', 'packed', 'shipped', 'delivered']).limit(1);
  const review = must(await db().from('reviews').insert({
    product_id: product.id, customer_id: customer.id, author: customer.name || input.authorName, rating: input.rating, title: input.title, body: input.body, status: 'pending', verified_purchase: Boolean(purchased?.length),
  }).select('id').single(), 'create review') as Row;
  return json({ id: review.id, status: 'pending', message: 'Thank you ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÂ¢Ã¢â€šÂ¬Ã‚Â your review will appear once it has been moderated.' }, 201);
});

route('GET', '/categories', async () => ({ items: (must(await db().from('categories').select('*').eq('active', true).order('sort_order'), 'categories') as Row[]).map(categoryDto) }));
route('GET', '/collections', () => ({ items: COLLECTIONS }));

route('GET', '/inventory/availability', async ({ url }) => {
  const ids = (url.searchParams.get('variantIds') ?? '').split(',').filter(isUuid).slice(0, 100);
  if (!ids.length) return { items: [] };
  const settings = await getSettingsRow();
  const rows = must(await db().from('product_variants').select('id, sku, stock, active, products(status)').in('id', ids).eq('active', true), 'availability') as Row[];
  return { items: rows.filter(r => r.products?.status === 'active').map(r => ({ variantId: r.id, sku: r.sku, availability: availability(r.stock, settings.low_stock_threshold) })) };
});

async function pincodeRule(pincode: string) {
  const rules = must(await db().from('pincode_rules').select('*'), 'pincode rules') as Row[];
  return rules.filter(rule => pincode.startsWith(rule.prefix)).sort((a, b) => b.prefix.length - a.prefix.length)[0] ?? null;
}
route('GET', '/serviceability', async ({ url }) => {
  const parsed = pincodeSchema.safeParse(url.searchParams.get('pincode'));
  if (!parsed.success) throw new HttpError(422, 'validation_failed', 'Enter a valid 6-digit pincode.', { pincode: ['Enter a valid 6-digit pincode'] });
  const rule = await pincodeRule(parsed.data);
  if (!rule || !rule.serviceable) return { pincode: parsed.data, serviceable: false, codAvailable: false, estimatedDays: null, message: rule?.message ?? 'We do not deliver to this pincode yet.' };
  return { pincode: parsed.data, serviceable: true, codAvailable: rule.cod_available, estimatedDays: { min: rule.min_days, max: rule.max_days }, message: rule.message };
});

// ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ content ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬

route('GET', '/content/storefront', async () => {
  const [settings, slides, categories] = await Promise.all([
    getSettingsRow(),
    db().from('hero_slides').select('*').eq('active', true).order('sort_order').order('id'),
    db().from('categories').select('*').eq('active', true).order('sort_order'),
  ]);
  return { settings: toSettings(settings), luxeFeature: toLuxeFeature(settings), heroSlides: (must(slides, 'hero') as Row[]).map(heroDto), categories: (must(categories, 'categories') as Row[]).map(categoryDto), paymentMethods: paymentMethods(settings) };
});
route('GET', '/content/pages/:slug', async ({ params }) => {
  const { data } = await db().from('legal_pages').select('slug, title, body, updated_at').eq('slug', params.slug).eq('published', true).maybeSingle();
  if (!data) throw new HttpError(404, 'not_found', 'Page not found.');
  return { slug: data.slug, title: data.title, body: data.body, updatedAt: data.updated_at };
});

// ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ cart ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬

async function cartFor(ctx: { cookies: Record<string, string>; setCookie: (n: string, v: string, s?: number) => void }): Promise<string> {
  const existing = ctx.cookies[COOKIES.cart];
  if (isUuid(existing)) {
    const { data } = await db().from('carts').select('id').eq('id', existing).maybeSingle();
    if (data) return data.id;
  }
  const created = must(await db().from('carts').insert({}).select('id').single(), 'create cart') as Row;
  ctx.setCookie(COOKIES.cart, created.id, 30 * DAY);
  return created.id;
}

route('GET', '/cart', async ctx => (await priceCart(await cartFor(ctx))).cart);

route('POST', '/cart/items', async ctx => {
  const cartId = await cartFor(ctx);
  const { variantId, quantity } = await ctx.body(addCartItemSchema);
  const { data: variant } = await db().from('product_variants').select('id, size, stock, active, products(*)').eq('id', variantId).maybeSingle();
  const product = (variant as any)?.products;
  if (!variant || !variant.active || product?.status !== 'active') throw new HttpError(404, 'not_found', 'That item is no longer available.');
  if (product.cod_enabled === false && product.online_payment_enabled === false) {
    throw new HttpError(422, 'product_unavailable', 'This product is currently not available for purchase.');
  }
  if (variant.stock <= 0) throw new HttpError(409, 'out_of_stock', 'Sorry, that size is out of stock.');
  const { data: existing } = await db().from('cart_items').select('id, quantity').eq('cart_id', cartId).eq('variant_id', variantId).maybeSingle();
  const desired = (existing?.quantity ?? 0) + quantity;
  const capped = Math.min(desired, variant.stock, MAX_LINE_QUANTITY);
  if (existing) must(await db().from('cart_items').update({ quantity: capped }).eq('id', existing.id), 'update cart item');
  else must(await db().from('cart_items').insert({ cart_id: cartId, variant_id: variantId, quantity: capped }), 'add cart item');
  const priced = (await priceCart(cartId)).cart;
  if (capped < desired) priced.messages.push(limitedAvailabilityMessage(rowStockMode(product), capped, product.name, variant.size));
  return priced;
});

route('PATCH', '/cart/items/:id', async ctx => {
  const cartId = await cartFor(ctx);
  const { quantity } = await ctx.body(updateCartItemSchema);
  if (!isUuid(ctx.params.id)) throw new HttpError(404, 'not_found', 'That item is not in your bag.');
  const { data: line } = await db().from('cart_items').select('id').eq('id', ctx.params.id).eq('cart_id', cartId).maybeSingle();
  if (!line) throw new HttpError(404, 'not_found', 'That item is not in your bag.');
  if (quantity === 0) must(await db().from('cart_items').delete().eq('id', line.id), 'remove cart item');
  else must(await db().from('cart_items').update({ quantity }).eq('id', line.id), 'update cart item');
  return (await priceCart(cartId)).cart;
});
route('DELETE', '/cart/items/:id', async ctx => {
  const cartId = await cartFor(ctx);
  if (isUuid(ctx.params.id)) must(await db().from('cart_items').delete().eq('id', ctx.params.id).eq('cart_id', cartId), 'remove cart item');
  return (await priceCart(cartId)).cart;
});
route('PUT', '/cart/coupon', async ctx => {
  const cartId = await cartFor(ctx);
  await applyCoupon(cartId, (await ctx.body(applyCouponSchema)).code);
  return (await priceCart(cartId)).cart;
});
route('DELETE', '/cart/coupon', async ctx => {
  const cartId = await cartFor(ctx);
  must(await db().from('carts').update({ coupon_code: null }).eq('id', cartId), 'remove coupon');
  return (await priceCart(cartId)).cart;
});

// ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ orders & payments ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬

const placeErrors: Record<string, [number, string, string]> = {
  out_of_stock: [409, 'out_of_stock', 'An item in your bag just sold out. Review your bag and try again.'],
  cart_empty: [409, 'cart_empty', 'Your bag is empty.'],
  price_changed: [409, 'quantity_changed', 'Prices or stock changed while you were checking out. Review your bag and try again.'],
};

route('POST', '/orders', async ctx => {
  // Sign-in is mandatory (no guest checkout). Checked before anything else: no cart, stock, order or payment work happens for a guest.
  const customer = await requireCustomer(ctx);
  const key = ctx.req.headers.get('idempotency-key');
  if (!key || key.length < 8 || key.length > 128) throw new HttpError(400, 'idempotency_key_required', 'An Idempotency-Key header is required.');
  const input = await ctx.body(createOrderRequestSchema);
  const cartId = isUuid(ctx.cookies[COOKIES.cart]) ? ctx.cookies[COOKIES.cart] : null;
  const fingerprint = sha256(JSON.stringify({ input, cartId }));
  const { data: prior } = await db().from('idempotency_keys').select('fingerprint, response').eq('key', key).maybeSingle();
  if (prior) {
    if (prior.fingerprint !== fingerprint) throw new HttpError(422, 'idempotency_key_reuse', 'That Idempotency-Key was already used for a different request.');
    return json(prior.response, 200);
  }
  if (!cartId) throw new HttpError(409, 'cart_empty', 'Your bag is empty.');
  await rateLimit(`order:${ctx.ip}`, 20, 3600);

  const online = input.paymentMethod !== 'cod';
  // Scan-and-pay needs only the shop's own VPA (no provider); card and gateway UPI need Razorpay.
  const shopSettings = await getSettingsRow();
  const upiReady = Boolean(shopSettings.upi_enabled && String(shopSettings.upi_vpa ?? '').trim());
  const gatewayReady = Boolean(getServerEnv().razorpay);
  if (input.paymentMethod === 'upi' && !gatewayReady && !upiReady) throw new HttpError(409, 'payment_unavailable', 'UPI is not available right now. Please choose Cash on delivery.');
  if (input.paymentMethod === 'card' && !gatewayReady) throw new HttpError(409, 'payment_unavailable', 'Online payment is not available right now. Please choose Cash on delivery.');
  const rule = await pincodeRule(input.shippingAddress.pincode);
  if (!rule || !rule.serviceable) throw new HttpError(422, 'not_serviceable', rule?.message ?? 'We do not deliver to this pincode yet.', { 'shippingAddress.pincode': ['Not serviceable'] });
  if (input.paymentMethod === 'cod' && !rule.cod_available) throw new HttpError(422, 'cod_unavailable', 'Cash on delivery is not available for this pincode.');

  const priced = await priceCart(cartId);
  if (!priced.cart.lines.length) throw new HttpError(409, 'cart_empty', 'Your bag is empty.');
  const soldOut = priced.cart.lines.find(line => line.issue === 'out_of_stock');
  if (soldOut) throw new HttpError(409, 'out_of_stock', `${soldOut.name} (${soldOut.size}) is out of stock. Remove it to continue.`);
  if (priced.blocked) throw new HttpError(409, 'quantity_changed', 'Stock changed while you were checking out. Review your bag and try again.');

  const payable = priced.cart.lines.filter(line => line.issue !== 'out_of_stock');
  const unavailableItem = payable.find(line => line.codEnabled === false && line.onlinePaymentEnabled === false);
  if (unavailableItem) {
    throw new HttpError(422, 'product_unavailable', `${unavailableItem.name} is currently not available for purchase.`);
  }

  const codAllowedForCart = payable.length > 0 && payable.every(line => line.codEnabled !== false);
  const onlineAllowedForCart = payable.length > 0 && payable.every(line => line.onlinePaymentEnabled !== false);

  if (!codAllowedForCart && !onlineAllowedForCart) {
    throw new HttpError(422, 'conflicting_payment_methods', 'The items in your bag have conflicting payment methods and cannot be purchased together. Please purchase them separately.');
  }

  if (input.paymentMethod === 'cod') {
    if (!codAllowedForCart) {
      throw new HttpError(422, 'payment_method_unavailable', 'Cash on Delivery is not available for one or more items in your bag.');
    }
  } else {
    if (!onlineAllowedForCart) {
      throw new HttpError(422, 'payment_method_unavailable', 'Online Payment is not available for one or more items in your bag.');
    }
  }

  const lookupToken = newToken(24);
  const { data: orderId, error } = await db().rpc('place_order', { p: {
    cart_id: cartId, customer_id: customer.id, contact: input.contact, shipping_address: input.shippingAddress, payment_method: input.paymentMethod,
    coupon_code: priced.coupon ?? '', discount: priced.cart.totals.discount, shipping: priced.cart.totals.shipping, expected_subtotal: priced.cart.totals.subtotal,
    lookup_token_hash: sha256(lookupToken), provider: online ? 'razorpay' : 'cod',
  } });
  if (error) {
    const mapped = placeErrors[(error.message ?? '').trim()];
    if (mapped) throw new HttpError(...mapped);
    console.error('[backend] place_order', error.message);
    throw new HttpError(500, 'server_error', 'Something went wrong.');
  }

  const payment = must(await db().from('payments').select('id, provider, status').eq('order_id', orderId).single(), 'payment') as Row;
  let action: unknown = null;
  const manualUpi = input.paymentMethod === 'upi' && !gatewayReady;
  if (online && !manualUpi) {
    try {
      const total = priced.cart.totals.total;
      const provider = await createRazorpayOrder(total, String(orderId));
      must(await db().from('payments').update({ provider_order_id: provider.id }).eq('id', payment.id), 'payment update');
      const razorpay = getServerEnv().razorpay!;
      action = { type: 'sdk', provider: 'razorpay', payload: { keyId: razorpay.keyId, orderId: provider.id, amount: Math.round(total * 100), currency: 'INR', prefill: { name: input.contact.name, email: input.contact.email, contact: input.contact.phone } } };
    } catch (cause) {
      await db().rpc('transition_order', { p_order: orderId, p_to: 'cancelled', p_actor: null, p_note: 'Payment could not be started' });
      throw cause;
    }
  }
  const order = toOrder((await loadOrder(orderId as string))!);
  if (manualUpi) {
    const total = priced.cart.totals.total;
    const vpa = String(shopSettings.upi_vpa).trim();
    const payeeName = String(shopSettings.upi_payee_name ?? '').trim() || order.contact.name || 'SRM';
    action = { type: 'upi', vpa, payeeName, amount: total, intent: buildUpiIntent({ vpa, payeeName, amount: total, reference: order.number, note: `Order ${order.number}` }), reference: order.number };
  }
  const response = { order, payment: { id: payment.id, provider: payment.provider, status: order.paymentStatus, action }, lookupToken };
  await db().from('idempotency_keys').insert({ key, fingerprint, response });
  if (!online) await sendOrderEmail(orderMailData(order), 'confirmation');
  return json(response, 201);
});

async function orderAccess(ctx: Parameters<typeof currentCustomer>[0], row: Row) {
  const token = ctx.url.searchParams.get('token');
  if (token) {
    await rateLimit(`track:${ctx.ip}`, 60, 600, 'Too many lookups. Please wait a few minutes.');
    if (safeEqual(sha256(token), row.lookup_token_hash) || safeEqual(token, trackingToken(row.id))) return;
  }
  const customer = await currentCustomer(ctx);
  if (customer && row.customer_id === customer.id) return;
  throw new HttpError(404, 'not_found', 'Order not found.');
}
route('GET', '/orders/:id', async ctx => {
  const row = isUuid(ctx.params.id) ? await loadOrder(ctx.params.id) : null;
  if (!row) throw new HttpError(404, 'not_found', 'Order not found.');
  await orderAccess(ctx, row);
  return (await presentOrders([row]))[0];
});

const migrationRequired = (message: string | undefined) => /does not exist|schema cache|PGRST202|42883|42P01/.test(message ?? '');
const loadAccessible = async (ctx: Parameters<typeof orderAccess>[0]) => {
  const row = isUuid(ctx.params.id) ? await loadOrder(ctx.params.id) : null;
  if (!row) throw new HttpError(404, 'not_found', 'Order not found.');
  await orderAccess(ctx, row);
  return row;
};

// ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ scan-and-pay (UPI, no provider) ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬ÃƒÂ¢Ã¢â‚¬ÂÃ¢â€šÂ¬

const upiPaymentOf = async (orderId: string) => {
  const { data } = await db().from('payments').select('id, status, amount, utr, proof_path, submitted_at').eq('order_id', orderId).maybeSingle();
  return (data ?? null) as Row | null;
};

/** The shop's address plus a QR intent that already carries this order's exact amount. Read by the confirmation screen. */
route('GET', '/orders/:id/upi', async ctx => {
  const order = await loadAccessible(ctx);
  if (order.payment_method !== 'upi') throw new HttpError(404, 'not_found', 'This order is not paid by UPI.');
  const payment = await upiPaymentOf(order.id);
  if (!payment) throw new HttpError(404, 'not_found', 'Payment not found.');
  const settings = await getSettingsRow();
  if (!settings.upi_enabled || !String(settings.upi_vpa ?? '').trim()) throw new HttpError(409, 'payment_unavailable', 'UPI is not available right now.');
  const vpa = String(settings.upi_vpa).trim();
  const payeeName = String(settings.upi_payee_name ?? '').trim() || 'SRM';
  const amount = Number(payment.amount);
  return {
    vpa, payeeName, amount,
    intent: buildUpiIntent({ vpa, payeeName, amount, reference: String(order.number), note: `Order ${order.number}` }),
    reference: String(order.number), qrImageUrl: String(settings.upi_qr_url ?? '').trim() || null, status: payment.status,
    utr: payment.utr ?? null, hasProof: Boolean(payment.proof_path), submittedAt: payment.submitted_at ?? null,
  };
});

/**
 * The customer has paid in their own UPI app and tells us which transaction it was. The order becomes "payment verification pending" for an
 * admin; it is never marked paid by the browser. A UTR can only be claimed once across the shop, and submitting again before review simply
 * replaces the reference on the same order rather than creating a second claim.
 */
route('POST', '/orders/:id/upi', async ctx => {
  const order = await loadAccessible(ctx);
  if (order.payment_method !== 'upi') throw new HttpError(409, 'not_upi', 'This order is not paid by UPI.');
  if (order.payment_status === 'paid') throw new HttpError(409, 'already_paid', 'This order is already paid.');
  await rateLimit(`upi-submit:${order.id}`, 6, 3600, 'Too many attempts for this order. Please contact us.');
  const input = await ctx.body(upiProofSubmissionSchema);
  const utr = normaliseUtr(input.utr);
  if (!isValidUtr(utr)) throw new HttpError(422, 'utr_invalid', 'That transaction reference does not look right. It is the 12-digit reference from your UPI app.', { utr: ['Enter the reference from your UPI app'] });
  const payment = await upiPaymentOf(order.id);
  if (!payment) throw new HttpError(404, 'not_found', 'Payment not found.');

  const { data: clash } = await db().from('payments').select('id').neq('id', payment.id).eq('utr', utr).maybeSingle();
  if (clash) throw new HttpError(409, 'utr_reused', 'That transaction reference is already recorded for another order. Check your UPI app and try again.');

  const proofPath = input.proofDataUrl ? await uploadPaymentProof(String(payment.id), input.proofDataUrl) : null;
  const submittedAt = new Date().toISOString();
  const updated = await db().from('payments').update({
    utr, status: 'pending_verification', submitted_at: submittedAt, ...(proofPath ? { proof_path: proofPath } : {}),
  }).eq('id', payment.id);
  if (updated.error) {
    if (isUnique(updated.error)) throw new HttpError(409, 'utr_reused', 'That transaction reference is already recorded for another order. Check your UPI app and try again.');
    throw new HttpError(500, 'server_error', 'Something went wrong.');
  }
  must(await db().from('orders').update({ payment_status: 'pending_verification' }).eq('id', order.id), 'order');
  console.warn('[upi] reference submitted', { order: order.number });
  return { status: 'pending_verification', utr, submittedAt };
});

route('POST', '/orders/:id/cancel', async ctx => {
  const row = await loadAccessible(ctx);
  const { reason } = await ctx.body(cancelOrderRequestSchema);
  if (!isCancellable(row.status) && row.status !== 'cancelled') throw new HttpError(409, 'not_cancellable', row.status === 'delivered' ? 'This order was delivered, so it can no longer be cancelled. You can request a return instead.' : 'This order has already shipped, so it can no longer be cancelled.');
  const { data, error } = await db().rpc('cancel_order_customer', { p_order: row.id, p_reason: reason });
  if (error) {
    if ((error.message ?? '').includes('not_cancellable')) throw new HttpError(409, 'not_cancellable', 'This order can no longer be cancelled.');
    if (migrationRequired(error.message)) throw new HttpError(503, 'migration_required', 'Cancellation needs database migration 0005. Ask the developer to apply it.');
    console.error('[backend] cancel_order_customer', error.message);
    throw new HttpError(500, 'server_error', 'Something went wrong.');
  }
  const [order] = await presentOrders([(await loadOrder(row.id))!]);
  if ((data as Row).changed) await sendOrderEmail(orderMailData(order), 'status');
  return order;
});

route('POST', '/orders/:id/returns', async ctx => {
  const row = await loadAccessible(ctx);
  const input = await ctx.body(createReturnRequestSchema);
  const customer = await currentCustomer(ctx);
  const { data: returnId, error } = await db().rpc('create_return', { p_order: row.id, p_customer: customer && row.customer_id === customer.id ? customer.id : null, p_items: input.items.map(i => ({ order_item_id: i.orderItemId, quantity: i.quantity })), p_reason: input.reason });
  if (error) {
    const message = error.message ?? '';
    const known: Record<string, [number, string, string]> = {
      not_delivered: [409, 'return_not_allowed', 'Returns can only be requested after the order has been delivered.'],
      window_closed: [409, 'return_window_closed', 'The return window for this order has closed.'],
      not_returnable: [409, 'not_returnable', `${error.details ?? 'This item'} cannot be returned.`],
      quantity_exceeded: [409, 'quantity_exceeded', `You can only return the quantity you bought (${error.details ?? 'item'}), minus anything already requested.`],
      bad_item: [422, 'validation_failed', 'That item is not part of this order.'],
      no_items: [422, 'validation_failed', 'Choose at least one item to return.'],
    };
    const hit = Object.keys(known).find(code => message.includes(code));
    if (hit) throw new HttpError(...known[hit]);
    if (migrationRequired(message)) throw new HttpError(503, 'migration_required', 'Returns need database migration 0005. Ask the developer to apply it.');
    console.error('[backend] create_return', message);
    throw new HttpError(500, 'server_error', 'Something went wrong.');
  }
  const [order] = await presentOrders([(await loadOrder(row.id))!]);
  const created = order.returns!.find(r => r.id === returnId)!;
  await sendReturnEmail({ id: created.id, number: created.number, orderNumber: order.number, status: 'requested', to: order.contact.email, name: order.contact.name, trackUrl: trackingUrl(order.id) });
  return json(created, 201);
});

route('POST', '/payments/:id/verify', async ctx => {
  // Browser-side confirmation after checkout: the signed-in customer who owns the order. (Razorpay's own server-to-server webhook is a separate, signature-verified route.)
  const customer = await requireCustomer(ctx);
  const { payload } = await ctx.body(verifyPaymentRequestSchema);
  const { data: payment } = isUuid(ctx.params.id) ? await db().from('payments').select('id, provider, provider_order_id, order_id').eq('id', ctx.params.id).maybeSingle() : { data: null };
  if (!payment) throw new HttpError(404, 'not_found', 'Payment not found.');
  const { data: owner } = await db().from('orders').select('customer_id').eq('id', payment.order_id).maybeSingle();
  if (!owner || owner.customer_id !== customer.id) throw new HttpError(404, 'not_found', 'Payment not found.');
  const { razorpay_order_id: rzpOrder, razorpay_payment_id: rzpPayment, razorpay_signature: signature } = payload as Record<string, string>;
  if (payment.provider !== 'razorpay' || typeof rzpOrder !== 'string' || typeof rzpPayment !== 'string' || typeof signature !== 'string'
    || rzpOrder !== payment.provider_order_id || !verifyRazorpayPayment(rzpOrder, rzpPayment, signature)) {
    throw new HttpError(422, 'payment_verification_failed', 'We could not verify this payment. If money was deducted, it will be reconciled automatically.');
  }
  const { data: settled, error } = await db().rpc('settle_payment', { p_order: payment.order_id, p_provider_payment: rzpPayment, p_success: true });
  if (error) { console.error('[backend] settle_payment', error.message); throw new HttpError(500, 'server_error', 'Something went wrong.'); }
  if (shouldSendConfirmation(settled)) {
    const row = await loadOrder(payment.order_id);
    if (row) await sendOrderEmail(orderMailData(toOrder(row)), 'confirmation');
  } else if ((settled as Row).needs_refund) {
    // Money arrived for an order that was already cancelled: no "order received" email. The refund is handled manually.
    console.error('[payment] captured after cancel: refund needed', { order: payment.order_id });
  }
  return { id: payment.id, provider: payment.provider, status: (settled as Row).payment_status, action: null };
});

route('GET', '/me/orders', async ctx => {
  const customer = await requireCustomer(ctx);
  const { page, pageSize } = pageParams(ctx.url, 20);
  const { data, error, count } = await db().from('orders').select(ORDER_SELECT, { count: 'exact' }).eq('customer_id', customer.id).order('created_at', { ascending: false }).range((page - 1) * pageSize, page * pageSize - 1);
  if (error) throw new HttpError(500, 'server_error', 'Something went wrong.');
  return { items: await presentOrders((data ?? []) as Row[]), total: count ?? 0, page, pageSize };
});

// ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ customer account ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬

/**
 * Customer sign-in by an e-mailed numeric code.
 *
 * The code is generated and verified on the server: it is sent through the configured e-mail provider (Resend), stored only as a hash bound to
 * the request row, and never returned in an API response. Sending is gated per address (3 / 10 min) and per IP (15 / hour), the code lives
 * for OTP_TTL_SECONDS and dies after 5 wrong attempts. Requesting a code for an unknown address is indistinguishable from a known one, so the
 * endpoint cannot be used to discover which addresses have accounts; the customer row is created only after a code is verified.
 */
route('POST', '/auth/otp/request', async ctx => {
  const { email } = await ctx.body(otpRequestSchema);
  await rateLimit(`otp:${email}`, 3, 600, 'Too many codes requested. Please wait a few minutes.').catch(error => noteRateLimit(error, 'rate_limited_email'));
  await rateLimit(`otp-ip:${ctx.ip}`, 15, 3600).catch(error => noteRateLimit(error, 'rate_limited_ip'));
  const { codeLength, ttlSeconds } = getServerEnv().otp;
  const inserted = must(await db().from('otp_requests').insert({ email, code_hash: 'pending', expires_at: new Date(Date.now() + ttlSeconds * 1000).toISOString() }).select('id').single(), 'otp') as Row;
  const requestId = String(inserted.id);
  const code = generateOtpCode(codeLength);
  must(await db().from('otp_requests').update({ code_hash: hashOtpCode(requestId, code) }).eq('id', requestId), 'otp code');
  try {
    await sendOtpEmail({ to: email, code, ttlMinutes: Math.max(1, Math.round(ttlSeconds / 60)) });
  } catch (error) {
    // The row is useless without a delivered code, and leaving it behind would burn the address's send budget for nothing.
    await db().from('otp_requests').delete().eq('id', requestId);
    logOtp('send_failed', { status: error instanceof HttpError ? error.status : 0 });
    throw error;
  }
  logOtp('request_sent', { ttlSeconds });
  return { requestId, expiresInSeconds: ttlSeconds, resendAfterSeconds: 30 };
});

/**
 * Finds or creates the customer for a verified address and starts a session. Shared by every sign-in method, so a customer who signs in with
 * Google and later with an e-mailed code ends up in the same account.
 */
async function startCustomerSession(ctx: Ctx, email: string, name: string | null): Promise<{ customer: Row; existing: boolean }> {
  const { data } = await db().from('customers').select('id, phone, name, email').eq('email', email).maybeSingle();
  let customer = (data ?? null) as Row | null;
  const existing = Boolean(customer);
  const seenAt = new Date().toISOString();
  if (!customer) {
    customer = must(await db().from('customers').insert({ email, name, email_verified_at: seenAt }).select('id, phone, name, email').single(), 'customer') as Row;
  } else {
    // Never overwrite a name the customer set themselves; only fill a gap left by an earlier sign-in method.
    const patch = customer.name ? { email_verified_at: seenAt, last_login_at: seenAt } : { email_verified_at: seenAt, last_login_at: seenAt, ...(name ? { name } : {}) };
    must(await db().from('customers').update(patch).eq('id', customer.id), 'customer');
    if (!customer.name && name) customer.name = name;
  }
  await issueSession(ctx, customer.id);
  return { customer, existing };
}

/** One session row, one HttpOnly cookie. Shared by every way a customer can sign in. */
async function issueSession(ctx: Ctx, customerId: string): Promise<void> {
  const token = newToken();
  must(await db().from('customer_sessions').insert({ token_hash: sha256(token), customer_id: customerId, expires_at: new Date(Date.now() + CUSTOMER_SESSION_SECONDS * 1000).toISOString() }), 'session');
  ctx.setCookie(COOKIES.customer, token, CUSTOMER_SESSION_SECONDS);
}

/**
 * Create an account with a name, an address and a password.
 *
 * The password is stored as an scrypt hash, never in clear text, and the address is unique: signing up again with the same one answers 409 so the
 * person is told to sign in rather than being silently merged into an account someone else controls.
 */
route('POST', '/auth/signup', async ctx => {
  const input = await ctx.body(signupSchema);
  await rateLimit(`signup-ip:${ctx.ip}`, 10, 3600, 'Too many attempts. Please wait a few minutes.');
  const { data: existing } = await db().from('customers').select('id').eq('email', input.email).maybeSingle();
  if (existing) throw new HttpError(409, 'email_taken', 'An account with this email already exists. Please sign in instead.', { email: ['Already registered'] });
  const passwordHash = await hashPassword(input.password);
  const seenAt = new Date().toISOString();
  const customer = must(await db().from('customers').insert({
    email: input.email, name: input.name, password_hash: passwordHash, email_verified_at: seenAt, last_login_at: seenAt,
  }).select('id, phone, name, email').single(), 'customer') as Row;
  await issueSession(ctx, customer.id);
  logOtp('verified', { newCustomer: true, method: 'password' });
  return { customer, created: true };
});

/**
 * Sign in with the address and password. A wrong address and a wrong password answer the same 401 (and a missing account still pays for one
 * hash), so the endpoint cannot be used to discover who has an account.
 */
route('POST', '/auth/login', async ctx => {
  const input = await ctx.body(loginSchema);
  await rateLimit(`login-ip:${ctx.ip}`, 20, 3600, 'Too many attempts. Please wait a few minutes.');
  await rateLimit(`login:${input.email}`, 8, 900, 'Too many attempts for this account. Please wait 15 minutes.').catch(error => noteRateLimit(error, 'rate_limited_email'));
  const { data } = await db().from('customers').select('id, phone, name, email, password_hash').eq('email', input.email).maybeSingle();
  const customer = (data ?? null) as Row | null;
  if (!customer || !customer.password_hash) {
    await burnPasswordCheck(input.password);
    throw new HttpError(401, 'invalid_credentials', 'That email or password is not correct.');
  }
  if (!(await verifyPassword(input.password, String(customer.password_hash)))) throw new HttpError(401, 'invalid_credentials', 'That email or password is not correct.');
  must(await db().from('customers').update({ last_login_at: new Date().toISOString() }).eq('id', customer.id), 'customer');
  await issueSession(ctx, customer.id);
  return { customer: { id: customer.id, phone: customer.phone ?? null, name: customer.name ?? null, email: customer.email }, created: false };
});

/**
 * Sign in (or sign up) with Google.
 *
 * The browser posts the ID token that Google Identity Services handed it; this server verifies the signature against Google's JWKS and checks
 * issuer, audience, expiry and the verified-e-mail claim before a session exists. A Google account that has never been here becomes a customer.
 */
route('POST', '/auth/google', async ctx => {
  const { credential } = await ctx.body(googleSignInSchema);
  await rateLimit(`google-ip:${ctx.ip}`, 30, 3600).catch(() => undefined);
  const identity = await verifyGoogleIdToken(credential);
  const { customer, existing } = await startCustomerSession(ctx, identity.email, identity.name);
  logOtp('verified', { newCustomer: !existing, method: 'google' });
  return { customer };
});

route('POST', '/auth/otp/verify', async ctx => {
  const input = await ctx.body(otpVerifySchema).catch(noteValidationFailure);
  const { data: request } = isUuid(input.requestId) ? await db().from('otp_requests').select('id, email, code_hash, expires_at, attempts').eq('id', input.requestId).maybeSingle() : { data: null };
  checkOtpRequest(request as OtpRequestRow, input.email);
  const row = request as NonNullable<OtpRequestRow> & { code_hash: string };
  must(await db().from('otp_requests').update({ attempts: row.attempts + 1 }).eq('id', row.id), 'otp attempts');
  if (!otpCodeMatches(row.code_hash, row.id, input.code)) {
    logOtp('code_mismatch', { attempt: row.attempts + 1 });
    throw new HttpError(422, 'otp_invalid', 'That code is not correct or has expired.');
  }
  // A code signs in exactly once: the request row is consumed before a session exists.
  must(await db().from('otp_requests').delete().eq('id', row.id), 'otp consume');
  const { customer, existing } = await startCustomerSession(ctx, input.email, null);
  logOtp('verified', { newCustomer: !existing, method: 'email' });
  return { customer };
});

route('POST', '/auth/logout', async ctx => {
  if (ctx.cookies[COOKIES.customer]) await db().from('customer_sessions').delete().eq('token_hash', sha256(ctx.cookies[COOKIES.customer]));
  ctx.setCookie(COOKIES.customer, '', 0);
  return null;
});
route('GET', '/me', async ctx => requireCustomer(ctx));

route('GET', '/me/wishlist', async ctx => {
  const customer = await requireCustomer(ctx);
  const rows = must(await db().from('wishlist_items').select('product_id').eq('customer_id', customer.id).order('created_at', { ascending: false }), 'wishlist') as Row[];
  return { productIds: rows.map(r => r.product_id) };
});
route('PUT', '/me/wishlist/:productId', async ctx => {
  const customer = await requireCustomer(ctx);
  if (!isUuid(ctx.params.productId)) throw new HttpError(404, 'not_found', 'Product not found.');
  const { error } = await db().from('wishlist_items').upsert({ customer_id: customer.id, product_id: ctx.params.productId }, { onConflict: 'customer_id,product_id', ignoreDuplicates: true });
  if (error?.code === '23503') throw new HttpError(404, 'not_found', 'Product not found.');
  if (error) throw new HttpError(500, 'server_error', 'Something went wrong.');
  return null;
});
route('DELETE', '/me/wishlist/:productId', async ctx => {
  const customer = await requireCustomer(ctx);
  if (isUuid(ctx.params.productId)) must(await db().from('wishlist_items').delete().eq('customer_id', customer.id).eq('product_id', ctx.params.productId), 'wishlist');
  return null;
});

const addressDto = (r: Row) => ({ id: r.id, label: r.label, name: r.name, phone: r.phone, line1: r.line1, line2: r.line2, city: r.city, state: r.state, pincode: r.pincode, isDefault: r.is_default });
route('GET', '/me/addresses', async ctx => {
  const customer = await requireCustomer(ctx);
  return { items: (must(await db().from('customer_addresses').select('*').eq('customer_id', customer.id).order('created_at'), 'addresses') as Row[]).map(addressDto) };
});
route('POST', '/me/addresses', async ctx => {
  const customer = await requireCustomer(ctx);
  const input = await ctx.body(savedAddressInputSchema);
  const { count } = await db().from('customer_addresses').select('id', { count: 'exact', head: true }).eq('customer_id', customer.id);
  if ((count ?? 0) >= 10) throw new HttpError(409, 'address_limit', 'You can save up to 10 addresses.');
  if (input.isDefault) await db().from('customer_addresses').update({ is_default: false }).eq('customer_id', customer.id);
  const row = must(await db().from('customer_addresses').insert({ customer_id: customer.id, label: input.label, name: input.name, phone: input.phone, line1: input.line1, line2: input.line2 ?? null, city: input.city, state: input.state, pincode: input.pincode, is_default: input.isDefault }).select('*').single(), 'address') as Row;
  return json(addressDto(row), 201);
});
route('DELETE', '/me/addresses/:id', async ctx => {
  const customer = await requireCustomer(ctx);
  if (isUuid(ctx.params.id)) must(await db().from('customer_addresses').delete().eq('id', ctx.params.id).eq('customer_id', customer.id), 'address');
  return null;
});

// ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ newsletter & leads ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬ÃƒÆ’Ã‚Â¢ÃƒÂ¢Ã¢â€šÂ¬Ã‚ÂÃƒÂ¢Ã¢â‚¬Å¡Ã‚Â¬

route('POST', '/newsletter/subscriptions', async ctx => {
  const { email } = await ctx.body(newsletterRequestSchema);
  await rateLimit(`newsletter:${ctx.ip}`, 10, 3600);
  must(await db().from('newsletter_subscriptions').upsert({ email, status: 'subscribed' }, { onConflict: 'email', ignoreDuplicates: true }), 'newsletter');
  return json({ status: 'subscribed' }, 202);
});

route('POST', '/leads', async ctx => {
  const input = await ctx.body(leadRequestSchema);
  await rateLimit(`lead:${ctx.ip}`, 10, 3600);
  const dedupeKey = sha256(`${input.email}|${input.type}|${input.message.trim().toLowerCase()}|${new Date().toISOString().slice(0, 10)}`);
  const inserted = await db().from('leads').insert({ ...input, source: 'website', dedupe_key: dedupeKey }).select('id').single();
  if (isUnique(inserted.error)) {
    const { data: existing } = await db().from('leads').select('id').eq('dedupe_key', dedupeKey).single();
    return json({ id: existing!.id }, 200);
  }
  const lead = must(inserted, 'lead') as Row;
  await db().from('lead_activity').insert({ lead_id: lead.id, kind: 'created', note: 'Submitted from the website' });
  // The lead is already saved; a failed notification must never fail the request.
  await sendLeadEmails({ id: lead.id, ...input });
  return json({ id: lead.id }, 201);
});
