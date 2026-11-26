import { getLightingForHour } from '../art/palette';
import { LANDMARKS } from '../world/islandMap';
import { isLighthouseLit } from '../world/entities';
import { WorldState } from '../world/state';

function drawRadialGlow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  colorInner: string,
  colorMid: string
): void {
  const grad = ctx.createRadialGradient(x, y, 1, x, y, radius);
  grad.addColorStop(0, colorInner);
  grad.addColorStop(0.45, colorMid);
  grad.addColorStop(1, 'rgba(255, 200, 90, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(Math.floor(x - radius), Math.floor(y - radius), Math.ceil(radius * 2), Math.ceil(radius * 2));
}

export function renderAtmosphericLighting(
  ctx: CanvasRenderingContext2D,
  state: WorldState,
  bufW: number,
  bufH: number,
  offsetX: number,
  offsetY: number
): void {
  const lighting = getLightingForHour(state.hour);
  const [r, g, b, a] = lighting.tint;

  // Rainy weather cools and slightly dims the atmosphere
  const rainDim = state.weather === 'hujan' ? 0.14 : 0;

  if (a > 0.01) {
    ctx.fillStyle = `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, ${a.toFixed(3)})`;
    ctx.fillRect(0, 0, bufW, bufH);
  }
  if (rainDim > 0) {
    ctx.fillStyle = `rgba(18, 44, 68, ${rainDim})`;
    ctx.fillRect(0, 0, bufW, bufH);
  }

  // Additive warm lights (lighthouse beam, campfire, windmill window, fireflies, keeper lantern)
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  const lhLit = isLighthouseLit(state);
  if (lhLit) {
    const lx = offsetX + LANDMARKS.lighthouse.x;
    const ly = offsetY + LANDMARKS.lighthouse.lightY;
    const intensity = Math.max(0.42, lighting.warmGlow);

    // Sweeping lighthouse cone beam
    const ang = state.lighthouseAngle;
    const beamLen = 148;
    const spread = 0.23;

    const grad = ctx.createRadialGradient(lx, ly, 2, lx, ly, beamLen);
    grad.addColorStop(0, `rgba(255, 244, 178, ${(0.52 * intensity).toFixed(3)})`);
    grad.addColorStop(0.55, `rgba(255, 224, 132, ${(0.18 * intensity).toFixed(3)})`);
    grad.addColorStop(1, 'rgba(255, 210, 110, 0)');

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(lx, ly);
    ctx.lineTo(lx + Math.cos(ang - spread) * beamLen, ly + Math.sin(ang - spread) * beamLen);
    ctx.lineTo(lx + Math.cos(ang + spread) * beamLen, ly + Math.sin(ang + spread) * beamLen);
    ctx.closePath();
    ctx.fill();

    // Subtle secondary opposite glint
    const backLen = 52;
    ctx.beginPath();
    ctx.moveTo(lx, ly);
    ctx.lineTo(lx + Math.cos(ang + Math.PI - 0.18) * backLen, ly + Math.sin(ang + Math.PI - 0.18) * backLen);
    ctx.lineTo(lx + Math.cos(ang + Math.PI + 0.18) * backLen, ly + Math.sin(ang + Math.PI + 0.18) * backLen);
    ctx.closePath();
    ctx.fill();

    drawRadialGlow(
      ctx,
      lx,
      ly,
      26,
      `rgba(255, 245, 190, ${(0.62 * intensity).toFixed(3)})`,
      `rgba(255, 206, 95, ${(0.22 * intensity).toFixed(3)})`
    );
  }

  // Campfire warm flickering glow
  if (state.campfireLit) {
    const cx = offsetX + LANDMARKS.campfire.x;
    const cy = offsetY + LANDMARKS.campfire.y - 2;
    const flicker = 0.88 + Math.sin(state.elapsed * 11) * 0.12;
    const strength = (0.28 + lighting.warmGlow * 0.55) * flicker;
    drawRadialGlow(
      ctx,
      cx,
      cy,
      30 + lighting.warmGlow * 14,
      `rgba(255, 214, 112, ${strength.toFixed(3)})`,
      `rgba(240, 118, 48, ${(strength * 0.4).toFixed(3)})`
    );
  }

  // Windmill cozy window glow at dusk/night
  if (lighting.warmGlow > 0.2) {
    const wx = offsetX + LANDMARKS.windmill.x;
    const wy = offsetY + LANDMARKS.windmill.y - 10;
    const s = lighting.warmGlow * 0.45;
    drawRadialGlow(
      ctx,
      wx,
      wy,
      16,
      `rgba(255, 234, 150, ${s.toFixed(3)})`,
      `rgba(255, 185, 80, ${(s * 0.35).toFixed(3)})`
    );
  }

  // Keeper's tiny warm pocket lantern at night
  if (lighting.nightFactor > 0.45) {
    const kx = offsetX + state.keeper.x;
    const ky = offsetY + state.keeper.y - 5;
    const s = lighting.nightFactor * 0.38;
    drawRadialGlow(
      ctx,
      kx,
      ky,
      19,
      `rgba(255, 232, 155, ${s.toFixed(3)})`,
      `rgba(255, 188, 86, ${(s * 0.35).toFixed(3)})`
    );
  }

  // Glowing fireflies at night
  if (lighting.nightFactor > 0.25) {
    for (const ff of state.fireflies) {
      const pulse = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(ff.phase));
      const alpha = lighting.nightFactor * pulse;
      if (alpha < 0.08) continue;
      const fx = Math.round(offsetX + ff.x);
      const fy = Math.round(offsetY + ff.y);
      ctx.fillStyle = `rgba(218, 255, 128, ${(alpha * 0.32).toFixed(3)})`;
      ctx.fillRect(fx - 1, fy - 1, 3, 3);
      ctx.fillStyle = `rgba(248, 255, 185, ${alpha.toFixed(3)})`;
      ctx.fillRect(fx, fy, 1, 1);
    }
  }

  // Shooting stars in the dark night water/sky
  if (lighting.nightFactor > 0.6) {
    for (const st of state.shootingStars) {
      const p = 1 - st.life / st.maxLife;
      const sx = offsetX + st.x;
      const sy = offsetY + st.y;
      ctx.strokeStyle = `rgba(255, 250, 210, ${(p * lighting.nightFactor).toFixed(3)})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx - st.vx * 0.12, sy - st.vy * 0.12);
      ctx.stroke();
      ctx.fillStyle = `rgba(255, 255, 255, ${p.toFixed(3)})`;
      ctx.fillRect(Math.round(sx), Math.round(sy), 2, 2);
    }
  }

  ctx.restore();
}
