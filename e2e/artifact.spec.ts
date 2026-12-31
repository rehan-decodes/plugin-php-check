import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { type Page, expect, test } from '@playwright/test';
import { strToU8, zipSync } from 'fflate';

const html = readFileSync('dist-artifact/index.html', 'utf8');
const links = (text: string) => [...new Set([...text.matchAll(/https?:\/\/[^"'\s)<]+/g)].map((m) => m[0]))].sort();
/** The right place of each plugin, in the order of the cards. */
const RIGHT = [
  ['Corner Gallery', 'Update before PHP'], ['Simple Menu Cards', 'Replace it first'], ['Tiny Forms', 'Up to date'], ['Booking Helper Pro', 'Ask or scan its zip'],
  ['Shop Labels', 'Update after PHP'], ['Price Board', 'Up to date'], ['Custom Footer', 'Ask or scan its zip'], ['Old Slider', 'Up to date'],
] as const;

/** A locked frame like the one a Claude artifact runs in: own origin, no other server, no clipboard. */
async function open(page: Page, theme?: 'light' | 'dark') {
  const asked: string[] = [];
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/*', (route) => {
    const url = route.request().url();
    if (url === 'https://viewer.test/')
      return route.fulfill({
        contentType: 'text/html',
        body: '<!doctype html><html lang="en"><title>Viewer</title><style>body{margin:0}iframe{border:0;width:100vw;height:100vh;display:block}</style><iframe title="Artifact" sandbox="allow-scripts allow-popups" src="https://page.test/"></iframe>',
      });
    if (url === 'https://page.test/')
      return route.fulfill({
        contentType: 'text/html',
        headers: { 'content-security-policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; font-src data:; img-src data: blob:" },
        body: theme ? html.replace('<html lang="en">', `<html lang="en" data-theme="${theme}">`) : html,
      });
    asked.push(url);
    return route.abort();
  });
  await page.goto('https://viewer.test/');
  const frame = page.frameLocator('iframe');
  await expect(frame.getByRole('heading', { level: 1 })).toBeVisible();
  const press = (name: string | RegExp) => frame.getByRole('button', { name }).click();
  return { frame, asked, errors, press };
}

test('one file: no other file, no storage, no download, no print, no AI, no PHP engine, no link that is not live', () => {
  expect(html).not.toMatch(/\b(?:fetch|XMLHttpRequest|WebSocket|Worker|WebAssembly|sendBeacon|localStorage|sessionStorage|indexedDB|window\.claude)\b/);
  expect(html).not.toMatch(/<a [^>]*\bdownload\b|<form\b|<link\b|http-equiv|\bprint\(/);
  expect(links(html)).toEqual(['https://rehanurrashid.com']);
  expect(html.match(/link added at launch/g)).toHaveLength(2);
  expect(html).not.toMatch(/[\u2013\u2014]/);
});

test('the build for after the launch has the links', ({}, info) => {
  const out = info.outputPath('live.html');
  execFileSync(process.execPath, ['scripts/artifact.ts', '--live', '--out', out]);
  const live = readFileSync(out, 'utf8');
  expect(links(live)).toEqual(['https://github.com/rehan-decodes/plugin-php-check', 'https://rehanurrashid.com', 'https://rehanurrashid.com/open-source/php-compatibility-checker/']);
  expect(live).not.toContain('added at launch');
  expect(live).toContain('Check your own list');
});

test('the warning and the clean result are what the real tool finds in this code', async ({ page }) => {
  const { frame, press } = await open(page);
  await press('3. One warning');
  const shown = frame.locator('.result');
  const old = await shown.innerText();
  await press('Show the fixed line');
  const fixed = await shown.innerText();
  expect(old).toContain('1 warning found for PHP 8.5');
  expect(old).toContain('old-slider/includes/captions.php line 46');
  expect(fixed).toContain('No known problems found for PHP 8.5. This is not a guarantee.');

  const code = (name: string) => readFileSync(`artifact/old-slider/${name}`, 'utf8');
  const newLine = (await frame.locator('.hit code').innerText()).trim();
  for (const [captions, expected] of [[code('includes/captions.php'), old], [code('includes/captions.php').replace(/\$text = utf8_encode.*/, () => newLine), fixed]] as const) {
    const tool = await page.context().newPage();
    await tool.goto('./');
    const zip = zipSync({ 'old-slider/old-slider.php': strToU8(code('old-slider.php')), 'old-slider/includes/captions.php': strToU8(captions) });
    await tool.locator('#zip').setInputFiles({ name: 'old-slider.zip', mimeType: 'application/zip', buffer: Buffer.from(zip) });
    await expect(tool.locator('.zip .verdict')).toBeVisible({ timeout: 40_000 });
    expect(await tool.locator('.zip .result').innerText()).toBe(expected);
    await tool.close();
  }
});

