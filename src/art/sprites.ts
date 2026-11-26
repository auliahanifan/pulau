import { PALETTE } from './palette';
import {
  WORLD_W,
  WORLD_H,
  LANDMARKS,
  getTerrainAt,
  hash2d,
  sampleIslandElevation,
} from '../world/islandMap';

export interface SpriteBank {
  islandBase: HTMLCanvasElement;
  trees: HTMLCanvasElement[];
  windmillTower: HTMLCanvasElement;
  lighthouseOff: HTMLCanvasElement;
  lighthouseOn: HTMLCanvasElement;
  pier: HTMLCanvasElement;
  boat: HTMLCanvasElement;
  sheepIdle: HTMLCanvasElement;
  sheepWalk: HTMLCanvasElement;
  sheepSleep: HTMLCanvasElement;
  keeperDown: [HTMLCanvasElement, HTMLCanvasElement];
  keeperUp: [HTMLCanvasElement, HTMLCanvasElement];
  keeperSide: [HTMLCanvasElement, HTMLCanvasElement];
  shells: Record<'kerang' | 'bintang' | 'keong', HTMLCanvasElement>;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  return [c, ctx];
}

function px(ctx: CanvasRenderingContext2D, x: number, y: number, color: string, w = 1, h = 1): void {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), w, h);
}

/**
 * Draw pixel art using ASCII art grid for ultra-clean crisp silhouettes.
 */
function drawPixelGrid(
  ctx: CanvasRenderingContext2D,
  rows: string[],
  colors: Record<string, string>,
  ox = 0,
  oy = 0
): void {
  for (let y = 0; y < rows.length; y++) {
    const row = rows[y];
    for (let x = 0; x < row.length; x++) {
      const ch = row[x];
      const col = colors[ch];
      if (col) {
        ctx.fillStyle = col;
        ctx.fillRect(ox + x, oy + y, 1, 1);
      }
    }
  }
}

/**
 * Pre-renders the static miniature island terrain (sand, grass, dirt trail, rocky cliff)
 * onto a transparent 384x216 offscreen canvas so ocean waves animate cleanly underneath.
 */
