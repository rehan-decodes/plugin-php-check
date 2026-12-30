import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { type Page, expect, test } from '@playwright/test';
import { strToU8, zipSync } from 'fflate';

const BROKEN = 'e2e/fixtures/broken-plugin.zip';
const saved = JSON.parse(readFileSync('tests/fixtures/plugin-information.json', 'utf8')) as Record<string, unknown>;
const zipOf = (files: Record<string, string>) => ({ name: 'made.zip', mimeType: 'application/zip', buffer: Buffer.from(zipSync(Object.fromEntries(Object.entries(files).map(([n, t]) => [n, strToU8(t)])))) });
const slow = (files: number) => zipOf(Object.fromEntries(Array.from({ length: files }, (_, i) => [`slow/f${i}.php`, `<?php\n${'if ( $a ) { $b = array( 1, 2, 3 ); echo strlen( $c ); }\n'.repeat(400)}`])));

/** WordPress.org and endoflife.date with saved answers. Anything else outside is an error. */
async function open(page: Page, facts: (slug: string) => unknown = (s) => saved[s] ?? { error: 'Plugin not found.' }) {
  const outside: string[] = [];
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.route((u) => u.hostname !== 'localhost', (route) => {
    const url = new URL(route.request().url());
    outside.push(url.href);
    if (url.hostname === 'api.wordpress.org') {
      const answer = Object.fromEntries(url.searchParams.getAll('request[slugs][]').map((s) => [s, facts(s)]));
      return Object.values(answer).includes('down') ? route.abort() : route.fulfill({ json: answer, headers: { 'access-control-allow-origin': '*' } });
    }
    if (url.hostname === 'downloads.wordpress.org') return route.fulfill({ path: BROKEN, headers: { 'access-control-allow-origin': '*' } });
    return route.abort();
  });
  await page.goto('./');
  return { outside, errors };
}
const check = async (page: Page, list: string) => {
  await page.getByLabel('Plugin list').fill(list);
  await page.getByRole('button', { name: 'Check my plugins' }).click();
};

test('sample list, facts, scan, order and CSV', async ({ page }) => {
  const { outside, errors } = await open(page);
  expect(outside).toEqual([]);
  await page.getByRole('button', { name: 'Use the sample list' }).click();
  await page.getByRole('button', { name: 'Check my plugins' }).click();
  await expect(page.getByText('3 plugins checked')).toBeVisible();
  const row = (slug: string) => page.locator(`tr[data-slug="${slug}"]`);
  await expect(row('classic-editor')).toContainText('Update before PHP');
  await expect(row('contact-form-7')).toContainText('Update after PHP');
  await expect(row('my-custom-plugin')).toContainText('Ask or scan its zip');

  await page.getByRole('button', { name: 'Scan Contact Form 7' }).click();
  const result = page.locator('.facts .result');
  await expect(result).toContainText('1 error and 4 warnings found for PHP 8.5', { timeout: 30_000 });
  await expect(result.locator('li.error').first()).toContainText('create_function()');
  await expect(result.locator('li.error').first()).toContainText('price-labels/includes/labels.php line 6');
  await expect(result).toContainText('price-labels/price-labels.php line 10');
  await expect(page.locator('.steps')).toContainText('Scan of version 1.4.2: 1 error and 4 warnings');
  await expect(page.getByRole('button', { name: 'Scan Contact Form 7' })).toBeFocused();

  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download CSV' }).click()]);
  expect(file.suggestedFilename()).toBe('php-8.2-to-8.5-plugins.csv');
  expect(readFileSync(await file.path(), 'utf8').trim().split('\r\n')).toHaveLength(4);
  expect(errors).toEqual([]);
});

test('a dropped zip is scanned, and nothing leaves the browser', async ({ page }) => {
  const { outside } = await open(page);
  const all: { url: string; method: string }[] = [];
  page.context().on('request', (r) => all.push({ url: r.url(), method: r.method() }));
  await page.locator('#zip').setInputFiles(BROKEN);
  await expect(page.locator('.zip')).toContainText('1 error and 4 warnings found for PHP 8.5', { timeout: 30_000 });
  expect(outside).toEqual([]);
  expect(all.filter((r) => r.method !== 'GET' || !r.url.startsWith('http://localhost:4327/plugin-php-check/'))).toEqual([]);
  expect(all.length).toBeGreaterThan(2); // PHP and the rules were seen, so the check above was looking
});

test('a real drop works, and its result reaches the same plugin in the list', async ({ page }) => {
  await open(page);
  await check(page, 'price-labels,active,none,1.4.2');
  await expect(page.getByText('1 plugin checked')).toBeVisible();
  const data = await page.evaluateHandle((b64) => {
    const t = new DataTransfer();
    t.items.add(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], 'price-labels.zip'));
    return t;
  }, readFileSync(BROKEN, 'base64'));
  await page.locator('.drop').dispatchEvent('drop', { dataTransfer: data });
  await expect(page.locator('.facts .result')).toContainText('1 error and 4 warnings', { timeout: 30_000 });
  await expect(page.locator('.steps')).toContainText('Scan of version 1.4.2');
});

