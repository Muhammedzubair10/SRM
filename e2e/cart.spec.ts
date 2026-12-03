import { expect, test } from '@playwright/test';

async function addFirstProduct(page: import('@playwright/test').Page) {
  await page.goto('/collections/all');
  await page.locator('.product-card-name').first().click();
  await page.locator('.size-options button:not([disabled])').first().click();
  await page.locator('.add-to-bag-button').click();
  await page.goto('/bag');
  await expect(page.locator('.bag-item')).toHaveCount(1);
}

test.describe('bag', () => {
  test('add, increase, decrease and remove, with totals that follow', async ({ page }) => {
    await page.evaluate(() => undefined).catch(() => undefined);
    await page.goto('/bag');
    // start from a clean bag: remove anything left over from an earlier run
    for (let guard = 0; guard < 5; guard++) {
      const remove = page.locator('.bag-item .remove-item').first();
      if (!(await remove.count())) break;
      await remove.click();
      await page.waitForTimeout(1200);
    }

    await addFirstProduct(page);
    const qty = page.locator('.quantity-control');
    const subtotal = page.locator('.summary-line strong').first();
    const total = page.locator('.summary-total strong');

    await expect(qty).toContainText('1');
    const single = await subtotal.textContent();
    const singleTotal = await total.textContent();

    await page.getByRole('button', { name: 'Increase quantity' }).click();
    await expect(qty).toContainText('2', { timeout: 15_000 });
    expect(await subtotal.textContent()).not.toBe(single);
    expect(await total.textContent()).not.toBe(singleTotal);

    await page.getByRole('button', { name: 'Decrease quantity' }).click();
    await expect(qty).toContainText('1', { timeout: 15_000 });
    await expect(subtotal).toHaveText(single ?? '');

    await page.locator('.bag-item .remove-item').click();
    await expect(page.locator('.empty-bag')).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('h1')).toContainText('Your bag (0)');
  });

  test('the empty bag offers a way back into the catalogue and the wishlist', async ({ page }) => {
    await page.goto('/bag');
    for (let guard = 0; guard < 5; guard++) {
      const remove = page.locator('.bag-item .remove-item').first();
      if (!(await remove.count())) break;
      await remove.click();
      await page.waitForTimeout(1200);
    }
    const empty = page.locator('.empty-bag');
    await expect(empty).toBeVisible();
    await expect(empty.getByRole('link', { name: /new arrivals/i })).toHaveAttribute('href', '/collections/new-arrivals');
    await expect(empty.getByRole('link', { name: /wishlist/i })).toHaveAttribute('href', '/wishlist');
  });

  test('the bag survives a reload', async ({ page }) => {
    await addFirstProduct(page);
    await page.reload();
    await expect(page.locator('.bag-item')).toHaveCount(1);
  });

  test('checkout is reachable from the bag', async ({ page }) => {
    await addFirstProduct(page);
    await page.locator('a[href="/checkout"], .checkout-button').first().click();
    await expect(page).toHaveURL(/\/(login|checkout)/, { timeout: 20_000 });
  });
});
