// The parts of the page that the tool and the Claude artifact both show.
import type { Place } from './order.ts';
import type { Target } from './php-versions.ts';
import { LABEL, type Row, groupFindings, makeSteps, nameOf, scanSummary, versionsOf, whyOf } from './report.ts';
import type { ScanResult } from './scan-client.ts';

type Attrs = Record<string, string | number | boolean | ((e: never) => void)>;
/** Text is always added as text, never as HTML. */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...kids: Array<Node | string>): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [name, v] of Object.entries(attrs)) {
    if (typeof v === 'function') node.addEventListener(name, v as EventListener);
    else if (typeof v === 'boolean') node.toggleAttribute(name, v);
    else node.setAttribute(name, String(v));
  }
  node.append(...kids);
  return node;
}
export const link = (href: string, text: string) => el('a', { href, target: '_blank', rel: 'noopener' }, text);
export const button = (text: string, look: string, click: () => void, more: Attrs = {}) => el('button', { type: 'button', class: look, click, ...more }, text);
export const day = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' });

export const badge = ({ group }: Pick<Place, 'group'>) => el('span', { class: `badge ${group}` }, el('i', { 'aria-hidden': 'true' }), LABEL[group]);

export function resultView(r: ScanResult, target: Target): HTMLElement {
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

export function stepsView(rows: Row[], current: Target, target: Target): HTMLElement {
  const item = (r: Row) => el('li', {}, el('b', {}, nameOf(r)), ` ${versionsOf(r)}`, el('span', { class: 'why' }, whyOf(r, target)));
  return el('ol', { class: 'steps' }, ...makeSteps(rows, current, target).map((s) => el('li', {}, el('h3', {}, s.title), el('p', {}, s.text),
    ...(s.rows.length ? [el('ul', {}, ...s.rows.map(item))] : []))));
}
