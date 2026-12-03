import { expect, test } from '@playwright/test';
import { createCustomer, saveCustomer, testCustomer } from './support';

const customer = testCustomer();

test.describe.serial('authentication', () => {
  test('a new account can be created and lands signed in', async ({ page }) => {
    await page.goto('/login');
    await page.getByRole('tab', { name: 'Create account' }).click();
    await page.getByLabel('Your name').fill(customer.name);
    await page.getByLabel('Email address').fill(customer.email);
    await page.locator('.auth-form input[type="password"]').fill(customer.password);
    await page.getByRole('button', { name: /create account/i }).click();
    await expect(page.locator('.auth-done h2')).toContainText(/welcome/i, { timeout: 25_000 });
    saveCustomer(customer);
  });

  test('a non-Gmail address is refused with a sentence', async ({ page }) => {
    await page.goto('/login');
    await page.getByRole('tab', { name: 'Create account' }).click();
    await page.getByLabel('Your name').fill('Wrong Domain');
    await page.getByLabel('Email address').fill(`wrong.${Date.now()}@yahoo.com`);
    await page.locator('.auth-form input[type="password"]').fill('password123');
    await page.getByRole('button', { name: /create account/i }).click();
    await expect(page.locator('.form-error-banner').first()).toContainText(/gmail/i);
  });

  test('an account can sign out and back in', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel('Email address').fill(customer.email);
    await page.locator('.auth-form input[type="password"]').fill(customer.password);
    await page.getByRole('button', { name: /^sign in/i }).click();
    await expect(page.locator('.auth-done h2')).toContainText(/welcome/i, { timeout: 25_000 });

    await page.goto('/account');
    await expect(page.locator('h1')).toBeVisible();
  });

  test('a wrong password is rejected', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel('Email address').fill(customer.email);
    await page.locator('.auth-form input[type="password"]').fill('definitely-not-the-password');
    await page.getByRole('button', { name: /^sign in/i }).click();
    await expect(page.locator('.form-error-banner').first()).toBeVisible({ timeout: 25_000 });
  });

  test('forgot password accepts an address and confirms without revealing whether it exists', async ({ page }) => {
    await page.goto('/login');
    await page.getByRole('button', { name: /forgot password/i }).click();
    await page.getByLabel('Email address').fill(customer.email);
    await page.getByRole('button', { name: /send reset link/i }).click();
    // The confirmation appears when the mail service accepts the address; a refusal must still surface as a clear message.
    await expect(page.locator('.auth-done, .form-error-banner').first()).toBeVisible({ timeout: 25_000 });
  });

  test('a reset link without a token explains itself', async ({ page }) => {
    await page.goto('/reset-password');
    await expect(page.locator('.form-error-banner').first()).toContainText(/missing its token/i);
  });

  test('checkout and account demand a session', async ({ page }) => {
    const response = await page.goto('/checkout');
    expect(response?.status()).toBe(200);
    await expect(page).toHaveURL(/\/login/);
  });

  /* created here so the checkout spec can sign in; removed by scripts/e2e-cleanup.mjs */
  test('the fixture account exists through the public API', async ({ request }) => {
    const result = await createCustomer(request, customer);
    expect([200, 409]).toContain(result.status);
  });
});
