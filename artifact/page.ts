import '../src/style.css';
import './page.css';
import type { Group } from '../src/order.ts';
import { LABEL, nameOf } from '../src/report.ts';
import { badge, button, el, resultView, stepsView } from '../src/views.ts';
import { CODE, CURRENT, type DemoRow, FIXED_SCAN, LINE, PLACES, ROWS, SCAN, TARGET, fix, namesIn, orderText } from './demo.ts';

/** Set by scripts/artifact.ts: true once the project page is public. */
declare const __LINKS_LIVE__: boolean;
const ownCheck = () => (__LINKS_LIVE__
  ? [el('a', { class: 'plain', href: 'https://rehanurrashid.com/open-source/php-compatibility-checker/', target: '_blank', rel: 'noopener' }, 'Check your own list')]
  : []);

const SCREENS = ['The list', 'Sort it', 'One warning', 'The order'];
let screen = 0;
/** What the visitor chose, by plugin. Kept until "Start again", also when they look at another screen. */
const picks = new Map<string, Group>();
let shown = 0;
let fixed = false;

const app = document.getElementById('app')!;
const isRight = (r: DemoRow) => picks.get(r.plugin.slug) === r.place.group;
const list = (names: string[]) => names.join(' and ');
const title = (text: string) => el('h1', { tabindex: -1 }, text);

/** One row of facts, as in the tool's own table. */
const facts = (r: DemoRow): [string, string][] => {
  const f = r.facts.kind === 'found' ? r.facts : null;
  return [['Yours', r.plugin.version], ['Newest', f?.version ?? '?'], ['Needs PHP', f ? f.requiresPhp || 'not stated' : '?']];
};

function go(to: number): void {
  screen = to;
  draw();
  scrollTo(0, 0);
  app.querySelector('h1')!.focus({ preventScroll: true });
}

function draw(): void {
  const steps = el('nav', { 'aria-label': 'Screens' }, el('ol', { class: 'way' }, ...SCREENS.map((name, i) =>
    el('li', {}, button(`${i + 1}. ${name}`, 'step', () => go(i), i === screen ? { 'aria-current': 'step' } : {})))));
  app.replaceChildren(
    el('div', { class: 'bar' }, steps, el('p', { class: 'demo' }, 'Demo data, not a real site')),
    ...[start, sort, warning, order][screen]!());
}

// -------------------------------------------------------------------- list

const start = (): Node[] => [
  el('div', { class: 'hero' },
    el('div', { class: 'intro' },
      title('Which plugin blocks your PHP upgrade?'),
      el('p', { class: 'lead' }, `A small café has a website on PHP ${CURRENT}. The host is switching that off, and the owner wants to go to ${TARGET}. There are eight plugins on the site. Which ones need work first, and which can wait?`),
      el('div', { class: 'actions' }, button(picks.size ? 'Go on sorting' : 'Sort the eight plugins', 'main', () => go(1)), button('Show me the order', 'plain', () => go(3)))),
    el('div', { class: 'sign', 'aria-hidden': 'true' }, el('div', {}, el('span', {}, 'PHP'), el('b', {}, CURRENT), el('span', { class: 'arrow' }, '↓'), el('b', {}, TARGET)))),
  el('table', {}, el('caption', { class: 'sr' }, 'The eight plugins on the invented site'),
    el('thead', {}, el('tr', {}, ...['Plugin', 'Yours', 'Newest', 'Needs PHP', 'What the owner knows'].map((h) => el('th', { scope: 'col' }, h)))),
    el('tbody', {}, ...ROWS.map((r) => el('tr', {}, el('th', { scope: 'row' }, el('b', {}, nameOf(r))),
      ...facts(r).map(([k, v]) => el('td', { 'data-label': k }, v)), el('td', { 'data-label': 'What the owner knows' }, r.clue))))),
];

// -------------------------------------------------------------------- sort

/** Puts the keyboard on something in the card, and the whole card on the screen. */
function show(what: HTMLElement): void {
  what.focus({ preventScroll: true });
  what.closest('section')!.scrollIntoView({ block: 'nearest' });
}

