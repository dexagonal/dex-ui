import { defineConfig } from '@playwright/test'
const external = process.env.DEX_URL
export default defineConfig({
  testDir: 'tests/browser',
  timeout: 23000,
  expect: { timeout: 4000 },
  workers: 2,
  reporter: 'list',
  use: {
    baseURL: external || 'http://127.0.0.1:49107/',
    viewport: { width: 1380, height: 884 },
    colorScheme: 'light',
    trace: 'retain-on-failure',
  },
  webServer: external
    ? undefined
    : {
        command: 'npm exec -- vite preview examples/web --host 127.0.0.1 --port 49107 --strictPort',
        url: 'http://127.0.0.1:49107/',
        reuseExistingServer: !process.env.CI,
      },
  projects: ['chromium', 'webkit', 'firefox'].map((browserName) => ({
    name: browserName,
    use: { browserName },
  })),
})
