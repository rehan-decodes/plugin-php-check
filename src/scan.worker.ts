import { PHP, loadPHPRuntime } from '@php-wasm/universal';
import { createSpawnHandler } from '@php-wasm/util';
import { getPHPLoaderModule } from '@php-wasm/web-8-3';
import { unzipSync } from 'fflate';
import { TARGETS } from './php-versions.ts';
import driver from './scan.php?raw';
import type { FromWorker, ScanRequest } from './scan-client.ts';
import { ZipError, readPlugin } from './zip.ts';

const say = (m: FromWorker) => postMessage(m);

async function download(url: string, what: string): Promise<Uint8Array> {
  let res: Response;
  try {
    res = await fetch(url);
  } catch {
    throw new ZipError(`${what} could not be downloaded. Check your connection and try again.`);
  }
  if (!res.ok) throw new ZipError(`${what} could not be downloaded (error ${res.status}).`);
  return new Uint8Array(await res.arrayBuffer());
}

function write(php: PHP, root: string, files: Record<string, Uint8Array>) {
  const made = new Set<string>();
  for (const [name, bytes] of Object.entries(files)) {
    if (name.endsWith('/')) continue;
    const path = `${root}/${name.replaceAll('\\', '/')}`;
    const dir = path.slice(0, path.lastIndexOf('/'));
    if (!made.has(dir)) {
      php.mkdir(dir);
      made.add(dir);
    }
    php.writeFile(path, bytes);
  }
}

async function scan({ target, source, rulesUrl }: ScanRequest) {
  // The version goes into PHP code, so only a known one is allowed.
  if (!(TARGETS as readonly string[]).includes(target)) throw new Error(`Unknown PHP version ${target}`);

  say({ step: 'plugin' });
  const plugin = readPlugin(typeof source === 'string' ? await download(source, 'The plugin') : source);

  say({ step: 'php' });
  const [rules, runtime] = await Promise.all([
    download(rulesUrl, 'The rules'),
    getPHPLoaderModule().then((m) => loadPHPRuntime(m as never, { processId: 1 } as never)),
  ]);
  const php = new PHP(runtime);
  // The scanner asks the shell about the screen. There is no shell here, so every command fails.
  await php.setSpawnHandler(createSpawnHandler((_command, process) => process.exit(1)));
  write(php, '/rules', unzipSync(rules));
  write(php, '/plugin', plugin.files);
  plugin.files = {};

  let finished = false;
  php.onMessage(async (text) => {
    const m = JSON.parse(text);
    if ('findings' in m) {
      finished = true;
      say({ step: 'finished', result: { ...m, name: plugin.name, version: plugin.version, requiresPhp: plugin.requiresPhp, folder: plugin.folder } });
    } else say({ step: 'reading', ...m });
    return '';
  });
  say({ step: 'reading', done: 0, total: 0, file: '' });
  const out = await php.run({ code: driver.replace('<?php', `<?php $target = '${target}';`) });
  if (!finished) throw new Error(out.errors || out.text || 'PHP stopped without an answer');
}

addEventListener('message', async (e: MessageEvent<ScanRequest>) => {
  try {
    await scan(e.data);
  } catch (err) {
    const text = String((err as Error)?.message ?? err);
    if (err instanceof ZipError) say({ step: 'failed', reason: 'input', message: text });
    else if (/memory|out of bounds|RangeError|allocation/i.test(text)) say({ step: 'failed', reason: 'memory', message: text });
    else say({ step: 'failed', reason: 'other', message: text });
  }
});
