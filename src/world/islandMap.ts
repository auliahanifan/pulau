export const WORLD_W = 384;
export const WORLD_H = 216;

export type TerrainKind = 'ocean' | 'shallow' | 'sand' | 'grass' | 'dirt' | 'rock' | 'pier';

export interface StaticTree {
  id: string;
  x: number;
  y: number;
  variant: 0 | 1 | 2;
  shakeTimer: number;
}

export interface WildFlower {
  x: number;
  y: number;
  colorIdx: number;
  phase: number;
}

export interface BeachShell {
  id: string;
  x: number;
  y: number;
  kind: 'kerang' | 'bintang' | 'keong';
  collected: boolean;
  respawnTimer: number;
}

export interface IslandLandmark {
  pier: { x: number; y: number; w: number; h: number; fishSpotX: number; fishSpotY: number };
  boat: { x: number; y: number };
  windmill: { x: number; y: number };
  lighthouse: { x: number; y: number; lightY: number };
  campfire: { x: number; y: number };
}

export const LANDMARKS: IslandLandmark = {
  pier: { x: 84, y: 112, w: 46, h: 18, fishSpotX: 90, fishSpotY: 121 },
  boat: { x: 96, y: 136 },
  windmill: { x: 184, y: 102 },
  lighthouse: { x: 274, y: 86, lightY: 57 },
  campfire: { x: 158, y: 149 },
};

/**
 * Deterministic pseudo-random helper so terrain details stay crisp and repeatable.
 */
export function hash2d(x: number, y: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

/**
 * Smooth signed distance-like field for the miniature island shape (inspired by Concept D).
 * Returns value > 0 inside the island, ~0 at coastline, < 0 in ocean.
 */
export function sampleIslandElevation(x: number, y: number): number {
  // Center slightly right to balance pier on the left
  const cx = 200;
  const cy = 110;

  // Main island organic oval
  const dx = (x - cx) / 96;
  const dy = (y - cy) / 62;
  const angle = Math.atan2(dy, dx);

  // Organic bays & headlands matching Concept D silhouette
  const lobe =
    0.09 * Math.sin(angle * 2 - 0.6) +
    0.07 * Math.cos(angle * 3 + 0.5) +
    0.04 * Math.sin(angle * 5 - 1.2);

  // Subtle cove on south-west beach and jutting rocky peninsula on east
  const eastHeadland = Math.exp(-(((x - 274) / 36) ** 2 + ((y - 98) / 32) ** 2)) * 0.42;
  const westBeach = Math.exp(-(((x - 132) / 34) ** 2 + ((y - 122) / 30) ** 2)) * 0.25;
  const northForestBump = Math.exp(-(((x - 196) / 48) ** 2 + ((y - 68) / 28) ** 2)) * 0.26;

  const base = 1.0 + lobe - Math.hypot(dx, dy) + eastHeadland + westBeach + northForestBump;
  return base;
}

/**
 * Distance to the winding dirt trail connecting pier -> windmill -> south meadow -> lighthouse.
 */
const TRAIL_POINTS: Array<[number, number]> = [
  [124, 121],
  [144, 120],
  [164, 124],
  [186, 126],
  [210, 122],
  [234, 114],
  [254, 104],
  [268, 96],
];

function distToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const vx = bx - ax;
  const vy = by - ay;
  const lenSq = vx * vx + vy * vy;
  if (lenSq === 0) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / lenSq));
  return Math.hypot(px - (ax + vx * t), py - (ay + vy * t));
}

export function distanceToTrail(x: number, y: number): number {
  let minD = Infinity;
  for (let i = 0; i < TRAIL_POINTS.length - 1; i++) {
    const [ax, ay] = TRAIL_POINTS[i];
    const [bx, by] = TRAIL_POINTS[i + 1];
    const d = distToSegment(x, y, ax, ay, bx, by);
    if (d < minD) minD = d;
  }
  // Small spur up to windmill door
  const spur = distToSegment(x, y, 184, 125, 184, 110);
  return Math.min(minD, spur);
}

/**
 * Rocky eastern cliff zone under and south-east of the lighthouse.
 */
export function isRockyCliff(x: number, y: number, elev: number): boolean {
  if (elev <= 0.03) return false;
  // Southeast rocky face and lighthouse bluff
  const cliffCore = ((x - 270) / 36) ** 2 + ((y - 118) / 30) ** 2;
  const lighthouseBluff = ((x - 278) / 26) ** 2 + ((y - 96) / 24) ** 2;
  if (cliffCore < 1.0 && elev < 0.45) return true;
  if (lighthouseBluff < 0.85 && elev < 0.24) return true;
  if (x > 246 && y > 106 && elev < 0.32 && elev > 0.02) return true;
  return false;
}

