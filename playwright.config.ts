import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end tests for the storefront and the admin console.
 *
 * Runs against a deployed URL by default (`BASE_URL`), and against a local production build when `BASE_URL` points at localhost.
 * Writes are real: the checkout spec places one cash-on-delivery order with a throwaway customer, and `scripts/e2e-cleanup.mjs`
 * removes that order, restores the stock it decremented and deletes the customer.
 */
export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list'], ['html', { outputFolder: 'e2e-report', open: 'never' }]],
  use: {
    baseURL: process.env.BASE_URL ?? 'https://srm-moda.vercel.app',
    channel: 'chrome',
    // Reveals, the pointer dot and Lenis all react to this, which keeps navigation deterministic in the tests.
    reducedMotion: 'reduce',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    viewport: { width: 1440, height: 900 },
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    { name: 'mobile', use: { ...devices['Pixel 5'] }, testMatch: /responsive\.spec\.ts/ },
  ],
});
