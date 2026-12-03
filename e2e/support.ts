/** Shared helpers: a throwaway customer created through the public API, and small utilities. */
import { readFileSync, writeFileSync } from 'node:fs';

export const BASE = process.env.BASE_URL ?? 'https://srm-moda.vercel.app';
export const ADMIN = { email: 'srm@gmail.com', password: 'srm@123' };

/** A fresh address per run, so repeated runs never collide and never touch an existing account. */
export function testCustomer(stamp = Date.now()) {
  return {
    name: 'E2E Shopper',
    email: `e2e.shopper.${stamp}@gmail.com`,
    password: `E2e-${String(stamp).slice(-6)}-9z`,
  };
}

async function csrf(context: import('@playwright/test').APIRequestContext) {
  const response = await context.get(`${BASE}/api/v1/csrf-token`);
  const body = await response.json();
  return body.token as string;
}

/** Creates the account through the same endpoint the sign-up form uses. */
export async function createCustomer(request: import('@playwright/test').APIRequestContext, customer: ReturnType<typeof testCustomer>) {
  const token = await csrf(request);
  const response = await request.post(`${BASE}/api/v1/auth/signup`, {
    headers: { 'x-csrf-token': token, origin: BASE },
    data: customer,
  });
  return { status: response.status(), body: response.ok() ? await response.json() : await response.text() };
}

/** The size a product actually has in stock, read from the product page. */
export async function firstAvailableSize(page: import('@playwright/test').Page) {
  const sizes = page.locator('.size-options button:not([disabled])');
  await sizes.first().waitFor();
  return sizes.first();
}

/** Where the fixture account is written, so the checkout spec and the cleanup script can find it. */
export const E2E_STATE = '.e2e-state.json';

export function saveCustomer(customer: { email: string; password: string; name: string }) {
  writeFileSync(E2E_STATE, JSON.stringify(customer, null, 2));
}

export function loadCustomer(): { email: string; password: string; name: string } {
  return JSON.parse(readFileSync(E2E_STATE, 'utf8'));
}
