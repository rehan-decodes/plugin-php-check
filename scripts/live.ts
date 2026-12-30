// One real run against WordPress.org, with times. Not part of the tests, because it needs the network.
// npm run build && node scripts/live.ts
import { chromium } from '@playwright/test';
import { preview } from 'vite';

const TEN = ['classic-editor', 'contact-form-7', 'akismet', 'wordpress-seo', 'woocommerce', 'duplicate-post', 'really-simple-ssl', 'wp-super-cache', 'tablepress', 'regenerate-thumbnails'];
const MORE = ['elementor', 'jetpack', 'wordfence', 'updraftplus', 'litespeed-cache', 'wpforms-lite', 'all-in-one-seo-pack', 'google-site-kit', 'google-analytics-for-wordpress', 'mailchimp-for-wp',
  'advanced-custom-fields', 'better-search-replace', 'redirection', 'wp-mail-smtp', 'autoptimize', 'w3-total-cache', 'limit-login-attempts-reloaded', 'custom-post-type-ui', 'loginizer', 'duplicator',
  'ninja-forms', 'smart-slider-3', 'wp-optimize', 'ewww-image-optimizer', 'wp-smushit', 'shortcodes-ultimate', 'cookie-notice', 'cookie-law-info', 'complianz-gdpr', 'polylang',
  'the-events-calendar', 'bbpress', 'buddypress', 'nextgen-gallery', 'health-check', 'wp-file-manager', 'user-role-editor', 'query-monitor', 'wp-crontrol', 'classic-widgets',
  'hello-dolly', 'wordpress-importer', 'wps-hide-login', 'wp-fastest-cache', 'seo-by-rank-math', 'code-snippets', 'wp-gdpr-compliance', 'a-plugin-that-does-not-exist', 'broken-link-checker', 'svg-support'];

const server = await preview({ preview: { port: 4340 } });
const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 1200, height: 900 } })).newPage();
const url = server.resolvedUrls!.local[0]!;
const time = async (name: string, work: () => Promise<unknown>) => {
  const t = performance.now();
  await work();
  console.log(`${name}: ${((performance.now() - t) / 1000).toFixed(1)} s`);
};
const check = async (slugs: string[]) => {
  await page.getByLabel('Plugin list').fill(slugs.join('\n'));
  await page.getByRole('button', { name: 'Check my plugins' }).click();
  await page.getByText(`${slugs.length} plugins checked, `).waitFor({ timeout: 60_000 });
};

await page.goto(url);
await time('Ten plugins, from the press to the full table', () => check(TEN));
console.log((await page.locator('tbody tr').allInnerTexts()).map((t) => `  ${t.replace(/\s+/g, ' ')}`).join('\n'));
for (const [name, slug] of [['Classic Editor, first scan', 'classic-editor'], ['Classic Editor, second scan', 'classic-editor'], ['Akismet', 'akismet'], ['Contact Form 7', 'contact-form-7']] as const) {
  await time(name, async () => {
    await page.locator(`tr[data-slug="${slug}"] button`).click();
    await page.locator('.scanning').waitFor();
    await page.locator('.scanning').waitFor({ state: 'detached', timeout: 60_000 });
  });
  console.log(`  ${(await page.locator(`tr[data-slug="${slug}"] + tr.detail`).innerText()).replace(/\s+/g, ' ')}`);
}
await time('A dropped zip', async () => {
  await page.locator('#zip').setInputFiles('e2e/fixtures/broken-plugin.zip');
  await page.locator('.zip', { hasText: '1 error and 4 warnings' }).waitFor({ timeout: 30_000 });
});
await time('Sixty plugins', () => check([...TEN, ...MORE]));
console.log('  ' + JSON.stringify((await page.locator('.badge').allInnerTexts()).reduce<Record<string, number>>((a, t) => ({ ...a, [t]: (a[t] ?? 0) + 1 }), {})));
console.log(`  printed: ${(await page.pdf({ format: 'A4' })).toString('latin1').match(/\/Type\s*\/Page\b/g)?.length} A4 pages`);
await browser.close();
await server.close();
process.exit(0);
