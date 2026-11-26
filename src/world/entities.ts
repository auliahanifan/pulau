import { getLightingForHour, PALETTE, WeatherKind } from '../art/palette';
import {
  LANDMARKS,
  WORLD_H,
  WORLD_W,
  findNearestWalkable,
  getTerrainAt,
  isWalkable,
} from './islandMap';
import { saveWorldData, WorldState } from './state';

export interface InteractionHooks {
  onSfx: (kind: 'click' | 'sheep' | 'splash' | 'chime' | 'fire' | 'bird' | 'wind') => void;
  onCollectionChanged: () => void;
  onToast: (msg: string) => void;
}

export interface KeyInputState {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
}

const FISH_SPECIES = ['Ikan Biru', 'Ikan Badut', 'Ikan Emas', 'Ikan Bintang'] as const;

function addDiscovery(state: WorldState, name: string, hooks?: InteractionHooks): void {
  if (!state.collection.discovered.includes(name)) {
    state.collection.discovered.push(name);
    hooks?.onToast(`Temuan baru: ${name}!`);
  }
}

export function isLighthouseLit(state: WorldState): boolean {
  if (state.lighthouseOverride !== null) return state.lighthouseOverride;
  const lighting = getLightingForHour(state.hour);
  return lighting.warmGlow > 0.35 || state.weather === 'hujan';
}

export function setWeather(state: WorldState, next: WeatherKind, hooks?: InteractionHooks): void {
  const prev = state.weather;
  state.weather = next;
  if (prev === 'hujan' && next === 'cerah') {
    state.rainbowTimer = 26;
    hooks?.onToast('Hujan reda — pelangi muncul di atas pulau!');
    hooks?.onSfx('chime');
  }
  saveWorldData(state);
}

export function spawnFloatingText(
  state: WorldState,
  x: number,
  y: number,
  text: string,
  color = '#fff8dc'
): void {
  state.floatingIcons.push({
    x,
    y,
    vy: -14,
    text,
    color,
    life: 1.4,
    maxLife: 1.4,
  });
}

export function spawnRipple(state: WorldState, x: number, y: number, color: string = PALETTE.foam): void {
  state.ripples.push({
    x,
    y,
    age: 0,
    maxAge: 0.75,
    color,
  });
}

export function spawnTreeBirds(state: WorldState, x: number, y: number, count = 2): void {
  const colors = ['#fff5e4', '#ffd166', '#69c6ff', '#ff8c78'];
  for (let i = 0; i < count; i++) {
    const ang = -Math.PI * 0.8 + Math.random() * Math.PI * 0.6;
    const spd = 22 + Math.random() * 18;
    state.birds.push({
      x: x + (Math.random() - 0.5) * 10,
      y: y - 10 + (Math.random() - 0.5) * 6,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd - 6,
      wingPhase: Math.random() * Math.PI * 2,
      color: colors[Math.floor(Math.random() * colors.length)],
      life: 0,
      maxLife: 4.5 + Math.random() * 2.5,
    });
  }
}

export function spawnLeaves(state: WorldState, x: number, y: number, count: number): void {
  const colors = [PALETTE.leafLight, PALETTE.leafHighlight, '#c7e85b', '#f2b84b'];
  for (let i = 0; i < count; i++) {
    state.leaves.push({
      x: x + (Math.random() - 0.5) * 14,
      y: y - 8 + (Math.random() - 0.5) * 8,
      vx: 10 + Math.random() * 22,
      vy: 4 + Math.random() * 10,
      life: 1.8 + Math.random() * 1.4,
      color: colors[Math.floor(Math.random() * colors.length)],
      phase: Math.random() * Math.PI * 2,
    });
  }
}

