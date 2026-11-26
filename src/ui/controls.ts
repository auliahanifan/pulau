import { getLightingForHour, TimeOfDayPreset, WeatherKind } from '../art/palette';
import { SoundEngine } from '../audio/soundEngine';
import { ALL_DISCOVERABLES, saveWorldData, WorldState } from '../world/state';
import { setWeather } from '../world/entities';

export interface UiController {
  syncStatus: () => void;
  syncCollection: () => void;
  showToast: (message: string) => void;
  toggleZen: () => void;
}

function formatClock(hour: number): string {
  const h = Math.floor(((hour % 24) + 24) % 24);
  const m = Math.floor((hour - Math.floor(hour)) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function mountControlsUI(
  root: HTMLElement,
  state: WorldState,
  sound: SoundEngine
): UiController {
  root.innerHTML = `
    <div class="title-overlay" id="title-overlay">
      <div class="title-card">
        <div class="title-badge">DUNIA PIXEL INTERAKTIF</div>
        <h1 class="title-heading">Pulau Mini</h1>
        <p class="title-desc">
          Nikmati pulau kecil yang hidup sendiri. Kamu bisa bersantai menonton, jalan-jalan keliling pulau,
          elus domba, mancing di dermaga, atau ubah waktu &amp; cuaca sesukamu.
        </p>
        <button class="btn-start" id="btn-start">MULAI</button>
        <div class="title-hints">
          Klik tanah / WASD untuk jalan · Klik objek untuk interaksi · Tekan <b>Z</b> untuk Mode Zen
        </div>
      </div>
    </div>

    <div class="hud-top" id="hud-top" style="opacity:0; pointer-events:none;">
      <div class="status-pill ui-interactive">
        <span class="status-clock" id="hud-clock">10:30</span>
        <span class="status-sep">•</span>
        <span class="status-label" id="hud-time-label">Siang</span>
        <span class="status-sep">•</span>
        <span class="status-label" id="hud-weather-label">Cerah</span>
      </div>
      <div class="top-actions ui-interactive">
        <button class="icon-btn" id="btn-collection" title="Catatan Koleksi">
          <span>★</span><span class="btn-text-hide-sm">Koleksi</span>
        </button>
        <button class="icon-btn" id="btn-audio" title="Pengaturan Suara">
          <span id="audio-icon">♪</span><span class="btn-text-hide-sm">Suara</span>
        </button>
        <button class="icon-btn" id="btn-zen" title="Sembunyikan tombol (Mode Zen)">
          <span>◎</span><span class="btn-text-hide-sm">Mode Zen</span>
        </button>
      </div>
    </div>

    <button class="icon-btn zen-exit-btn" id="btn-zen-exit" title="Tampilkan tombol kembali (Z)">
      ◎ Tampilkan Kontrol
    </button>

    <div class="toast-banner" id="toast-banner"></div>

    <div class="drawer-panel ui-interactive hidden" id="drawer-collection">
      <h2 class="drawer-title">
        <span>Catatan Pulau</span>
        <button class="drawer-close" id="close-collection" aria-label="Tutup">×</button>
      </h2>
      <div class="stat-grid">
        <div class="stat-card">
          <div class="stat-val" id="stat-fish">0</div>
          <div class="stat-name">Ikan Dipancing</div>
        </div>
        <div class="stat-card">
          <div class="stat-val" id="stat-shells">0</div>
          <div class="stat-name">Kerang Pantai</div>
        </div>
        <div class="stat-card">
          <div class="stat-val" id="stat-sheep">0</div>
          <div class="stat-name">Domba Dielus</div>
        </div>
        <div class="stat-card">
          <div class="stat-val" id="stat-flowers">0</div>
          <div class="stat-name">Bunga Ditanam</div>
        </div>
      </div>
      <div class="collection-list" id="collection-chips"></div>
      <div class="mini-tip">
        Tips: Klik <b>dermaga</b> untuk mancing, klik <b>kerang</b> di pasir, klik <b>mercusuar / kincir / api unggun / pohon / domba</b>, atau klik rumput dekat karaktermu untuk menanam bunga.
      </div>
    </div>

    <div class="drawer-panel ui-interactive hidden" id="drawer-audio">
      <h2 class="drawer-title">
        <span>Suasana Suara</span>
        <button class="drawer-close" id="close-audio" aria-label="Tutup">×</button>
      </h2>
      <div class="audio-row">
        <span>Suara Alam (Ombak &amp; Hujan)</span>
        <input type="range" id="vol-ambient" min="0" max="100" value="65" />
      </div>
      <div class="audio-row">
        <span>Musik Retro Lembut</span>
        <input type="range" id="vol-music" min="0" max="100" value="45" />
      </div>
      <div style="margin-top:10px; display:flex; justify-content:flex-end;">
        <button class="icon-btn" id="btn-mute-toggle">Bisukan Semua</button>
      </div>
    </div>

    <div class="hud-bottom ui-interactive" id="hud-bottom" style="opacity:0; pointer-events:none;">
      <div class="ctrl-group" role="group" aria-label="Waktu">
        <button class="ctrl-btn" data-time="auto">Auto</button>
        <button class="ctrl-btn" data-time="pagi">Pagi</button>
        <button class="ctrl-btn" data-time="siang">Siang</button>
        <button class="ctrl-btn" data-time="senja">Senja</button>
        <button class="ctrl-btn" data-time="malam">Malam</button>
      </div>
      <div class="ctrl-divider"></div>
      <div class="ctrl-group" role="group" aria-label="Cuaca">
        <button class="ctrl-btn" data-weather="cerah">Cerah</button>
        <button class="ctrl-btn" data-weather="berangin">Berangin</button>
        <button class="ctrl-btn" data-weather="hujan">Hujan</button>
      </div>
      <div class="ctrl-divider"></div>
      <div class="ctrl-group" role="group" aria-label="Kecepatan">
        <button class="ctrl-btn" data-speed="0">Jeda</button>
        <button class="ctrl-btn" data-speed="1">1x</button>
        <button class="ctrl-btn" data-speed="2">2x</button>
      </div>
    </div>
  `;

  const titleOverlay = root.querySelector<HTMLElement>('#title-overlay')!;
  const btnStart = root.querySelector<HTMLButtonElement>('#btn-start')!;
  const hudTop = root.querySelector<HTMLElement>('#hud-top')!;
  const hudBottom = root.querySelector<HTMLElement>('#hud-bottom')!;
  const hudClock = root.querySelector<HTMLElement>('#hud-clock')!;
  const hudTimeLabel = root.querySelector<HTMLElement>('#hud-time-label')!;
  const hudWeatherLabel = root.querySelector<HTMLElement>('#hud-weather-label')!;

  const btnCollection = root.querySelector<HTMLButtonElement>('#btn-collection')!;
  const btnAudio = root.querySelector<HTMLButtonElement>('#btn-audio')!;
  const btnZen = root.querySelector<HTMLButtonElement>('#btn-zen')!;
  const btnZenExit = root.querySelector<HTMLButtonElement>('#btn-zen-exit')!;

  const drawerCollection = root.querySelector<HTMLElement>('#drawer-collection')!;
  const drawerAudio = root.querySelector<HTMLElement>('#drawer-audio')!;
  const closeCollection = root.querySelector<HTMLButtonElement>('#close-collection')!;
  const closeAudio = root.querySelector<HTMLButtonElement>('#close-audio')!;

  const volAmbient = root.querySelector<HTMLInputElement>('#vol-ambient')!;
  const volMusic = root.querySelector<HTMLInputElement>('#vol-music')!;
  const btnMuteToggle = root.querySelector<HTMLButtonElement>('#btn-mute-toggle')!;
  const audioIcon = root.querySelector<HTMLElement>('#audio-icon')!;

  const toastBanner = root.querySelector<HTMLElement>('#toast-banner')!;

  const statFish = root.querySelector<HTMLElement>('#stat-fish')!;
  const statShells = root.querySelector<HTMLElement>('#stat-shells')!;
  const statSheep = root.querySelector<HTMLElement>('#stat-sheep')!;
  const statFlowers = root.querySelector<HTMLElement>('#stat-flowers')!;
  const collectionChips = root.querySelector<HTMLElement>('#collection-chips')!;

  let toastTimer: number | null = null;

  const showToast = (msg: string): void => {
    toastBanner.textContent = msg;
    toastBanner.classList.add('visible');
    if (toastTimer !== null) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      toastBanner.classList.remove('visible');
    }, 3200);
  };

  const syncButtons = (): void => {
    root.querySelectorAll<HTMLButtonElement>('[data-time]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.time === state.timePreset);
    });
    root.querySelectorAll<HTMLButtonElement>('[data-weather]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.weather === state.weather);
    });
    root.querySelectorAll<HTMLButtonElement>('[data-speed]').forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.speed) === state.speed);
    });
  };

  const syncStatus = (): void => {
    const lighting = getLightingForHour(state.hour);
    hudClock.textContent = formatClock(state.hour);
    hudTimeLabel.textContent = lighting.label;
    hudWeatherLabel.textContent =
      state.weather === 'cerah' ? 'Cerah' : state.weather === 'berangin' ? 'Berangin' : 'Hujan';
  };

  const syncCollection = (): void => {
    statFish.textContent = String(state.collection.fishCaught);
    statShells.textContent = String(state.collection.shellsFound);
    statSheep.textContent = String(state.collection.sheepPetted);
    statFlowers.textContent = String(state.collection.flowersPlanted);

    collectionChips.innerHTML = ALL_DISCOVERABLES.map((item) => {
      const found = state.collection.discovered.includes(item);
      return `<span class="coll-chip ${found ? '' : 'locked'}">${found ? item : '???'}</span>`;
    }).join('');
  };

  const closeAllDrawers = (): void => {
    drawerCollection.classList.add('hidden');
    drawerAudio.classList.add('hidden');
    btnCollection.classList.remove('active');
    btnAudio.classList.remove('active');
  };

  const toggleZen = (): void => {
    if (!state.started) return;
    state.zenMode = !state.zenMode;
    if (state.zenMode) closeAllDrawers();
    hudTop.classList.toggle('zen-hidden', state.zenMode);
    hudBottom.classList.toggle('zen-hidden', state.zenMode);
    btnZenExit.classList.toggle('visible', state.zenMode);
  };

  // Start button
  btnStart.addEventListener('click', () => {
    state.started = true;
    sound.unlock();
    sound.playSfx('chime');
    titleOverlay.classList.add('hidden');
    hudTop.style.opacity = '';
    hudTop.style.pointerEvents = '';
    hudBottom.style.opacity = '';
    hudBottom.style.pointerEvents = '';
    showToast('Selamat datang di Pulau Mini! Klik objek di pulau untuk bermain.');
  });

  // Time controls
  root.querySelectorAll<HTMLButtonElement>('[data-time]').forEach((btn) => {
    btn.addEventListener('click', () => {
      sound.unlock();
      sound.playSfx('click');
      state.timePreset = btn.dataset.time as TimeOfDayPreset;
      state.lighthouseOverride = null; // let lighthouse adapt naturally unless toggled again
      syncButtons();
      syncStatus();
      saveWorldData(state);
    });
  });

  // Weather controls
  root.querySelectorAll<HTMLButtonElement>('[data-weather]').forEach((btn) => {
    btn.addEventListener('click', () => {
      sound.unlock();
      sound.playSfx('click');
      setWeather(state, btn.dataset.weather as WeatherKind, {
        onSfx: (k) => sound.playSfx(k),
        onCollectionChanged: syncCollection,
        onToast: showToast,
      });
      syncButtons();
      syncStatus();
    });
  });

  // Speed controls
  root.querySelectorAll<HTMLButtonElement>('[data-speed]').forEach((btn) => {
    btn.addEventListener('click', () => {
      sound.unlock();
      sound.playSfx('click');
      state.speed = Number(btn.dataset.speed) as 0 | 1 | 2;
      syncButtons();
    });
  });

  // Drawers & Zen buttons
  btnCollection.addEventListener('click', () => {
    sound.unlock();
    sound.playSfx('click');
    const willOpen = drawerCollection.classList.contains('hidden');
    closeAllDrawers();
    if (willOpen) {
      syncCollection();
      drawerCollection.classList.remove('hidden');
      btnCollection.classList.add('active');
    }
  });

  btnAudio.addEventListener('click', () => {
    sound.unlock();
    sound.playSfx('click');
    const willOpen = drawerAudio.classList.contains('hidden');
    closeAllDrawers();
    if (willOpen) {
      drawerAudio.classList.remove('hidden');
      btnAudio.classList.add('active');
    }
  });

  closeCollection.addEventListener('click', closeAllDrawers);
  closeAudio.addEventListener('click', closeAllDrawers);

  btnZen.addEventListener('click', () => {
    sound.unlock();
    sound.playSfx('click');
    toggleZen();
  });

  btnZenExit.addEventListener('click', () => {
    sound.playSfx('click');
    toggleZen();
  });

  // Audio sliders & mute
  volAmbient.addEventListener('input', () => {
    sound.unlock();
    sound.setAmbientVolume(Number(volAmbient.value) / 100);
  });

  volMusic.addEventListener('input', () => {
    sound.unlock();
    sound.setMusicVolume(Number(volMusic.value) / 100);
  });

  btnMuteToggle.addEventListener('click', () => {
    sound.unlock();
    const nextMuted = !sound.isMuted();
    sound.setMuted(nextMuted);
    btnMuteToggle.textContent = nextMuted ? 'Nyalakan Suara' : 'Bisukan Semua';
    audioIcon.textContent = nextMuted ? '✕' : '♪';
  });

  syncButtons();
  syncStatus();
  syncCollection();

  return {
    syncStatus,
    syncCollection,
    showToast,
    toggleZen,
  };
}