test('with the keyboard only: sort all eight, read the warning, copy the order', async ({ page }) => {
  const { frame } = await open(page);
  const active = () => frame.locator('body').evaluate(() => (document.activeElement as HTMLElement).innerText.trim());
  const tabTo = async (text: string) => {
    for (let i = 0; i < 25; i++) {
      if ((await active()).startsWith(text)) return page.keyboard.press('Enter');
      await page.keyboard.press('Tab');
    }
    throw new Error(`Not reached with Tab: ${text}`);
  };
  await frame.locator('h1').evaluate((h) => { h.tabIndex = -1; h.focus(); });
  await tabTo('Sort the eight plugins');
  for (const [name, place] of RIGHT) {
    await expect(frame.locator('#plugin')).toHaveText(name);
    // One wrong answer, to see that it says so.
    await tabTo(name === 'Tiny Forms' ? 'Update before PHP' : place);
    await expect(frame.locator('.answer')).toContainText(name === 'Tiny Forms' ? 'Not there. It goes under “Up to date”.' : `Yes: ${place}.`);
    await expect(frame.locator('.bin.right .chip.new')).toHaveText(name);
    await expect(frame.locator('.next')).toBeFocused();
    await page.keyboard.press('Enter');
  }
  await expect(frame.getByRole('heading', { name: '7 of 8 in the right place' })).toBeFocused();
  await tabTo('Look at the warning');
  await tabTo('Show the fixed line');
  await expect(frame.getByRole('button', { name: 'Show the old line' })).toBeFocused();
  await tabTo('See the whole order');
  await tabTo('Copy the order');
  await expect(frame.getByLabel('The order as text')).toBeFocused();
});

test('a card can be dragged to a place', async ({ page }) => {
  const { frame, press } = await open(page);
  await press('Sort the eight plugins');
  await frame.locator('.play').dragTo(frame.locator('.bin[data-group="before"]'));
  await expect(frame.locator('.answer')).toContainText('Yes: Update before PHP.');
  await press('Next plugin');
  await frame.locator('.play').dragTo(frame.locator('.bin[data-group="current"]'));
  await expect(frame.locator('.answer')).toContainText('Not there. It goes under “Replace it first”.');
});

for (const [name, size] of [['phone', { width: 360, height: 740 }], ['desktop', { width: 1280, height: 860 }]] as const)
  for (const mode of ['light', 'dark', 'device dark'] as const)
    test(`in a locked frame, ${name}, ${mode}: every screen reads well, copy falls back to a box`, async ({ page }) => {
      await page.setViewportSize(size);
      // Forced themes are tested against the opposite device setting.
      await page.emulateMedia({ colorScheme: mode === 'dark' ? 'light' : 'dark', reducedMotion: 'reduce' });
      const { frame, asked, errors, press } = await open(page, mode === 'device dark' ? undefined : mode);
      const look = async (screen: string) => {
        const body = frame.locator('body');
        expect(await body.evaluate((b) => getComputedStyle(b).backgroundColor), screen).toBe(mode === 'light' ? 'rgb(250, 250, 247)' : 'rgb(15, 21, 18)');
        expect(await body.evaluate(() => document.documentElement.scrollWidth - innerWidth), screen).toBeLessThanOrEqual(0);
        const { violations } = await new AxeBuilder({ page }).analyze();
        expect(violations.map((v) => `${screen}: ${v.id} ${v.nodes[0]?.html}`)).toEqual([]);
        if (!process.env.SHOTS) return;
        const height = await body.evaluate(() => document.documentElement.scrollHeight);
        await page.setViewportSize({ ...size, height });
        await page.screenshot({ path: `${process.env.SHOTS}/${name}-${mode.replace(' ', '-')}-${screen}.png` });
        await page.setViewportSize(size);
      };
      await look('1-list');
      await press('Sort the eight plugins');
      await look('2-sort');
      for (const [i, [, place]] of RIGHT.entries()) {
        await press(new RegExp(i === 1 ? '^Up to date' : `^${place}`));
        await expect(frame.locator('.next')).toBeInViewport();
        await expect(frame.locator('.answer')).toBeInViewport({ ratio: 0.9 });
        if (i < 2) await look(i ? '4-wrong' : '3-right');
        await frame.locator('.next').click();
      }
      await expect(frame.getByRole('heading', { name: '7 of 8 in the right place' })).toBeInViewport();
      await look('5-done');
      await press('Look at the warning');
      await look('6-warning');
      await press('Show the fixed line');
      await look('7-fixed');
      await press('See the whole order');
      await expect(frame.locator('.steps > li')).toHaveCount(9);
      await press('Copy the order');
      await expect(frame.getByLabel('The order as text')).toHaveValue(/^Upgrade order from PHP 8\.2 to PHP 8\.5\nDemo data, not a real site\.[\s\S]*\[ \] Simple Menu Cards 1\.8\.2: Closed/);
      await expect(frame.getByText('Your browser blocked copying')).toBeVisible();
      await page.waitForTimeout(300);
      expect(await frame.getByLabel('The order as text').evaluate((b) => [b.scrollTop, (b as HTMLTextAreaElement).selectionEnd > 1000])).toEqual([0, true]);
      await look('8-order');
      await press('Sort them again');
      await expect(frame.locator('.chip')).toHaveCount(0);
      expect(asked).toEqual([]);
      expect(errors.filter((e) => !/clipboard|permissions policy/i.test(e))).toEqual([]);
    });
