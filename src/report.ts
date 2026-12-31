import type { Facts } from './directory.ts';
import type { Group, Place } from './order.ts';
import type { ListedPlugin } from './parse.ts';
import type { Target } from './php-versions.ts';
import type { Finding, ScanResult } from './scan-client.ts';

export interface Row {
  plugin: ListedPlugin;
  facts: Facts;
  place: Place;
  scan: ScanResult | null;
}
export interface Step {
  title: string;
  text: string;
  rows: Row[];
}

export const LABEL: Record<Group, string> = {
  replace: 'Replace it first',
  ask: 'Ask or scan its zip',
  higher: 'Needs a higher PHP',
  before: 'Update before PHP',
  after: 'Update after PHP',
  current: 'Up to date',
  failed: 'Not checked',
};

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

/** One sentence for a finished scan. It never says that a plugin is safe. */
export function scanSummary({ findings, unread }: Pick<ScanResult, 'findings' | 'unread'>, target: Target): string {
  const errors = findings.filter((f) => f.type === 'error').length;
  const warnings = findings.length - errors;
  const missed = unread.length ? ` ${count(unread.length, 'file')} could not be read.` : '';
  if (!findings.length) return `No known problems found for PHP ${target}. This is not a guarantee.${missed}`;
  return `${[errors && count(errors, 'error'), warnings && count(warnings, 'warning')].filter(Boolean).join(' and ')} found for PHP ${target}.${missed}`;
}

/** The same message in many places is one thing to read, so findings are grouped by message. */
export function groupFindings(findings: Finding[]): { type: Finding['type']; message: string; places: Finding[] }[] {
  const groups = new Map<string, { type: Finding['type']; message: string; places: Finding[] }>();
  for (const f of findings) {
    const key = `${f.type} ${f.message}`;
    if (!groups.has(key)) groups.set(key, { type: f.type, message: f.message, places: [] });
    groups.get(key)!.places.push(f);
  }
  return [...groups.values()].sort((a, b) => a.type.localeCompare(b.type) || b.places.length - a.places.length);
}

export function makeSteps(rows: Row[], current: Target, target: Target): Step[] {
  const step = (group: Group, title: string, text: string): Step => ({ title, text, rows: rows.filter((r) => r.place.group === group) });
  const fixed = (title: string, text: string): Step & { always: true } => ({ title, text, rows: [], always: true });
  const all: (Step & { always?: true })[] = [
    fixed('Back up the site', 'Save the files and the database, and make sure you know how to put them back.'),
    fixed('Make a staging copy', 'Do the steps below on a copy of the site first. Repeat them on the live site when the copy works.'),
    step('replace', 'Replace these plugins', 'They are closed in the WordPress.org directory. Find another plugin that does the same job.'),
    step('ask', 'Sort these out', 'WordPress.org cannot tell you about these. Ask whoever made them if they work with the new PHP, or scan the zip.'),
    step('higher', `Don't move to PHP ${target} for these yet`, 'Their newest version needs a higher PHP than you chose. Choose a higher one, or wait.'),
    step('failed', 'Check these again', 'WordPress.org did not answer for them.'),
    step('before', 'Update these now', `Their authors say PHP ${current} is enough for the newest version.`),
    fixed(`Change PHP from ${current} to ${target}`, 'Usually in your hosting panel. Do this on the staging copy first.'),
    step('after', 'Update these after the change', `Their newest version needs more than PHP ${current}. Until you update, the old version runs on the new PHP, and a scan here does not read that old version. If you have its zip, scan it.`),
    fixed('Test, and keep the way back open', `Try the forms, the checkout, the login and the pages that earn money. If something breaks, switch back to PHP ${current} and look at that plugin first.`),
    step('current', 'Nothing to update', 'You have the newest version of these. A scan can still find something in their code.'),
  ];
  return all.filter((s) => s.always || s.rows.length).map(({ title, text, rows: r }) => ({ title, text, rows: r }));
}

/** How one plugin is written in the order: its name, the versions, and why it stands there. */
export const nameOf = ({ plugin, facts }: Row) => (facts.kind === 'found' || facts.kind === 'closed' ? facts.name : plugin.name);
export const versionsOf = ({ plugin, facts, place }: Row) =>
  facts.kind === 'found' && plugin.version && place.group !== 'current' && place.group !== 'ask' ? `${plugin.version} to ${facts.version}` : plugin.version;
export const whyOf = ({ place, scan }: Row, target: Target) => `${place.reason}.${scan ? ` Scan of version ${scan.version || 'unknown'}: ${scanSummary(scan, target)}` : ''}`;

/** A cell that starts like a formula would run in a spreadsheet, so it gets a quote in front. */
const cell = (v: string) => {
  const text = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};

export function toCsv(rows: Row[], current: Target, target: Target): string {
  const head = ['step', 'plugin', 'name', 'your version', 'newest version', 'needs PHP', 'tested with WordPress', 'last update', 'reason', 'scan'];
  const body = makeSteps(rows, current, target).flatMap((s, i) => s.rows.map(({ plugin, facts, place, scan }) => {
    const f = facts.kind === 'found' ? facts : null;
    return [`${i + 1}. ${s.title}`, plugin.slug, f?.name ?? plugin.name, plugin.version, f?.version ?? '', f?.requiresPhp ?? '', f?.tested ?? '', f?.updated ?? '', place.reason,
      scan ? `Version ${scan.version || 'unknown'}: ${scanSummary(scan, target)}` : 'Not scanned'];
  }));
  return `\ufeff${[head, ...body].map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`;
}
