// The invented site of the Claude artifact. The places, reasons and steps are not written here:
// they come from the tool's own rules, so the demo can't say something the tool doesn't.
import type { Facts } from '../src/directory.ts';
import { type Group, place } from '../src/order.ts';
import { parseList } from '../src/parse.ts';
import { type Row, makeSteps, nameOf, versionsOf, whyOf } from '../src/report.ts';
import type { ScanResult } from '../src/scan-client.ts';
import source from './old-slider/includes/captions.php?raw';

export const CURRENT = '8.2';
export const TARGET = '8.5';

/** What the scanner says about artifact/old-slider. e2e/artifact.spec.ts scans it again and compares. */
export const SCAN: ScanResult = {
  files: 2,
  findings: [{
    file: 'old-slider/includes/captions.php', line: 46, column: 10, type: 'warning',
    message: 'Function utf8_encode() is deprecated since PHP 8.2; Use mb_convert_encoding(), UConverter::transcode() or iconv instead',
    rule: 'PHPCompatibility.FunctionUse.RemovedFunctions.utf8_encodeDeprecated',
  }],
  unread: [], memory: 0, name: 'Old Slider', version: '4.2.1', requiresPhp: '7.4', folder: 'old-slider',
};
export const FIXED_SCAN: ScanResult = { ...SCAN, findings: [] };
export const LINE = SCAN.findings[0]!.line;
export const CODE = source.replaceAll('\r\n', '\n');
export const fix = (code: string) => code.replace('utf8_encode( $text )', "mb_convert_encoding( $text, 'UTF-8', 'ISO-8859-1' )");

const LIST = `name,status,update,version
corner-gallery,active,available,3.4.0
simple-menu-cards,active,none,1.8.2
tiny-forms,active,none,1.9.0
booking-helper-pro,active,none,5.0.3
shop-labels,active,available,2.2.0
price-board,active,none,2.0.4
custom-footer,must-use,none,1.0.0
old-slider,active,none,4.2.1`;

const found = (name: string, version: string, requiresPhp: string): Facts => ({ kind: 'found', name, version, requiresPhp, tested: '', updated: '', download: '' });

interface Card {
  facts: Facts;
  /** For a plugin the directory has no name for. */
  name?: string;
  /** What the owner can see before choosing. */
  clue: string;
  /** One more sentence after the tool's own reason. */
  lesson: string;
}
const CARDS: Record<string, Card> = {
  'corner-gallery': {
    facts: found('Corner Gallery', '3.6.1', '7.4'),
    clue: 'An update is waiting.',
    lesson: 'Do it now and there is one thing less to do on the day PHP changes.',
  },
  'simple-menu-cards': {
    facts: { kind: 'closed', name: 'Simple Menu Cards', date: '2026-03-12', reason: 'Author Request' },
    clue: 'It works, but WordPress.org closed it on 12 March 2026.',
    lesson: 'It may run fine today. If PHP 8.5 breaks it, don’t expect a fix.',
  },
  'tiny-forms': {
    facts: found('Tiny Forms', '1.9.0', '8.0'),
    clue: 'No update is waiting.',
    lesson: '“Needs PHP 8.0” is only a minimum. It doesn’t promise that the plugin runs on 8.5, so scan its code too.',
  },
  'booking-helper-pro': {
    facts: { kind: 'missing' }, name: 'Booking Helper Pro',
    clue: 'A paid plugin, bought from its maker.',
    lesson: 'One question is enough: does your newest version run on PHP 8.5?',
  },
  'shop-labels': {
    facts: found('Shop Labels', '2.5.0', '8.3'),
    clue: 'An update is waiting.',
    lesson: 'So this one waits. Change PHP on the staging copy, then install it.',
  },
  'price-board': {
    facts: found('Price Board', '2.0.4', ''),
    clue: 'No update is waiting. Its author doesn’t say which PHP it needs.',
    lesson: 'That isn’t bad news. The author just didn’t say, and a scan tells you more.',
  },
  'custom-footer': {
    facts: { kind: 'missing' }, name: 'Custom Footer',
    clue: 'A few lines that a developer wrote for this site.',
    lesson: 'It runs on every page, so find out who wrote it before you change PHP.',
  },
  'old-slider': {
    facts: found('Old Slider', '4.2.1', '7.4'),
    clue: 'No update is waiting. A scan of its code found one warning.',
    lesson: 'A warning is a reason to look at the code. It doesn’t give you anything to install.',
  },
};

export interface DemoRow extends Row {
  clue: string;
  lesson: string;
}
export const ROWS: DemoRow[] = parseList(LIST).plugins.map((plugin) => {
  const { facts, name = plugin.name, clue, lesson } = CARDS[plugin.slug]!;
  return { plugin: { ...plugin, name }, facts, place: place(plugin, facts, CURRENT, TARGET), scan: plugin.slug === SCAN.folder ? SCAN : null, clue, lesson };
});

/** The five places a card can go. The tool's other two (a higher PHP, no answer) do not happen on this site. */
export const PLACES: { group: Group; help: string }[] = [
  { group: 'replace', help: 'Find another plugin for the job' },
  { group: 'ask', help: 'WordPress.org can’t tell you enough' },
  { group: 'before', help: `The new version runs on PHP ${CURRENT}` },
  { group: 'after', help: `The new version needs more than PHP ${CURRENT}` },
  { group: 'current', help: 'Nothing to install' },
];

export const namesIn = (group: Group) => ROWS.filter((r) => r.place.group === group).map(nameOf);

export const orderText = () => [
  `Upgrade order from PHP ${CURRENT} to PHP ${TARGET}`,
  'Demo data, not a real site.', '',
  ...makeSteps(ROWS, CURRENT, TARGET).flatMap((s, i) => [
    `${i + 1}. ${s.title}`, `   ${s.text}`,
    ...s.rows.map((r) => `   [ ] ${nameOf(r)} ${versionsOf(r)}: ${whyOf(r, TARGET)}`), '']),
  'From the demo of Plugin PHP Check, by Rehan Ur Rashid: https://rehanurrashid.com',
].join('\n');
