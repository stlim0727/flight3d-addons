import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { buildAddon, sha256 } from './build.mjs';

const deployed = process.argv[3];
const base = deployed ?? 'https://ocean-signal.example.test/releases/1.0.0/';
if (!base.endsWith('/')) throw new Error('The release directory URL must end with /');
const core = pathToFileURL(resolve(process.argv[2] ?? '../flight3d') + '/');
const fromCore = path => import(new URL(path, core));

function simulateAudio() {
  const started = [];
  const node = () => ({
    connect() {}, disconnect() {}, setTargetAtTime() {},
  });
  const context = {
    state: 'running', currentTime: 0,
    createBuffer(_channels, length) {
      const samples = new Float32Array(length);
      return { getChannelData: () => samples };
    },
    createBufferSource: () => ({
      ...node(), playbackRate: {}, start() { started.push(this); }, stop() { this.stopped = true; },
    }),
    createBiquadFilter: () => ({ ...node(), frequency: node() }),
    createGain: () => ({ ...node(), gain: node() }),
    createStereoPanner: () => ({ ...node(), pan: node() }),
  };
  return { started, audio: { ctx: context, effectiveVolume: 1, masterGain: node() } };
}

async function until(callback, description) {
  for (let attempt = 0; attempt < 500; attempt++) {
    const value = callback();
    if (value) return value;
    await sleep(10);
  }
  throw new Error(`Timed out waiting for ${description}`);
}

const dir = await mkdtemp(join(tmpdir(), 'ocean-signal-'));
try {
  const { manifest, catalog, release } = await buildAddon(base, dir);
  const [
    { validateAddonManifest, validateCatalog }, { buildAddonProfileUrl, resolveSharedAddonPack },
    { buildAddonPackFromProfile }, { createAddonScenarioDriver }, { createNodeAddonWorker },
    { loadScenarioScript }, { createScenarioEntities }, { loadScenarioEntityModel },
    { FLOW }, { Scene, PerspectiveCamera, Vector3 },
  ] = await Promise.all([
    fromCore('src/addons/addonContract.js'), fromCore('src/addons/addonCatalogBrowser.js'),
    fromCore('src/addons/baseAddonRegistry.js'), fromCore('src/addons/addonScenarioDriver.js'),
    fromCore('tests/helpers/nodeAddonWorker.js'), fromCore('src/addons/scenarioScripts.js'),
    fromCore('src/addons/scenarioEntities.js'), fromCore('src/addons/loadScenarioEntityModel.js'),
    fromCore('src/ui/GameFlowController.js'), fromCore('node_modules/three/build/three.module.js'),
  ]);
  const coreVersion = '1.3.0';
  for (const result of [validateAddonManifest(manifest, { coreVersion }), validateCatalog(catalog)]) {
    assert.equal(result.ok, true, result.errors.join('\n'));
  }

  const fetched = [];
  const fetchImpl = async url => {
    assert.ok(String(url).startsWith(base), `Unexpected resource ${url}`);
    const file = String(url).slice(base.length);
    assert.ok(release.has(file), `Missing release file ${file}`);
    fetched.push(file);
    if (!deployed) return new Response(release.get(file));
    const response = await fetch(url, { credentials: 'omit', redirect: 'error' });
    assert.equal(response.ok, true, `Published resource ${file} returned HTTP ${response.status}`);
    assert.equal(response.headers.get('access-control-allow-origin'), '*');
    assert.equal(sha256(new Uint8Array(await response.clone().arrayBuffer())), sha256(release.get(file)), file);
    return response;
  };
  if (deployed) await fetchImpl(`${base}catalog.json`);
  const share = buildAddonProfileUrl(catalog, [manifest.id], { coreVersion });
  const resolved = await resolveSharedAddonPack(share, { coreVersion, fetchImpl });
  assert.equal(resolved.scenario.packId, manifest.id);
  assert.equal(sha256(release.get('addon.json')), catalog.addons[0].sha256);
  const pack = buildAddonPackFromProfile(resolved.profile);
  assert.equal(pack?.scenario?.id ?? pack?.scenarios?.[0]?.id, 'ocean-signal');

  const { audio, started } = simulateAudio();
  const panels = new Map();
  const sim = {
    scene: new Scene(), camera: new PerspectiveCamera(), audio,
    position: new Vector3(0, 135, 0),
    gameFlow: { state: FLOW.FLIGHT }, demoDirector: {},
    flightUi: { setPanels(owner, entries) { panels.set(owner, entries); } },
  };
  sim.camera.position.copy(sim.position);
  let ready = false;
  const history = [];
  const driver = createAddonScenarioDriver(sim, {
    async loadScript(descriptor, options) {
      const module = await loadScenarioScript(descriptor, { ...options, createWorker: createNodeAddonWorker, fetchImpl });
      return {
        ...module,
        create(...args) {
          const handle = module.create(...args);
          void handle.ready.then(() => { ready = true; });
          return handle;
        },
        async step(...args) {
          const command = await module.step(...args);
          history.push(command);
          return command;
        },
      };
    },
    createEntities: scene => createScenarioEntities(scene, {
      loadModel: (asset, options) => loadScenarioEntityModel(asset, { ...options, fetchImpl }),
    }),
  });
  const tag = 'addon-script:ocean-signal';
  const buoyName = `${tag}:survey-buoy`;
  async function advance(dt, z) {
    sim.position.z = sim.camera.position.z = z;
    const count = history.length;
    driver.update(dt);
    return until(() => history.length > count && { command: history.at(-1) }, 'script step');
  }

  try {
    driver.start(null, resolved.scenario);
    await until(() => ready, 'guest Worker startup');
    await advance(0.12, 0);
    const buoy = await until(() => sim.scene.getObjectByName(buoyName), 'GLB load');
    assert.equal(buoy.position.y, -14);
    assert.equal(panels.get(tag)[0].title(), 'Ocean Signal');
    await advance(0.12, -100);
    assert.equal(started.length, 0);

    const surfacing = (await advance(0.12, -210)).command;
    assert.deepEqual(surfacing.fx.map(effect => effect.kind), ['puff', 'decal']);
    assert.equal(started.length, 1);
    await advance(1.2, -275);
    assert.ok(buoy.position.y > -14 && buoy.position.y < 0);
    const transmission = (await advance(1.28, -330)).command;
    assert.equal(transmission.fx[0].kind, 'beam');
    assert.ok(Math.abs(buoy.position.y - 0.2) < 1e-12);
    assert.equal(started.length, 2);
    const cooldown = (await advance(10.1, -740)).command;
    assert.equal(cooldown.sounds[0].preset, 'hiss');
    assert.equal(started.length, 3);
    await advance(3.12, -820);
    assert.equal(sim.scene.getObjectByName(buoyName), undefined);
    await advance(45, -2200);
    assert.equal(sim.addonScenarioRunner.status, 'completed');

    assert.deepEqual([...new Set(fetched)].sort(), deployed ? ['addon.json', 'catalog.json', 'encounter.mjs', 'survey-buoy.glb'] : ['addon.json', 'encounter.mjs', 'survey-buoy.glb']);
    console.log('PASS: manifest, catalog and pins, QuickJS trigger, GLB motion, visual/audio cues, objective and despawn.');
  } finally {
    driver.stop();
  }
  assert.equal(sim.scene.children.length, 0);
  assert.ok(started.every(source => source.stopped));
  assert.equal(panels.get(tag), undefined);
  console.log('PASS: scenario teardown removed Three.js objects, audio voices and the panel.');
} finally {
  await rm(dir, { recursive: true, force: true });
}