function buildIslandBase(): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(WORLD_W, WORLD_H);

  // First pass: base terrain pixels
  for (let y = 26; y < WORLD_H - 22; y++) {
    for (let x = 80; x < WORLD_W - 44; x++) {
      const t = getTerrainAt(x, y);
      if (t === 'ocean' || t === 'shallow' || t === 'pier') continue;

      const n = hash2d(x, y);
      const elev = sampleIslandElevation(x, y);

      if (t === 'sand') {
        let col: string = PALETTE.sandMid;
        if (elev < 0.08) col = PALETTE.sandShadow;
        else if (elev > 0.16 && n > 0.35) col = PALETTE.sandLight;
        else if (n > 0.88) col = PALETTE.sandHighlight;
        else if (n < 0.12) col = PALETTE.sandShadow;
        px(ctx, x, y, col);
      } else if (t === 'grass') {
        // Subtle 2x2 pixel-art texture & grass edge lip
        const northT = getTerrainAt(x, y - 1);
        const southT = getTerrainAt(x, y + 1);
        const south2T = getTerrainAt(x, y + 2);

        let col: string = PALETTE.grassMid;
        if (southT === 'sand' || southT === 'shallow' || southT === 'rock') {
          col = PALETTE.outlineSoft;
        } else if (south2T === 'sand' || south2T === 'rock') {
          col = PALETTE.grassDark;
        } else if (northT === 'sand' || northT === 'rock') {
          col = PALETTE.grassBright;
        } else {
          const patch = hash2d(Math.floor(x / 3), Math.floor(y / 3));
          if (patch > 0.66) col = PALETTE.grassLight;
          else if (patch < 0.2) col = PALETTE.grassDark;
          if (n > 0.93) col = PALETTE.grassBright;
        }
        px(ctx, x, y, col);
      } else if (t === 'dirt') {
        const edge =
          getTerrainAt(x - 1, y) !== 'dirt' ||
          getTerrainAt(x + 1, y) !== 'dirt' ||
          getTerrainAt(x, y - 1) !== 'dirt' ||
          getTerrainAt(x, y + 1) !== 'dirt';
        let col: string = PALETTE.dirtMid;
        if (edge) col = PALETTE.dirtBorder;
        else if (n > 0.78) col = PALETTE.dirtLight;
        else if (n < 0.15) col = PALETTE.dirtBorder;
        px(ctx, x, y, col);
      } else if (t === 'rock') {
        // Organic craggy cliff base (chunky faceted rock clusters added in pass 2)
        const southOcean = sampleIslandElevation(x, y + 1) <= 0.02;
        const ridge = Math.sin(x * 0.24 + y * 0.19) + (hash2d(Math.floor(x / 3), Math.floor(y / 3)) - 0.5) * 1.4;
        let col: string = PALETTE.rockMid;
        if (southOcean) col = PALETTE.outline;
        else if (ridge > 0.72) col = PALETTE.rockHighlight;
        else if (ridge > 0.18) col = PALETTE.rockLight;
        else if (ridge < -0.45) col = PALETTE.rockDark;
        px(ctx, x, y, col);
      }
    }
  }

  // Second pass: crisp dark outline along the coastline where sand/rock touches water
  for (let y = 27; y < WORLD_H - 23; y++) {
    for (let x = 81; x < WORLD_W - 45; x++) {
      const t = getTerrainAt(x, y);
      if (t !== 'sand' && t !== 'rock') continue;
      const touchingWater =
        getTerrainAt(x, y + 1) === 'shallow' ||
        getTerrainAt(x - 1, y) === 'shallow' ||
        getTerrainAt(x + 1, y) === 'shallow';
      if (touchingWater) {
        px(ctx, x, y, t === 'rock' ? PALETTE.outline : '#9c6c36');
      }
    }
  }

  // Organic layered shoreline boulders across the eastern rocky cliff
  const extraRocks: Array<[number, number, number]> = [
    [289, 100, 6],
    [293, 111, 6],
    [284, 116, 7],
    [275, 121, 6],
    [288, 124, 6],
    [264, 128, 7],
    [277, 132, 6],
    [253, 135, 6],
    [266, 139, 6],
    [245, 142, 5],
    [256, 144, 5],
    [248, 126, 5],
    [271, 109, 5],
  ];
  for (const [rx, ry, r] of extraRocks) {
    drawBoulder(ctx, rx, ry, r);
  }

  return canvas;
}

function drawBoulder(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number): void {
  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      const d = Math.hypot(dx / (r * 1.15), dy / (r * 0.85));
      if (d > 1) continue;
      let col: string = PALETTE.rockMid;
      if (d > 0.78) col = PALETTE.outline;
      else if (dy < -r * 0.15 && dx < r * 0.2) col = PALETTE.rockHighlight;
      else if (dy < 0) col = PALETTE.rockLight;
      else if (dy > r * 0.25) col = PALETTE.rockDark;
      px(ctx, cx + dx, cy + dy, col);
    }
  }
}

/**
 * Rich lush 16-bit top-down tree sprite (3 subtle variants).
 */
function buildTreeSprite(variant: 0 | 1 | 2): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(28, 32);

  // Trunk
  px(ctx, 11, 21, PALETTE.outline, 6, 8);
  px(ctx, 12, 21, PALETTE.trunkDark, 4, 7);
  px(ctx, 12, 22, PALETTE.trunkMid, 2, 6);
  px(ctx, 13, 22, PALETTE.trunkLight, 1, 5);
  // Small root flare
  px(ctx, 10, 27, PALETTE.outline, 8, 2);
  px(ctx, 11, 27, PALETTE.trunkMid, 6, 1);

  // Leafy multi-cluster canopy
  const clusters: Array<[number, number, number, number]> =
    variant === 0
      ? [
          [14, 13, 11, 9],
          [9, 15, 6, 5],
          [19, 15, 6, 5],
          [14, 8, 7, 6],
        ]
      : variant === 1
        ? [
            [14, 14, 10, 8],
            [10, 10, 6, 6],
            [18, 11, 6, 5],
            [14, 7, 6, 5],
          ]
        : [
            [14, 14, 11, 8],
            [9, 12, 6, 6],
            [19, 13, 6, 5],
            [13, 8, 8, 6],
          ];

  // Outline silhouette
  for (let y = 0; y < 26; y++) {
    for (let x = 0; x < 28; x++) {
      let inside = false;
      for (const [cx, cy, rx, ry] of clusters) {
        if (((x - cx) / (rx + 1)) ** 2 + ((y - cy) / (ry + 1)) ** 2 <= 1) {
          inside = true;
          break;
        }
      }
      if (inside) px(ctx, x, y, PALETTE.outline);
    }
  }

  // Shaded foliage fill with top-left sunlight
  for (let y = 1; y < 25; y++) {
    for (let x = 1; x < 27; x++) {
      let inside = false;
      for (const [cx, cy, rx, ry] of clusters) {
        if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1) {
          inside = true;
          break;
        }
      }
      if (!inside) continue;

      const lightScore = (15 - y) * 0.75 + (14 - x) * 0.45 + (hash2d(x + variant * 19, y) - 0.5) * 4.5;
      let col: string = PALETTE.leafMid;
      if (lightScore > 6.5) col = PALETTE.leafHighlight;
      else if (lightScore > 2.2) col = PALETTE.leafLight;
      else if (lightScore < -4.2) col = PALETTE.leafShadow;
      else if (lightScore < -1.0) col = PALETTE.leafDark;
      px(ctx, x, y, col);
    }
  }

  return canvas;
}

