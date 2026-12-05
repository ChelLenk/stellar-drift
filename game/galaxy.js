// galaxy.js — the sector itself: a seeded RNG and the procedural star map it builds.
//
// One fixed seed builds the same sector every run (stars, planets, asteroids,
// anomalies, home station), so the map is stable and every expedition flies the
// same stars. A ?seed= value in the URL rebuilds it from another seed.

export const WORLD_WIDTH = 2600;
export const WORLD_HEIGHT = 1800;
export const SECTOR_SEED = 20261204;

/** mulberry32: a small deterministic RNG. `seed` is any integer. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The six survey worlds of the sector, their fixed anchor spots and what they hold. */
const PLANET_DEFS = [
  {
    name: 'Aurelia', kind: 'Rocky world', x: 520, y: 420, radius: 52,
    colors: ['#c96a3b', '#8a3f22', '#e09a5f'], minerals: 30, data: 18,
    fuelRich: false, note: 'Iron-rich regolith, old impact craters, thin dusty air.',
  },
  {
    name: 'Virelia', kind: 'Ocean world', x: 2050, y: 480, radius: 62,
    colors: ['#2f7fd0', '#174a7d', '#7fd4e8'], minerals: 22, data: 34,
    fuelRich: false, note: 'Liquid oceans under thin cloud. Microbial mats in the shallows.',
  },
  {
    name: 'Kharos', kind: 'Desert world', x: 2150, y: 1350, radius: 56,
    colors: ['#d8a24a', '#9c6a26', '#f0cf8a'], minerals: 38, data: 16,
    fuelRich: false, note: 'Dune seas and glassy impact plains. Buried metal veins.',
  },
  {
    name: 'Thessa', kind: 'Ice world', x: 520, y: 1420, radius: 48,
    colors: ['#bfe6ef', '#6fa8bd', '#eefaff'], minerals: 18, data: 30,
    fuelRich: false, note: 'Frozen methane lakes. A warm vent glows under the ice.',
  },
  {
    name: 'Zepharion', kind: 'Gas giant', x: 1300, y: 300, radius: 74,
    colors: ['#e8c268', '#a8763a', '#f4e2a8'], minerals: 12, data: 40,
    fuelRich: true, note: 'Banded hydrogen skies. Scoopable fuel in the upper clouds.',
  },
  {
    name: 'Brumak', kind: 'Volcanic world', x: 1300, y: 1560, radius: 58,
    colors: ['#7d2a1e', '#3d130c', '#ff7a3c'], minerals: 44, data: 22,
    fuelRich: false, note: 'Lava flows and ash plumes. Fresh basalt, rich in ore.',
  },
];

/** Build the whole sector from `seed`: stars, planets, asteroids, anomalies, station. */
export function createSector(seed = SECTOR_SEED) {
  const rng = mulberry32(seed);
  const jitter = (value, amount) => value + (rng() - 0.5) * amount;

  // Three parallax star layers: far, dim and many; near, bright and few.
  const stars = [];
  const layerCounts = [150, 90, 45];
  for (let layer = 0; layer < 3; layer += 1) {
    for (let i = 0; i < layerCounts[layer]; i += 1) {
      stars.push({
        x: rng() * WORLD_WIDTH,
        y: rng() * WORLD_HEIGHT,
        radius: 0.6 + rng() * (0.7 + layer * 0.7),
        alpha: 0.35 + rng() * 0.55,
        parallax: 0.25 + layer * 0.35,
        twinkle: rng() * Math.PI * 2,
      });
    }
  }

  // The six planets, each with its own crater/band seed for the renderer.
  const planets = PLANET_DEFS.map((def) => ({
    ...def,
    x: jitter(def.x, 90),
    y: jitter(def.y, 70),
    surfaceSeed: Math.floor(rng() * 1e9),
    surveyed: false,
    surveyProgress: 0,
  }));

  // Drifting rock hazards, kept clear of the station and the planets.
  const asteroids = [];
  for (let i = 0; i < 16; i += 1) {
    let x = 0;
    let y = 0;
    let clear = false;
    for (let tries = 0; tries < 40 && !clear; tries += 1) {
      x = 120 + rng() * (WORLD_WIDTH - 240);
      y = 120 + rng() * (WORLD_HEIGHT - 240);
      clear = Math.hypot(x - 1300, y - 900) > 300
        && planets.every((p) => Math.hypot(x - p.x, y - p.y) > p.radius + 130);
    }
    const angle = rng() * Math.PI * 2;
    const speed = 8 + rng() * 16;
    asteroids.push({
      x, y,
      radius: 10 + rng() * 16,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      rotation: rng() * Math.PI * 2,
      spin: (rng() - 0.5) * 0.6,
      shapeSeed: Math.floor(rng() * 1e9),
    });
  }

  // Three faint signal anomalies out past the settled lanes: bonus survey data.
  const anomalies = [
    { x: jitter(1900, 120), y: jitter(760, 90), scanned: false, data: 15, note: 'An old beacon, still chirping. Its archive is intact.' },
    { x: jitter(760, 120), y: jitter(1080, 90), scanned: false, data: 15, note: 'A derelict probe, frozen mid-transmission.' },
    { x: jitter(1560, 120), y: jitter(1660, 70), scanned: false, data: 15, note: 'A signal with no sender. The pattern repeats every 11 seconds.' },
  ];

  const station = { x: 1300, y: 900, radius: 34, name: 'Home Station Meridian' };

  return { seed, stars, planets, asteroids, anomalies, station };
}
