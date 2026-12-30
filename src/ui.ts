import './style.css';
import { type Facts, lookUp } from './directory.ts';
import { type Place, place, versionProblem } from './order.ts';
import { type ParsedList, parseList } from './parse.ts';
import { ENDS, TARGETS, type Target, freshEnds } from './php-versions.ts';
import { LABEL, type Row, groupFindings, makeSteps, scanSummary, toCsv } from './report.ts';
import rules from './rules-version.json';
import { type Progress, ScanError, type ScanResult, startScan } from './scan-client.ts';

const COMMAND = 'wp plugin list --format=csv';
const SAMPLE = 'name,status,update,version\nclassic-editor,active,none,1.6.7\ncontact-form-7,active,available,6.1.4\nmy-custom-plugin,active,none,1.0.0';
const INSTALLED = [
  ["Eli's PHP Compatibility Scanner", 'https://wordpress.org/plugins/eli-php-compatibility-scanner/'],
  ['BrightLeaf Digital PHP Compatibility Scanner', 'https://wordpress.org/plugins/brightleaf-digital-php-compatibility-scanner/'],
] as const;

type Attrs = Record<string, string | number | boolean | ((e: never) => void)>;
/** Text is always added as text, never as HTML. */
function el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...kids: Array<Node | string>): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [name, v] of Object.entries(attrs)) {
    if (typeof v === 'function') node.addEventListener(name, v as EventListener);
    else if (typeof v === 'boolean') node.toggleAttribute(name, v);
    else node.setAttribute(name, String(v));
  }
  node.append(...kids);
  return node;
}
const link = (href: string, text: string) => el('a', { href, target: '_blank', rel: 'noopener' }, text);
const button = (text: string, look: string, click: () => void, more: Attrs = {}) => el('button', { type: 'button', class: look, click, ...more }, text);
const day = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' });

// ------------------------------------------------------------------- state

let ends: Record<Target, string> = ENDS;
let checked: { current: Target; target: Target; list: ParsedList; facts: Map<string, Facts> } | null = null;
let asking = false;
/** Finished scans by plugin folder, for the PHP version they were made for. */
const scans = new Map<string, { target: Target; result: ScanResult }>();
/** Only one scan runs at a time. */
let running: { key: string; stop: () => void } | null = null;

// -------------------------------------------------------------------- list

const box = el('textarea', { id: 'list', rows: 7, spellcheck: 'false', autocapitalize: 'off', 'aria-describedby': 'where', placeholder: 'name,status,update,version' });
const pick = (id: string, start: Target) => {
  const s = el('select', { id }, ...TARGETS.map((v) => el('option', { value: v }, `PHP ${v}`)));
  s.value = start;
  s.addEventListener('change', showDates);
  return s;
};
const currentBox = pick('current', '8.2');
const targetBox = pick('target', '8.5');
const dates = el('p', { class: 'hint' });
const problem = el('p', { class: 'problem', role: 'alert' });
const go = button('Check my plugins', 'main', () => void check());
const copy = button('Copy', 'small', async () => {
  try {
    await navigator.clipboard.writeText(COMMAND);
    copy.textContent = 'Copied';
  } catch {
    copy.textContent = 'Select it and copy';
  }
  setTimeout(() => { copy.textContent = 'Copy'; }, 2000);
});
const readNote = el('div', { class: 'read', 'aria-live': 'polite' });

function showDates(): void {
  const today = new Date().toISOString().slice(0, 10);
  const say = (v: Target) => `PHP ${v}: security fixes ${ends[v] < today ? 'ended' : 'end'} ${day(ends[v])}.`;
  dates.textContent = [...new Set([currentBox.value as Target, targetBox.value as Target])].map(say).join(' ');
}

const listCard = el('section', { class: 'card', 'aria-labelledby': 'h-list' },
  el('h2', { id: 'h-list' }, '1. Your plugins'),
  el('div', { class: 'field' },
    el('label', { for: 'list' }, 'Plugin list'),
    el('p', { class: 'hint', id: 'where' }, 'On your server, run ', el('code', {}, COMMAND), ' ', copy, ' and paste the answer. No command line? Type the plugin names, one per line. The name of the plugin\'s folder works best.'),
    box),
  el('div', { class: 'versions' },
    el('div', { class: 'field' }, el('label', { for: 'current' }, 'Your site has'), currentBox),
    el('div', { class: 'field' }, el('label', { for: 'target' }, 'You want'), targetBox)),
  dates, problem,
  el('div', { class: 'actions' }, go, button('Use the sample list', 'plain', () => { box.value = SAMPLE; box.focus({ preventScroll: true }); })),
  readNote);