export function updateWorld(
  state: WorldState,
  rawDt: number,
  keys: KeyInputState,
  hooks: InteractionHooks
): void {
  const dt = Math.min(rawDt, 0.05) * state.speed;
  if (dt <= 0) return;

  state.elapsed += dt;

  // Time progression (1 full day ~ 180 seconds in auto mode)
  if (state.timePreset === 'auto') {
    state.hour = (state.hour + dt * (24 / 180)) % 24;
  } else {
    const targetHour =
      state.timePreset === 'pagi'
        ? 7.5
        : state.timePreset === 'siang'
          ? 12.5
          : state.timePreset === 'senja'
            ? 17.8
            : 22.0;
    // Smooth shortest transition to selected preset
    let diff = targetHour - state.hour;
    if (diff > 12) diff -= 24;
    if (diff < -12) diff += 24;
    state.hour = (state.hour + diff * Math.min(1, dt * 2.6) + 24) % 24;
  }

  const lighting = getLightingForHour(state.hour);

  // Windmill rotation
  const baseWind = state.weather === 'berangin' ? 2.4 : state.weather === 'hujan' ? 1.5 : 0.85;
  state.windmillBoost = Math.max(0, state.windmillBoost - dt * 1.1);
  state.windmillAngle = (state.windmillAngle + dt * (baseWind + state.windmillBoost)) % (Math.PI * 2);

  // Lighthouse rotating beam
  if (isLighthouseLit(state)) {
    state.lighthouseAngle = (state.lighthouseAngle + dt * 0.65) % (Math.PI * 2);
  }

  // Rainbow timer
  if (state.rainbowTimer > 0) {
    state.rainbowTimer = Math.max(0, state.rainbowTimer - dt);
  }

  // Tree shake decay
  for (const tree of state.trees) {
    if (tree.shakeTimer > 0) tree.shakeTimer = Math.max(0, tree.shakeTimer - dt);
  }

  // Shell respawn timer
  for (const shell of state.shells) {
    if (shell.collected) {
      shell.respawnTimer -= dt;
      if (shell.respawnTimer <= 0) {
        shell.collected = false;
      }
    }
  }

  // Campfire sparks
  if (state.campfireLit && Math.random() < dt * 7) {
    state.sparks.push({
      x: LANDMARKS.campfire.x + (Math.random() - 0.5) * 5,
      y: LANDMARKS.campfire.y - 3,
      vx: (Math.random() - 0.5) * 6 + (state.weather === 'berangin' ? 8 : 0),
      vy: -12 - Math.random() * 10,
      life: 0.7 + Math.random() * 0.6,
      maxLife: 1.3,
      color: Math.random() > 0.4 ? PALETTE.fireMid : PALETTE.fireCore,
    });
  }

  // Update Island Keeper (manual WASD/arrows, click-to-walk, fishing, or autopilot)
  updateKeeper(state, dt, keys, hooks);

  // Update Sheep
  updateSheep(state, dt, lighting.nightFactor);

  // Ambient wildlife: seagulls, passing boats, jumping fish, shooting stars, wind leaves
  updateAmbientLife(state, dt, lighting.nightFactor);

  // Update particles & ripples
  for (let i = state.ripples.length - 1; i >= 0; i--) {
    state.ripples[i].age += dt;
    if (state.ripples[i].age >= state.ripples[i].maxAge) state.ripples.splice(i, 1);
  }

  for (let i = state.floatingIcons.length - 1; i >= 0; i--) {
    const f = state.floatingIcons[i];
    f.y += f.vy * dt;
    f.life -= dt;
    if (f.life <= 0) state.floatingIcons.splice(i, 1);
  }

  for (let i = state.sparks.length - 1; i >= 0; i--) {
    const p = state.sparks[i];
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.life -= dt;
    if (p.life <= 0) state.sparks.splice(i, 1);
  }

  for (let i = state.leaves.length - 1; i >= 0; i--) {
    const lf = state.leaves[i];
    lf.phase += dt * 4;
    lf.x += (lf.vx + Math.sin(lf.phase) * 6) * dt;
    lf.y += (lf.vy + Math.cos(lf.phase) * 3) * dt;
    lf.life -= dt;
    if (lf.life <= 0) state.leaves.splice(i, 1);
  }

  // Rain drops
  if (state.weather === 'hujan') {
    for (const r of state.rainDrops) {
      r.x -= r.speed * 0.25 * dt;
      r.y += r.speed * dt;
      if (r.y > WORLD_H + 50 || r.x < -70) {
        if (Math.random() < 0.14) {
          const rx = Math.max(20, Math.min(WORLD_W - 20, r.x));
          const ry = Math.max(20, Math.min(WORLD_H - 20, r.y - 30));
          if (getTerrainAt(rx, ry) === 'ocean' || getTerrainAt(rx, ry) === 'shallow') {
            spawnRipple(state, rx, ry, PALETTE.foamSoft);
          }
        }
        r.x = Math.random() * 520 - 40;
        r.y = -40 - Math.random() * 40;
      }
    }
  }
}

