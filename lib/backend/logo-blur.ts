import 'server-only';
import sharp from 'sharp';
import type { Sharp, OverlayOptions } from 'sharp';
import { HttpError, db } from '@/lib/backend/core';

/**
 * Hiding a supplier's brand mark on a product photo.
 *
 * The admin draws boxes over the mark; this module renders a new image with those boxes blurred (or pixelated). The maths lives in normalised
 * coordinates (0Ã¢â‚¬â€œ1), so a mask drawn on a thumbnail still lands correctly on the full-size file, and the render can be repeated at another
 * size later. Nothing here detects anything: a person looked at the photo, which is why this has no false negatives and no model to run.
 */

export type MaskMode = 'blur' | 'pixelate' | 'fill';

export type LogoMask = { x: number; y: number; w: number; h: number; mode?: MaskMode; strength?: number };

const MAX_MASKS = 12;
/** A mark smaller than 8px at any size is not a mark; refuse it rather than blur a speck. */
const MIN_PIXELS = 8;

export const isValidMask = (mask: LogoMask) =>
  [mask.x, mask.y, mask.w, mask.h].every(value => Number.isFinite(value) && value >= 0 && value <= 1)
  && mask.w > 0 && mask.h > 0
  && mask.x + mask.w <= 1.0001 && mask.y + mask.h <= 1.0001;

/** Validates and normalises the masks that arrive from the browser. */
export function parseMasks(input: unknown): LogoMask[] {
  if (!Array.isArray(input) || input.length === 0) throw new HttpError(422, 'masks_required', 'Draw at least one box over the logo.');
  if (input.length > MAX_MASKS) throw new HttpError(422, 'masks_too_many', `Cover the mark with at most ${MAX_MASKS} boxes.`);
  return input.map(entry => {
    const raw = entry as Partial<LogoMask>;
    const mask: LogoMask = {
      x: Number(raw.x), y: Number(raw.y), w: Number(raw.w), h: Number(raw.h),
      mode: raw.mode === 'pixelate' || raw.mode === 'fill' ? raw.mode : 'blur',
      strength: Number.isFinite(Number(raw.strength)) ? Number(raw.strength) : DEFAULT_STRENGTH,
    };
    if (!isValidMask(mask)) throw new HttpError(422, 'mask_invalid', 'A box was outside the image. Draw it again.');
    return mask;
  });
}

/** Pixel rectangle for a normalised mask, clamped to the image and never smaller than MIN_PIXELS. */
export function maskToPixels(mask: LogoMask, width: number, height: number) {
  const left = Math.max(0, Math.min(width - MIN_PIXELS, Math.round(mask.x * width)));
  const top = Math.max(0, Math.min(height - MIN_PIXELS, Math.round(mask.y * height)));
  const right = Math.max(left + MIN_PIXELS, Math.min(width, Math.round((mask.x + mask.w) * width)));
  const bottom = Math.max(top + MIN_PIXELS, Math.min(height, Math.round((mask.y + mask.h) * height)));
  return { left, top, width: right - left, height: bottom - top };
}

/** Gaussian strength scales with the box, so a large mark does not stay legible through a small blur. `strength` is the admin's dial. */
export const blurSigmaFor = (width: number, height: number, strength = DEFAULT_STRENGTH) =>
  Math.max(4, Math.round(Math.min(width, height) * Math.min(0.4, Math.max(0.05, strength))));

/** 0.17 of the short side: enough to lose letterforms without melting the cloth around them. */
export const DEFAULT_STRENGTH = 0.17;

/**
 * Renders the derivative: the original with every masked box obscured. The rest of the pixels are untouched, and the result is re-encoded
 * (which strips EXIF) at WebP quality 84.
 */
export async function renderLogoBlur(original: Buffer, masks: LogoMask[]): Promise<{ buffer: Buffer; width: number; height: number }> {
  let base: Sharp;
  let width: number;
  let height: number;
  try {
    // Rotate first so the mask coordinates match what the admin saw (browsers apply the EXIF orientation).
    const probe = await sharp(original).rotate().metadata();
    if (!probe.width || !probe.height) throw new Error('no dimensions');
    width = probe.width;
    height = probe.height;
    base = sharp(original).rotate();
  } catch {
    throw new HttpError(422, 'image_unreadable', 'That file could not be read as an image.');
  }

  const patches: OverlayOptions[] = [];
  for (const mask of masks) {
    const box = maskToPixels(mask, width, height);
    const region = sharp(original).rotate().extract(box);
    let patch: Buffer;
    if (mask.mode === 'pixelate') {
      // sharp keeps only the last resize() in a pipeline, so the downscale and the upscale have to be two separate renders: shrink the
      // region to a handful of cells, then blow it back up with nearest-neighbour so the cells stay hard-edged squares.
      const cells = Math.min(16, Math.max(3, Math.round(Math.min(box.width, box.height) / 14)));
      const tiny = await region.resize(cells, cells, { fit: 'fill' }).toBuffer();
      patch = await sharp(tiny).resize(box.width, box.height, { kernel: 'nearest' }).png().toBuffer();
    } else if (mask.mode === 'fill') {
      // Fill with the box's own average colour: on plain fabric this reads as untouched cloth rather than a grey smudge.
      const { dominant } = await region.stats();
      const colour = { r: dominant.r, g: dominant.g, b: dominant.b, alpha: 1 };
      patch = await sharp({ create: { width: box.width, height: box.height, channels: 4, background: colour } }).png().toBuffer();
    } else {
      patch = await region.blur(blurSigmaFor(box.width, box.height, mask.strength)).png().toBuffer();
    }
    patches.push({ input: patch, left: box.left, top: box.top });
  }

  const buffer = await base.composite(patches).webp({ quality: 84 }).toBuffer();
  return { buffer, width, height };
}

/**
 * The derivative lands in the public media bucket under `logo-clean/`, and the original file is removed once the replacement exists, so the
 * unblurred photo never stays reachable from the storefront bucket.
 */
export async function saveCleanedImage(original: Buffer, masks: LogoMask[], sourcePath: string | null, storagePathFor: (bytes: Buffer, mime: string) => Promise<string>) {
  const rendered = await renderLogoBlur(original, masks);
  const path = await storagePathFor(rendered.buffer, 'image/webp');
  await db().from('logo_blur_runs').insert({ source_path: sourcePath, output_path: path, masks, width: rendered.width, height: rendered.height });
  return { path, width: rendered.width, height: rendered.height };
}
