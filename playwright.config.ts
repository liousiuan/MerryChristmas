import { defineConfig } from '@playwright/test'

const external = process.env.STUDIO_TEST_URL || process.env.WONDERLAND_TEST_URL
const baseURL = external || 'http://127.0.0.1:4178'
const channel = process.env.WONDERLAND_BROWSER || undefined

export default defineConfig({
  testDir: 'tests',
  testMatch: '*.spec.ts',
  timeout: 55000,
  expect: { timeout: 12000 },
  workers: 1,
  reporter: 'list',
  use: {
    baseURL, channel,
    viewport: { width: 1440, height: 900 },
    launchOptions: { args: ['--enable-unsafe-swiftshader', '--use-fake-device-for-media-stream'] },
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  webServer: external ? undefined : {
    command: 'npm run dev -- --host 127.0.0.1 --port 4178 --strictPort',
    url: baseURL, timeout: 25000, reuseExistingServer: true,
  },
})