function updateKeeper(
  state: WorldState,
  dt: number,
  keys: KeyInputState,
  hooks: InteractionHooks
): void {
  const k = state.keeper;
  const speed = 34;

  // Check keyboard input
  const kx = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
  const ky = (keys.down ? 1 : 0) - (keys.up ? 1 : 0);

  if (kx !== 0 || ky !== 0) {
    k.autoMode = false;
    k.targetX = null;
    k.targetY = null;
    k.action = 'walk';
    if (state.fishing.phase !== 'idle') state.fishing.phase = 'idle';

    const len = Math.hypot(kx, ky);
    const nx = k.x + (kx / len) * speed * dt;
    const ny = k.y + (ky / len) * speed * dt;

    if (isWalkable(nx, k.y, state.trees)) k.x = nx;
    if (isWalkable(k.x, ny, state.trees)) k.y = ny;

    k.facing = Math.abs(kx) > Math.abs(ky) ? (kx > 0 ? 'right' : 'left') : ky > 0 ? 'down' : 'up';
    k.moving = true;
    k.stepTimer += dt * 7;
    k.idleTimer = 11; // return to gentle autopilot after 11s of inactivity
    return;
  }

  // Click-to-walk or autopilot target movement
  if (k.targetX !== null && k.targetY !== null) {
    const dx = k.targetX - k.x;
    const dy = k.targetY - k.y;
    const dist = Math.hypot(dx, dy);

    if (dist < 2.2) {
      k.x = k.targetX;
      k.y = k.targetY;
      k.targetX = null;
      k.targetY = null;
      k.moving = false;

      if (state.fishing.phase === 'walking') {
        state.fishing.phase = 'waiting';
        state.fishing.timer = 2.6 + Math.random() * 2.6;
        state.fishing.bobberX = LANDMARKS.pier.fishSpotX - 18;
        state.fishing.bobberY = LANDMARKS.pier.fishSpotY + 1;
        k.facing = 'left';
        k.action = 'fish';
        hooks.onSfx('splash');
        spawnRipple(state, state.fishing.bobberX, state.fishing.bobberY, PALETTE.foam);
      } else {
        k.action = 'idle';
        k.idleTimer = k.autoMode ? 2.5 + Math.random() * 3.5 : 10;
      }
    } else {
      const moveSpd = k.autoMode ? 22 : speed;
      const stepX = (dx / dist) * moveSpd * dt;
      const stepY = (dy / dist) * moveSpd * dt;

      if (isWalkable(k.x + stepX, k.y + stepY, state.trees)) {
        k.x += stepX;
        k.y += stepY;
      } else if (isWalkable(k.x + stepX, k.y, state.trees)) {
        k.x += stepX;
      } else if (isWalkable(k.x, k.y + stepY, state.trees)) {
        k.y += stepY;
      } else {
        // Obstacle reached; stop gracefully
        k.targetX = null;
        k.targetY = null;
        k.moving = false;
        if (state.fishing.phase === 'walking') state.fishing.phase = 'idle';
      }

      k.facing = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up';
      k.moving = true;
      k.stepTimer += dt * (k.autoMode ? 5.5 : 7.5);
    }
    return;
  }

  // Fishing waiting / biting logic
  if (state.fishing.phase === 'waiting') {
    k.moving = false;
    k.facing = 'left';
    state.fishing.timer -= dt;
    if (state.fishing.timer <= 0) {
      state.fishing.phase = 'biting';
      state.fishing.timer = 4.0;
      spawnRipple(state, state.fishing.bobberX, state.fishing.bobberY, PALETTE.foam);
      spawnFloatingText(state, state.fishing.bobberX, state.fishing.bobberY - 8, '!', '#ffd86b');
      hooks.onSfx('splash');
    }
    return;
  }

  if (state.fishing.phase === 'biting') {
    k.moving = false;
    state.fishing.timer -= dt;
    if (Math.random() < dt * 3) {
      spawnRipple(state, state.fishing.bobberX, state.fishing.bobberY, PALETTE.foamSoft);
    }
    if (state.fishing.timer <= 0) {
      // Auto-reel gracefully in chill mode so players never feel frustrated!
      completeFishingCatch(state, hooks);
    }
    return;
  }

  // Idle countdown -> gentle autopilot stroll around scenic island spots
  k.moving = false;
  k.idleTimer -= dt;
  if (k.idleTimer <= 0) {
    k.autoMode = true;
    const scenicSpots: Array<[number, number]> = [
      [126, 121], // near pier
      [158, 134], // near beach campfire
      [184, 124], // in front of windmill
      [216, 120], // sheep meadow
      [252, 106], // near lighthouse path
      [146, 142], // sandy beach
      [204, 132], // sunny grass
    ];
    const [tx, ty] = scenicSpots[Math.floor(Math.random() * scenicSpots.length)];
    const valid = findNearestWalkable(tx, ty, state.trees);
    if (valid) {
      k.targetX = valid.x;
      k.targetY = valid.y;
      k.action = 'walk';
    }
    k.idleTimer = 4 + Math.random() * 4;
  }
}