/**
 * Wooden windmill tower (without blades, which rotate dynamically in renderer).
 */
function buildWindmillTower(): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(28, 36);

  // Tapered wooden tower body
  for (let y = 11; y <= 33; y++) {
    const t = (y - 11) / 22;
    const halfW = Math.round(5 + t * 4.5);
    const left = 14 - halfW;
    const right = 14 + halfW;

    px(ctx, left - 1, y, PALETTE.outline, right - left + 3, 1);
    for (let x = left; x <= right; x++) {
      const rel = (x - left) / Math.max(1, right - left);
      const plank = (x + (y % 4 === 0 ? 1 : 0)) % 3 === 0;
      let col: string = PALETTE.woodMid;
      if (rel < 0.28) col = PALETTE.woodHighlight;
      else if (rel < 0.55) col = PALETTE.woodLight;
      else if (rel > 0.82) col = PALETTE.woodDark;
      if (plank && rel > 0.15 && rel < 0.85) col = PALETTE.woodDark;
      // Stone foundation at very bottom
      if (y >= 30) {
        col = rel < 0.45 ? PALETTE.rockLight : PALETTE.rockMid;
        if ((x + y) % 4 === 0) col = PALETTE.rockDark;
      }
      px(ctx, x, y, col);
    }
  }

  // Conical wooden cap roof
  for (let y = 3; y <= 11; y++) {
    const t = (y - 3) / 8;
    const halfW = Math.round(1 + t * 6.5);
    const left = 14 - halfW;
    const right = 14 + halfW;
    px(ctx, left - 1, y, PALETTE.outline, right - left + 3, 1);
    for (let x = left; x <= right; x++) {
      const rel = (x - left) / Math.max(1, right - left);
      let col: string = rel < 0.45 ? PALETTE.woodLight : PALETTE.woodDark;
      if (y === 11) col = PALETTE.woodDark;
      px(ctx, x, y, col);
    }
  }
  px(ctx, 14, 2, PALETTE.outline);

  // Cute arched wooden door at base
  px(ctx, 11, 26, PALETTE.outline, 6, 8);
  px(ctx, 12, 27, PALETTE.woodDark, 4, 6);
  px(ctx, 13, 27, PALETTE.woodMid, 2, 5);
  px(ctx, 14, 30, PALETTE.lhGold, 1, 1); // doorknob

  // Little upper window
  px(ctx, 12, 18, PALETTE.outline, 4, 4);
  px(ctx, 13, 19, PALETTE.lhGlass, 2, 2);

  // Horizontal iron band
  px(ctx, 8, 24, PALETTE.outlineSoft, 12, 1);

  return canvas;
}

/**
 * Red-and-white striped lighthouse sprite (lit or unlit lantern room).
 */
