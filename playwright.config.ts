import { defineConfig } from '@playwright/test';

const url = 'http://localhost:4327/plugin-php-check/';
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  workers: 4,
  timeout: 60_000,
  use: { baseURL: url },
  webServer: { command: 'npx vite preview --port 4327 --strictPort', url },
});
