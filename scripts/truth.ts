// The truth test: the same zip, scanned in the browser and by the real phpcs command, must give
// the same findings. Needs PHP. Run: node scripts/truth.ts 8.5 path/to/a.zip path/to/b.zip
// BROWSER=firefox or BROWSER=webkit runs it there.
import { execFile } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import * as browsers from '@playwright/test';
import { createServer } from 'vite';
import { readPlugin } from '../src/zip.ts';
import type { ScanResult } from '../src/scan-client.ts';

const [target = '8.5', ...zips] = process.argv.slice(2);
const vendor = resolve('build/vendor');
const server = await createServer({ server: { port: 4320, watch: null, hmr: false } });
await server.listen();
const address = server.resolvedUrls!.local[0]!;
const browser = await browsers[(process.env.BROWSER ?? 'chromium') as 'chromium' | 'firefox' | 'webkit'].launch();
const key = (f: { file: string; line: number; column: number; type: string; rule: string; message: string }) =>
  [f.file, f.line, f.column, f.type, f.rule, f.message].join('|');
let bad = 0;

for (const path of zips) {
  const zip = readFileSync(path);
  const page = await browser.newPage();
  await page.goto(address);
  const dir = mkdtempSync(join(tmpdir(), 'ppc-'));
  for (const [name, bytes] of Object.entries(readPlugin(zip).files)) {
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(join(dir, name), bytes);
  }
  const browserRun = page.evaluate(async ([data, version]) => {
    const { startScan } = await import(/* @vite-ignore */ '/plugin-php-check/src/scan-client.ts' as string);
    const bytes = Uint8Array.from(atob(data!), (c) => c.charCodeAt(0));
    const t = performance.now();
    const result = await startScan(version, bytes, () => {}).result;
    return { result, seconds: (performance.now() - t) / 1000 };
  }, [zip.toString('base64'), target]) as Promise<{ result: ScanResult; seconds: number }>;
  const args = ['-d', 'memory_limit=2G', join(vendor, 'squizlabs/php_codesniffer/bin/phpcs'), '-q', '--ignore-annotations', '--report=json', '--extensions=php', '--report-width=100',
    `--standard=${join(vendor, 'phpcompatibility/php-compatibility/PHPCompatibility')}`, '--runtime-set', 'testVersion', target,
    '--runtime-set', 'installed_paths', `${join(vendor, 'phpcompatibility/php-compatibility')},${join(vendor, 'phpcsstandards/phpcsutils')}`, dir];
  const t = performance.now();
  const computerRun = new Promise<{ json: string; seconds: number }>((done, fail) => {
    // phpcs ends with 1 or 2 when it finds something, so only an empty answer is a failure
    execFile('php', args, { encoding: 'utf8', maxBuffer: 1e9 }, (err, json) => (json.includes('{"totals') ? done({ json, seconds: (performance.now() - t) / 1000 }) : fail(err)));
  });
  const [{ result, seconds: inBrowser }, { json, seconds }] = await Promise.all([browserRun, computerRun]);
  await page.close();
  const report = JSON.parse(json.slice(json.indexOf('{"totals'))) as { files: Record<string, { messages: { message: string; source: string; type: string; line: number; column: number }[] }> };
  const cli = Object.entries(report.files).flatMap(([file, { messages }]) => messages
    .filter((m) => m.source !== 'Internal.NoCodeFound')
    .map((m) => key({ file: file.slice(dir.length + 1).replaceAll('\\', '/'), line: m.line, column: m.column, type: m.type.toLowerCase(), rule: m.source, message: m.message })));
  rmSync(dir, { recursive: true });

  const ours = result.findings.map(key);
  const onlyCli = cli.filter((k) => !ours.includes(k));
  const onlyOurs = ours.filter((k) => !cli.includes(k));
  const same = !onlyCli.length && !onlyOurs.length && cli.length === ours.length;
  if (!same) bad++;
  const n = (type: string) => result.findings.filter((f) => f.type === type).length;
  console.log(`${same ? 'SAME' : 'DIFFERENT'}  ${basename(path)} ${result.version}: ${result.files} files, ${n('error')} errors, ${n('warning')} warnings, unread ${result.unread.length}. Browser ${inBrowser.toFixed(1)} s, computer ${seconds.toFixed(1)} s, memory ${Math.round(result.memory / 1e6)} MB`);
  if (process.env.SHOW) for (const k of ours) console.log(`  ${k}`);
  for (const k of [...onlyCli.map((x) => `  only phpcs: ${x}`), ...onlyOurs.map((x) => `  only browser: ${x}`)].slice(0, 10)) console.log(k);
}
await browser.close();
await server.close();
process.exit(bad ? 1 : 0);
