import { unzipSync } from 'fflate';

export const MAX_PACKED = 30 * 1024 * 1024;
export const MAX_UNPACKED = 200 * 1024 * 1024;

export interface Plugin {
  files: Record<string, Uint8Array>;
  name: string;
  version: string;
  requiresPhp: string;
  /** The folder in the zip, which is the plugin's name on the site. */
  folder: string;
}

/** A message that can be shown to the visitor as it is. */
export class ZipError extends Error {}

const badPath = (name: string) =>
  /^[/\\]|^[a-z]:|\0/i.test(name) || name.split(/[/\\]/).includes('..');

/** Opens a plugin zip and keeps its PHP files. The zip is not trusted. */
export function readPlugin(zip: Uint8Array): Plugin {
  if (zip.length > MAX_PACKED) throw new ZipError('This zip is larger than 30 MB. Use one of the installed scanners for it.');
  let unpacked = 0;
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(zip, {
      filter: ({ name, originalSize }) => {
        if (badPath(name)) throw new ZipError(`This zip has an unsafe file path, so it was not opened: ${name.slice(0, 120)}`);
        // fflate never writes more than the size stated here, so the sum is a real limit.
        unpacked += originalSize;
        if (unpacked > MAX_UNPACKED) throw new ZipError('This zip unpacks to more than 200 MB. Use one of the installed scanners for it.');
        return /\.php$/i.test(name) && !name.startsWith('__MACOSX/');
      },
    });
  } catch (e) {
    if (e instanceof ZipError) throw e;
    throw new ZipError('This file could not be opened as a zip.');
  }
  const names = Object.keys(files);
  if (!names.length) throw new ZipError('There are no PHP files in this zip, so there is nothing to scan.');
  const folder = new Set(names.map((n) => (n.includes('/') ? n.slice(0, n.indexOf('/')) : '')));
  return { files, folder: folder.size === 1 ? [...folder][0]! : '', ...header(files, names) };
}

/** WordPress reads the header from the first 8 KB of a PHP file in the plugin's own folder. */
function header(files: Record<string, Uint8Array>, names: string[]) {
  const top = names.filter((n) => n.split('/').length <= 2).sort((a, b) => a.length - b.length);
  for (const n of top) {
    const text = new TextDecoder().decode(files[n]!.subarray(0, 8192));
    const field = (label: string) =>
      new RegExp(`^(?:[ \\t]*<\\?php)?[ \\t/*#@]*${label}:(.*)$`, 'im').exec(text)?.[1]?.replace(/\s*(?:\*\/|\?>).*/, '').trim() ?? '';
    const name = field('Plugin Name');
    if (name) return { name, version: field('Version'), requiresPhp: field('Requires PHP') };
  }
  return { name: '', version: '', requiresPhp: '' };
}