function completeFishingCatch(state: WorldState, hooks: InteractionHooks): void {
  const fish = FISH_SPECIES[Math.floor(Math.random() * FISH_SPECIES.length)];
  state.fishing.phase = 'idle';
  state.keeper.action = 'idle';
  state.keeper.idleTimer = 4;
  state.collection.fishCaught += 1;
  addDiscovery(state, fish, hooks);
  spawnFloatingText(state, state.keeper.x, state.keeper.y - 16, `+${fish}`, '#9ff7ff');
  spawnRipple(state, state.fishing.bobberX, state.fishing.bobberY, PALETTE.foam);
  hooks.onSfx('chime');
  hooks.onCollectionChanged();
  saveWorldData(state);
}

function updateSheep(state: WorldState, dt: number, nightFactor: number): void {
  for (const s of state.sheep) {
    // Hop physics when petted
    if (s.hopHeight > 0 || s.hopVel !== 0) {
      s.hopHeight += s.hopVel * dt;
      s.hopVel -= 95 * dt;
      if (s.hopHeight <= 0) {
        s.hopHeight = 0;
        s.hopVel = 0;
        if (s.state === 'hop') {
          s.state = 'idle';
          s.timer = 1.5;
        }
      }
      continue;
    }

    s.timer -= dt;

    // Sleep peacefully at night
    if (nightFactor > 0.72 && s.state !== 'sleep' && s.timer <= 0) {
      s.state = 'sleep';
      s.vx = 0;
      s.vy = 0;
      s.timer = 5 + Math.random() * 5;
      continue;
    }

    if (s.state === 'walk') {
      const nx = s.x + s.vx * dt;
      const ny = s.y + s.vy * dt;
      if (getTerrainAt(nx, ny) === 'grass' && isWalkable(nx, ny, state.trees)) {
        s.x = nx;
        s.y = ny;
        s.stepTimer += dt * 7;
      } else {
        s.timer = 0;
      }
    }

    if (s.timer <= 0) {
      // During rain, gently wander north toward the sheltered trees
      if (state.weather === 'hujan' && s.y > 106) {
        s.state = 'walk';
        s.vx = (195 - s.x) * 0.14;
        s.vy = -8;
        s.facingLeft = s.vx < 0;
        s.timer = 1.8 + Math.random() * 1.4;
      } else {
        const roll = Math.random();
        if (roll < 0.42) {
          const ang = Math.random() * Math.PI * 2;
          const spd = 7 + Math.random() * 6;
          s.state = 'walk';
          s.vx = Math.cos(ang) * spd;
          s.vy = Math.sin(ang) * spd;
          s.facingLeft = s.vx < 0;
          s.timer = 1.6 + Math.random() * 2.4;
        } else if (roll < 0.75) {
          s.state = 'eat';
          s.vx = 0;
          s.vy = 0;
          s.timer = 2.0 + Math.random() * 2.5;
        } else {
          s.state = nightFactor > 0.4 ? 'sleep' : 'idle';
          s.vx = 0;
          s.vy = 0;
          s.timer = 2.2 + Math.random() * 3.0;
        }
      }
    }
  }
}

