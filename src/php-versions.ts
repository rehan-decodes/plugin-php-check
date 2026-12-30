export const TARGETS = ['7.4', '8.0', '8.1', '8.2', '8.3', '8.4', '8.5', '8.6'] as const;
export type Target = (typeof TARGETS)[number];

/** The day security fixes end. Copied from php.net/supported-versions.php on 2026-12-30. */
export const ENDS: Record<Target, string> = {
  '7.4': '2022-11-28',
  '8.0': '2023-11-26',
  '8.1': '2025-12-31',
  '8.2': '2026-12-31',
  '8.3': '2027-12-31',
  '8.4': '2028-12-31',
  '8.5': '2029-12-31',
  '8.6': '2030-12-31',
};

/** Fresh dates from endoflife.date. The copy above stays when that fails. */
export async function freshEnds(get: typeof fetch = fetch): Promise<Record<Target, string>> {
  const ends = { ...ENDS };
  try {
    const res = await get('https://endoflife.date/api/v1/products/php/', { signal: AbortSignal.timeout(10_000) });
    const body = (await res.json()) as { result: { releases: { name: string; eolFrom: unknown }[] } };
    for (const r of body.result.releases) {
      if (r.name in ends && /^\d{4}-\d\d-\d\d$/.test(String(r.eolFrom))) ends[r.name as Target] = String(r.eolFrom);
    }
  } catch {
    return ENDS;
  }
  return ends;
}

/** "8.3.1" and "8.3" are the same for a site owner: compare the first two numbers only. */
export function comparePhp(a: string, b: string): number {
  const [x, y] = [a, b].map((v) => v.split('.').map(Number));
  return x![0]! - y![0]! || (x![1] ?? 0) - (y![1] ?? 0);
}

/** The PHP version in a "Requires PHP" line, or '' when it says nothing usable. */
export const cleanPhp = (text: unknown): string =>
  (typeof text === 'string' && /^\s*(\d+(?:\.\d+){0,2})(?![\d.])/.exec(text)?.[1]) || '';

const RANK: Record<string, number> = { dev: 0, alpha: 1, a: 1, beta: 2, b: 2, rc: 3 };
/** Plugin versions, close to PHP's version_compare: 1.0-beta < 1.0 < 1.0.1 */
export function compareVersion(a: string, b: string): number {
  const parts = (v: string) => v.toLowerCase().replace(/^v(?=\d)/, '').match(/\d+|[a-z]+/g) ?? [];
  const [x, y] = [parts(a), parts(b)];
  // a word before a release ranks under "nothing", a number above it
  const rank = (p: string | undefined) => (p === undefined ? 4 : /\d/.test(p) ? 5 : (RANK[p] ?? 4.5));
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const [p, q] = [x[i], y[i]];
    const d = rank(p) - rank(q);
    if (d === 0) {
      if (rank(p) === 5 && Number(p) !== Number(q)) return Number(p) - Number(q);
      continue;
    }
    // 1.0 and 1.0.0 are the same version
    const [longer, sign] = p === undefined ? [y, -1] : [x, 1];
    if ((p === undefined || q === undefined) && longer.slice(i).every((n) => /^0+$/.test(n))) return 0;
    return p === undefined || q === undefined ? (rank(p ?? q) > 4 ? sign : -sign) : d;
  }
  return 0;
}