// ------------------------------------------------------------------- facts

const factsBox = el('section', { class: 'facts', 'aria-labelledby': 'h-facts', hidden: true });
const orderBox = el('section', { class: 'card order', 'aria-labelledby': 'h-order' });
const progress = el('p', { class: 'status', role: 'status' });

async function check(only?: string[]): Promise<void> {
  if (asking) return;
  const current = currentBox.value as Target;
  const target = targetBox.value as Target;
  if (!only) {
    problem.textContent = versionProblem(current, target);
    const list = parseList(box.value);
    showRead(list);
    if (!problem.textContent && !list.plugins.length) problem.textContent = list.unread.length ? 'None of these lines could be read as a plugin.' : 'Paste a list first, or use the sample list.';
    if (problem.textContent) return;
    if (checked?.target !== target) running?.stop();
    checked = { current, target, list, facts: new Map() };
  }
  const { list, facts } = checked!;
  const slugs = only ?? list.plugins.filter((p) => p.kind === 'plugin').map((p) => p.slug);
  asking = go.disabled = true;
  factsBox.hidden = false;
  const fresh = only ? null : freshEnds();
  let done = 0;
  progress.textContent = slugs.length ? `0 of ${slugs.length} checked` : '';
  drawFacts();
  if (!only) factsBox.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  await lookUp(slugs, (batch) => {
    batch.forEach((f, slug) => facts.set(slug, f));
    done += batch.size;
    progress.textContent = `${done} of ${slugs.length} checked`;
    drawFacts();
  });
  asking = go.disabled = false;
  const failed = list.plugins.filter((p) => facts.get(p.slug)?.kind === 'failed').map((p) => p.slug);
  progress.replaceChildren(...(failed.length
    ? [`WordPress.org did not answer for ${failed.length} of ${list.plugins.length} plugins. Your list is still here. `, button('Try again', 'small', () => void check(failed))]
    : [`${list.plugins.length} ${list.plugins.length === 1 ? 'plugin' : 'plugins'} checked, for a move from PHP ${checked!.current} to ${checked!.target}.`]));
  drawFacts();
  if (fresh) {
    ends = await fresh;
    showDates();
  }
}

function showRead({ plugins, unread, repeated }: ParsedList): void {
  const parts: Node[] = [];
  if (plugins.length) parts.push(el('p', { class: 'hint' }, `${plugins.length} ${plugins.length === 1 ? 'plugin' : 'plugins'} read.${repeated.length ? ` Repeated, so counted once: ${[...new Set(repeated)].join(', ')}.` : ''}`));
  if (unread.length) {
    parts.push(el('div', { class: 'unread' },
      el('p', {}, `${unread.length} ${unread.length === 1 ? 'line' : 'lines'} could not be read:`),
      el('ul', {}, ...unread.slice(0, 20).map((u) => el('li', {}, u.line ? `Line ${u.line}: ` : '', el('code', {}, u.text.slice(0, 160)))),
        ...(unread.length > 20 ? [el('li', {}, `and ${unread.length - 20} more`)] : []))));
  }
  readNote.replaceChildren(...parts);
}

const rowsNow = (): Row[] => {
  if (!checked) return [];
  const { list, facts, current, target } = checked;
  return list.plugins.flatMap((plugin) => {
    const f: Facts | undefined = plugin.kind === 'plugin' ? facts.get(plugin.slug) : { kind: 'missing' };
    const scan = scans.get(plugin.slug);
    return f ? [{ plugin, facts: f, place: place(plugin, f, current, target), scan: scan?.target === target ? scan.result : null }] : [];
  });
};

const badge = ({ group }: Place) => el('span', { class: `badge ${group}` }, el('i', { 'aria-hidden': 'true' }), LABEL[group]);

