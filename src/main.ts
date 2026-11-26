import './style.css';
import { getLightingForHour } from './art/palette';
import { createSpriteBank } from './art/sprites';
import { SoundEngine } from './audio/soundEngine';
import { IslandRenderer } from './render/renderer';
import { mountControlsUI } from './ui/controls';
import { handleWorldClick, KeyInputState, updateWorld } from './world/entities';
import { createInitialWorldState } from './world/state';

function bootstrap(): void {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
  const uiRoot = document.getElementById('ui-root');
  if (!canvas || !uiRoot) return;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const sprites = createSpriteBank();
  const state = createInitialWorldState();
  const renderer = new IslandRenderer(sprites);
  const sound = new SoundEngine();
  const ui = mountControlsUI(uiRoot, state, sound);

  const keys: KeyInputState = {
    up: false,
    down: false,
    left: false,
    right: false,
  };

  const onResize = (): void => {
    renderer.resize(canvas, window.innerWidth, window.innerHeight);
  };
  onResize();
  window.addEventListener('resize', onResize);

  const hooks = {
    onSfx: (kind: Parameters<SoundEngine['playSfx']>[0]) => sound.playSfx(kind),
    onCollectionChanged: () => ui.syncCollection(),
    onToast: (msg: string) => ui.showToast(msg),
  };

  // Pointer click / tap interaction directly on the pixel-art island canvas
  canvas.addEventListener('pointerdown', (ev) => {
    if (!state.started) return;
    sound.unlock();
    const rect = canvas.getBoundingClientRect();
    const pos = renderer.screenToWorld(ev.clientX, ev.clientY, rect);
    handleWorldClick(state, pos.x, pos.y, hooks);
  });

  // Keyboard controls: WASD / Arrows for keeper, Z / Escape for Zen mode
  const setKey = (code: string, pressed: boolean): void => {
    if (code === 'KeyW' || code === 'ArrowUp') keys.up = pressed;
    if (code === 'KeyS' || code === 'ArrowDown') keys.down = pressed;
    if (code === 'KeyA' || code === 'ArrowLeft') keys.left = pressed;
    if (code === 'KeyD' || code === 'ArrowRight') keys.right = pressed;
  };

  window.addEventListener('keydown', (ev) => {
    if (ev.code === 'KeyZ' || (ev.code === 'Escape' && state.zenMode)) {
      ui.toggleZen();
      return;
    }
    if (!state.started) return;
    setKey(ev.code, true);
  });

  window.addEventListener('keyup', (ev) => {
    setKey(ev.code, false);
  });

  window.addEventListener('blur', () => {
    keys.up = false;
    keys.down = false;
    keys.left = false;
    keys.right = false;
  });

  // Main animation loop
  let lastTime = performance.now();
  let statusAccum = 0;

  const frame = (now: number): void => {
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;

    updateWorld(state, dt, keys, hooks);

    const lighting = getLightingForHour(state.hour);
    sound.update(dt, state.weather, state.speed, lighting.nightFactor);

    renderer.render(ctx, canvas, state);

    statusAccum += dt;
    if (statusAccum >= 0.35) {
      statusAccum = 0;
      ui.syncStatus();
    }

    requestAnimationFrame(frame);
  };

  requestAnimationFrame(frame);
}

bootstrap();