test('zips that are refused say why', async ({ page }) => {
  await open(page);
  for (const [zip, text] of [
    [zipOf({ 'x/x.php': '<?php', '../evil.php': '<?php' }), 'unsafe file path'],
    [zipOf({ 'x/readme.txt': 'hi' }), 'no PHP files'],
    [{ name: 'x.zip', mimeType: 'application/zip', buffer: Buffer.from('hello') }, 'could not be opened as a zip'],
    [{ name: 'big.zip', mimeType: 'application/zip', buffer: Buffer.alloc(31 * 1024 * 1024) }, 'larger than 30 MB'],
  ] as const) {
    await page.locator('#zip').setInputFiles(zip);
    await expect(page.locator('.zips [role=alert]')).toContainText(text);
  }
});

test('the page answers during a scan, Stop works, and a second scan runs', async ({ page }) => {
  await open(page);
  await page.locator('#zip').setInputFiles(slow(60));
  await expect(page.locator('.file')).toContainText('of 60', { timeout: 30_000 });
  const t = Date.now();
  await page.getByLabel('You want').selectOption('8.4');
  await expect(page.getByText('PHP 8.4: security fixes')).toBeVisible();
  expect(Date.now() - t).toBeLessThan(1000);
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(page.locator('.zips')).toContainText('Stopped. This scan has no result.');
  await page.locator('#zip').setInputFiles(BROKEN);
  await expect(page.locator('.zip').first()).toContainText('1 error and 3 warnings found for PHP 8.4', { timeout: 30_000 });
});

test('a very long line, and code that shows text on the page as text', async ({ page }) => {
  await open(page);
  await page.locator('#zip').setInputFiles(zipOf({
    'x/x.php': `<?php\n/* Plugin Name: <img src=x onerror="document.title='ran'"> */\n$a = '${'z'.repeat(400_000)}'; $b = (integer) $a;`,
    'x/<img src=x onerror=alert(1)>.php': '<?php utf8_encode( $a );',
  }));
  await expect(page.locator('.zip')).toContainText('2 warnings', { timeout: 30_000 });
  await expect(page.locator('.zip')).toContainText('<img src=x');
  expect(await page.locator('.zip img').count()).toBe(0);
  expect(await page.title()).not.toBe('ran');
});

test('a file too big for the memory gives the installed scanners, not a result', async ({ page }) => {
  await open(page);
  await page.locator('#zip').setInputFiles(zipOf({ 'x/x.php': `<?php\n${'$a=1;'.repeat(2_000_000)}` }));
  const alert = page.locator('.zips [role=alert]');
  await expect(alert).toContainText('too large for the browser', { timeout: 50_000 });
  await expect(alert.getByRole('link')).toHaveCount(2);
  await page.locator('#zip').setInputFiles(BROKEN);
  await expect(page.locator('.zip').first()).toContainText('1 error and 4 warnings', { timeout: 30_000 });
});

test('unread lines, an empty list, a downgrade, and WordPress.org being down', async ({ page }) => {
  let down = true;
  await open(page, (s) => (down ? 'down' : saved[s]));
  await check(page, '');
  await expect(page.locator('.problem')).toContainText('Paste a list first');
  await check(page, 'classic-editor\n<b>?</b>\n***');
  await expect(page.locator('.unread')).toContainText('2 lines could not be read');
  await expect(page.locator('.unread')).toContainText('Line 2: <b>?</b>');
  await expect(page.locator('.status')).toContainText('did not answer for 1 of 1 plugins. Your list is still here.');
  await expect(page.locator('tr[data-slug="classic-editor"]')).toContainText('Not checked');
  down = false;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.locator('.status')).toContainText('1 plugin checked');
  await page.getByLabel('You want').selectOption('7.4');
  await page.getByRole('button', { name: 'Check my plugins' }).click();
  await expect(page.locator('.problem')).toContainText('downgrade');
});

test('200 plugins go out in batches of 50', async ({ page }) => {
  const { outside } = await open(page);
  await check(page, Array.from({ length: 200 }, (_, i) => `plugin-${i}`).join('\n'));
  await expect(page.getByText('200 plugins checked')).toBeVisible();
  const batches = outside.filter((u) => u.includes('api.wordpress.org')).map((u) => new URL(u).searchParams.getAll('request[slugs][]').length);
  expect(batches).toEqual([50, 50, 50, 50]);
});

test('no accessibility faults, nothing wider than a phone, and the print shows only the order', async ({ page }) => {
  await open(page);
  await check(page, 'name,status,update,version\nclassic-editor,active,none,1.6.7\nwp-gdpr-compliance,active,none,2.0\ncontact-form-7,active,available,6.1.4\nmine,active,none,1\n???,a');
  await expect(page.getByText('4 plugins checked')).toBeVisible();
  await page.locator('#zip').setInputFiles(BROKEN);
  await expect(page.locator('.zip')).toContainText('1 error', { timeout: 30_000 });
  for (const width of [1200, 360]) {
    await page.setViewportSize({ width, height: 800 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    expect((await new AxeBuilder({ page }).analyze()).violations.map((v) => `${v.id}: ${v.nodes[0]!.html}`)).toEqual([]);
  }
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.steps')).toBeVisible();
  for (const hidden of ['#list', '.facts', '#h-zip', 'footer', '.actions']) await expect(page.locator(hidden).first()).toBeHidden();
});
