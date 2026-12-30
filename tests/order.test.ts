import * as fc from 'fast-check';
import { expect, test } from 'vitest';
import type { Facts } from '../src/directory.ts';
import { place, versionProblem } from '../src/order.ts';
import { parseList } from '../src/parse.ts';
import { ENDS, TARGETS, cleanPhp, comparePhp, compareVersion, freshEnds } from '../src/php-versions.ts';

const plugin = (line: string) => parseList(line).plugins[0]!;
const found = (version: string, requiresPhp: string): Facts => ({ kind: 'found', name: 'X', version, requiresPhp, tested: '7.0', updated: '2026-12-01', download: '' });
const at = (line: string, facts: Facts, current = '8.2', target = '8.5') => place(plugin(line), facts, current as '8.2', target as '8.5');

test('rule 1: closed in the directory, replace first', () => {
  const r = at('x,active,available,1.0', { kind: 'closed', name: 'X', date: '2024-02-23', reason: 'Author Request' });
  expect(r.group).toBe('replace');
  expect(r.reason).toContain('2024-02-23');
  expect(r.reason).toContain('Author Request');
});
test('rule 2: the new version runs on the PHP you have, update before', () => {
  expect(at('x,active,available,1.0', found('2.0', '7.4')).group).toBe('before');
  expect(at('x,active,available,1.0', found('2.0', '8.2.5')).group).toBe('before');
  expect(at('x,active,available,1.0', found('2.0', '')).group).toBe('before');
});
test('rule 3: the new version needs more PHP than you have, update after', () => {
  expect(at('x,active,available,1.0', found('2.0', '8.3')).group).toBe('after');
  expect(at('x,active,available,1.0', found('2.0', '8.5.1')).group).toBe('after');
});
test('rule 4: the new version needs more PHP than you chose', () => {
  expect(at('x,active,available,1.0', found('2.0', '8.6')).group).toBe('higher');
  expect(at('x,active,none,2.0', found('2.0', '9')).group).toBe('higher');
});
test('rule 5: not in the directory, ask the seller or scan the zip', () => {
  expect(at('x,active,none,1.0', { kind: 'missing' })).toMatchObject({ group: 'ask', reason: expect.stringContaining('Ask the seller') });
  expect(at('Yoast SEO', { kind: 'missing' }).reason).toContain('name of its folder');
  expect(at('x,must-use,none,1.0', { kind: 'missing' }).group).toBe('ask');
  expect(at('x,active,none,3.0', found('2.0', '7.4')).group).toBe('ask');
});
test('rule 6: current', () => {
  expect(at('x,active,none,2.0', found('2.0', '7.4')).group).toBe('current');
  expect(at('x,active,none,2.0', found('2.0.0', '')).group).toBe('current');
});
test('an old list is corrected by the directory, and no answer is not a verdict', () => {
  expect(at('x,active,none,1.0', found('2.0', '7.4')).group).toBe('before');
  expect(at('x', found('2.0', '7.4')).reason).toContain('Make sure you have version 2.0');
  expect(at('x,active,none,2.0', { kind: 'failed' }).group).toBe('failed');
});

test('a downgrade or the same version stops', () => {
  expect(versionProblem('8.5', '8.2')).toContain('downgrade');
  expect(versionProblem('8.5', '8.5')).toContain('already');
  expect(versionProblem('8.2', '8.5')).toBe('');
});

test('PHP versions as people write them', () => {
  expect(['7.4.0', '8', '8.1+', ' 7.2 ', '', 'latest', false, null].map(cleanPhp)).toEqual(['7.4.0', '8', '8.1', '7.2', '', '', '', '']);
  expect(comparePhp('8', '8.0')).toBe(0);
  expect(comparePhp('7.4.0', '7.4')).toBe(0);
  expect(comparePhp('8.10', '8.9')).toBeGreaterThan(0);
});

test('plugin versions', () => {
  const up = ['1.0-dev', '1.0-alpha', '1.0-beta1', '1.0-beta2', '1.0-rc1', '1.0', '1.0.1', '1.2', '1.10', '2'];
  for (let i = 1; i < up.length; i++) {
    expect(compareVersion(up[i - 1]!, up[i]!), `${up[i - 1]} < ${up[i]}`).toBeLessThan(0);
    expect(compareVersion(up[i]!, up[i - 1]!), `${up[i]} > ${up[i - 1]}`).toBeGreaterThan(0);
  }
  expect(compareVersion('v1.7', '1.7.0')).toBe(0);
});

test('every mix of versions gets one place with a reason', async () => {
  const php = fc.constantFrom('', '5.6', '7.4', '8', '8.2', '8.3', '8.5', '8.6', '9.0');
  const v = fc.constantFrom('1.0', '1.1', '2.0', '2.0.0', '3.0-beta');
  await fc.assert(fc.property(v, v, php, fc.constantFrom(...TARGETS), fc.constantFrom(...TARGETS), (mine, newest, needs, current, target) => {
    if (versionProblem(current, target)) return;
    const r = at(`x,active,none,${mine}`, found(newest, needs), current, target);
    expect(r.reason.length).toBeGreaterThan(10);
    if (r.group === 'before') expect(needs === '' || comparePhp(needs, current) <= 0).toBe(true);
    if (r.group === 'after') expect(comparePhp(needs, current) > 0 && comparePhp(needs, target) <= 0).toBe(true);
    if (needs && comparePhp(needs, target) > 0 && compareVersion(mine, newest) <= 0) expect(r.group).toBe('higher');
  }));
});

test('PHP dates: fresh ones when they come, the bundled ones when not', async () => {
  const reply = (body: unknown) => (async () => Response.json(body)) as unknown as typeof fetch;
  expect((await freshEnds(reply({ result: { releases: [{ name: '8.5', eolFrom: '2030-06-30' }, { name: '9.9', eolFrom: '2040-01-01' }, { name: '8.4', eolFrom: null }] } })))).toEqual({ ...ENDS, '8.5': '2030-06-30' });
  expect(await freshEnds(reply({ nothing: true }))).toEqual(ENDS);
  expect(await freshEnds((async () => { throw new Error('offline'); }) as unknown as typeof fetch)).toEqual(ENDS);
});
