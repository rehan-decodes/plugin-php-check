import type { Target } from './php-versions.ts';

export interface Finding {
  file: string;
  line: number;
  column: number;
  type: 'error' | 'warning';
  message: string;
  rule: string;
}
export interface ScanResult {
  files: number;
  findings: Finding[];
  /** Files the scanner gave up on. */
  unread: string[];
  memory: number;
  name: string;
  version: string;
  requiresPhp: string;
  folder: string;
}
export interface ScanRequest {
  target: Target;
  /** A download address, or the bytes of a dropped zip. */
  source: string | Uint8Array;
  rulesUrl: string;
}
export type FromWorker =
  | { step: 'plugin' | 'php' }
  | { step: 'reading'; done: number; total: number; file: string }
  | { step: 'finished'; result: ScanResult }
  | { step: 'failed'; reason: 'input' | 'memory' | 'other'; message: string };

export type Progress = Exclude<FromWorker, { step: 'finished' } | { step: 'failed' }>;

export class ScanError extends Error {
  readonly reason: 'input' | 'memory' | 'other';
  constructor(reason: 'input' | 'memory' | 'other', message: string) {
    super(message);
    this.reason = reason;
  }
}

/** Each scan gets a new worker, so Stop can end it at once and give its memory back. */
export function startScan(target: Target, source: string | Uint8Array, onProgress: (p: Progress) => void) {
  const worker = new Worker(new URL('./scan.worker.ts', import.meta.url), { type: 'module' });
  let stopped: () => void;
  const result = new Promise<ScanResult | null>((resolve, reject) => {
    stopped = () => resolve(null);
    worker.addEventListener('message', ({ data }: MessageEvent<FromWorker>) => {
      if (data.step === 'finished') resolve(data.result);
      else if (data.step === 'failed') reject(new ScanError(data.reason, data.message));
      else onProgress(data);
    });
    worker.addEventListener('error', (e) => reject(new ScanError('other', e.message || 'The scanner could not start')));
  }).finally(() => worker.terminate());
  const rulesUrl = new URL(`${import.meta.env.BASE_URL}rules.zip`, location.href).href;
  worker.postMessage({ target, source, rulesUrl } satisfies ScanRequest);
  return { result, stop: () => stopped() };
}