export function getTerrainAt(x: number, y: number): TerrainKind {
  const { pier } = LANDMARKS;
  if (x >= pier.x && x <= pier.x + pier.w && y >= pier.y + 3 && y <= pier.y + pier.h - 2) {
    return 'pier';
  }

  const elev = sampleIslandElevation(x, y);
  if (elev < -0.14) return 'ocean';
  if (elev < 0.02) return 'shallow';
  if (isRockyCliff(x, y, elev)) return 'rock';
  if (elev < 0.24) return 'sand';

  // Dirt trail on grass
  if (distanceToTrail(x, y) < 6.4 && elev >= 0.22) {
    return 'dirt';
  }
  return 'grass';
}

export function createInitialTrees(): StaticTree[] {
  // Lush forest cluster on the northern half of the island (matching Concept D)
  const coords: Array<[number, number, 0 | 1 | 2]> = [
    [164, 62, 0],
    [182, 55, 1],
    [202, 54, 0],
    [220, 60, 2],
    [149, 75, 1],
    [168, 74, 2],
    [194, 68, 0],
    [214, 72, 1],
    [232, 74, 0],
    [154, 90, 0],
    [212, 87, 2],
    [232, 89, 1],
  ];

  return coords.map(([x, y, variant], i) => ({
    id: `tree-${i}`,
    x,
    y,
    variant,
    shakeTimer: 0,
  }));
}

export function createInitialFlowers(): WildFlower[] {
  const flowers: WildFlower[] = [];
  for (let i = 0; i < 42; i++) {
    const x = 132 + Math.floor(hash2d(i * 7, 13) * 145);
    const y = 76 + Math.floor(hash2d(i * 11, 29) * 72);
    if (getTerrainAt(x, y) !== 'grass') continue;
    if (Math.hypot(x - LANDMARKS.windmill.x, y - LANDMARKS.windmill.y) < 22) continue;
    if (Math.hypot(x - LANDMARKS.lighthouse.x, y - LANDMARKS.lighthouse.y) < 20) continue;
    if (y < 92 && x > 148 && x < 238) continue; // keep out of dense forest canopy
    flowers.push({
      x,
      y,
      colorIdx: i % 5,
      phase: hash2d(x, y) * Math.PI * 2,
    });
  }
  return flowers;
}

export function createInitialShells(): BeachShell[] {
  const spots: Array<[number, number, BeachShell['kind']]> = [
    [136, 146, 'kerang'],
    [180, 158, 'bintang'],
    [212, 153, 'keong'],
    [125, 96, 'kerang'],
    [144, 157, 'keong'],
  ];
  return spots.map(([x, y, kind], i) => ({
    id: `shell-${i}`,
    x,
    y,
    kind,
    collected: false,
    respawnTimer: 0,
  }));
}

/**
 * Checks whether the island keeper can walk to (x, y).
 */
export function isWalkable(x: number, y: number, trees: StaticTree[]): boolean {
  const t = getTerrainAt(x, y);
  if (t === 'ocean' || t === 'shallow' || t === 'rock') return false;

  // Windmill footprint collision
  const wm = LANDMARKS.windmill;
  if (Math.hypot((x - wm.x) / 14, (y - (wm.y + 4)) / 10) < 1) return false;

  // Lighthouse footprint collision
  const lh = LANDMARKS.lighthouse;
  if (Math.hypot((x - lh.x) / 13, (y - (lh.y + 4)) / 10) < 1) return false;

  // Campfire stone ring collision
  const cf = LANDMARKS.campfire;
  if (Math.hypot(x - cf.x, y - cf.y) < 9) return false;

  // Tree trunk collisions
  for (const tree of trees) {
    if (Math.hypot((x - tree.x) / 8, (y - (tree.y + 2)) / 5) < 1) return false;
  }

  return true;
}

/**
 * Clamps or snaps a desired target point onto the nearest walkable land/pier position.
 */
export function findNearestWalkable(tx: number, ty: number, trees: StaticTree[]): { x: number; y: number } | null {
  if (isWalkable(tx, ty, trees)) return { x: tx, y: ty };

  for (let r = 4; r <= 44; r += 4) {
    for (let a = 0; a < 16; a++) {
      const ang = (a / 16) * Math.PI * 2;
      const nx = tx + Math.cos(ang) * r;
      const ny = ty + Math.sin(ang) * r;
      if (isWalkable(nx, ny, trees)) {
        return { x: nx, y: ny };
      }
    }
  }
  return null;
}
