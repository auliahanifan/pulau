import { getLightingForHour, PALETTE } from '../art/palette';
import { SpriteBank } from '../art/sprites';
import { LANDMARKS, WORLD_H, WORLD_W, sampleIslandElevation } from '../world/islandMap';
import { isLighthouseLit } from '../world/entities';
import { WorldState } from '../world/state';
import { renderAtmosphericLighting } from './lighting';

export interface ViewportTransform {
  bufW: number;
  bufH: number;
  offsetX: number;
  offsetY: number;
  cssW: number;
  cssH: number;
}

export class IslandRenderer {
  private buffer: HTMLCanvasElement;
  private bctx: CanvasRenderingContext2D;
  private foamPoints: Array<{ x: number; y: number; phase: number; ring: 0 | 1 }> = [];
  public transform: ViewportTransform = {
    bufW: WORLD_W,
    bufH: WORLD_H,
    offsetX: 0,
    offsetY: 0,
    cssW: WORLD_W,
    cssH: WORLD_H,
  };

  constructor(private sprites: SpriteBank) {
    this.buffer = document.createElement('canvas');
    this.buffer.width = WORLD_W;
    this.buffer.height = WORLD_H;
    this.bctx = this.buffer.getContext('2d')!;
    this.bctx.imageSmoothingEnabled = false;
    this.precomputeSeafoam();
  }

  private precomputeSeafoam(): void {
    // Sample coastline rings so white seafoam gently pulses around the miniature island
    for (let y = 16; y < WORLD_H - 12; y += 2) {
      for (let x = 60; x < WORLD_W - 24; x += 2) {
        const elev = sampleIslandElevation(x, y);
        if (elev >= -0.05 && elev <= 0.015) {
          this.foamPoints.push({ x, y, phase: (x * 0.11 + y * 0.17) % (Math.PI * 2), ring: 0 });
        } else if (elev >= -0.24 && elev <= -0.19) {
          if ((x + y) % 4 === 0) {
            this.foamPoints.push({ x, y, phase: (x * 0.08 - y * 0.13) % (Math.PI * 2), ring: 1 });
          }
        }
      }
    }
  }