function choose(group: Group): void {
  picks.set(ROWS[shown]!.plugin.slug, group);
  draw();
  show(app.querySelector<HTMLElement>('.next')!);
}

function sort(): Node[] {
  const row = ROWS[shown];
  const bins = el('div', { class: 'bins', role: 'group', 'aria-label': row ? `Where does ${nameOf(row)} go?` : 'Your board' }, ...PLACES.map(({ group, help }) => {
    const answered = !!row && picks.has(row.plugin.slug);
    const here = ROWS.filter((r) => picks.has(r.plugin.slug) && r.place.group === group);
    const inside = [badge({ group }), el('span', { class: 'why' }, help),
      ...(here.length ? [el('span', { class: 'chips' }, ...here.map((r) => el('span', { class: `chip${r === row ? ' new' : ''}` }, nameOf(r))))] : [])];
    if (!row || answered) return el('div', { class: `bin${row && row.place.group === group ? ' right' : ''}` }, ...inside);
    const bin = button('', 'bin', () => choose(group), { 'data-group': group });
    bin.append(...inside);
    bin.addEventListener('dragover', (e) => { e.preventDefault(); bin.classList.add('over'); });
    bin.addEventListener('dragleave', () => bin.classList.remove('over'));
    bin.addEventListener('drop', (e) => { e.preventDefault(); choose(group); });
    return bin;
  }));
  return [
    el('div', { class: 'intro' }, title('Where does each plugin go?'),
      el('p', { class: 'lead' }, `The site has PHP ${CURRENT} and is going to ${TARGET}. Press a place`, el('span', { class: 'mouse' }, ', or drag the card there'), '. You see the answer right away.')),
    el('div', { class: 'board' }, row ? card(row) : finish(), bins),
  ];
}

function card(r: DemoRow): HTMLElement {
  const answered = picks.has(r.plugin.slug);
  const last = shown === ROWS.length - 1;
  const box = el('section', { class: `card play${answered ? '' : ' grab'}`, 'aria-labelledby': 'plugin', draggable: answered ? 'false' : 'true' },
    el('p', { class: 'hint' }, `Plugin ${shown + 1} of ${ROWS.length}`),
    el('h2', { id: 'plugin', tabindex: -1 }, nameOf(r)),
    el('p', {}, r.clue),
    el('dl', {}, ...facts(r).map(([k, v]) => el('div', {}, el('dt', {}, k), el('dd', {}, v)))),
    ...(answered ? [
      el('div', { class: `answer ${isRight(r) ? 'yes' : 'no'}`, id: 'answer' },
        el('p', {}, el('b', {}, isRight(r) ? `Yes: ${LABEL[r.place.group]}.` : `Not there. It goes under “${LABEL[r.place.group]}”.`)),
        el('p', {}, `${r.place.reason}.`), el('p', {}, r.lesson)),
      button(last ? 'See how you did' : 'Next plugin', 'main next', () => {
        shown++;
        draw();
        show(app.querySelector<HTMLElement>('.board h2')!);
      }, { 'aria-describedby': 'answer' })] : []));
  box.addEventListener('dragstart', (e) => {
    e.dataTransfer!.setData('text/plain', nameOf(r));
    e.dataTransfer!.effectAllowed = 'move';
  });
  return box;
}

function finish(): HTMLElement {
  const right = ROWS.filter(isRight).length;
  return el('section', { class: 'card play', 'aria-labelledby': 'done' },
    el('h2', { id: 'done', tabindex: -1 }, `${right} of ${ROWS.length} in the right place`),
    el('p', {}, el('b', {}, 'So which one blocks the upgrade? '), `${list(namesIn('replace'))}. It’s closed, so replace it before you touch the rest.`),
    el('p', {}, `${list(namesIn('ask'))} can hold you up too, until somebody tells you whether they run on PHP ${TARGET}.`),
    el('p', {}, `And ${SCAN.name}, the one with the warning? That one is worth a look.`),
    el('div', { class: 'actions' }, button('Look at the warning', 'main', () => go(2)), button('Start again', 'plain', restart)));
}

