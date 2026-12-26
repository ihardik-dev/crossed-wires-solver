import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const definitions = {
  dev: ['verified_labels.json', 'verified'],
  replay: ['replay_labels.json', join('.setofeyes','frames')],
  practice: ['practice_labels.json', join('.setofeyes','frames')],
  cache: ['cache_labels.json', join('.setofeyes','frames')]
};

// Each round belongs to one suite. A negative verdict only excludes one plug.
export function loadSuites() {
  const seen = new Set();
  const suites = {};
  for (const [name,[file,folder]] of Object.entries(definitions)) {
    const labels = JSON.parse(readFileSync(file, 'utf8'));
    for (const [id,label] of Object.entries(labels)) {
      if (seen.has(id)) throw Error('Round appears in multiple suites: '+id);
      seen.add(id);
      const keys = ['truePlug','falsePlug'].filter(key => Object.hasOwn(label,key));
      const p = label[keys[0]];
      if (!/^[a-f0-9]{16}$/.test(id) || keys.length !== 1 ||
          !Number.isInteger(p) || p < 0 || p > 11 || !label.batch)
        throw Error('Invalid label in '+file+' for '+id);
    }
    suites[name] = {labels, folder};
  }
  return suites;
}
