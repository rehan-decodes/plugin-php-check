import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { BATCH, type Facts, lookUp, readFacts } from '../src/directory.ts';

// Saved from api.wordpress.org on 2026-12-30.
const saved = JSON.parse(readFileSync('tests/fixtures/plugin-information.json', 'utf8')) as Record<string, unknown>;
const ask = async (slugs: string[], get: (url: string) => Promise<Response>) => {
  const all = new Map<string, Facts>();
  const steps: number[] = [];
  await lookUp(slugs, (m) => { m.forEach((v, k) => all.set(k, v)); steps.push(all.size); }, get as unknown as typeof fetch);
  return { all, steps };
};

test('found, closed and unknown', async () => {
  const { all } = await ask(Object.keys(saved), async () => Response.json(saved));
  expect(all.get('contact-form-7')).toEqual({ kind: 'found', name: 'Contact Form 7', version: '6.2.7', requiresPhp: '8.3', tested: '7.2', updated: '2026-12-27', download: 'https://downloads.wordpress.org/plugin/contact-form-7.6.2.7.zip' });
  expect(all.get('wp-gdpr-compliance')).toEqual({ kind: 'closed', name: 'Cookie Information | Free GDPR Consent Solution', date: '2024-02-23', reason: 'Author Request' });
  expect(all.get('my-custom-plugin-xyz')).toEqual({ kind: 'missing' });
});

test('no PHP version declared, names with codes, and a download from elsewhere', () => {
  const base = { slug: 'x', version: '1.0', name: 'Tom &amp; Jerry&#8217;s &lt;b&gt;', requires_php: false, last_updated: '2026-01-02 1:00am GMT' };
  expect(readFacts({ ...base, download_link: 'https://evil.example/x.zip' })).toMatchObject({ requiresPhp: '', name: 'Tom & Jerry’s <b>', download: '' });
});

test('failed: no network, an error page, a wrong shape', async () => {
  for (const get of [
    async () => { throw new TypeError('offline'); },
    async () => new Response('busy', { status: 503 }),
    async () => new Response('<html>'),
    async () => Response.json({ error: 'Invalid Input' }),
    async () => Response.json(null),
  ]) expect((await ask(['a', 'constructor'], get)).all).toEqual(new Map([['a', { kind: 'failed' }], ['constructor', { kind: 'failed' }]]));
});

test('batches of 50, one after another, and one failed batch leaves the rest alone', async () => {
  let open = 0;
  let calls = 0;
  const slugs = Array.from({ length: 120 }, (_, i) => `p-${i}`);
  const { all, steps } = await ask(slugs, async (url) => {
    expect(++open).toBe(1);
    const names = [...new URL(url).searchParams.getAll('request[slugs][]')];
    expect(names.length).toBeLessThanOrEqual(BATCH);
    await new Promise((r) => setTimeout(r, 5));
    open--;
    if (++calls === 2) return new Response('', { status: 500 });
    return Response.json(Object.fromEntries(names.map((n) => [n, { error: 'Plugin not found.' }])));
  });
  expect(steps).toEqual([50, 100, 120]);
  expect([...all.values()].filter((f) => f.kind === 'failed')).toHaveLength(50);
});
