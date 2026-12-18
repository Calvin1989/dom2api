import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  expect: {
    timeout: 10_000,
  },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  webServer: {
    command: 'node demo/server.mjs',
    url: 'http://127.0.0.1:4174/',
    reuseExistingServer: !process.env.CI,
    env: { PORT: '4174' },
    timeout: 15_000,
  },
});
