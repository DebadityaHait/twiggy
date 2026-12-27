import { defineConfig } from '@playwright/test';
if (!process.env.TWIGGY_URL) throw Error('Set TWIGGY_URL to your own deployment.');
export default defineConfig({
  testDir: '../tests/browser',
  testMatch: ['app.spec.ts', 'voice.spec.ts'],
  grep: /sign up, order by chat|friends join from the link|order without touching the screen|a phone: the cart opens/,
  timeout: 270000,
  expect: { timeout: 20000 },
  workers: 1,
  use: {
    baseURL: process.env.TWIGGY_URL,
    channel: process.env.BROWSER_CHANNEL ?? 'msedge',
    locale: 'en-IN',
    timezoneId: 'Asia/Kolkata',
  },
});
