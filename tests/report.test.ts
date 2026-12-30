import { readFileSync, readdirSync } from 'node:fs';
import { expect, test } from 'vitest';
import { readFacts } from '../src/directory.ts';
import { place } from '../src/order.ts';
import { parseList } from '../src/parse.ts';
import { type Row, groupFindings, makeSteps, scanSummary, toCsv } from '../src/report.ts';
import type { Finding } from '../src/scan-client.ts';

const saved = JSON.parse(readFileSync('tests/fixtures/plugin-information.json', 'utf8'));
const list = 'name,status,update,version\nclassic-editor,active,none,1.7.0\ncontact-form-7,active,available,6.1.4\nwp-gdpr-compliance,active,none,2.0\nmy-custom-plugin-xyz,active,none,=1+1';
const rows: Row[] = parseList(list).plugins.map((plugin) => {
  const facts = readFacts(saved[plugin.slug]);
  return { plugin, facts, place: place(plugin, facts, '8.2', '8.5'), scan: null };
});
const f = (type: 'error' | 'warning', message: string, line = 1): Finding => ({ file: 'a.php', line, column: 1, type, message, rule: 'X' });

test('the steps come in the right order, and empty ones are left out', () => {
  const steps = makeSteps(rows, '8.2', '8.5');
  expect(steps.map((s) => [s.title, s.rows.map((r) => r.plugin.slug)])).toEqual([
    ['Back up the site', []],
    ['Make a staging copy', []],
    ['Replace these plugins', ['wp-gdpr-compliance']],
    ['Sort these out', ['my-custom-plugin-xyz']],
    ['Change PHP from 8.2 to 8.5', []],
    ['Update these after the change', ['contact-form-7']],
    ['Test, and keep the way back open', []],
    ['Nothing to update', ['classic-editor']],
  ]);
});

test('CSV: one line per plugin, quotes doubled, formulas made harmless', () => {
  const csv = toCsv(rows, '8.2', '8.5');
  expect(csv.trim().split('\r\n')).toHaveLength(5);
  expect(csv).toContain("'=1+1");
  expect(csv).not.toMatch(/(^|,)=/m);
  expect(csv).toContain('6. Update these after the change,contact-form-7,Contact Form 7,6.1.4,6.2.7,8.3,7.2,2026-12-27');
});

test('a clean scan is not a promise', () => {
  expect(scanSummary({ findings: [], unread: [] }, '8.5')).toBe('No known problems found for PHP 8.5. This is not a guarantee.');
  expect(scanSummary({ findings: [f('error', 'a'), f('warning', 'b'), f('warning', 'c')], unread: ['x.php'] }, '8.5')).toBe('1 error and 2 warnings found for PHP 8.5. 1 file could not be read.');
});

test('findings with the same message are grouped, errors first', () => {
  const g = groupFindings([f('warning', 'old', 1), f('error', 'gone', 2), f('warning', 'old', 9)]);
  expect(g.map((x) => [x.type, x.places.map((p) => p.line)])).toEqual([['error', [2]], ['warning', [1, 9]]]);
});

test('no text on the page uses the word safe', () => {
  const texts = ['index.html', ...readdirSync('src').filter((n) => /\.ts$/.test(n)).map((n) => `src/${n}`)];
  for (const n of texts) {
    const text = readFileSync(n, 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, '');
    expect(text.replaceAll('unsafe file path', ''), n).not.toMatch(/\bsafe(ly)?\b/i);
    expect(text, n).not.toMatch(/[\u2013\u2014](?!-)/);
  }
});
