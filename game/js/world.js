// world.js — the valley: terrain height field, river, lake, town, airfield,
// the ring course and every static prop the renderer draws. All procedural,
// seeded so every flight (and every screenshot) sees the same valley.

export const WATER_Y = 0;
export const RUNWAY = { x: 0, zMin: -520, zMax: 520, halfWidth: 26, heading: 0 };
export const TOWN = { x: 1550, z: -1750, radius: 560, baseY: 16 };
export const LAKE = { x: -1750, z: 1500, radius: 760 };

// Small deterministic PRNG (mulberry32) for prop placement.
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

// The river snakes north-south east of the airfield, past the town.
export function riverX(z) { return 950 + 520 * Math.sin(z * 0.00042 + 0.8) + 180 * Math.sin(z * 0.0013); }

// Terrain height in metres. Rolling farmland in the middle, a mountain wall
// to the west and north, the river carved through the east, a lake south-west.
export function terrainHeight(x, z) {
  let h = 34
    + 46 * Math.sin(x * 0.00085 + 1.7) * Math.cos(z * 0.00105)
    + 30 * Math.sin(x * 0.0021 + 0.4) * Math.sin(z * 0.0018 + 0.6)
    + 14 * Math.sin(x * 0.0052) * Math.cos(z * 0.0046 + 2.1);
  // Mountain walls: west ridge and north range, with craggy detail.
  const west = smooth(-1400, -3400, x);
  const north = smooth(-2600, -4600, z);
  const east = smooth(3400, 5200, x) * 0.7;
  const ridge = Math.max(west, north, east);
  h += ridge * (620 + 240 * Math.sin(x * 0.0016 + z * 0.0011) + 130 * Math.sin(x * 0.004 - z * 0.003));
  // River channel.
  const rd = Math.abs(x - riverX(z));
  h = lerp(-6, h, smooth(60, 300, rd));
  // Lake basin.
  const ld = Math.hypot(x - LAKE.x, z - LAKE.z);
  h = lerp(-9, h, smooth(LAKE.radius * 0.72, LAKE.radius * 1.25, ld));
  // Town plateau and airfield apron are graded flat.
  const td = Math.hypot(x - TOWN.x, z - TOWN.z);
  h = lerp(TOWN.baseY, h, smooth(TOWN.radius * 0.75, TOWN.radius * 1.45, td));
  const ad = Math.hypot(x * 1.15, Math.max(0, Math.abs(z) - 420));
  h = lerp(7, h, smooth(430, 1050, ad));
  return h;
}

// Colour of a terrain cell, by height, slope and a patchwork-field pattern.
export function terrainColor(x, z, h, slope) {
  if (h < WATER_Y + 0.6) return [24, 96, 156];                // deep water
  if (h < 5) return [226, 202, 148];                          // shore sand
  if (h > 500) return [246, 248, 255];                        // snow caps
  if (h > 420) return [176, 168, 178];                        // high scree
  if (h > 300 || slope > 0.8) return [118, 102, 96];          // bare rock
  if (h > 210) return [82, 116, 74];                          // high pasture / scrub
  // Farmland patchwork: 260 m fields in greens and golds.
  const fx = Math.floor((x + 6000) / 260), fz = Math.floor((z + 6000) / 260);
  const pick = ((fx * 73856093) ^ (fz * 19349663)) >>> 0;
  const fields = [
    [86, 158, 62], [122, 186, 70], [64, 138, 58], [216, 182, 78],
    [168, 198, 82], [104, 172, 88], [232, 204, 96], [76, 150, 76],
    [148, 128, 178], [238, 214, 70], [96, 176, 120], [198, 150, 84],
  ];
  const c = fields[pick % fields.length];
  // Forest belts on the steeper low ground.
  if (slope > 0.38) return [44, 102, 56];
  return c;
}

// The eight-ring Valley Tour. Each ring faces the previous point of the course.
export const COURSE = [
  { x: 0,    y: 175, z: -1500, label: 'Climb-out' },
  { x: 720,  y: 255, z: -2450, label: 'River bend' },
  { x: 1600, y: 300, z: -2150, label: 'Over the town' },
  { x: 2380, y: 395, z: -2250, label: 'East ridge' },
  { x: 2150, y: 310, z: -820,  label: 'Down the river' },
  { x: 1250, y: 245, z: 420,   label: 'South fields' },
  { x: 330,  y: 195, z: 1250,  label: 'Lake turn' },
  { x: 0,    y: 150, z: 1650,  label: 'Final approach' },
];
for (let i = 0; i < COURSE.length; i++) {
  const prev = i === 0 ? { x: 0, y: 60, z: -300 } : COURSE[i - 1];
  const dx = COURSE[i].x - prev.x, dy = COURSE[i].y - prev.y, dz = COURSE[i].z - prev.z;
  const len = Math.hypot(dx, dy, dz) || 1;
  COURSE[i].nx = dx / len; COURSE[i].ny = dy / len; COURSE[i].nz = dz / len;
}

