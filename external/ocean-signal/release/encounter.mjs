const TITLE = 'Ocean Signal';
const BUOY = 'survey-buoy';
const panel = (line) => ({ title: TITLE, lines: [line] });

export function create() {
  return { stage: 'searching', anchor: null, since: 0 };
}

export function step(state, _tick, { player, clock }) {
  if (!player || player.onGround || !clock || clock.status !== 'active') return null;
  if (![player.x, player.y, player.z, clock.elapsedSec].every(Number.isFinite)) return null;

  if (state.stage === 'searching') {
    // The preset starts heading north. Keep the signal fixed after acquisition.
    state.anchor = { x: player.x + 85, y: 0.2, z: player.z - 550 };
    state.stage = 'armed';
    return {
      panel: panel('Continue north. Look for the survey buoy just right of your flight path.'),
      entities: [{ op: 'spawn', id: BUOY, assetId: BUOY, pose: { ...state.anchor, y: -14 } }],
    };
  }

  if (state.stage === 'armed' && Math.hypot(player.x - state.anchor.x, player.z - state.anchor.z) <= 380) {
    state.stage = 'surfacing';
    state.since = clock.elapsedSec;
    return {
      panel: panel('Signal acquired. Watch the water off your right side.'),
      entities: [{ op: 'setPose', id: BUOY, pose: state.anchor, lerpSec: 2.4 }],
      fx: [
        { kind: 'puff', position: state.anchor, color: '#cfe8ef', sizeM: 4, lifetimeSec: 2 },
        { kind: 'decal', position: state.anchor, color: '#ecfcff', sizeM: 12, lifetimeSec: 4 },
      ],
      sounds: [{ preset: 'rumble', position: state.anchor, volume: 1, pitch: 0.85 }],
    };
  }

  if (state.stage === 'surfacing' && clock.elapsedSec - state.since >= 2.4) {
    state.stage = 'broadcasting';
    state.since = clock.elapsedSec;
    const lamp = { ...state.anchor, y: 8.7 };
    return {
      panel: panel('Buoy surfaced and transmitting. Continue north to finish the survey.'),
      fx: [{ kind: 'beam', position: lamp, end: { ...lamp, y: 30 }, color: '#89f4f1', sizeM: 0.24, lifetimeSec: 3 }],
      sounds: [{ preset: 'chime', position: lamp, volume: 1, pitch: 1 }],
    };
  }

  if (state.stage === 'broadcasting' && clock.elapsedSec - state.since >= 10) {
    state.stage = 'sinking';
    state.since = clock.elapsedSec;
    return {
      panel: panel('Transmission complete. The buoy is returning below the surface.'),
      entities: [{ op: 'setPose', id: BUOY, pose: { ...state.anchor, y: -14 }, lerpSec: 3 }],
      sounds: [{ preset: 'hiss', position: state.anchor, volume: 0.8, pitch: 0.7 }],
    };
  }

  if (state.stage === 'sinking' && clock.elapsedSec - state.since >= 3) {
    state.stage = 'finished';
    return { entities: [{ op: 'despawn', id: BUOY }] };
  }
  return null;
}

export function event() { return null; }
export function snapshot(state) { return state; }
export function restore(state, saved) { Object.assign(state, saved); }
export function dispose() {}
