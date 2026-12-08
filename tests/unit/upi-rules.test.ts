import { describe, expect, it } from 'vitest';
import { adminVerifyPaymentSchema, upiProofSubmissionSchema } from '@/lib/api/schemas';

describe('manual UPI rules', () => {
  it('refuses a reference that is not the 12-digit UPI number', () => {
    for (const bad of ['1234', '40231876451', '4023187645123', 'abcdefghijkl', 'submitted']) {
      expect(upiProofSubmissionSchema.safeParse({ utr: bad }).success, bad).toBe(false);
    }
    expect(upiProofSubmissionSchema.safeParse({ utr: '402318764512' }).success).toBe(true);
    expect(upiProofSubmissionSchema.parse({ utr: ' 4023 1876 4512 ' }).utr).toBe('402318764512');
  });

  it('requires the amount that arrived before a payment can be approved', () => {
    expect(adminVerifyPaymentSchema.safeParse({ decision: 'approve' }).data?.amountReceived).toBeUndefined();
    expect(adminVerifyPaymentSchema.parse({ decision: 'approve', amountReceived: 978 }).amountReceived).toBe(978);
    expect(adminVerifyPaymentSchema.safeParse({ decision: 'reject' }).success).toBe(true);
  });
});
