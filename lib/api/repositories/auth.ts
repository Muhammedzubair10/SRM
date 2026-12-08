import type { Caller } from '@/lib/api/http';
import { accountSchema, passwordResetResultSchema, customerSchema, otpRequestResponseSchema, savedAddressListSchema, savedAddressSchema, sessionSchema, type SavedAddressInput } from '@/lib/api/schemas';

export const authRepository = (call: Caller) => ({
  /** Creates an account with a name, address and password, and signs in. */
  signup: (input: { name: string; email: string; password: string }) => call('/auth/signup', accountSchema, { method: 'POST', body: input }),
  /** Signs in with an address and password. */
  login: (input: { email: string; password: string }) => call('/auth/login', accountSchema, { method: 'POST', body: input }),
  /** Always resolves; the server does not reveal whether the address has an account. */
  forgotPassword: (email: string) => call('/auth/password/forgot', passwordResetResultSchema, { method: 'POST', body: { email } }),
  resetPassword: (input: { token: string; password: string }) => call('/auth/password/reset', passwordResetResultSchema, { method: 'POST', body: input }),
  /** Verifies the Google ID token server-side and starts (or creates) the customer session. */
  googleSignIn: (credential: string) => call('/auth/google', sessionSchema, { method: 'POST', body: { credential } }),
  /** Sends a numeric sign-in code to the address. Always accepted; unknown addresses simply create a customer after verification. */
  requestOtp: (email: string) => call('/auth/otp/request', otpRequestResponseSchema, { method: 'POST', body: { email } }),
  verifyOtp: (input: { requestId: string; email: string; code: string }) => call('/auth/otp/verify', sessionSchema, { method: 'POST', body: input }),
  logout: () => call('/auth/logout', null, { method: 'POST' }),
  /** Rejects with a 401 ApiError when nobody is signed in. */
  /** Sets the name on the signed-in account (used to finish a Google sign-up). */
  updateName: (name: string) => call('/me', customerSchema, { method: 'PATCH', body: { name } }),
  me: (signal?: AbortSignal, options: { forwardCookies?: boolean } = {}) => call('/me', customerSchema, { signal, retries: 0, forwardCookies: options.forwardCookies, revalidate: false }),
  addresses: {
    list: () => call('/me/addresses', savedAddressListSchema, { retries: 0 }),
    create: (address: SavedAddressInput) => call('/me/addresses', savedAddressSchema, { method: 'POST', body: address }),
    remove: (id: string) => call(`/me/addresses/${encodeURIComponent(id)}`, null, { method: 'DELETE' }),
  },
});
