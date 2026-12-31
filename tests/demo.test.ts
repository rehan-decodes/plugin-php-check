import { expect, test } from 'vitest';
import { CODE, CURRENT, LINE, PLACES, ROWS, TARGET, fix, orderText } from '../artifact/demo.ts';
import { makeSteps, nameOf } from '../src/report.ts';

test('the eight invented plugins stand where the tool puts them', () => {
  expect(ROWS.map((r) => [nameOf(r), r.place.group])).toEqual([
    ['Corner Gallery', 'before'],
    ['Simple Menu Cards', 'replace'],
    ['Tiny Forms', 'current'],
    ['Booking Helper Pro', 'ask'],
    ['Shop Labels', 'after'],
    ['Price Board', 'current'],
    ['Custom Footer', 'ask'],
    ['Old Slider', 'current'],
  ]);
});

test('every place on the board is used, and every plugin has one there', () => {
  expect(new Set(ROWS.map((r) => r.place.group))).toEqual(new Set(PLACES.map((p) => p.group)));
});

test('the clue and the tool name the same closing day', () => {
  const closed = ROWS.find((r) => r.facts.kind === 'closed')!;
  expect(closed.place.reason).toContain('2026-03-12');
  expect(closed.clue).toContain('12 March 2026');
});

test('the finding points at the right line, and the fix changes only that line', () => {
  const [old, fixed] = [CODE.split('\n'), fix(CODE).split('\n')];
  expect(old[LINE - 1]).toContain('utf8_encode(');
  expect(fixed.flatMap((l, i) => (l === old[i] ? [] : [i + 1]))).toEqual([LINE]);
});

test('the text to copy has every step and every plugin once, and says that it is a demo', () => {
  const text = orderText();
  expect(text).toContain('Demo data, not a real site.');
  expect(text.match(/^\d+\. .+/gm)).toEqual(makeSteps(ROWS, CURRENT, TARGET).map((s, i) => `${i + 1}. ${s.title}`));
  for (const r of ROWS) expect(text.split(`[ ] ${nameOf(r)} `)).toHaveLength(2);
  expect(text).toContain('[ ] Shop Labels 2.2.0 to 2.5.0: Version 2.5.0 needs PHP 8.3 or newer, and your site has 8.2.');
  expect(text).not.toMatch(/[\u2013\u2014]/);
});
