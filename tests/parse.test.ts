import * as fc from 'fast-check';
import { expect, test } from 'vitest';
import { MAX_PLUGINS, parseList } from '../src/parse.ts';

const CSV = 'name,status,update,version\nclassic-editor,active,none,1.6.7\ncontact-form-7,active,available,6.1.4\nmy-custom-plugin,active,none,1.0.0';
const rows = CSV.split('\n').map((l) => l.split(','));
const TABLE = ['+------------------+--------+-----------+---------+', ...rows.map((r) => `| ${r.join(' | ')} |`), '+------------------+--------+-----------+---------+'].join('\n');
const JSON_LIST = JSON.stringify(rows.slice(1).map(([name, status, update, version]) => ({ name, status, update, version })));
const slugs = (text: string) => parseList(text).plugins.map((p) => p.slug);
const three = ['classic-editor', 'contact-form-7', 'my-custom-plugin'];

test('table, CSV, tabs and JSON give exactly the same result', () => {
  const csv = parseList(CSV);
  expect(csv.unread).toEqual([]);
  expect(csv.plugins).toMatchObject([
    { slug: 'classic-editor', version: '1.6.7', update: false, active: true, kind: 'plugin', guessed: false },
    { slug: 'contact-form-7', version: '6.1.4', update: true },
    { slug: 'my-custom-plugin', version: '1.0.0' },
  ]);
  for (const other of [TABLE, JSON_LIST, CSV.replaceAll(',', '\t'), CSV.replaceAll('\n', '\r\n'), JSON.stringify(JSON.parse(JSON_LIST), null, 2)]) expect(parseList(other)).toEqual(csv);
});

test('plain names find the same plugins', () => {
  expect(slugs(three.join('\n'))).toEqual(three);
  expect(slugs('Classic Editor\r\nContact Form 7\r\n\r\nMy Custom Plugin')).toEqual(three);
  expect(slugs('classic-editor, contact-form-7, my-custom-plugin')).toEqual(three);
  expect(slugs('classic-editor/classic-editor.php\n- contact-form-7\n* my-custom-plugin')).toEqual(three);
  expect(parseList('Contact Form 7').plugins[0]).toMatchObject({ guessed: true, version: '' });
  expect(parseList('classic-editor 1.6.7').plugins[0]).toMatchObject({ slug: 'classic-editor', version: '1.6.7' });
});

test('extra columns and another column order', () => {
  const list = 'version,name,auto_update,status,update,update_version\n1.2,akismet,off,inactive,available,1.3';
  expect(parseList(list).plugins).toMatchObject([{ slug: 'akismet', version: '1.2', active: false, update: true }]);
  expect(slugs('akismet,active,none,5.7')).toEqual(['akismet']);
  expect(parseList('name\nakismet').plugins).toHaveLength(1);
});

test('must-use plugins, drop-ins and the file named hello', () => {
  const { plugins } = parseList('name,status,update,version\nhost-tools,must-use,none,1.0\nadvanced-cache.php,dropin,none,\nhello,inactive,none,1.7.2');
  expect(plugins.map((p) => [p.name, p.slug, p.kind])).toEqual([
    ['host-tools', 'host-tools', 'must-use'],
    ['advanced-cache.php', 'advanced-cache-php', 'dropin'],
    ['hello', 'hello-dolly', 'plugin'],
  ]);
});

test('unread lines are listed with their number', () => {
  const list = 'PHP Deprecated: Something in /var/www/x.php on line 3\nname,status,update,version\nakismet,active,none,5.7\nbroken-row,active\n<b>no</b>\n***';
  expect(slugs(list)).toEqual(['akismet']);
  expect(parseList(list).unread.map((u) => u.line)).toEqual([1, 4, 5, 6]);
  const cut = parseList('[{"name":"akismet","status":"active"},{"name":"jetp');
  expect(cut.plugins).toEqual([]);
  expect(cut.unread[0]!.text).toContain('cut off');
  expect(parseList(`Warning: old PHP in x.php:3\n${JSON_LIST}`)).toMatchObject({ plugins: [{}, {}, {}], unread: [{ line: 1 }] });
});

test('repeated names count once, and an empty list is empty', () => {
  expect(parseList('akismet\nAkismet\nakismet')).toMatchObject({ plugins: [{ slug: 'akismet' }], repeated: ['Akismet', 'akismet'] });
  for (const empty of ['', ' \n\r\n\t', '[]', 'name,status,update,version']) expect(parseList(empty)).toEqual({ plugins: [], unread: [], repeated: [] });
});

test('200 plugins fit, and one above the limit is reported', () => {
  const many = (n: number) => Array.from({ length: n }, (_, i) => `plugin-${i}`).join('\n');
  expect(parseList(many(200)).plugins).toHaveLength(200);
  expect(parseList(many(MAX_PLUGINS + 1))).toMatchObject({ unread: [{ text: expect.stringContaining(`plugin-${MAX_PLUGINS}`) }] });
});

test('any text: every line is read, repeated, a heading, or listed as unread', async () => {
  const word = fc.stringMatching(/^[a-z][a-z0-9-]{0,12}[a-z0-9]$/).filter((w) => w !== 'name');
  const line = fc.oneof(word, fc.string(), fc.constantFrom('| a | b |', 'x,y', '???', 'a\tb'));
  await fc.assert(fc.property(fc.array(line, { maxLength: 12 }), (lines) => {
    const text = lines.join('\n');
    if (/^\s*\[/m.test(text) || /name/i.test(text)) return;
    const r = parseList(text);
    const used = text.replace(/^\ufeff/, '').split(/\r\n|\r|\n/).filter((l) => l.trim() && !/^\+[-+]+\+?$/.test(l.trim())).length;
    expect(r.plugins.length + r.repeated.length + r.unread.length).toBeGreaterThanOrEqual(used);
    for (const p of r.plugins) expect(p.slug).toMatch(/^[a-z0-9_-]+$/);
  }), { numRuns: 3000 });
});
