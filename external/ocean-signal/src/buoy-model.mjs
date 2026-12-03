// Original low-poly model. The profiles describe radius and height in meters.
const PARTS = [
  ['Flotation collar', [0.92, 0.24, 0.06, 1], [[0, -2], [4.4, -2], [5.2, -0.8], [5.2, 0.8], [4.3, 1.4], [0, 1.4]]],
  ['Dark lower hull', [0.055, 0.09, 0.13, 1], [[0, -3.3], [2.4, -3.3], [3.4, -1.9], [0, -1.9]]],
  ['White equipment housing', [0.82, 0.9, 0.92, 1], [[0, 1.4], [2.8, 1.4], [2.8, 3.4], [2, 4.3], [0, 4.3]]],
  ['Mast', [0.08, 0.17, 0.22, 1], [[0, 4.3], [0.7, 4.3], [0.45, 7.5], [0, 7.5]]],
  ['Signal lamp', [0.14, 0.9, 0.84, 1], [[0, 7.5], [0.95, 7.5], [0.95, 8.3], [0.48, 8.7], [0, 8.7]]],
];
const SIDES = 12;

function ringPoint([radius, y], index) {
  const theta = (index / SIDES) * Math.PI * 2;
  return [radius * Math.cos(theta), y, radius * Math.sin(theta)];
}

function lathe(profile) {
  const vertices = [];
  for (let band = 1; band < profile.length; band++) {
    for (let index = 0; index < SIDES; index++) {
      const a = ringPoint(profile[band - 1], index);
      const b = ringPoint(profile[band - 1], index + 1);
      const c = ringPoint(profile[band], index);
      const d = ringPoint(profile[band], index + 1);
      if (profile[band - 1][0] > 0) vertices.push(a, c, b);
      if (profile[band][0] > 0) vertices.push(b, c, d);
    }
  }
  return vertices;
}

export function createBuoyGlb() {
  const doc = {
    asset: { version: '2.0', generator: 'Ocean Signal buoy generator' },
    extensionsUsed: ['KHR_materials_unlit'],
    scene: 0, scenes: [{ nodes: [0] }],
    nodes: [{ name: 'Ocean Signal survey buoy', mesh: 0 }],
    meshes: [{ primitives: [] }], materials: [], accessors: [], bufferViews: [], buffers: [],
  };
  const chunks = [];
  let offset = 0;
  for (const [index, [name, color, profile]] of PARTS.entries()) {
    const vertices = lathe(profile);
    const positions = Buffer.alloc(vertices.length * 12);
    vertices.flat().forEach((value, i) => positions.writeFloatLE(value, i * 4));
    const bounds = (pick) => [0, 1, 2].map(axis => pick(...vertices.map(p => p[axis])));
    doc.bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: positions.length });
    doc.accessors.push({
      bufferView: index, componentType: 5126, count: vertices.length,
      type: 'VEC3', min: bounds(Math.min), max: bounds(Math.max),
    });
    doc.materials.push({
      name, extensions: { KHR_materials_unlit: {} }, pbrMetallicRoughness: { baseColorFactor: color },
    });
    doc.meshes[0].primitives.push({ attributes: { POSITION: index }, material: index });
    chunks.push(positions);
    offset += positions.length;
  }
  doc.buffers.push({ byteLength: offset });
  const json = JSON.stringify(doc);
  const encoded = Buffer.from(json.padEnd(Math.ceil(Buffer.byteLength(json) / 4) * 4, ' '));
  const header = Buffer.alloc(20);
  [0x46546c67, 2, 28 + encoded.length + offset, encoded.length, 0x4e4f534a]
    .forEach((word, index) => header.writeUInt32LE(word, index * 4));
  const binaryHeader = Buffer.alloc(8);
  binaryHeader.writeUInt32LE(offset, 0);
  binaryHeader.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([header, encoded, binaryHeader, ...chunks]);
}
