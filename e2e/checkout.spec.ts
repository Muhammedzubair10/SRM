import { expect, test } from '@playwright/test';
import { ADMIN, createCustomer, loadCustomer, saveCustomer, testCustomer } from './support';

let orderNumber = '';

/** The spec makes its own account when the auth spec has not left one behind, so it can run on its own. */
test.beforeAll(async ({ request }) => {
  try {
    loadCustomer();
  } catch {
    const customer = testCustomer();
    const result = await createCustomer(request, customer);
    if (result.status !== 200) throw new Error(`could not create the fixture account: ${result.status}`);
    saveCustomer(customer);
  }
});

async function signIn(page: import('@playwright/test').Page) {
  const customer = loadCustomer();
  await page.goto('/login');
  await page.getByLabel('Email address').fill(customer.email);
  await page.locator('.auth-form input[type="password"]').fill(customer.password);
  await page.getByRole('button', { name: /^sign in/i }).click();
  await expect(page.locator('.auth-done h2')).toContainText(/welcome/i, { timeout: 30_000 });
}

async function fillCheckout(page: import('@playwright/test').Page) {
  await page.getByLabel('Full name').fill('E2E Shopper');
  await page.getByLabel('Mobile number').fill('9876543210');
  await page.getByLabel('Email address').fill(loadCustomer().email);
  await page.getByLabel('Pincode').fill('560001');
  await page.getByLabel('Address').fill('12 MG Road, near the metro station');
  await page.getByLabel('District / city').fill('Bengaluru');
  await page.locator('[data-checkout-field="state"]').selectOption({ label: 'Karnataka' });
}

test.describe.serial('checkout', () => {
  test('the delivery form validates before it will take a payment', async ({ page }) => {
    await signIn(page);
    await page.goto('/products/essential-black-tee');
    await page.locator('.size-options button:not([disabled])').first().click();
    await page.locator('.add-to-bag-button').click();
    await page.goto('/checkout');
    await expect(page.locator('.checkout-form-column')).toBeVisible({ timeout: 25_000 });

    await page.getByLabel('Mobile number').fill('12345');
    await page.getByLabel('Pincode').fill('12');
    await page.getByLabel('District / city').click();

    // Invalid fields keep the action closed on their own.
    await expect(page.locator('.checkout-place-order')).toBeDisabled();

    // With a valid form the only thing holding it closed is the consent box.
    await page.getByLabel('Mobile number').fill('9876543210');
    await page.getByLabel('Pincode').fill('560001');
    await page.getByLabel('District / city').fill('Bengaluru');
    await page.locator('[data-checkout-field="state"]').selectOption({ label: 'Karnataka' });
    await page.getByLabel('Full name').fill('E2E Shopper');
    await page.getByLabel('Email address').fill(loadCustomer().email);
    await page.getByLabel('Address').fill('12 MG Road, near the metro station');
    await expect(page.locator('.checkout-place-order')).toBeDisabled();

    await page.locator('.checkout-terms input[type=checkbox]').click();
    await expect(page.locator('.checkout-place-order')).toBeEnabled();
  });

  test('a cash-on-delivery order goes through and shows a confirmation', async ({ page }) => {
    await signIn(page);
    await page.goto('/products/essential-black-tee');
    await page.locator('.size-options button:not([disabled])').first().click();
    await page.locator('.add-to-bag-button').click();
    await page.goto('/checkout');
    await expect(page.locator('.checkout-form-column')).toBeVisible({ timeout: 25_000 });

    await fillCheckout(page);
    await page.getByRole('button', { name: /cash on delivery/i }).click();
    await page.locator('.checkout-terms input[type=checkbox]').check();
    await page.locator('.checkout-place-order').click();

    await expect(page).toHaveURL(/\/order-confirmation/, { timeout: 40_000 });
    await expect(page.getByText(/SRM-\d+/)).toBeVisible({ timeout: 20_000 });
    orderNumber = (await page.getByText(/SRM-\d+/).first().textContent())?.trim() ?? '';
    test.info().annotations.push({ type: 'order', description: orderNumber });
  });

  test('the account page lists the order it just placed', async ({ page }) => {
    expect(orderNumber, 'the previous test must have created an order').not.toBe('');
    await signIn(page);
    await page.goto('/account');
    await expect(page.getByText(orderNumber, { exact: false })).toBeVisible({ timeout: 20_000 });
  });
});

test.describe.serial('admin console', () => {
  test('the owner signs in once and every console page loads', async ({ page }) => {
    await page.goto('/admin/login');
    await page.getByLabel(/email/i).fill(ADMIN.email);
    await page.locator('input[type="password"]').fill(ADMIN.password);
    await page.getByRole('button', { name: /sign in/i }).click();
    await expect(page.locator('h1')).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('.admin-card').first()).toBeVisible({ timeout: 25_000 });

    for (const path of ['/admin/orders', '/admin/customers', '/admin/products', '/admin/payments', '/admin/content', '/admin/settings']) {
      await page.goto(path);
      await expect(page.locator('.admin-card').first()).toBeVisible({ timeout: 25_000 });
      await expect(page.locator('.admin-error')).toHaveCount(0);
    }
  });
});