function drawFacts(): void {
  const rows = rowsNow();
  const heads = ['Plugin', 'Yours', 'Newest', 'Needs PHP', 'Tested with WP', 'Last update', 'What to do', 'Code'];
  const body = el('tbody');
  for (const row of rows) {
    const { plugin, facts, place: p } = row;
    const f = facts.kind === 'found' ? facts : null;
    const name = facts.kind === 'found' || facts.kind === 'closed' ? facts.name : plugin.name;
    const td = (label: string, ...kids: Array<Node | string>) => el('td', { 'data-label': label }, ...kids);
    const scanButton = f?.download
      ? button(row.scan ? 'Scan again' : 'Scan', 'small', () => void scan(plugin.slug, f.download), { 'aria-label': `Scan ${name}, version ${f.version}`, disabled: !!running })
      : facts.kind === 'failed' ? '' : el('span', { class: 'hint' }, facts.kind === 'closed' ? 'No download' : 'Use its zip');
    body.append(el('tr', { 'data-slug': plugin.slug },
      el('th', { scope: 'row' }, el('b', {}, name), el('span', { class: 'slug' }, plugin.slug + (plugin.active === false ? ', not active' : ''))),
      td('Yours', plugin.version || 'not given'), td('Newest', f?.version ?? '?'), td('Needs PHP', f ? f.requiresPhp || 'not stated' : '?'),
      td('Tested with WP', f?.tested || '?'), td('Last update', f?.updated ? day(f.updated).replace(/^(\d+ \w{3})\w*/, '$1') : '?'),
      td('What to do', badge(p), el('span', { class: 'why' }, `${p.reason}.`)), td('Code', scanButton)));
    const panel = panelFor(plugin.slug, row.scan);
    if (panel) body.append(el('tr', { class: 'detail' }, el('td', { colspan: heads.length }, panel)));
  }
  const waiting = checked ? checked.list.plugins.length - rows.length : 0;
  factsBox.replaceChildren(
    el('h2', { id: 'h-facts' }, '2. What WordPress.org says'),
    progress,
    ...(rows.length ? [el('table', {}, el('thead', {}, el('tr', {}, ...heads.map((h) => el('th', { scope: 'col' }, h)))), body)] : []),
    ...(rows.length && !waiting ? [el('p', { class: 'hint' }, 'The table comes from what each author wrote. Only a scan reads the code. It reads the newest version in the directory, not the one on your site. The first scan downloads about 8 MB, later ones only the plugin. A very large plugin takes minutes, so use a computer for those.')] : []));
  drawZips();
  drawOrder();
}

// -------------------------------------------------------------------- scan

const live = el('div', { class: 'scanning' });
let failure: { key: string; nodes: Node[] } | null = null;

function panelFor(key: string, result: ScanResult | null): Node | null {
  if (running?.key === key) return live;
  if (failure?.key === key) return el('div', { class: 'result', role: 'alert' }, ...failure.nodes.map((n) => n.cloneNode(true)));
  return result ? resultView(result, scans.get(key)!.target) : null;
}

async function scan(key: string, source: string | Uint8Array): Promise<ScanResult | null> {
  if (running) return null;
  const target = checked?.target ?? (targetBox.value as Target);
  const began = performance.now();
  const bar = el('progress', { 'aria-label': 'Files read' });
  const step = el('p', { role: 'status' }, 'Starting');
  const reading = el('p', { class: 'hint file' });
  const clock = el('span', { class: 'clock' }, '0 s');
  const tick = setInterval(() => { clock.textContent = `${Math.round((performance.now() - began) / 1000)} s`; }, 500);
  const words = (p: Progress) => {
    const text = p.step === 'plugin' ? (typeof source === 'string' ? 'Getting the plugin' : 'Opening the zip')
      : p.step === 'php' ? 'Getting PHP and the rules'
      : p.step === 'reading' && p.total ? `Reading the code, ${p.total} ${p.total === 1 ? 'file' : 'files'}` : 'Starting PHP';
    if (step.textContent !== text) step.textContent = text;
    if (p.step !== 'reading' || !p.total) return;
    bar.max = p.total;
    bar.value = p.done;
    reading.textContent = `${p.done + 1} of ${p.total}: ${p.file}`;
  };
  const job = startScan(target, source, words);
  running = { key, stop: job.stop };
  failure = null;
  const stop = button('Stop', 'small', job.stop);
  live.replaceChildren(el('div', { class: 'live-top' }, step, clock, stop), bar, reading);
  drawFacts();
  stop.focus({ preventScroll: true });
  let result: ScanResult | null = null;
  try {
    result = await job.result;
    if (result) scans.set(key, { target, result });
    else failure = { key, nodes: [el('p', {}, 'Stopped. This scan has no result.')] };
  } catch (e) {
    failure = { key, nodes: explain(e as ScanError) };
  }
  clearInterval(tick);
  const hadFocus = stop === document.activeElement;
  running = null;
  drawFacts();
  // The Stop button is gone now. Put the keyboard back where the scan was started.
  if (hadFocus) (document.querySelector<HTMLElement>(`tr[data-slug="${CSS.escape(key)}"] button`) ?? file).focus({ preventScroll: true });
  return result;
}

