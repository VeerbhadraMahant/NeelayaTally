import { defineConfig } from '@playwright/test'

// Uses the Chrome that is already installed. The app runs on made-up data (e2e/fake.html);
// only the offline check uses the built app.
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  workers: 4,
  timeout: 45_000,
  use: { channel: 'chrome', timezoneId: 'Asia/Kolkata', locale: 'en-IN' },
  projects: [
    { name: 'phone', use: { viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true } },
    { name: 'desktop', use: { viewport: { width: 1280, height: 800 } } },
  ],
  webServer: [
    { command: 'npx vite --port 5199 --strictPort', port: 5199, reuseExistingServer: true },
    { command: 'npm run build && npx vite preview --port 5197 --strictPort', port: 5197 },
  ],
})