function updateAmbientLife(state: WorldState, dt: number, nightFactor: number): void {
  // Birds
  for (let i = state.birds.length - 1; i >= 0; i--) {
    const b = state.birds[i];
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.wingPhase += dt * 14;
    b.life += dt;
    if (b.life >= b.maxLife) state.birds.splice(i, 1);
  }

  // Occasional coastal seagull flying across during daytime
  if (nightFactor < 0.4 && state.weather !== 'hujan' && state.birds.length < 3 && Math.random() < dt * 0.16) {
    const fromLeft = Math.random() > 0.5;
    state.birds.push({
      x: fromLeft ? -14 : WORLD_W + 14,
      y: 26 + Math.random() * 55,
      vx: fromLeft ? 20 + Math.random() * 10 : -(20 + Math.random() * 10),
      vy: (Math.random() - 0.5) * 4,
      wingPhase: Math.random() * 6,
      color: '#ffffff',
      life: 0,
      maxLife: 22,
    });
  }

  // Distant passing sailboat on the outer ocean
  if (state.passingBoats.length < 1 && Math.random() < dt * 0.05) {
    const fromLeft = Math.random() > 0.5;
    const topLane = Math.random() > 0.45;
    const sailColors = ['#fff5e1', '#f7b267', '#ff7b7b', '#87e0ff'];
    state.passingBoats.push({
      x: fromLeft ? -28 : WORLD_W + 28,
      y: topLane ? 18 + Math.random() * 14 : WORLD_H - 18 - Math.random() * 12,
      vx: fromLeft ? 7 + Math.random() * 4 : -(7 + Math.random() * 4),
      sailColor: sailColors[Math.floor(Math.random() * sailColors.length)],
    });
  }
  for (let i = state.passingBoats.length - 1; i >= 0; i--) {
    const pb = state.passingBoats[i];
    pb.x += pb.vx * dt;
    if (pb.x < -45 || pb.x > WORLD_W + 45) state.passingBoats.splice(i, 1);
  }

  // Occasional jumping fish in the ocean
  if (state.jumpingFish.length < 2 && Math.random() < dt * 0.22) {
    const fx = 24 + Math.random() * (WORLD_W - 48);
    const fy = 24 + Math.random() * (WORLD_H - 48);
    if (getTerrainAt(fx, fy) === 'ocean') {
      state.jumpingFish.push({
        x: fx,
        y: fy,
        vx: (Math.random() > 0.5 ? 1 : -1) * (10 + Math.random() * 6),
        t: 0,
        duration: 0.72,
        color: Math.random() > 0.4 ? '#80e8ff' : '#ffd066',
      });
      spawnRipple(state, fx, fy, PALETTE.foam);
    }
  }
  for (let i = state.jumpingFish.length - 1; i >= 0; i--) {
    const jf = state.jumpingFish[i];
    jf.t += dt;
    jf.x += jf.vx * dt;
    if (jf.t >= jf.duration) {
      spawnRipple(state, jf.x, jf.y, PALETTE.foam);
      state.jumpingFish.splice(i, 1);
    }
  }

  // Fireflies gently drifting at dusk/night
  if (nightFactor > 0.25) {
    for (const ff of state.fireflies) {
      ff.phase += dt * (2.2 * ff.speed);
      ff.x += Math.cos(ff.phase * 0.7) * 5 * dt;
      ff.y += Math.sin(ff.phase * 0.9) * 4 * dt;
    }
  }

  // Shooting stars at deep night
  if (nightFactor > 0.75 && state.weather !== 'hujan' && Math.random() < dt * 0.22) {
    state.shootingStars.push({
      x: 40 + Math.random() * (WORLD_W - 80),
      y: 6 + Math.random() * 34,
      vx: 70 + Math.random() * 45,
      vy: 28 + Math.random() * 18,
      life: 0,
      maxLife: 0.65,
    });
  }
  for (let i = state.shootingStars.length - 1; i >= 0; i--) {
    const st = state.shootingStars[i];
    st.x += st.vx * dt;
    st.y += st.vy * dt;
    st.life += dt;
    if (st.life >= st.maxLife) state.shootingStars.splice(i, 1);
  }

  // Wind-blown leaves during windy weather
  if (state.weather === 'berangin' && state.leaves.length < 18 && Math.random() < dt * 4.5) {
    const tree = state.trees[Math.floor(Math.random() * state.trees.length)];
    spawnLeaves(state, tree.x, tree.y, 1);
  }
}