function buildLighthouseSprite(lit: boolean): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(28, 48);

  // Tapered red & white striped tower (y = 17..45)
  for (let y = 17; y <= 45; y++) {
    const t = (y - 17) / 28;
    const halfW = Math.round(4.5 + t * 4.5);
    const left = 14 - halfW;
    const right = 14 + halfW;
    const band = Math.floor((y - 17) / 6) % 2; // 0 = red, 1 = white

    px(ctx, left - 1, y, PALETTE.outline, right - left + 3, 1);
    for (let x = left; x <= right; x++) {
      const rel = (x - left) / Math.max(1, right - left);
      let col: string;
      if (band === 0) {
        col = rel < 0.3 ? PALETTE.lhRedLight : rel > 0.72 ? PALETTE.lhRedDark : PALETTE.lhRed;
      } else {
        col = rel > 0.65 ? PALETTE.lhWhiteShade : PALETTE.lhWhite;
      }
      px(ctx, x, y, col);
    }
  }

  // Stone base rim
  px(ctx, 4, 44, PALETTE.outline, 20, 3);
  px(ctx, 5, 45, PALETTE.rockLight, 11, 1);
  px(ctx, 16, 45, PALETTE.rockDark, 7, 1);

  // Small door at base
  px(ctx, 11, 38, PALETTE.outline, 6, 7);
  px(ctx, 12, 39, PALETTE.woodMid, 4, 6);
  px(ctx, 12, 39, PALETTE.woodLight, 2, 5);

  // Tiny tower window
  px(ctx, 13, 27, PALETTE.outline, 3, 4);
  px(ctx, 14, 28, lit ? PALETTE.lhGlass : '#3b5166', 1, 2);

  // Balcony gallery deck & railing
  px(ctx, 7, 15, PALETTE.outline, 14, 3);
  px(ctx, 8, 16, PALETTE.lhRed, 12, 1);
  px(ctx, 8, 13, PALETTE.outline, 1, 3);
  px(ctx, 19, 13, PALETTE.outline, 1, 3);
  px(ctx, 8, 14, PALETTE.lhWhiteShade, 12, 1);

  // Lantern glass room (y = 9..14)
  px(ctx, 9, 8, PALETTE.outline, 10, 7);
  px(ctx, 10, 9, lit ? PALETTE.lhGold : '#6e8c9e', 8, 5);
  px(ctx, 11, 10, lit ? PALETTE.lhGlass : '#a3c4d4', 6, 3);
  if (lit) {
    px(ctx, 12, 10, '#ffffff', 3, 2);
  }
  // Vertical window mullions
  px(ctx, 12, 9, PALETTE.outlineSoft, 1, 5);
  px(ctx, 15, 9, PALETTE.outlineSoft, 1, 5);

  // Red pointed dome roof (y = 2..8)
  for (let y = 3; y <= 8; y++) {
    const t = (y - 3) / 5;
    const halfW = Math.round(1 + t * 5.2);
    const left = 14 - halfW;
    const right = 14 + halfW;
    px(ctx, left - 1, y, PALETTE.outline, right - left + 3, 1);
    for (let x = left; x <= right; x++) {
      const rel = (x - left) / Math.max(1, right - left);
      px(ctx, x, y, rel < 0.4 ? PALETTE.lhRedLight : rel > 0.72 ? PALETTE.lhRedDark : PALETTE.lhRed);
    }
  }
  // Finial tip
  px(ctx, 13, 1, PALETTE.outline, 2, 2);
  px(ctx, 14, 2, PALETTE.lhGold, 1, 1);

  return canvas;
}

/**
 * Wooden fishing pier extending into the turquoise water.
 */
function buildPierSprite(): HTMLCanvasElement {
  const { w, h } = LANDMARKS.pier;
  const [canvas, ctx] = makeCanvas(w + 4, h + 10);

  // Support pilings going into water
  const posts = [4, 18, 32, 43];
  for (const postX of posts) {
    px(ctx, postX, 15, PALETTE.outline, 4, 9);
    px(ctx, postX + 1, 16, PALETTE.woodDark, 2, 7);
    // Water foam at post base
    px(ctx, postX - 1, 22, PALETTE.foamSoft, 6, 1);
  }

  // Deck shadow & outline
  px(ctx, 1, 3, PALETTE.outline, w + 2, h - 2);
  px(ctx, 2, 4, PALETTE.woodMid, w, h - 4);

  // Individual horizontal-spaced wooden planks
  for (let x = 2; x < w + 2; x += 4) {
    px(ctx, x, 4, PALETTE.woodDark, 1, h - 4);
    px(ctx, x + 1, 4, PALETTE.woodLight, 2, h - 5);
    px(ctx, x + 1, 4, PALETTE.woodHighlight, 2, 2);
    px(ctx, x + 1, h - 2, PALETTE.woodDark, 3, 2);
  }

  // Bollard posts along top & bottom edges of pier
  for (const postX of posts) {
    px(ctx, postX, 1, PALETTE.outline, 4, 5);
    px(ctx, postX + 1, 2, PALETTE.woodHighlight, 2, 2);
    px(ctx, postX + 1, 4, PALETTE.woodMid, 2, 1);

    px(ctx, postX, h - 3, PALETTE.outline, 4, 5);
    px(ctx, postX + 1, h - 2, PALETTE.woodHighlight, 2, 2);
  }

  // Coiled rope & tiny fishing net detail on the pier
  px(ctx, 22, 8, PALETTE.sailShade, 4, 3);
  px(ctx, 23, 9, PALETTE.sailCloth, 2, 1);

  return canvas;
}

