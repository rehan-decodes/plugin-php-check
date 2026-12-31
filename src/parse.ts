export interface ListedPlugin {
  /** As it stood in the list. */
  name: string;
  /** The name used to look it up. */
  slug: string;
  /** True when the slug was made from a name such as "Contact Form 7". */
  guessed: boolean;
  version: string;
  kind: 'plugin' | 'must-use' | 'dropin';
  active: boolean | null;
  /** What WP-CLI said about an update, or null. */
  update: boolean | null;
}
export interface UnreadLine {
  line: number;
  text: string;
}
export interface ParsedList {
  plugins: ListedPlugin[];
  unread: UnreadLine[];
  repeated: string[];
}

export const MAX_PLUGINS = 300;
const STATUS = /^(active|inactive|active-network|must-use|dropin)$/;
const NOISE = /^(php )?(warning|notice|deprecated|fatal error|parse error|error|success|debug)\b.*:/i;
const DEFAULT_COLUMNS = ['name', 'status', 'update', 'version'];

/** WP-CLI names a plugin after its file or folder. One old plugin has another name in the directory. */
const ALIASES: Record<string, string> = { hello: 'hello-dolly' };

const toSlug = (name: string) =>
  name.normalize('NFKD').replace(/[\u0300-\u036f'’®™]/g, '').toLowerCase().replace(/[^a-z0-9_]+/g, '-').replace(/^-+|-+$/g, '');

function makePlugin(cell: string, more: Partial<Record<string, string>> = {}): ListedPlugin | null {
  const name = cell.trim().replace(/^([^/\s]+)\/[^/]+\.php$/i, '$1');
  const status = (more.status ?? '').trim().toLowerCase();
  const kind = status === 'must-use' ? 'must-use' : status === 'dropin' ? 'dropin' : 'plugin';
  const bare = kind === 'plugin' ? name.replace(/\.php$/i, '') : name;
  if (bare.length > 100 || !/^[\p{L}\p{N}][\p{L}\p{N} ._'’®™&:+(),!|\u2013-]*$/u.test(bare)) return null;
  const slug = toSlug(bare);
  if (!slug) return null;
  const update = (more.update ?? '').trim().toLowerCase();
  return {
    name: bare,
    slug: ALIASES[slug] ?? slug,
    guessed: !/^[a-z0-9_-]+$/i.test(bare),
    version: (more.version ?? '').trim(),
    kind,
    active: status === 'inactive' ? false : status ? true : null,
    update: update === 'available' ? true : update === 'none' ? false : null,
  };
}

function splitCsv(line: string): string[] {
  const cells: string[] = [];
  for (const m of line.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)) cells.push((m[1]?.replaceAll('""', '"') ?? m[2] ?? '').trim());
  return cells;
}

export function parseList(input: string): ParsedList {
  const found: ListedPlugin[] = [];
  const unread: UnreadLine[] = [];
  const lines = input.replace(/^\ufeff/, '').split(/\r\n|\r|\n/);

  // JSON can follow lines that PHP printed first.
  const start = lines.findIndex((l) => /^\s*\[\s*([{"\]]|$)/.test(l));
  const isJson = start >= 0 && lines.slice(0, start).every((l) => !l.trim() || NOISE.test(l.trim()));
  if (isJson) {
    lines.slice(0, start).forEach((text, i) => text.trim() && unread.push({ line: i + 1, text }));
    const rest = lines.slice(start).join('\n');
    try {
      for (const row of JSON.parse(rest.slice(0, rest.lastIndexOf(']') + 1)) as unknown[]) {
        const r = (typeof row === 'string' ? { name: row } : (row ?? {})) as Record<string, unknown>;
        const text = Object.fromEntries(Object.entries(r).map(([k, v]) => [k, String(v ?? '')]));
        const p = r.name ? makePlugin(text.name!, text) : null;
        if (p) found.push(p);
        else unread.push({ line: start + 1, text: JSON.stringify(row).slice(0, 200) });
      }
    } catch {
      unread.push({ line: start + 1, text: `This looks like JSON, but it is cut off or damaged: ${rest.slice(0, 80)}` });
    }
  } else {
    let columns: string[] | null = null;
    lines.forEach((raw, i) => {
      const text = raw.trim();
      if (!text || /^\+[-+]+\+?$/.test(text)) return;
      const fail = () => unread.push({ line: i + 1, text: raw });
      if (NOISE.test(text)) return fail();

      const table = text.startsWith('|');
      let cells = table ? text.replace(/^\||\|$/g, '').split('|').map((c) => c.trim())
        : raw.includes('\t') ? raw.split('\t').map((c) => c.trim())
        : text.includes(',') ? splitCsv(text)
        : [text];
      const lower = cells.map((c) => c.toLowerCase());
      if (lower.includes('name') && lower.every((c) => /^[a-z_]*$/.test(c))) {
        columns = lower;
        return;
      }

      if (cells.length > 1) {
        const names = columns ?? (STATUS.test(lower[1]!) ? DEFAULT_COLUMNS : null);
        if (names) {
          const at = (n: string) => cells[names.indexOf(n)];
          const p = cells.length >= Math.min(names.length, 4) && at('name') ? makePlugin(at('name')!, { status: at('status'), update: at('update'), version: at('version') }) : null;
          return p ? void found.push(p) : void fail();
        }
        // "akismet, jetpack" on one line
        if (!table && cells.every((c) => /^[a-z0-9][a-z0-9_-]*$/i.test(c))) return void cells.forEach((c) => found.push(makePlugin(c)!));
        if (table || raw.includes('\t')) return void fail();
        cells = [text];
      }
      const [, name = '', version = ''] = /^(?:[-*•]\s+)?(.*?)(?:\s+v?(\d+(?:\.\d+)+\S*))?$/.exec(cells[0]!) ?? [];
      const p = makePlugin(name, { version });
      if (p) found.push(p);
      else fail();
    });
  }

  const plugins = new Map<string, ListedPlugin>();
  const repeated: string[] = [];
  for (const p of found) {
    const key = `${p.kind}:${p.slug}`;
    if (plugins.has(key)) repeated.push(p.name);
    else if (plugins.size < MAX_PLUGINS) plugins.set(key, p);
    else unread.push({ line: 0, text: `${p.name} (one list can hold ${MAX_PLUGINS} plugins)` });
  }
  return { plugins: [...plugins.values()], unread, repeated };
}
