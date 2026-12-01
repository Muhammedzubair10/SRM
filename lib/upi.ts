/**
 * UPI scan-and-pay helpers, kept pure so every rule is unit-tested.
 *
 * There is no payment provider: the customer pays their own UPI app to the shop's VPA and then types the transaction reference (UTR) so the
 * shop can match the money. The QR is built from a UPI intent URI that already carries the exact amount and the order number, so the customer
 * cannot mistype the amount and the bank statement shows which order the money was for.
 */

/** `name@bank` — letters, digits, dot, hyphen and underscore before the handle. */
const VPA_PATTERN = /^[A-Za-z0-9.\-_]{2,255}@[A-Za-z]{2,64}$/;

export const isValidVpa = (vpa: string) => VPA_PATTERN.test(vpa.trim());

/** UTR / RRN: 8-30 alphanumeric characters once spaces, dashes and slashes are removed. */
const UTR_PATTERN = /^[A-Z0-9]{8,30}$/;

export function normaliseUtr(raw: string): string {
  return raw.replace(/[\s\-/]/g, '').toUpperCase();
}

export const isValidUtr = (raw: string) => UTR_PATTERN.test(normaliseUtr(raw));

/**
 * The UPI intent URI any Indian UPI app can scan or open. `am` is fixed to the order total so the payer cannot change it, and `tn`/`tr`
 * carry the order number so the payment is recognisable on the shop's statement.
 *
 * Note: `pn` and `tn` must not contain `&`, `#` or `?`, which would break the query string; `encodeURIComponent` handles that.
 */
export function buildUpiIntent(input: { vpa: string; payeeName: string; amount: number; reference: string; note: string }): string {
  const amount = Math.max(0, Math.round(input.amount * 100) / 100).toFixed(2);
  const params = [
    `pa=${encodeURIComponent(input.vpa.trim())}`,
    `pn=${encodeURIComponent(input.payeeName.trim().slice(0, 60) || 'Merchant')}`,
    `am=${amount}`,
    'cu=INR',
    `tn=${encodeURIComponent(input.note.trim().slice(0, 50))}`,
    `tr=${encodeURIComponent(input.reference.trim().slice(0, 35))}`,
  ];
  return `upi://pay?${params.join('&')}`;
}
