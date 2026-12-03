import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createBuoyGlb } from './src/buoy-model.mjs';

export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const encode = object => Buffer.from(JSON.stringify(object, null, 2) + '\n');

export async function buildAddon(baseUrl, directory = 'dist') {
  const base = new URL(baseUrl);
  if (base.protocol !== 'https:' || base.username || base.password || base.search || base.hash) {
    throw new TypeError('Use an HTTPS release directory URL without credentials, query, or fragment.');
  }
  if (!base.pathname.endsWith('/')) base.pathname += '/';
  const url = name => new URL(name, base).href;
  const script = await readFile(new URL('./src/encounter.mjs', import.meta.url));
  const model = createBuoyGlb();
  const manifest = {
    schemaVersion: 1, id: 'ocean-lab/scenario/ocean-signal', publisher: 'ocean-lab',
    version: '1.0.0', coreRange: { min: '1.3.0', maxExclusive: '2.0.0' },
    dependencies: [], license: 'MIT', attribution: 'Ocean Signal add-on',
    scenario: {
      id: 'ocean-signal', title: 'Ocean Signal', kind: 'tour',
      description: 'Watch an offshore survey buoy surface, transmit, and sink.',
      briefing: 'Maintain your northbound heading at roughly 450 ft and look just right of the flight path.',
      start: {
        frame: 'wgs84', latitude: 33.48, longitude: 125.98, altitudeM: 135, headingDeg: 0, speedKnots: 92,
      },
      objectives: [{ id: 'survey', type: 'survive', durationSec: 60 }],
      events: [], requiredAddons: [],
      scripts: [{
        id: 'ocean-signal', kind: 'scenario-script', abiVersion: 1,
        url: url('encounter.mjs'), sha256: sha256(script),
        capabilities: ['world.clock', 'world.player', 'flightUi.panel.set', 'entities.spawn',
          'entities.setPose', 'entities.despawn', 'fx.emit', 'audio.playSound'],
        entityAssets: [{ id: 'survey-buoy', url: url('survey-buoy.glb'), sha256: sha256(model) }],
      }],
    },
  };
  const bytes = encode(manifest);
  const catalog = {
    schemaVersion: 1,
    addons: [{ id: manifest.id, version: manifest.version, title: manifest.scenario.title,
      url: url('addon.json'), sha256: sha256(bytes) }],
  };
  const release = new Map([
    ['addon.json', bytes], ['catalog.json', encode(catalog)], ['encounter.mjs', script], ['survey-buoy.glb', model],
    ['LICENSE', await readFile(new URL('./LICENSE', import.meta.url))],
  ]);
  await mkdir(directory, { recursive: true });
  await Promise.all([...release].map(([name, contents]) => writeFile(resolve(directory, name), contents)));
  return { manifest, catalog, release };
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const [base, directory] = process.argv.slice(2);
  if (!base) {
    console.error('Usage: node build.mjs <https-release-directory> [output-directory]');
    process.exitCode = 1;
  } else {
    const { catalog } = await buildAddon(base, directory);
    console.log('Built Ocean Signal. Manifest URL:', catalog.addons[0].url);
  }
}
