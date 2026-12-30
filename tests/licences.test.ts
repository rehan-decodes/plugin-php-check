import { readFileSync, readdirSync } from 'node:fs';
import { unzipSync } from 'fflate';
import { expect, test } from 'vitest';

const names = Object.keys(unzipSync(readFileSync('public/rules.zip')));
const list = readFileSync('public/licences.txt', 'utf8');

test('every packed rule file sits in a folder with its licence, and the list names them all', () => {
  const folders = [...new Set(names.map((n) => n.split('/')[0]!))].sort();
  expect(folders).toEqual(['compat', 'phpcs', 'utils']);
  for (const f of folders) expect(names).toContain(`${f}/LICENSE`);
  const { dependencies } = JSON.parse(readFileSync('package.json', 'utf8')) as { dependencies: Record<string, string> };
  const playground = readdirSync('node_modules/@php-wasm').map((n) => `@php-wasm/${n}`);
  for (const name of ['squizlabs/php_codesniffer', 'phpcompatibility/php-compatibility', 'phpcsstandards/phpcsutils', 'PHP', 'Inter', 'BricolageGrotesque', ...Object.keys(dependencies), ...playground]) expect(list).toContain(`\n${name} `);
});
test('no tests or guides are packed', () => {
  expect(names.filter((n) => /\/(Tests|Docs)\//.test(n))).toEqual([]);
});