function restart(): void {
  picks.clear();
  shown = 0;
  fixed = false;
  go(1);
}

// ----------------------------------------------------------------- warning

function warning(): Node[] {
  const from = LINE - 3;
  const lines = (fixed ? fix(CODE) : CODE).split('\n').slice(from - 1, LINE + 3);
  const swap = button(fixed ? 'Show the old line' : 'Show the fixed line', 'main', () => {
    fixed = !fixed;
    draw();
    app.querySelector<HTMLElement>('.swap')!.focus();
  });
  swap.classList.add('swap');
  return [
    el('div', { class: 'intro' }, title('One warning, one line'),
      el('p', { class: 'lead' }, `${SCAN.name} is invented, but the warning is real: it’s what the tool’s scanner says about this code.`)),
    el('div', { class: 'two' },
      el('section', { class: 'card', 'aria-label': 'The code and the scan' },
        el('p', { class: 'hint' }, el('code', {}, SCAN.findings[0]!.file)),
        el('ol', { class: `code${fixed ? ' fixed' : ''}`, start: from }, ...lines.map((text, i) =>
          el('li', from + i === LINE ? { class: 'hit' } : {}, el('span', { class: 'n', 'aria-hidden': 'true' }, String(from + i)), el('code', {}, text.replaceAll('\t', '  ') || ' ')))),
        el('div', { class: 'actions' }, swap),
        el('div', { role: 'status' }, resultView(fixed ? FIXED_SCAN : SCAN, TARGET))),
      el('section', { class: 'card', 'aria-labelledby': 'plain' },
        el('h2', { id: 'plain' }, 'In plain words'),
        el('p', {}, el('code', {}, 'utf8_encode()'), ' turns text from old files into the kind of text a website uses today. PHP has discouraged it since version 8.2 and plans to remove it later.'),
        el('p', {}, el('b', {}, `So does it block the move to ${TARGET}? `), `No. PHP ${TARGET} still runs this line. It can fill the error log with the same message, which it can already do on ${CURRENT}.`),
        el('p', {}, el('b', {}, 'What to do with it: '), 'send the file name and the line number to the plugin’s author. If you change the line yourself, the next update puts the old one back.'),
        el('p', {}, el('b', {}, 'Is it an error instead? '), 'Then look at it before you change PHP. The new version no longer has that code, or treats it differently.'),
        el('div', { class: 'actions' }, button('See the whole order', 'main', () => go(3))))),
  ];
}

// ------------------------------------------------------------------- order

function order(): Node[] {
  const fallback = el('div', { class: 'field', hidden: true });
  const copy = button('Copy the order', 'main', async () => {
    try {
      await navigator.clipboard.writeText(orderText());
      copy.textContent = 'Copied';
      setTimeout(() => { copy.textContent = 'Copy the order'; }, 2000);
    } catch {
      const box = el('textarea', { id: 'text', rows: 12, readonly: true });
      box.value = orderText();
      fallback.replaceChildren(el('label', { for: 'text' }, 'The order as text'), el('p', { class: 'hint', role: 'status' }, 'Your browser blocked copying. The text below is selected, so copy it from there.'), box);
      fallback.hidden = false;
      box.focus();
      box.select();
      // Selecting jumps to the last line. The reader starts at the first one.
      requestAnimationFrame(() => { box.scrollTop = 0; });
    }
  });
  return [
    el('div', { class: 'intro' }, title('The order for this site'),
      el('p', { class: 'lead' }, 'Every plugin in its place. The tool writes a list like this for your own site.')),
    el('section', { class: 'card', 'aria-labelledby': 'from-to' },
      el('h2', { id: 'from-to' }, `From PHP ${CURRENT} to PHP ${TARGET}`),
      el('div', { class: 'actions' }, copy, ...ownCheck(), button('Sort them again', 'plain', restart)),
      fallback,
      stepsView(ROWS, CURRENT, TARGET),
      el('p', { class: 'hint' }, 'An order like this comes from public plugin data and a code scan. Neither can promise that a site will work, so the staging copy has the last word.')),
  ];
}

draw();
