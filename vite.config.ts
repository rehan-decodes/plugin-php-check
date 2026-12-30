import { defineConfig } from 'vitest/config';

// Added to the built page only: the dev server needs a socket for live reload.
const POLICY = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "connect-src 'self' https://api.wordpress.org https://downloads.wordpress.org https://endoflife.date",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

// The PHP package can load PHP's intl extension. The scanner never does, so 13 MB stay out.
const noIntl = {
  name: 'no-intl',
  enforce: 'pre' as const,
  resolveId: (id: string) => (id.includes('intl.so') ? '\0no-intl' : null),
  load: (id: string) => (id === '\0no-intl' ? "export default ''" : null),
};

export default defineConfig({
  base: '/plugin-php-check/',
  assetsInclude: ['**/*.so', '**/*.la'],
  worker: { format: 'es', plugins: () => [noIntl] },
  optimizeDeps: { exclude: ['@php-wasm/web-8-3'], include: ['@php-wasm/universal', '@php-wasm/util', 'fflate', 'wasm-feature-detect'] },
  build: { target: 'es2023', assetsInlineLimit: 0, modulePreload: { polyfill: false } },
  plugins: [
    {
      name: 'content-security-policy',
      apply: 'build',
      transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: POLICY }, injectTo: 'head-prepend' }],
    },
  ],
  test: { include: ['tests/**/*.test.ts'], testTimeout: 30_000 },
});