/**
 * Interactive click/tap handler across all objects, creatures, pier, shells, ground, and sea.
 */
export function handleWorldClick(
  state: WorldState,
  wx: number,
  wy: number,
  hooks: InteractionHooks
): void {
  // 1. If fish is biting, clicking anywhere reels it in!
  if (state.fishing.phase === 'biting') {
    completeFishingCatch(state, hooks);
    return;
  }

  // 2. Click a sheep -> pet & happy hop!
  for (const s of state.sheep) {
    if (Math.hypot(wx - s.x, wy - (s.y - 3)) < 11) {
      s.state = 'hop';
      s.hopVel = 36;
      s.hopHeight = 0.5;
      state.collection.sheepPetted += 1;
      spawnFloatingText(state, s.x, s.y - 12, '♥', '#ff7c98');
      hooks.onSfx('sheep');
      hooks.onCollectionChanged();
      saveWorldData(state);
      return;
    }
  }

  // 3. Click lighthouse -> toggle light beam manually
  const lh = LANDMARKS.lighthouse;
  if (wx >= lh.x - 14 && wx <= lh.x + 14 && wy >= lh.y - 42 && wy <= lh.y + 8) {
    const currentlyLit = isLighthouseLit(state);
    state.lighthouseOverride = !currentlyLit;
    spawnFloatingText(
      state,
      lh.x,
      lh.y - 40,
      state.lighthouseOverride ? 'Lampu Nyala' : 'Lampu Mati',
      '#ffe88c'
    );
    hooks.onSfx('click');
    return;
  }

  // 4. Click windmill -> gust spin boost!
  const wm = LANDMARKS.windmill;
  if (wx >= wm.x - 18 && wx <= wm.x + 18 && wy >= wm.y - 34 && wy <= wm.y + 8) {
    state.windmillBoost = Math.min(6.5, state.windmillBoost + 3.2);
    spawnLeaves(state, wm.x, wm.y - 10, 5);
    spawnFloatingText(state, wm.x, wm.y - 30, 'Wuuush~', '#c9f6ff');
    hooks.onSfx('wind');
    return;
  }

  // 5. Click campfire -> toggle warm fire
  const cf = LANDMARKS.campfire;
  if (Math.hypot(wx - cf.x, wy - cf.y) < 12) {
    state.campfireLit = !state.campfireLit;
    spawnFloatingText(
      state,
      cf.x,
      cf.y - 10,
      state.campfireLit ? 'Api Hangat' : 'Api Padam',
      '#ffb963'
    );
    hooks.onSfx('fire');
    saveWorldData(state);
    return;
  }

  // 6. Click beach shell -> collect!
  for (const sh of state.shells) {
    if (!sh.collected && Math.hypot(wx - sh.x, wy - sh.y) < 10) {
      sh.collected = true;
      sh.respawnTimer = 45;
      state.collection.shellsFound += 1;
      const label =
        sh.kind === 'kerang' ? 'Kerang Merah Muda' : sh.kind === 'bintang' ? 'Bintang Laut' : 'Keong Pasir';
      addDiscovery(state, label, hooks);
      spawnFloatingText(state, sh.x, sh.y - 8, `+${label}`, '#ffe9b8');
      hooks.onSfx('chime');
      hooks.onCollectionChanged();
      saveWorldData(state);
      return;
    }
  }

  // 7. Click pier or rowboat -> go fish at the pier!
  const pier = LANDMARKS.pier;
  const boat = LANDMARKS.boat;
  const hitPier = wx >= pier.x - 4 && wx <= pier.x + pier.w + 4 && wy >= pier.y - 2 && wy <= pier.y + pier.h + 4;
  const hitBoat = Math.hypot(wx - boat.x, wy - boat.y) < 15;
  if (hitPier || hitBoat) {
    state.keeper.autoMode = false;
    state.keeper.targetX = pier.fishSpotX;
    state.keeper.targetY = pier.fishSpotY;
    state.keeper.action = 'walk';
    state.fishing.phase = 'walking';
    spawnFloatingText(state, pier.fishSpotX, pier.fishSpotY - 12, 'Mancing~', '#a4f3ff');
    hooks.onSfx('click');
    return;
  }

  // 8. Click a tree -> shake & release startled birds + leaves!
  for (const tree of state.trees) {
    if (wx >= tree.x - 13 && wx <= tree.x + 13 && wy >= tree.y - 25 && wy <= tree.y + 4) {
      tree.shakeTimer = 0.45;
      spawnTreeBirds(state, tree.x, tree.y - 8, 2);
      spawnLeaves(state, tree.x, tree.y - 6, 4);
      hooks.onSfx('bird');
      return;
    }
  }

  // 9. Click ocean -> splash & playfully lure a jumping fish!
  const terrain = getTerrainAt(wx, wy);
  if (terrain === 'ocean' || terrain === 'shallow') {
    spawnRipple(state, wx, wy, PALETTE.foam);
    hooks.onSfx('splash');
    if (Math.random() < 0.55) {
      state.jumpingFish.push({
        x: wx,
        y: wy,
        vx: (Math.random() > 0.5 ? 1 : -1) * 14,
        t: 0,
        duration: 0.68,
        color: Math.random() > 0.4 ? '#8df2ff' : '#ffd166',
      });
    }
    return;
  }

  // 10. Click walkable land -> walk there! If clicking very close to keeper on grass, plant a tiny flower!
  if (
    terrain === 'grass' &&
    Math.hypot(wx - state.keeper.x, wy - state.keeper.y) < 11 &&
    state.flowers.length < 90
  ) {
    state.flowers.push({
      x: Math.round(wx),
      y: Math.round(wy),
      colorIdx: Math.floor(Math.random() * PALETTE.flowers.length),
      phase: Math.random() * Math.PI * 2,
    });
    state.collection.flowersPlanted += 1;
    spawnFloatingText(state, wx, wy - 10, '✿', '#ffd6e0');
    hooks.onSfx('chime');
    hooks.onCollectionChanged();
    saveWorldData(state);
    return;
  }

  const target = findNearestWalkable(wx, wy, state.trees);
  if (target) {
    state.keeper.autoMode = false;
    state.keeper.targetX = target.x;
    state.keeper.targetY = target.y;
    state.keeper.action = 'walk';
    if (state.fishing.phase !== 'idle') state.fishing.phase = 'idle';
    spawnRipple(state, target.x, target.y, '#fff5c4');
    hooks.onSfx('click');
  }
}
