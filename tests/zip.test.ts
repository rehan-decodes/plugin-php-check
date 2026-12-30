import { readFileSync } from 'node:fs';
import { strToU8, zipSync } from 'fflate';
import { expect, test } from 'vitest';
import { MAX_PACKED, readPlugin } from '../src/zip.ts';

const zip = (files: Record<string, string | Uint8Array>) => zipSync(Object.fromEntries(Object.entries(files).map(([n, t]) => [n, typeof t === 'string' ? strToU8(t) : t])));

test('keeps the PHP files and reads the plugin header', () => {
  const p = readPlugin(readFileSync('e2e/fixtures/broken-plugin.zip'));
  expect(p).toMatchObject({ name: 'Price Labels (test plugin)', version: '1.4.2', requiresPhp: '7.4', folder: 'price-labels' });
  expect(Object.keys(p.files).sort()).toEqual(['includes/labels.php', 'includes/unfinished.php', 'price-labels.php', 'templates/label.php'].map((n) => `price-labels/${n}`));
});

test.each(['../evil.php', 'x/../../evil.php', '..\\evil.php', 'x\\..\\evil.php', '/etc/evil.php', 'C:\\evil.php', '\\evil.php', '../readme.txt'])('refuses the path %s', (name) => {
  expect(() => readPlugin(zip({ 'x/x.php': '<?php', [name]: '<?php' }))).toThrow('unsafe file path');
});
test('a name with two dots inside is fine', () => {
  expect(Object.keys(readPlugin(zip({ 'x/a..b.php': '<?php' })).files)).toEqual(['x/a..b.php']);
});

test('refuses more than 30 MB packed and 200 MB unpacked', () => {
  expect(() => readPlugin(new Uint8Array(MAX_PACKED + 1))).toThrow('larger than 30 MB');
  // 210 MB of zeros packs into about 200 KB. Counted even though it is not a PHP file.
  const zeros = new Uint8Array(105 * 1024 * 1024);
  const bomb = zip({ 'x/a.bin': zeros, 'x/b.bin': zeros, 'x/x.php': '<?php' });
  expect(bomb.length).toBeLessThan(1e6);
  expect(() => readPlugin(bomb)).toThrow('more than 200 MB');
});

test('a zip that lies about its size cannot write more than it says', () => {
  const real = zip({ 'x/x.php': `<?php // ${'a'.repeat(50_000)}` });
  const view = new DataView(real.buffer, real.byteOffset);
  for (let i = 0; i < real.length - 4; i++) {
    if (view.getUint32(i, true) === 0x02014b50) view.setUint32(i + 24, 10, true); // the size in the file list
  }
  let size = 0;
  try {
    size = readPlugin(real).files['x/x.php']!.length;
  } catch {
    // refusing it is fine too
  }
  expect(size).toBeLessThanOrEqual(10);
});

test('not a zip, damaged, and no PHP', () => {
  expect(() => readPlugin(strToU8('hello'))).toThrow('could not be opened');
  expect(() => readPlugin(readFileSync('e2e/fixtures/broken-plugin.zip').subarray(0, 400))).toThrow('could not be opened');
  expect(() => readPlugin(zip({ 'x/readme.txt': 'hi' }))).toThrow('no PHP files');
});
