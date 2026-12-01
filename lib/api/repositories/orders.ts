import type { Caller } from '@/lib/api/http';
import { createOrderResponseSchema, orderListSchema, orderSchema, paymentSchema, returnSchema, upiInstructionsSchema, upiProofResultSchema, type CreateOrderRequest, type CreateReturnRequest } from '@/lib/api/schemas';

export const ordersRepository = (call: Caller) => ({
  /**
   * Creates an order from the server-side cart. The server re-prices everything; the browser sends
   * no amounts. `idempotencyKey` must be stable for one checkout attempt so retries cannot double-charge.
   */
  create: (request: CreateOrderRequest, idempotencyKey: string) =>
    call('/orders', createOrderResponseSchema, { method: 'POST', body: request, idempotencyKey }),
  /** Reads an order using the lookup token returned by `create` (guest checkout) or the customer session. */
  get: (orderId: string, lookupToken?: string) =>
    call(`/orders/${encodeURIComponent(orderId)}`, orderSchema, { query: { token: lookupToken }, revalidate: false }),
  /** Completes SDK-based payments. The server verifies the signature with the provider â€“ never trust the browser. */
  verifyPayment: (paymentId: string, payload: Record<string, unknown>) =>
    call(`/payments/${encodeURIComponent(paymentId)}/verify`, paymentSchema, { method: 'POST', body: { payload } }),
  /** Customer/guest cancellation (before shipping). `lookupToken` authorises guests. */
  cancel: (orderId: string, reason: string, lookupToken?: string) =>
    call(`/orders/${encodeURIComponent(orderId)}/cancel`, orderSchema, { method: 'POST', body: { reason }, query: { token: lookupToken } }),
  requestReturn: (orderId: string, request: CreateReturnRequest, lookupToken?: string) =>
    call(`/orders/${encodeURIComponent(orderId)}/returns`, returnSchema, { method: 'POST', body: request, query: { token: lookupToken } }),
  listMine: (page = 1) => call('/me/orders', orderListSchema, { query: { page, pageSize: 20 } }),
  /** Scan-and-pay: the shop's VPA, this order's exact amount and the QR intent. */
  upiInstructions: (orderId: string, lookupToken?: string) =>
    call(`/orders/${encodeURIComponent(orderId)}/upi`, upiInstructionsSchema, { query: { token: lookupToken }, retries: 0, revalidate: false }),
  /** Scan-and-pay: the customer submits the UPI transaction reference, optionally with a screenshot. */
  submitUpi: (orderId: string, input: { utr: string; proofDataUrl?: string | null }, lookupToken?: string) =>
    call(`/orders/${encodeURIComponent(orderId)}/upi`, upiProofResultSchema, { method: 'POST', body: input, query: { token: lookupToken } }),
});