  public resize(canvas: HTMLCanvasElement, cssW: number, cssH: number): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.floor(cssW * dpr));
    canvas.height = Math.max(1, Math.floor(cssH * dpr));

    // Choose crisp integer pixel scale on desktop, smooth fit on compact mobile
    const fitScale = Math.min(cssW / 320, cssH / 196);
    const pixelScale = cssW >= 680 ? Math.max(2, Math.floor(fitScale)) : Math.max(1.25, fitScale);

    const bufW = Math.max(260, Math.ceil(cssW / pixelScale));
    const bufH = Math.max(185, Math.ceil(cssH / pixelScale));

    if (this.buffer.width !== bufW || this.buffer.height !== bufH) {
      this.buffer.width = bufW;
      this.buffer.height = bufH;
      this.bctx.imageSmoothingEnabled = false;
    }

    this.transform = {
      bufW,
      bufH,
      offsetX: Math.round((bufW - WORLD_W) / 2),
      offsetY: Math.round((bufH - WORLD_H) / 2),
      cssW,
      cssH,
    };
  }

  public screenToWorld(clientX: number, clientY: number, rect: DOMRect): { x: number; y: number } {
    const { bufW, bufH, offsetX, offsetY } = this.transform;
    const bx = ((clientX - rect.left) / Math.max(1, rect.width)) * bufW;
    const by = ((clientY - rect.top) / Math.max(1, rect.height)) * bufH;
    return { x: bx - offsetX, y: by - offsetY };
  }

  public render(targetCtx: CanvasRenderingContext2D, targetCanvas: HTMLCanvasElement, state: WorldState): void {
    const ctx = this.bctx;
    const { bufW, bufH, offsetX, offsetY } = this.transform;
    const t = state.elapsed;
    const lighting = getLightingForHour(state.hour);

    // 1. Animated turquoise ocean filling 100% of viewport (no black bars!)
    this.drawOcean(ctx, bufW, bufH, offsetX, offsetY, t, lighting.nightFactor);

    // 2. Distant passing sailboats
    for (const pb of state.passingBoats) {
      this.drawPassingBoat(ctx, offsetX + pb.x, offsetY + pb.y, pb.vx < 0, pb.sailColor, t);
    }

    // 3. Seafoam rings hugging the coast
    this.drawSeafoam(ctx, offsetX, offsetY, t);

    // 4. Water ripples (click / rain / fishing / fish jumps)
    for (const rp of state.ripples) {
      const p = rp.age / rp.maxAge;
      const rx = Math.round(2 + p * 8);
      const ry = Math.round(1 + p * 4);
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - p);
      ctx.strokeStyle = rp.color;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(Math.round(offsetX + rp.x), Math.round(offsetY + rp.y), rx, ry, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 5. Island static base terrain (beach, cliff, grass, dirt path)
    ctx.drawImage(this.sprites.islandBase, offsetX, offsetY);

    // 6. Swaying wildflowers on the grass
    const windAmt = state.weather === 'berangin' ? 1.8 : 0.7;
    for (const fl of state.flowers) {
      const sway = Math.round(Math.sin(t * 2.5 * windAmt + fl.phase) * 0.6);
      const fx = offsetX + fl.x + sway;
      const fy = offsetY + fl.y;
      ctx.fillStyle = PALETTE.grassDark;
      ctx.fillRect(fx, fy + 1, 1, 1);
      ctx.fillStyle = PALETTE.flowers[fl.colorIdx];
      ctx.fillRect(fx, fy, 2, 1);
      ctx.fillRect(fx, fy - 1, 1, 1);
    }

    // 7. Beach shells
    for (const sh of state.shells) {
      if (sh.collected) continue;
      const spr = this.sprites.shells[sh.kind];
      ctx.drawImage(spr, Math.round(offsetX + sh.x - 4), Math.round(offsetY + sh.y - 4));
    }

    // 8. Wooden fishing pier & bobbing rowboat
    const pier = LANDMARKS.pier;
    ctx.drawImage(this.sprites.pier, offsetX + pier.x - 2, offsetY + pier.y - 2);
    const boatBob = Math.round(Math.sin(t * 2.4) * 1.1);
    const bx = Math.round(offsetX + LANDMARKS.boat.x - 12);
    const by = Math.round(offsetY + LANDMARKS.boat.y - 6 + boatBob);
    // Boat water shadow & ripple
    ctx.fillStyle = 'rgba(10, 62, 82, 0.45)';
    ctx.fillRect(bx + 3, by + 9, 18, 3);
    ctx.drawImage(this.sprites.boat, bx, by);
    // Rope tying boat to pier
    ctx.fillStyle = PALETTE.sailShade;
    ctx.fillRect(bx + 18, by - 4, 1, 6);

    // 9. Jumping fish arcs
    for (const jf of state.jumpingFish) {
      const p = jf.t / jf.duration;
      const arcY = Math.sin(p * Math.PI) * 11;
      const fx = Math.round(offsetX + jf.x);
      const fy = Math.round(offsetY + jf.y - arcY);
      ctx.fillStyle = PALETTE.outline;
      ctx.fillRect(fx - 2, fy - 1, 5, 3);
      ctx.fillStyle = jf.color;
      ctx.fillRect(fx - 1, fy, 3, 1);
    }

    // 10. Depth-sorted world objects (trees, windmill, lighthouse, campfire, sheep, keeper)
    type RenderItem = { sortY: number; draw: () => void };
    const items: RenderItem[] = [];

    // Trees
    for (const tree of state.trees) {
      items.push({
        sortY: tree.y,
        draw: () => {
          const spr = this.sprites.trees[tree.variant];
          const shake =
            tree.shakeTimer > 0
              ? Math.round(Math.sin(tree.shakeTimer * 48) * 1.8)
              : state.weather === 'berangin'
                ? Math.round(Math.sin(t * 4 + tree.x) * 0.7)
                : 0;
          const tx = Math.round(offsetX + tree.x - 14 + shake);
          const ty = Math.round(offsetY + tree.y - 28);
          // Ground shadow
          ctx.fillStyle = 'rgba(16, 48, 28, 0.32)';
          ctx.fillRect(offsetX + tree.x - 9, offsetY + tree.y - 2, 18, 4);
          ctx.drawImage(spr, tx, ty);
        },
      });
    }

    // Windmill + rotating pixel blades
    items.push({
      sortY: LANDMARKS.windmill.y + 4,
      draw: () => {
        const wx = Math.round(offsetX + LANDMARKS.windmill.x);
        const wy = Math.round(offsetY + LANDMARKS.windmill.y);
        ctx.fillStyle = 'rgba(20, 44, 24, 0.34)';
        ctx.fillRect(wx - 11, wy + 1, 22, 5);
        ctx.drawImage(this.sprites.windmillTower, wx - 14, wy - 30);
        this.drawWindmillBlades(ctx, wx, wy - 16, state.windmillAngle);
      },
    });

    // Red-and-white Lighthouse
    items.push({
      sortY: LANDMARKS.lighthouse.y + 5,
      draw: () => {
        const lx = Math.round(offsetX + LANDMARKS.lighthouse.x);
        const ly = Math.round(offsetY + LANDMARKS.lighthouse.y);
        const spr = isLighthouseLit(state) ? this.sprites.lighthouseOn : this.sprites.lighthouseOff;
        ctx.fillStyle = 'rgba(20, 26, 34, 0.34)';
        ctx.fillRect(lx - 11, ly + 1, 22, 5);
        ctx.drawImage(spr, lx - 14, ly - 41);
      },
    });

    // Beach campfire
    items.push({
      sortY: LANDMARKS.campfire.y,
      draw: () => {
        this.drawCampfire(ctx, offsetX + LANDMARKS.campfire.x, offsetY + LANDMARKS.campfire.y, state.campfireLit, t);
      },
    });

    // Grazing sheep
    for (const s of state.sheep) {
      items.push({
        sortY: s.y,
        draw: () => {
          const sx = Math.round(offsetX + s.x);
          const sy = Math.round(offsetY + s.y);
          // Shadow
          ctx.fillStyle = 'rgba(16, 48, 28, 0.28)';
          ctx.fillRect(sx - 5, sy - 1, 10, 3);

          let spr = this.sprites.sheepIdle;
          if (s.state === 'sleep') spr = this.sprites.sheepSleep;
          else if (s.state === 'walk' && Math.floor(s.stepTimer) % 2 === 1) spr = this.sprites.sheepWalk;

          const drawY = Math.round(sy - 10 - s.hopHeight);
          ctx.save();
          if (s.facingLeft) {
            ctx.translate(sx, 0);
            ctx.scale(-1, 1);
            ctx.drawImage(spr, -7, drawY);
          } else {
            ctx.drawImage(spr, sx - 7, drawY);
          }
          ctx.restore();

          if (s.state === 'sleep' && Math.sin(t * 2.5 + s.x) > 0.2) {
            ctx.fillStyle = '#dcefff';
            ctx.fillRect(sx + 5, drawY - 3, 2, 1);
            ctx.fillRect(sx + 6, drawY - 2, 1, 1);
            ctx.fillRect(sx + 5, drawY - 1, 2, 1);
          }
        },
      });
    }

    // Island Keeper character
    items.push({
      sortY: state.keeper.y,
      draw: () => {
        const k = state.keeper;
        const kx = Math.round(offsetX + k.x);
        const ky = Math.round(offsetY + k.y);
        // Shadow
        ctx.fillStyle = 'rgba(16, 44, 30, 0.34)';
        ctx.fillRect(kx - 4, ky - 1, 8, 3);

        const step: 0 | 1 = k.moving && Math.floor(k.stepTimer) % 2 === 1 ? 1 : 0;
        let spr: HTMLCanvasElement;
        let flip = false;
        if (k.facing === 'up') spr = this.sprites.keeperUp[step];
        else if (k.facing === 'down') spr = this.sprites.keeperDown[step];
        else {
          spr = this.sprites.keeperSide[step];
          flip = k.facing === 'left';
        }

        const bob = k.moving ? (step === 1 ? -1 : 0) : 0;
        ctx.save();
        if (flip) {
          ctx.translate(kx, 0);
          ctx.scale(-1, 1);
          ctx.drawImage(spr, -7, ky - 15 + bob);
        } else {
          ctx.drawImage(spr, kx - 7, ky - 15 + bob);
        }
        ctx.restore();

        // Fishing rod & bobber if actively fishing
        if (state.fishing.phase === 'waiting' || state.fishing.phase === 'biting') {
          const rodTipX = kx - 12;
          const rodTipY = ky - 12;
          const bobberX = Math.round(offsetX + state.fishing.bobberX);
          const bobDip =
            state.fishing.phase === 'biting'
              ? Math.round(Math.sin(t * 22) * 2)
              : Math.round(Math.sin(t * 3) * 0.7);
          const bobberY = Math.round(offsetY + state.fishing.bobberY + bobDip);

          // Rod
          ctx.strokeStyle = PALETTE.woodLight;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(kx - 3, ky - 7);
          ctx.lineTo(rodTipX, rodTipY);
          ctx.stroke();

          // Fishing line
          ctx.strokeStyle = 'rgba(245, 252, 255, 0.8)';
          ctx.beginPath();
          ctx.moveTo(rodTipX, rodTipY);
          ctx.lineTo(bobberX, bobberY);
          ctx.stroke();

          // Red-and-white bobber
          ctx.fillStyle = PALETTE.lhRed;
          ctx.fillRect(bobberX - 1, bobberY - 1, 2, 1);
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(bobberX - 1, bobberY, 2, 1);
        }
      },
    });

    items.sort((a, b) => a.sortY - b.sortY);
    for (const item of items) item.draw();

    // 11. Campfire sparks & wind leaves
    for (const sp of state.sparks) {
      ctx.fillStyle = sp.color;
      ctx.fillRect(Math.round(offsetX + sp.x), Math.round(offsetY + sp.y), 1, 1);
    }
    for (const lf of state.leaves) {
      ctx.fillStyle = lf.color;
      ctx.fillRect(Math.round(offsetX + lf.x), Math.round(offsetY + lf.y), 2, 1);
    }

    // 12. Flying birds overhead
    for (const b of state.birds) {
      this.drawBird(ctx, offsetX + b.x, offsetY + b.y, b.wingPhase, b.color);
    }

    // 13. Soft drifting cloud shadows on sunny/windy days
    if (lighting.nightFactor < 0.5 && state.weather !== 'hujan') {
      this.drawCloudShadows(ctx, bufW, t, state.weather === 'berangin' ? 14 : 6);
    }

    // 14. Post-rain rainbow arc over the island!
    if (state.rainbowTimer > 0) {
      this.drawRainbow(ctx, offsetX + 196, offsetY + 98, state.rainbowTimer);
    }

    // 15. Atmospheric time-of-day tint + lighthouse beam + warm lights + fireflies + shooting stars
    renderAtmosphericLighting(ctx, state, bufW, bufH, offsetX, offsetY);

    // 16. Pixel rain streaks (on top of lighting so rain shimmers)
    if (state.weather === 'hujan') {
      ctx.fillStyle = 'rgba(204, 240, 255, 0.58)';
      for (const r of state.rainDrops) {
        const rx = Math.round(offsetX + r.x);
        const ry = Math.round(offsetY + r.y);
        for (let k = 0; k < r.len; k++) {
          ctx.fillRect(rx - Math.floor(k * 0.28), ry + k, 1, 1);
        }
      }
    }

    // 17. Floating cute feedback icons/labels
    ctx.font = 'bold 7px monospace';
    ctx.textAlign = 'center';
    for (const fi of state.floatingIcons) {
      const alpha = Math.min(1, fi.life / 0.4);
      ctx.save();
      ctx.globalAlpha = alpha;
      const fx = Math.round(offsetX + fi.x);
      const fy = Math.round(offsetY + fi.y);
      ctx.fillStyle = 'rgba(15, 25, 36, 0.85)';
      ctx.fillText(fi.text, fx + 1, fy + 1);
      ctx.fillStyle = fi.color;
      ctx.fillText(fi.text, fx, fy);
      ctx.restore();
    }

    // 18. Blit offscreen pixel buffer to main full-screen canvas with sharp pixel edges
    targetCtx.imageSmoothingEnabled = false;
    targetCtx.clearRect(0, 0, targetCanvas.width, targetCanvas.height);
    targetCtx.drawImage(this.buffer, 0, 0, bufW, bufH, 0, 0, targetCanvas.width, targetCanvas.height);
  }

  private drawOcean(
    ctx: CanvasRenderingContext2D,
    bufW: number,
    bufH: number,
    offsetX: number,
    offsetY: number,
    t: number,
    nightFactor: number
  ): void {
    ctx.fillStyle = PALETTE.oceanMid;
    ctx.fillRect(0, 0, bufW, bufH);

    // Subtle deeper ocean band near edges
    ctx.fillStyle = PALETTE.oceanDeep;
    for (let y = 0; y < bufH; y += 10) {
      const waveShift = Math.round(Math.sin(t * 1.1 + y * 0.14) * 4);
      ctx.fillRect(0, y, bufW, 2);
      for (let x = -24; x < bufW + 24; x += 32) {
        ctx.fillRect(x + waveShift, y + 4, 14, 1);
      }
    }

    // Turquoise wave crest ripples across the entire ocean (Concept D signature pattern)
    for (let y = 4; y < bufH; y += 11) {
      const drift = Math.round(Math.sin(t * 1.6 + y * 0.22) * 5);
      const phaseOffset = (y % 22 === 4 ? 14 : 0) + drift;
      for (let x = -28; x < bufW + 28; x += 28) {
        const wx = x + phaseOffset;
        ctx.fillStyle = PALETTE.oceanLight;
        ctx.fillRect(wx, y + 1, 10, 1);
        ctx.fillStyle = PALETTE.oceanCrest;
        ctx.fillRect(wx + 2, y, 6, 1);
        ctx.fillRect(wx + 1, y + 1, 2, 1);
        ctx.fillRect(wx + 7, y + 1, 2, 1);
      }
    }

    // Sparkling white ocean glints (or moonlight glints at night)
    const glintCount = 26;
    for (let i = 0; i < glintCount; i++) {
      const gx = ((i * 73 + offsetX) % Math.max(1, bufW - 12)) + 6;
      const gy = ((i * 41 + offsetY) % Math.max(1, bufH - 12)) + 6;
      const pulse = Math.sin(t * 3.1 + i * 2.1);
      if (pulse > 0.72) {
        ctx.fillStyle = nightFactor > 0.5 ? '#d6ecff' : PALETTE.oceanGlint;
        ctx.fillRect(gx, gy, 1, 1);
        if (pulse > 0.9) {
          ctx.fillRect(gx - 1, gy, 3, 1);
          ctx.fillRect(gx, gy - 1, 1, 3);
        }
      }
    }
  }

  private drawSeafoam(ctx: CanvasRenderingContext2D, offsetX: number, offsetY: number, t: number): void {
    for (const fp of this.foamPoints) {
      const wave = Math.sin(t * 2.2 + fp.phase);
      if (fp.ring === 0) {
        const push = wave > 0.25 ? 1 : 0;
        const dx = fp.x > 200 ? push : -push;
        const dy = fp.y > 110 ? push : -push;
        ctx.fillStyle = wave > -0.35 ? PALETTE.foam : PALETTE.foamSoft;
        ctx.fillRect(offsetX + fp.x + dx, offsetY + fp.y + dy, 2, 2);
      } else if (wave > 0.1) {
        ctx.fillStyle = PALETTE.foamSoft;
        ctx.fillRect(offsetX + fp.x, offsetY + fp.y, 2, 1);
      }
    }
  }

  private drawWindmillBlades(ctx: CanvasRenderingContext2D, cx: number, cy: number, angle: number): void {
    // Draw 4 crisp pixel-art wooden lattice sails rotated around (cx, cy)
    for (let i = 0; i < 4; i++) {
      const a = angle + (i * Math.PI) / 2;
      const cos = Math.cos(a);
      const sin = Math.sin(a);
      const pxPerp = -sin;
      const pyPerp = cos;

      // Sail cloth panels
      for (let r = 4; r <= 15; r++) {
        const sx = cx + cos * r;
        const sy = cy + sin * r;
        const w = r > 12 ? 2 : 3;
        for (let off = 1; off <= w; off++) {
          const rx = Math.round(sx + pxPerp * off);
          const ry = Math.round(sy + pyPerp * off);
          ctx.fillStyle = r % 3 === 0 ? PALETTE.sailShade : PALETTE.sailCloth;
          ctx.fillRect(rx, ry, 1, 1);
        }
      }

      // Wooden spar outline & arm
      for (let r = 0; r <= 16; r++) {
        const rx = Math.round(cx + cos * r);
        const ry = Math.round(cy + sin * r);
        ctx.fillStyle = PALETTE.outline;
        ctx.fillRect(rx, ry + 1, 1, 1);
        ctx.fillStyle = PALETTE.woodLight;
        ctx.fillRect(rx, ry, 1, 1);
      }
    }

    // Center hub
    ctx.fillStyle = PALETTE.outline;
    ctx.fillRect(cx - 2, cy - 2, 5, 5);
    ctx.fillStyle = PALETTE.woodHighlight;
    ctx.fillRect(cx - 1, cy - 1, 3, 3);
  }

  private drawCampfire(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    lit: boolean,
    t: number
  ): void {
    const x = Math.round(cx);
    const y = Math.round(cy);

    // Stone ring
    const stones: Array<[number, number]> = [
      [-5, 0],
      [-3, 2],
      [0, 3],
      [3, 2],
      [5, 0],
      [3, -2],
      [-3, -2],
    ];
    for (const [dx, dy] of stones) {
      ctx.fillStyle = PALETTE.outline;
      ctx.fillRect(x + dx - 1, y + dy - 1, 3, 3);
      ctx.fillStyle = PALETTE.rockLight;
      ctx.fillRect(x + dx, y + dy, 2, 1);
    }

    // Crossed logs
    ctx.fillStyle = PALETTE.woodDark;
    ctx.fillRect(x - 3, y, 7, 2);
    ctx.fillStyle = PALETTE.woodMid;
    ctx.fillRect(x - 2, y - 1, 5, 2);

    if (lit) {
      const f = Math.floor(t * 9) % 3;
      const sway = f === 1 ? -1 : f === 2 ? 1 : 0;
      ctx.fillStyle = PALETTE.fireOuter;
      ctx.fillRect(x - 2, y - 4, 5, 4);
      ctx.fillRect(x - 1 + sway, y - 6, 3, 2);
      ctx.fillStyle = PALETTE.fireMid;
      ctx.fillRect(x - 1, y - 4, 3, 3);
      ctx.fillRect(x + sway, y - 5, 1, 2);
      ctx.fillStyle = PALETTE.fireCore;
      ctx.fillRect(x, y - 3, 1, 2);
    }
  }

  private drawBird(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    wingPhase: number,
    color: string
  ): void {
    const bx = Math.round(x);
    const by = Math.round(y);
    const up = Math.sin(wingPhase) > 0;
    ctx.fillStyle = PALETTE.outline;
    ctx.fillRect(bx, by + 1, 2, 1);
    ctx.fillStyle = color;
    ctx.fillRect(bx, by, 2, 1);
    if (up) {
      ctx.fillRect(bx - 2, by - 1, 2, 1);
      ctx.fillRect(bx + 2, by - 1, 2, 1);
    } else {
      ctx.fillRect(bx - 2, by + 1, 2, 1);
      ctx.fillRect(bx + 2, by + 1, 2, 1);
    }
  }

  private drawPassingBoat(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    facingLeft: boolean,
    sailColor: string,
    t: number
  ): void {
    const bx = Math.round(x);
    const by = Math.round(y + Math.sin(t * 2.5 + x * 0.1) * 0.8);
    // Wake foam
    ctx.fillStyle = PALETTE.foamSoft;
    ctx.fillRect(facingLeft ? bx + 8 : bx - 6, by + 2, 5, 1);
    // Hull
    ctx.fillStyle = PALETTE.outline;
    ctx.fillRect(bx - 4, by, 10, 3);
    ctx.fillStyle = PALETTE.woodLight;
    ctx.fillRect(bx - 3, by + 1, 8, 1);
    // Mast & triangle sail
    ctx.fillStyle = PALETTE.woodDark;
    ctx.fillRect(bx, by - 7, 1, 7);
    ctx.fillStyle = sailColor;
    const dir = facingLeft ? -1 : 1;
    ctx.fillRect(bx + dir, by - 6, 1, 5);
    ctx.fillRect(bx + dir * 2, by - 5, 1, 4);
    ctx.fillRect(bx + dir * 3, by - 3, 1, 2);
  }

  private drawCloudShadows(
    ctx: CanvasRenderingContext2D,
    bufW: number,
    t: number,
    speed: number
  ): void {
    ctx.save();
    ctx.fillStyle = 'rgba(11, 52, 74, 0.08)';
    for (let i = 0; i < 3; i++) {
      const cx = ((t * speed + i * 165) % (bufW + 120)) - 60;
      const cy = 42 + i * 52;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 34, 14, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawRainbow(ctx: CanvasRenderingContext2D, cx: number, cy: number, timer: number): void {
    const alpha = Math.min(0.45, timer / 4, (26 - timer) / 2.5);
    if (alpha <= 0.01) return;
    const bands = ['#ff6b6b', '#ffb84d', '#ffe66d', '#6be585', '#5ec8ff', '#a78bfa'];
    ctx.save();
    ctx.globalAlpha = alpha;
    for (let i = 0; i < bands.length; i++) {
      ctx.strokeStyle = bands[i];
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy + 28, 76 - i * 2, Math.PI * 1.12, Math.PI * 1.88);
      ctx.stroke();
    }
    ctx.restore();
  }
}