function explain(e: ScanError): Node[] {
  if (e.reason === 'input') return [el('p', {}, e.message)];
  if (e.reason === 'memory') {
    return [el('p', {}, 'This plugin is too large for the browser. Use one of the installed scanners on a staging copy: '),
      el('ul', {}, ...INSTALLED.map(([name, href]) => el('li', {}, link(href, name))))];
  }
  return [el('p', {}, 'The scan broke off, so there is no result. Try it once more. If it happens again, please '),
    el('p', {}, link('https://github.com/rehan-decodes/plugin-php-check/issues/new?template=wrong-result.yml', 'report it'), ' with this message:'),
    el('pre', {}, e.message.slice(0, 600))];
}

function resultView(r: ScanResult, target: Target): HTMLElement {
  const groups = groupFindings(r.findings);
  const spot = (f: ScanResult['findings'][number]) => el('li', {}, el('code', {}, f.file), ' line ', el('b', {}, String(f.line)));
  const FIRST = 8;
  return el('div', { class: 'result' },
    el('p', { class: 'verdict' }, el('b', {}, scanSummary(r, target))),
    el('p', { class: 'hint' }, `${r.name || 'Plugin'}, version ${r.version || 'unknown'}, ${r.files} PHP ${r.files === 1 ? 'file' : 'files'} read.`),
    ...(groups.length ? [el('ul', { class: 'findings' }, ...groups.map((g) => el('li', { class: g.type },
      el('p', {}, el('span', { class: `kind ${g.type}` }, el('i', { 'aria-hidden': 'true' }), g.type === 'error' ? 'Error' : 'Warning'), ` ${g.message}`),
      el('ul', { class: 'places' }, ...g.places.slice(0, FIRST).map(spot)),
      ...(g.places.length > FIRST ? [el('details', {}, el('summary', {}, `${g.places.length - FIRST} more places`), el('ul', { class: 'places' }, ...g.places.slice(FIRST).map(spot)))] : [])))),
      el('p', { class: 'hint' }, `An error means PHP ${target} no longer has this, or treats it differently. A warning means it is outdated, or may be a problem. A finding is a pointer, not proof: the plugin may check the PHP version before it uses that line.`)] : []),
    ...(r.unread.length ? [el('p', { class: 'hint' }, `Could not be read: ${r.unread.slice(0, 10).join(', ')}${r.unread.length > 10 ? ` and ${r.unread.length - 10} more` : ''}.`)] : []));
}

// --------------------------------------------------------------------- zip

const zips: { key: string; name: string }[] = [];
const file = el('input', { type: 'file', id: 'zip', accept: '.zip,application/zip', class: 'sr' });
const drop = el('label', { for: 'zip', class: 'drop' }, el('b', {}, 'Drop a plugin zip here'), el('span', {}, 'or press to choose one, up to 30 MB'));
const zipResults = el('div', { class: 'zips' });
const zipCard = el('section', { class: 'card', 'aria-labelledby': 'h-zip' },
  el('h2', { id: 'h-zip' }, 'Scan a paid, custom or older plugin'),
  el('p', { class: 'hint' }, 'The zip is read in this browser and goes nowhere. Its code is read, never run.'),
  file, drop, zipResults);

