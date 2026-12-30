import { cleanPhp } from './php-versions.ts';

export type Facts =
  | { kind: 'found'; name: string; version: string; requiresPhp: string; tested: string; updated: string; download: string }
  | { kind: 'closed'; name: string; date: string; reason: string }
  | { kind: 'missing' }
  | { kind: 'failed' };

export const BATCH = 50;
const API = 'https://api.wordpress.org/plugins/info/1.2/?action=plugin_information';
// Parts of the answer this page never shows.
const LEAVE_OUT = ['sections', 'versions', 'screenshots', 'contributors', 'ratings', 'tags', 'banners', 'icons', 'reviews', 'short_description'];

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '-', mdash: '-', hellip: '...' };
const plain = (v: unknown) =>
  String(v ?? '').replace(/&(?:#(\d+)|#x([\da-f]+)|([a-z]+));/gi, (all, dec, hex, word) =>
    word ? (ENTITIES[word.toLowerCase()] ?? all) : String.fromCodePoint(Math.min(Number(dec ?? `0x${hex}`), 0x10ffff)));

export function readFacts(answer: unknown): Facts {
  const a = (answer ?? {}) as Record<string, unknown>;
  if (a.error === 'closed' || a.closed === true) return { kind: 'closed', name: plain(a.name), date: String(a.closed_date || ''), reason: plain(a.reason_text) };
  if (/^(Plugin not found|Invalid plugin slug)/.test(String(a.error ?? ''))) return { kind: 'missing' };
  const download = String(a.download_link ?? '');
  if (a.error || !a.slug || !a.version) return { kind: 'failed' };
  return {
    kind: 'found',
    name: plain(a.name),
    version: String(a.version),
    requiresPhp: cleanPhp(a.requires_php),
    tested: String(a.tested || ''),
    updated: String(a.last_updated ?? '').slice(0, 10),
    download: download.startsWith('https://downloads.wordpress.org/') ? download : '',
  };
}

/** Asks WordPress.org about each plugin, 50 at a time, one batch after another. */
export async function lookUp(slugs: string[], onBatch: (facts: Map<string, Facts>) => void, get: typeof fetch = fetch): Promise<void> {
  for (let i = 0; i < slugs.length; i += BATCH) {
    const batch = slugs.slice(i, i + BATCH);
    const url = API + batch.map((s) => `&request[slugs][]=${encodeURIComponent(s)}`).join('') + LEAVE_OUT.map((f) => `&request[fields][${f}]=0`).join('');
    let body: Record<string, unknown> = {};
    try {
      const res = await get(url, { signal: AbortSignal.timeout(20_000) });
      if (res.ok) body = ((await res.json()) ?? {}) as Record<string, unknown>;
    } catch {
      // Every plugin of this batch becomes "failed" below, and can be tried again.
    }
    onBatch(new Map(batch.map((s) => [s, readFacts(Object.hasOwn(body, s) ? body[s] : null)])));
  }
}
