// Real screenshots, the demo GIF and the social preview. Needs ffmpeg and the network.
// npm run build && node scripts/media.ts
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import { preview } from 'vite';

const out = 'docs/media';
const server = await preview({ preview: { port: 4318, strictPort: true } });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1040, height: 720 } });
const tmp = mkdtempSync(join(tmpdir(), 'ppc-'));
const frames: string[] = [];
const frame = async (seconds: number) => {
  const file = `f${frames.length / 2}.png`;
  await page.screenshot({ path: join(tmp, file) });
  frames.push(`file '${file}'`, `duration ${seconds}`);
};
const show = (selector: string, block: 'start' | 'center' = 'start') => page.locator(selector).first().evaluate((n, b) => n.scrollIntoView({ block: b as 'start', behavior: 'instant' }), block);

await page.emulateMedia({ reducedMotion: 'reduce' });
await page.goto('http://localhost:4318/plugin-php-check/', { waitUntil: 'networkidle' });
await frame(1.6);
await page.getByRole('button', { name: 'Use the sample list' }).click();
await show('section.card');
await page.screenshot({ path: `${out}/plugin-php-check-list.png` });
await frame(1.8);
await page.getByRole('button', { name: 'Check my plugins' }).click();
await page.getByText('3 plugins checked').waitFor();
await show('.facts');
await page.screenshot({ path: `${out}/plugin-php-check-table.png` });
await frame(2.6);
await page.getByRole('button', { name: 'Scan Contact Form 7' }).click();
await page.locator('.file', { hasText: 'of 1' }).waitFor({ timeout: 30_000 });
while (await page.locator('.scanning').count()) {
  await frame(0.4);
  await page.waitForTimeout(2400);
}
await frame(1.6);
await page.locator('#zip').setInputFiles('e2e/fixtures/broken-plugin.zip');
await page.locator('.zip .findings').waitFor({ timeout: 30_000 });
await show('.zip');
await page.screenshot({ path: `${out}/plugin-php-check-finding.png` });
await frame(3);
await show('.order');
await page.screenshot({ path: `${out}/plugin-php-check-order.png` });
await frame(2.6);
writeFileSync(join(tmp, 'list.txt'), [...frames, frames.at(-2)!].join('\n'));
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-i', 'list.txt', '-vf',
  'fps=10,scale=800:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=160[p];[b][p]paletteuse=dither=none', 'demo.gif'], { cwd: tmp });
writeFileSync(`${out}/demo.gif`, readFileSync(join(tmp, 'demo.gif')));

const font = (f: string) => `data:font/woff2;base64,${readFileSync(`public/fonts/${f}.woff2`, 'base64')}`;
const card = await browser.newPage({ viewport: { width: 1280, height: 640 } });
const row = (name: string, note: string, bad = false) => `<li${bad ? ' class="bad"' : ''}><b>${name}</b><span>${note}</span></li>`;
await card.setContent(`<style>
@font-face{font-family:B;src:url(${font('bricolage-grotesque')});font-weight:200 800}
@font-face{font-family:I;src:url(${font('inter')});font-weight:100 900}
*{box-sizing:border-box}body{margin:0;width:1280px;height:640px;padding:72px 80px;background:#fafaf7;color:#0a0f0d;display:grid;grid-template-columns:420px 1fr;gap:72px;align-items:center;font-family:I}
.sign{background:#047857;color:#fff;border-radius:34px;padding:14px;position:relative;text-align:center}
.sign div{border:5px solid #fff;border-radius:24px;padding:46px 20px 50px;font:800 104px/1 B;letter-spacing:-.03em}
.sign small{display:block;font:600 34px I;letter-spacing:0;margin-bottom:18px}.sign svg{display:block;margin:20px auto}
.sign:before,.sign:after{content:'';position:absolute;top:100%;width:20px;height:190px;background:#0a0f0d}.sign:before{left:110px}.sign:after{right:110px}
ul{list-style:none;margin:0;padding:0;background:#fff;border:2px solid #dfe4e0;border-radius:28px}
li{display:flex;justify-content:space-between;align-items:baseline;padding:27px 34px;font-size:30px;border-top:2px solid #dfe4e0}li:first-child{border:0}span{color:#55615c;font-size:26px}
.bad{background:#fdf1ee}.bad span{color:#a8321f;font-weight:800;font-size:34px}
p{margin:0 0 34px;font:800 44px B;letter-spacing:-.02em}
</style><div class="sign"><div><small>PHP</small>8.2<svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v18M4 13l8 8 8-8"/></svg>8.5</div></div>
<div><p>Plugin PHP Check</p><ul>${row('Tiny Forms', 'up to date')}${row('Corner Gallery', 'update before')}${row('Old Slider', 'line 46', true)}${row('Shop Labels', 'update after')}</ul></div>`);
await card.evaluate(() => document.fonts.ready);
await card.screenshot({ path: `${out}/social-preview.png` });
await browser.close();
await server.close();
process.exit(0);