// ---- Static props, generated once -------------------------------------------

function buildTown() {
  const rand = rng(20261219);
  const buildings = [];
  for (let i = 0; i < 240; i++) {
    const a = rand() * Math.PI * 2, r = Math.sqrt(rand()) * TOWN.radius * 0.82;
    const x = TOWN.x + Math.cos(a) * r, z = TOWN.z + Math.sin(a) * r * 0.85;
    if (Math.abs(x - riverX(z)) < 130) continue;              // keep the river clear
    const tall = r < 170;
    buildings.push({
      x, z, w: 26 + rand() * 34, d: 26 + rand() * 34,
      h: tall ? 55 + rand() * 95 : 16 + rand() * 38,
      hue: rand(), roof: rand(),
    });
  }
  // Church spire + water tower as landmarks.
  buildings.push({ x: TOWN.x - 90, z: TOWN.z + 60, w: 30, d: 52, h: 88, hue: 0.12, roof: 0.9, spire: true });
  buildings.push({ x: TOWN.x + 330, z: TOWN.z - 260, w: 20, d: 20, h: 74, hue: 0.55, roof: 0.2, tower: true });
  return buildings;
}

function buildTrees() {
  const rand = rng(777001);
  const trees = [];
  for (let i = 0; i < 5200 && trees.length < 2600; i++) {
    const x = (rand() - 0.5) * 8600, z = (rand() - 0.5) * 8600;
    const h = terrainHeight(x, z);
    if (h < 6 || h > 300) continue;
    if (Math.abs(x) < 190 && Math.abs(z) < 760) continue;    // airfield clear
    if (Math.hypot(x - TOWN.x, z - TOWN.z) < TOWN.radius * 0.95) continue;
    if (Math.abs(x - riverX(z)) < 85) continue;
    trees.push({ x, z, y: h, s: 0.75 + rand() * 0.9, hue: rand() });
  }
  return trees;
}

function buildClouds() {
  const rand = rng(424242);
  const clouds = [];
  for (let i = 0; i < 64; i++) {
    clouds.push({
      x: (rand() - 0.5) * 11000, y: 620 + rand() * 520, z: (rand() - 0.5) * 11000,
      s: 260 + rand() * 520, puffs: 4 + Math.floor(rand() * 4), seed: rand() * 100,
    });
  }
  return clouds;
}

export const BUILDINGS = buildTown();
export const TREES = buildTrees();
export const CLOUDS = buildClouds();
export const BALLOONS = [
  { x: -900, y: 430, z: -1900, hue: 0.0 }, { x: 2600, y: 520, z: -3600, hue: 0.55 },
  { x: -2300, y: 380, z: 600, hue: 0.33 }, { x: 900, y: 470, z: 2100, hue: 0.78 },
];
export const HANGARS = [
  { x: -150, z: -260, w: 90, d: 70, h: 26 }, { x: -155, z: -120, w: 80, d: 64, h: 24 },
  { x: 150, z: 180, w: 84, d: 66, h: 25 }, { x: -150, z: 60, w: 64, d: 54, h: 20 },
];

// Golden bonus stars strung between rings (collect for +750) and thermal
// columns that give free lift. Both sit just off the racing line so chasing
// them is a risk/reward detour.
export const STARS = [
  { x: 360, y: 228, z: -1980 }, { x: 1180, y: 292, z: -2320 },
  { x: 2050, y: 368, z: -2220 }, { x: 2280, y: 352, z: -1420 },
  { x: 1720, y: 272, z: -180 }, { x: 760, y: 222, z: 860 },
  { x: 150, y: 172, z: 1460 },
];
export const THERMALS = [
  { x: 520, z: -1750, r: 150 }, { x: 1900, z: -2550, r: 170 },
  { x: 1450, z: 150, r: 150 }, { x: -420, z: 1050, r: 160 },
];
// Roads: airfield -> town (with a river bridge), town -> east ridge,
// airfield -> lake shore. Drawn as ribbons over the terrain.
export const ROADS = [
  [[120, 420], [520, -420], [980, -1250], [1330, -1620], [1550, -1750]],
  [[1550, -1750], [2050, -1980], [2480, -2300]],
  [[-120, 480], [-760, 980], [-1280, 1380]],
  [[1550, -1750], [1380, -820], [1180, 240], [520, 720], [120, 520]],
];
