import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { hash } from '../.sdk/build.mjs';

const root = '.setofeyes';
const read = path => readFileSync(path, 'utf8');
const version = JSON.parse(read(join(root,'version.json'))).id;

// Keep the SDK's cached player in the offline browser. Only the displayed
// pixels are exported for benchmarking.
export function loadSample(id) {
  if (!/^[a-f0-9]{16}$/.test(id)) throw Error('Invalid sample ID');
  const row = JSON.parse(read(join(root,'samples',id+'.json')));
  if (row.version !== version || !/^[a-f0-9]{64}$/.test(row.digest) ||
      hash(JSON.stringify(row)).slice(0,16) !== id) throw Error('Invalid sample '+id);
  const js = read(join(root,row.digest+'.txt'));
  if (hash(js) !== row.digest) throw Error('Invalid player');
  return {js, data:row.data, limit:row.limit, instructions:row.instructions};
}
