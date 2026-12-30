// Packs the scanner and its rules into public/rules.zip, and lists every licence.
// Needs PHP and Composer on this computer. Run: npm run rules
import { execSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { zipSync } from 'fflate';

const here = fileURLToPath(new URL('.', import.meta.url));
const vendor = join(here, 'vendor');
const out = join(here, '../public');
if (!process.argv.includes('--offline')) {
  execSync('composer install --no-interaction --prefer-dist --no-progress --quiet', { cwd: here, stdio: 'inherit' });
}

// folder in the zip, package, what the scanner needs from it, licence file
const PARTS = [
  ['phpcs', 'squizlabs/php_codesniffer', /^(autoload\.php|src\/)/, 'licence.txt'],
  ['compat', 'phpcompatibility/php-compatibility', /^(PHPCSAliases\.php|PHPCompatibility\/)/, 'LICENSE'],
  ['utils', 'phpcsstandards/phpcsutils', /^(phpcsutils-autoload\.php|PHPCSUtils\/)/, 'LICENSE'],
];
// Other coding standards and the written guides are not used. Generic holds the parse error check.
const SKIP = /(^|\/)(Tests|Docs)\/|^src\/Standards\/(MySource|PEAR|PSR1|PSR2|PSR12|Squiz|Zend)\//;

function* walk(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) yield* walk(join(dir, e.name));
    else yield join(dir, e.name);
  }
}

const installed = JSON.parse(readFileSync(join(vendor, 'composer/installed.json'), 'utf8')).packages;
const files = {};
const licences = [];
const versions = {};
for (const [folder, name, wanted, licenceFile] of PARTS) {
  const root = join(vendor, name);
  const info = installed.find((p) => p.name === name);
  const text = existsSync(join(root, licenceFile)) ? readFileSync(join(root, licenceFile), 'utf8').trim() : '';
  if (!info?.license?.length || !text) throw new Error(`No licence found for ${name}. Nothing was packed.`);
  let count = 0;
  for (const path of walk(root)) {
    const rel = relative(root, path).replaceAll('\\', '/');
    if (!wanted.test(rel) || SKIP.test(rel)) continue;
    files[`${folder}/${rel}`] = readFileSync(path);
    count++;
  }
  files[`${folder}/LICENSE`] = Buffer.from(text);
  versions[folder] = info.version;
  licences.push({ name, version: info.version, licence: info.license.join(' or '), url: info.source.url.replace(/\.git$/, ''), text, count });
}

// @php-wasm/util names no licence in its package.json. Its LICENSE file is the GPL and its
// repository, WordPress/wordpress-playground, is GPL-2.0-or-later like its sister packages.
const NOT_DECLARED = { '@php-wasm/util': 'GPL-2.0-or-later' };
const modules = join(here, '../node_modules');
const playground = readdirSync(join(modules, '@php-wasm')).map((n) => `@php-wasm/${n}`).sort();
const npm = [...playground, 'fflate', 'ini', 'wasm-feature-detect'].map((name) => {
  const root = join(modules, name);
  const info = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  const file = readdirSync(root).find((f) => /^licen[cs]e/i.test(f));
  const licence = info.license ?? NOT_DECLARED[name];
  if (!licence || !file) throw new Error(`No licence found for ${name}. Nothing was packed.`);
  return { name, version: info.version, licence, url: `https://www.npmjs.com/package/${name}`, text: readFileSync(join(root, file), 'utf8').trim() };
});
const fonts = ['Inter', 'BricolageGrotesque'].map((name) => ({ name: `${name} (font)`, version: '', licence: 'OFL-1.1', url: '', text: readFileSync(join(out, `fonts/${name}-LICENSE.txt`), 'utf8').trim() }));

// PHP itself, inside the @php-wasm packages. Playground's repository lists the libraries it links.
const php = { name: 'PHP', version: '8.3', licence: 'PHP-3.01', url: 'https://www.php.net/license/', text: readFileSync(join(here, 'php-license.txt'), 'utf8').trim() };

const all = [...licences, php, ...npm, ...fonts];
const line = '='.repeat(72);
const seen = new Map();
const body = all.map((p) => {
  const head = `${line}\n${p.name} ${p.version}\nLicence: ${p.licence}\n${p.url}\n${line}\n\n`;
  if (seen.has(p.text)) return `${head}Same text as ${seen.get(p.text)} above.\n`;
  seen.set(p.text, p.name);
  return `${head}${p.text}\n`;
});
mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'licences.txt'), `Plugin PHP Check is GPL-3.0-or-later. It is built with and ships the work below.\n\n${body.join('\n')}`.replaceAll('\r\n', '\n'));

// A fixed date, so the same rules always give the same file.
const sorted = Object.fromEntries(Object.entries(files).sort(([a], [b]) => (a < b ? -1 : 1)).map(([n, b]) => [n, [new Uint8Array(b), { mtime: '2026-01-01T00:00:00' }]]));
const zip = zipSync(sorted, { level: 9 });
writeFileSync(join(out, 'rules.zip'), zip);
writeFileSync(join(here, '../src/rules-version.json'), `${JSON.stringify({ phpcs: versions.phpcs, compat: versions.compat, utils: versions.utils, bytes: zip.length }, null, 2)}\n`);
for (const p of licences) console.log(`${p.name} ${p.version}: ${p.count} files, ${p.licence}`);
console.log(`rules.zip: ${(zip.length / 1e6).toFixed(2)} MB`);
