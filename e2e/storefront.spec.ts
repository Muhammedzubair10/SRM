import { expect, test } from '@playwright/test';

test.describe('storefront browsing', () => {
  test('home renders the hero, the Luxe strip, the category index and the product grids', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('h1')).toBeVisible();
    await expect(page.locator('.hero-content').first()).toBeVisible();
    await expect(page.locator('.luxe-strip-item')).not.toHaveCount(0);
    await expect(page.locator('.category-row')).toHaveCount(8);
    await expect(page.locator('.product-card')).not.toHaveCount(0);
    await expect(page.locator('.site-footer')).toBeVisible();
  });

  test('header routes each reach a real page', async ({ page }) => {
    await page.goto('/');
    for (const [label, path] of [['New in', '/collections/new-arrivals'], ['Shop all', '/collections/all'], ['Best sellers', '/collections/best-sellers']]) {
      await page.getByRole('navigation', { name: 'Shop' }).getByRole('link', { name: label }).click();
      await expect(page).toHaveURL(new RegExp(path.replace('/', '\\/')));
      await expect(page.locator('h1')).toBeVisible();
    }
  });

  test('collection sorting and filtering change the grid', async ({ page }) => {
    await page.goto('/collections/all');
    const cards = page.locator('.collection-products .product-card');
    const original = await cards.count();
    expect(original).toBeGreaterThan(0);

    await page.getByLabel('Sort products').selectOption('price-low');
    const prices = await page.locator('.product-price-row strong').allTextContents();
    const numbers = prices.map(text => Number(text.replace(/[^\d.]/g, '')));
    expect(numbers).toEqual([...numbers].sort((a, b) => a - b));

    await page.getByRole('button', { name: /filters/i }).click();
    await expect(page.locator('.filter-panel')).toBeVisible();
    await page.locator('.filter-size-options button').first().click();
    await page.getByRole('button', { name: /show \d+ pieces/i }).click();
    await expect(page.locator('.filter-panel')).toBeHidden();
    expect(await cards.count()).toBeLessThanOrEqual(original);
  });

  test('collection search narrows the results', async ({ page }) => {
    await page.goto('/collections/all');
    const before = await page.locator('.collection-products .product-card').count();
    await page.getByLabel('Search this collection').fill('hoodie');
    await expect(page.locator('.collection-products .product-card')).not.toHaveCount(before);
  });

  test('product page: gallery, size selection, accordions and delivery check', async ({ page }) => {
    await page.goto('/collections/all');
    await page.locator('.product-card-name').first().click();
    await expect(page).toHaveURL(/\/products\//);
    await expect(page.locator('.product-gallery')).toBeVisible();

    const add = page.locator('.add-to-bag-button');
    await page.locator('.size-options button:not([disabled])').first().click();
    await expect(add).toBeEnabled();

    // "Description & fit" is open by default; opening a sibling closes it.
    await expect(page.locator('.product-accordion.open .accordion-content').first()).toBeVisible();
    await page.locator('.product-accordion button').nth(1).click();
    await expect(page.locator('.product-accordion.open .accordion-content').first()).toBeVisible();

    await page.locator('#delivery-pin').fill('560001');
    await page.locator('.pin-input-row button').click();
    await expect(page.locator('.delivery-response')).toBeVisible();
  });

  test('search page and overlay return matches', async ({ page }) => {
    await page.goto('/search?q=tee');
    await expect(page.locator('.product-card').first()).toBeVisible();

    await page.goto('/');
    await page.getByRole('button', { name: 'Search' }).click();
    const input = page.locator('.search-field-large input');
    await expect(input).toBeVisible();
    await input.fill('hoodie');
    await input.press('Enter');
    await expect(page).toHaveURL(/\/search\?q=hoodie/);
  });

  test('every footer destination answers', async ({ page, request }) => {
    await page.goto('/');
    const hrefs = await page.locator('.site-footer a[href^="/"]').evaluateAll(anchors => [...new Set(anchors.map(anchor => anchor.getAttribute('href') ?? ''))]);
    for (const href of hrefs) {
      const response = await request.get(href);
      expect(response.status(), `${href} should not 404`).toBe(200);
    }
  });

  test('an unknown product shows the not-found page', async ({ page }) => {
    const response = await page.goto('/products/this-product-does-not-exist');
    expect(response?.status()).toBe(404);
  });
});