/**
 * Cute pixel wooden rowboat floating by the pier.
 */
function buildBoatSprite(): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(24, 12);
  const grid = [
    '....oooooooooooooooo....',
    '..ooHHHHHHHHHHHHHHHHoo..',
    '.oHLLLLddddddddddLLLLHo.',
    'oHLLddMMddddddddMMddLLHo',
    'oHLLddMMddddddddMMddLLHo',
    'oHLLddMMddddddddMMddLLHo',
    '.oHLLLLddddddddddLLLLHo.',
    '..ooMMMMMMMMMMMMMMMMoo..',
    '...ooDDDDDDDDDDDDDDoo...',
    '.....oooooooooooooo.....',
  ];
  drawPixelGrid(
    ctx,
    grid,
    {
      o: PALETTE.outline,
      H: PALETTE.woodHighlight,
      L: PALETTE.woodLight,
      M: PALETTE.woodMid,
      D: PALETTE.woodDark,
      d: '#593622',
    },
    0,
    1
  );
  return canvas;
}

/**
 * Adorable fluffy pixel sheep (idle, walk, sleep).
 */
function buildSheepSprite(mode: 'idle' | 'walk' | 'sleep'): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(14, 12);

  if (mode === 'sleep') {
    const grid = [
      '..............',
      '....oooooo....',
      '..ooWWWWWWoo..',
      '.oWWWWWWWWWWo.',
      'oWWWWWssWWfFFo',
      'oWWssWWWWsfFFo',
      '.oWWWWssWWFFo.',
      '..oooooooooo..',
      '..............',
    ];
    drawPixelGrid(
      ctx,
      grid,
      {
        o: PALETTE.outline,
        W: PALETTE.woolLight,
        s: PALETTE.woolShade,
        f: '#4c444d',
        F: PALETTE.sheepFace,
      },
      0,
      2
    );
    return canvas;
  }

  const legsRow1 = mode === 'walk' ? '..o.o....o.o..' : '...oo....oo...';
  const legsRow2 = mode === 'walk' ? '.o........o...' : '...oo....oo...';
  const grid = [
    '....oooooo....',
    '..ooWWWWWWoo..',
    '.oWWWWWWWWWWo.',
    '.oWWWWWssWFFo.',
    'oWWWsWWWWFeFFo',
    'oWWsssWWWFFFFo',
    '.oWWssssWWFFo.',
    '..oooooooooo..',
    legsRow1,
    legsRow2,
  ];
  drawPixelGrid(
    ctx,
    grid,
    {
      o: PALETTE.outline,
      W: PALETTE.woolLight,
      s: PALETTE.woolShade,
      F: PALETTE.sheepFace,
      e: '#ffffff',
    },
    0,
    1
  );
  return canvas;
}

/**
 * Cute 16-bit Island Keeper character with straw hat & cozy teal-and-cream outfit.
 */
