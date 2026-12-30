import type { Facts } from './directory.ts';
import type { ListedPlugin } from './parse.ts';
import { type Target, comparePhp, compareVersion } from './php-versions.ts';

export type Group = 'replace' | 'ask' | 'higher' | 'before' | 'after' | 'current' | 'failed';
export interface Place {
  group: Group;
  reason: string;
}

/** Why no order can be made for these two versions, or ''. */
export function versionProblem(current: Target, target: Target): string {
  const d = comparePhp(target, current);
  if (d < 0) return `PHP ${target} is older than PHP ${current}. That's a downgrade, and this page doesn't plan those. Pick a newer version.`;
  if (d === 0) return `Your site already runs PHP ${current}. Pick a newer version to move to.`;
  return '';
}

export function place(p: ListedPlugin, facts: Facts, current: Target, target: Target): Place {
  if (p.kind === 'dropin') return { group: 'ask', reason: 'A drop-in file, usually put there by a cache or database plugin. Update that plugin' };
  if (p.kind === 'must-use') return { group: 'ask', reason: 'A must-use plugin, usually added by your host or developer. Ask them, or scan its zip' };
  if (facts.kind === 'failed') return { group: 'failed', reason: 'WordPress.org did not answer for this plugin' };
  if (facts.kind === 'closed') {
    const why = [facts.date && `on ${facts.date}`, facts.reason && `reason given: ${facts.reason}`].filter(Boolean).join(', ');
    return { group: 'replace', reason: `Closed in the WordPress.org directory${why && ` (${why})`}. It gets no more updates from there` };
  }
  if (facts.kind === 'missing') {
    if (p.guessed) return { group: 'ask', reason: `No plugin called "${p.slug}" in the directory. Try the name of its folder, or scan its zip` };
    return { group: 'ask', reason: `Not in the WordPress.org directory. ${p.update ? 'An update is waiting from its seller' : 'Ask the seller'}, or scan its zip` };
  }

  const needs = facts.requiresPhp;
  const says = needs ? `needs PHP ${needs} or newer` : 'names no minimum PHP';
  if (p.version && compareVersion(p.version, facts.version) > 0)
    return { group: 'ask', reason: `Your version is newer than ${facts.version} in the directory. It may be a paid or custom plugin with the same name. Scan its zip` };

  const waiting = !p.version || p.update === true || compareVersion(p.version, facts.version) < 0;
  if (needs && comparePhp(needs, target) > 0) return { group: 'higher', reason: `Version ${facts.version} ${says}, and you chose ${target}` };
  if (!waiting) return { group: 'current', reason: `You have the newest version. It ${says}` };
  if (needs && comparePhp(needs, current) > 0) return { group: 'after', reason: `Version ${facts.version} ${says}, and your site has ${current}` };
  if (!p.version) return { group: 'before', reason: `Make sure you have version ${facts.version}. It ${says}` };
  return { group: 'before', reason: `Version ${facts.version} ${says}, so your PHP ${current} is enough` };
}
