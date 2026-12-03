import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

/** Phone-only checks: the bottom bar, no horizontal overflow, and the product page's sticky purchase bar. */
test.describe('phone layout', () => {
  for (const route of ['/', '/collections/all', '/products/essential-black-tee', '/bag', '/login', '/search?q=tee']) {
    test(`${route} has no horizontal overflow`, async ({ page }) => {
      await page.goto(route);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow).toBeLessThanOrEqual(1);
    });
  }

  test('the bottom bar carries the five destinations', async ({ page }) => {
    await page.goto('/');
    const nav = page.locator('.mobile-bottom-nav');
    await expect(nav).toBeVisible();
    await expect(nav.getByRole('link')).toHaveCount(5);
    await nav.getByRole('link', { name: /shop/i }).click();
    await expect(page).toHaveURL(/\/collections\/all/);
  });

  test('the product page keeps its purchase bar on screen', async ({ page }) => {
    await page.goto('/products/essential-black-tee');
    await expect(page.locator('.mobile-sticky-buy')).toBeVisible();
    await page.locator('.size-options button:not([disabled])').first().click();
    await expect(page.locator('.mobile-sticky-add')).toBeEnabled();
  });

  test('the nav routes are hidden on a phone and the actions remain', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.desktop-nav')).toBeHidden();
    await expect(page.locator('.header-actions')).toBeVisible();
  });
});
