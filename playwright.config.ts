import { defineConfig, devices } from '@playwright/test';

const PORT = Number(process.env.PLAYWRIGHT_PORT ?? 4321);
const inCI = Boolean(process.env.CI);

// End-to-end tests run against the BUILT site (astro build + astro preview),
// the same static files Netlify serves.
export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: inCI, // a stray test.only fails the CI run instead of skipping everything else
  retries: inCI ? 2 : 0,
  workers: inCI ? 2 : undefined,
  reporter: inCI ? [['github'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure'
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', use: { ...devices['Pixel 7'] } }
  ],
  webServer: {
    command: `npm run build && npm run preview -- --port ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !inCI,
    timeout: 120_000
  }
});