function buildKeeperSprite(dir: 'down' | 'up' | 'side', step: 0 | 1): HTMLCanvasElement {
  const [canvas, ctx] = makeCanvas(14, 18);

  const colors: Record<string, string> = {
    o: PALETTE.outline,
    H: '#f7d56b', // straw hat bright
    h: '#d49a3a', // straw hat shade
    r: '#d9483b', // hat ribbon
    S: '#ffd5b0', // skin
    s: '#dea47c', // skin shade
    e: '#1d2229', // eyes
    C: '#3aa69b', // cozy teal tunic
    c: '#267570', // tunic shade
    B: '#6e452b', // boots/pants
  };

  let grid: string[];
  if (dir === 'down') {
    const feet = step === 0 ? '....oo..oo....' : '...oo....oo...';
    grid = [
      '....oooooo....',
      '...oHHHHHHo...',
      '..oHHrrrrHHo..',
      '.oHHHHHHHHHHo.',
      '..ooSSSSSSoo..',
      '...oSeSSeSo...',
      '...oSSSSSSo...',
      '....ooCCoo....',
      '...oCCCCCCo...',
      '...oSCccCSo...',
      '...oCcCCcCo...',
      '....oCCCCo....',
      '....oBBoBo....',
      feet,
    ];
  } else if (dir === 'up') {
    const feet = step === 0 ? '....oo..oo....' : '...oo....oo...';
    grid = [
      '....oooooo....',
      '...oHHHHHHo...',
      '..oHHrrrrHHo..',
      '.oHHHHHHHHHHo.',
      '..oohhhhhhoo..',
      '...oHHHHHHo...',
      '...oohhhhoo...',
      '....ooCCoo....',
      '...oCCCCCCo...',
      '...oCcCCcCo...',
      '...oCccccCo...',
      '....oCCCCo....',
      '....oBBoBo....',
      feet,
    ];
  } else {
    const feet = step === 0 ? '....oo.oo.....' : '...oo...oo....';
    grid = [
      '....oooooo....',
      '...oHHHHHHo...',
      '..oHHrrrrHHo..',
      '.oHHHHHHHHHHo.',
      '...ooSSSSoo...',
      '...oSSSeSSo...',
      '...osSSSSSo...',
      '....ooCCoo....',
      '...oCCCCCCo...',
      '...oCCSSCCo...',
      '...oCcccCCo...',
      '....oCCCCo....',
      '....oBBBo.....',
      feet,
    ];
  }

  drawPixelGrid(ctx, grid, colors, 0, 2);
  return canvas;
}

function buildShellSprites(): Record<'kerang' | 'bintang' | 'keong', HTMLCanvasElement> {
  const [c1, ctx1] = makeCanvas(9, 8);
  drawPixelGrid(
    ctx1,
    [
      '..ooooo..',
      '.oWWPWWo.',
      'oWPWWWPWo',
      'oPWWPWWPo',
      '.oPPPPPoo',
      '..ooooo..',
    ],
    { o: PALETTE.outlineSoft, W: '#fff4e6', P: '#f5b8c6' },
    0,
    1
  );

  const [c2, ctx2] = makeCanvas(9, 8);
  drawPixelGrid(
    ctx2,
    [
      '...oo....',
      '..oOOo...',
      'ooOYYOoo.',
      '.oOOOOo..',
      '.oO..Oo..',
      '.oo..oo..',
    ],
    { o: PALETTE.outlineSoft, O: '#f0714d', Y: '#ffb969' },
    0,
    1
  );

  const [c3, ctx3] = makeCanvas(9, 8);
  drawPixelGrid(
    ctx3,
    [
      '...oooo..',
      '..oCCWWo.',
      '.oCWWCCWo',
      'oCWCWWCCo',
      '.oCCCCCoo',
      '..ooooo..',
    ],
    { o: PALETTE.outlineSoft, C: '#d9a46c', W: '#fff2d6' },
    0,
    1
  );

  return { kerang: c1, bintang: c2, keong: c3 };
}

export function createSpriteBank(): SpriteBank {
  return {
    islandBase: buildIslandBase(),
    trees: [buildTreeSprite(0), buildTreeSprite(1), buildTreeSprite(2)],
    windmillTower: buildWindmillTower(),
    lighthouseOff: buildLighthouseSprite(false),
    lighthouseOn: buildLighthouseSprite(true),
    pier: buildPierSprite(),
    boat: buildBoatSprite(),
    sheepIdle: buildSheepSprite('idle'),
    sheepWalk: buildSheepSprite('walk'),
    sheepSleep: buildSheepSprite('sleep'),
    keeperDown: [buildKeeperSprite('down', 0), buildKeeperSprite('down', 1)],
    keeperUp: [buildKeeperSprite('up', 0), buildKeeperSprite('up', 1)],
    keeperSide: [buildKeeperSprite('side', 0), buildKeeperSprite('side', 1)],
    shells: buildShellSprites(),
  };
}