file.addEventListener('change', () => {
  if (file.files?.[0]) void takeZip(file.files[0]);
  file.value = '';
});
for (const type of ['dragover', 'dragleave', 'drop'] as const) {
  drop.addEventListener(type, (e) => {
    e.preventDefault();
    drop.classList.toggle('over', type === 'dragover');
    if (type === 'drop' && e.dataTransfer?.files[0]) void takeZip(e.dataTransfer.files[0]);
  });
}
// A zip that misses the box should not replace the page.
for (const type of ['dragover', 'drop'] as const) addEventListener(type, (e) => e.preventDefault());

let zipCount = 0;
async function takeZip(f: File): Promise<void> {
  if (running) return;
  const entry = { key: `zip ${++zipCount}`, name: f.name };
  zips.unshift(entry);
  if (f.size > 30 * 1024 * 1024) {
    failure = { key: entry.key, nodes: explain(new ScanError('input', 'This zip is larger than 30 MB. Use one of the installed scanners for it.')) };
    return drawFacts();
  }
  const result = await scan(entry.key, new Uint8Array(await f.arrayBuffer()));
  // The same plugin in the list gets this result too.
  if (result?.folder && checked?.list.plugins.some((p) => p.slug === result.folder)) {
    scans.set(result.folder, scans.get(entry.key)!);
    drawFacts();
  }
}

function drawZips(): void {
  file.disabled = !!running;
  drop.classList.toggle('off', !!running);
  zipResults.replaceChildren(...zips.flatMap(({ key, name }) => {
    const panel = panelFor(key, scans.get(key)?.result ?? null);
    return panel ? [el('div', { class: 'zip' }, el('h3', {}, name), panel)] : [];
  }));
}

// ------------------------------------------------------------------- order

function drawOrder(): void {
  const rows = rowsNow();
  const head = el('h2', { id: 'h-order' }, el('span', { class: 'number' }, '3. '), 'Your upgrade order');
  if (!checked || !rows.length) return orderBox.replaceChildren(head, el('p', { class: 'hint' }, 'Paste a list first.'));
  const { current, target } = checked;
  const item = (r: Row) => el('li', {},
    el('b', {}, r.facts.kind === 'found' || r.facts.kind === 'closed' ? r.facts.name : r.plugin.name),
    r.facts.kind === 'found' && r.plugin.version && r.place.group !== 'current' && r.place.group !== 'ask' ? ` ${r.plugin.version} to ${r.facts.version}` : ` ${r.plugin.version}`,
    el('span', { class: 'why' }, `${r.place.reason}.${r.scan ? ` Scan of version ${r.scan.version || 'unknown'}: ${scanSummary(r.scan, target)}` : ''}`));
  orderBox.replaceChildren(head,
    el('p', { class: 'hint' }, `From PHP ${current} to PHP ${target}. Made ${day(new Date().toISOString().slice(0, 10))}.`),
    el('ol', { class: 'steps' }, ...makeSteps(rows, current, target).map((s) => el('li', {}, el('h3', {}, s.title), el('p', {}, s.text),
      ...(s.rows.length ? [el('ul', {}, ...s.rows.map(item))] : [])))),
    el('p', { class: 'hint' }, 'This order comes from public plugin data and a code scan. Neither can promise that a site will work, so the staging copy has the last word.'),
    el('div', { class: 'actions' }, button('Print this list', 'main', () => print()), button('Download CSV', 'plain', saveCsv)));
}

function saveCsv(): void {
  if (!checked) return;
  const url = URL.createObjectURL(new Blob([toCsv(rowsNow(), checked.current, checked.target)], { type: 'text/csv' }));
  el('a', { href: url, download: `php-${checked.current}-to-${checked.target}-plugins.csv` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

// -------------------------------------------------------------------- page

document.getElementById('app')!.replaceChildren(
  el('div', { class: 'intro' },
    el('h1', {}, 'Find the plugin that breaks before your host changes PHP'),
    el('p', { class: 'lead' }, 'Paste your plugin list and choose the new PHP version. You get an order for the updates, and you can scan each plugin\'s code here in the browser. Nothing is installed on your site.')),
  listCard, factsBox, zipCard, orderBox,
  el('p', { class: 'note' }, `The scan uses PHP_CodeSniffer ${rules.phpcs} with PHPCompatibility ${rules.compat}. Those rules are an alpha version: they know PHP 8.5 and 8.6, and they can still be wrong. This is not a security check.`));
showDates();
drawOrder();
