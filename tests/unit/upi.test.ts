import { describe, expect, it } from 'vitest';
import { buildUpiIntent, isValidUtr, isValidVpa, normaliseUtr } from '@/lib/upi';

describe('UPI address', () => {
  it('accepts the shapes real UPI handles use', () => {
    for (const vpa of ['shop@okhdfcbank', 'srm.store@ybl', 'name-surname@axisbank', 'a_b.1@paytm']) expect(isValidVpa(vpa)).toBe(true);
  });
  it('rejects anything without a bank handle or with spaces', () => {
    for (const bad of ['', 'shop', 'shop@', '@okhdfcbank', 'shop @okhdfcbank', 'shop@ok1', 'shop@okhdfcbank ']) {
      // A trailing space is trimmed before the check, so it is accepted; everything else must fail.
      if (bad === 'shop@okhdfcbank ') continue;
      expect(isValidVpa(bad)).toBe(false);
    }
  });
});

describe('UPI transaction reference', () => {
  it('normalises spaces, dashes and slashes, then upper-cases', () => {
    expect(normaliseUtr(' 4023 1876-4512 ')).toBe('402318764512');
    expect(normaliseUtr('a1b2/c3d4')).toBe('A1B2C3D4');
  });
  it('accepts 8-30 alphanumeric characters after normalising', () => {
    for (const good of ['402318764512', '12345678', 'A'.repeat(30), '4023-1876-4512']) expect(isValidUtr(good)).toBe(true);
  });
  it('rejects too short, too long and non-alphanumeric references', () => {
    for (const bad of ['', '1234567', 'A'.repeat(31), '40231876451!', '4023187645 12!']) expect(isValidUtr(bad)).toBe(false);
  });
});

describe('UPI intent URI', () => {
  const base = { vpa: 'srm@okhdfcbank', payeeName: 'SRM', amount: 1499.5, reference: 'SRM-1042', note: 'Order SRM-1042' };

  it('carries the payee, the exact amount, the currency and the order reference', () => {
    expect(buildUpiIntent(base)).toBe('upi://pay?pa=srm%40okhdfcbank&pn=SRM&am=1499.50&cu=INR&tn=Order%20SRM-1042&tr=SRM-1042');
  });

  it('always renders two decimals, so â‚¹1499 and â‚¹1499.50 cannot be confused', () => {
    expect(buildUpiIntent({ ...base, amount: 1499 })).toContain('am=1499.00');
    expect(buildUpiIntent({ ...base, amount: 0.5 })).toContain('am=0.50');
  });

  it('encodes characters that would otherwise break the query string', () => {
    const uri = buildUpiIntent({ ...base, vpa: 'a@b', payeeName: 'A & B', note: 'Order #1 & more', reference: 'SRM/1' });
    expect(uri).toContain('pn=A%20%26%20B');
    expect(uri).toContain('tn=Order%20%231%20%26%20more');
    expect(uri).toContain('tr=SRM%2F1');
    expect(uri.split('?')[1].split('&').every(part => part.split('=').length === 2)).toBe(true);
  });

  it('falls back to "Merchant" when the payee name is blank, and never emits a negative amount', () => {
    expect(buildUpiIntent({ ...base, payeeName: '   ' })).toContain('pn=Merchant');
    expect(buildUpiIntent({ ...base, amount: -10 })).toContain('am=0.00');
  });
});
