import 'server-only';
import { HttpError, db, must } from '@/lib/backend/core';

/**
 * Payment-confirmation screenshots.
 *
 * The customer attaches an image of the UPI confirmation as a data URL so the upload rides the same JSON + CSRF path as every other write.
 * The declared MIME type is never trusted: the bytes are sniffed and only PNG/JPEG/WebP are stored. Files land in a private bucket, and the
 * admin receives a short-lived signed URL rather than a permanent public link.
 */

const BUCKET = 'payment-proofs';
const MAX_BYTES = 2_500_000;

const SIGNATURES: Array<{ mime: string; extension: string; test: (bytes: Buffer) => boolean }> = [
  { mime: 'image/png', extension: 'png', test: bytes => bytes.length > 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 },
  { mime: 'image/jpeg', extension: 'jpg', test: bytes => bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff },
  { mime: 'image/webp', extension: 'webp', test: bytes => bytes.length > 12 && bytes.subarray(0, 4).toString('ascii') === 'RIFF' && bytes.subarray(8, 12).toString('ascii') === 'WEBP' },
];

const invalid = () => new HttpError(422, 'proof_invalid', 'That image could not be read. Attach a PNG, JPEG or WebP screenshot under 2.5 MB.', { proofDataUrl: ['Unsupported image'] });

export function decodeProof(dataUrl: string): { bytes: Buffer; mime: string; extension: string } {
  const match = /^data:([a-z/+-]+);base64,([A-Za-z0-9+/=\s]+)$/i.exec(dataUrl.trim());
  if (!match) throw invalid();
  const bytes = Buffer.from(match[2].replace(/\s/g, ''), 'base64');
  if (bytes.length === 0) throw invalid();
  if (bytes.length > MAX_BYTES) throw new HttpError(413, 'proof_too_large', 'That screenshot is larger than 2.5 MB. Please attach a smaller image.');
  const kind = SIGNATURES.find(signature => signature.test(bytes));
  if (!kind) throw invalid();
  return { bytes, mime: kind.mime, extension: kind.extension };
}

/** Uploads the screenshot and returns its object path. The payment id keeps paths unique per attempt. */
export async function uploadPaymentProof(paymentId: string, dataUrl: string): Promise<string> {
  const { bytes, mime, extension } = decodeProof(dataUrl);
  const path = `${paymentId}/${Date.now().toString(36)}.${extension}`;
  const result = await db().storage.from(BUCKET).upload(path, bytes, { contentType: mime, cacheControl: '3600', upsert: false });
  if (result.error) {
    console.error('[upi] proof upload failed', result.error.message);
    throw new HttpError(502, 'proof_upload_failed', 'We could not store that screenshot. You can submit the reference without it.');
  }
  return path;
}

/** Short-lived read link for the admin queue; null when the object is gone. */
export async function paymentProofUrl(path: string | null): Promise<string | null> {
  if (!path) return null;
  const { data } = await db().storage.from(BUCKET).createSignedUrl(path, 60 * 30);
  return data?.signedUrl ?? null;
}

export const removePaymentProof = async (path: string | null) => {
  if (!path) return;
  must(await db().storage.from(BUCKET).remove([path]), 'proof remove');
};
