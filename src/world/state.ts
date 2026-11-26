import { TimeOfDayPreset, WeatherKind } from '../art/palette';
import {
  BeachShell,
  StaticTree,
  WildFlower,
  createInitialFlowers,
  createInitialShells,
  createInitialTrees,
} from './islandMap';

export type Direction = 'down' | 'up' | 'left' | 'right';

export interface KeeperEntity {
  x: number;
  y: number;
  targetX: number | null;
  targetY: number | null;
  facing: Direction;
  moving: boolean;
  stepTimer: number;
  autoMode: boolean;
  idleTimer: number;
  action: 'walk' | 'idle' | 'fish' | 'wave';
  actionTimer: number;
}

export interface SheepEntity {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facingLeft: boolean;
  state: 'idle' | 'walk' | 'eat' | 'sleep' | 'hop';
  timer: number;
  hopHeight: number;
  hopVel: number;
  stepTimer: number;
}

export interface BirdEntity {
  x: number;
  y: number;
  vx: number;
  vy: number;
  wingPhase: number;
  color: string;
  life: number;
  maxLife: number;
}

export interface FireflyEntity {
  x: number;
  y: number;
  phase: number;
  speed: number;
  vx: number;
  vy: number;
}

export interface ShootingStar {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
}

export interface RainDrop {
  x: number;
  y: number;
  speed: number;
  len: number;
}

export interface LeafParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  color: string;
  phase: number;
}

export interface WaterRipple {
  x: number;
  y: number;
  age: number;
  maxAge: number;
  color: string;
}

export interface PassingBoat {
  x: number;
  y: number;
  vx: number;
  sailColor: string;
}

export interface JumpingFish {
  x: number;
  y: number;
  vx: number;
  t: number;
  duration: number;
  color: string;
}

export interface FloatingIcon {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

export interface SparkParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
}

export interface FishingState {
  phase: 'idle' | 'walking' | 'waiting' | 'biting';
  timer: number;
  bobberX: number;
  bobberY: number;
}

export interface CollectionData {
  fishCaught: number;
  shellsFound: number;
  sheepPetted: number;
  flowersPlanted: number;
  discovered: string[];
}

export const ALL_DISCOVERABLES = [
  'Ikan Biru',
  'Ikan Badut',
  'Ikan Emas',
  'Ikan Bintang',
  'Kerang Merah Muda',
  'Bintang Laut',
  'Keong Pasir',
] as const;

export interface WorldState {
  started: boolean;
  zenMode: boolean;
  elapsed: number;
  hour: number;
  timePreset: TimeOfDayPreset;
  weather: WeatherKind;
  speed: 0 | 1 | 2;
  lighthouseOverride: boolean | null;
  lighthouseAngle: number;
  windmillAngle: number;
  windmillBoost: number;
  campfireLit: boolean;
  rainbowTimer: number;

  trees: StaticTree[];
  flowers: WildFlower[];
  shells: BeachShell[];

  keeper: KeeperEntity;
  fishing: FishingState;
  sheep: SheepEntity[];
  birds: BirdEntity[];
  fireflies: FireflyEntity[];
  shootingStars: ShootingStar[];
  rainDrops: RainDrop[];
  leaves: LeafParticle[];
  ripples: WaterRipple[];
  passingBoats: PassingBoat[];
  jumpingFish: JumpingFish[];
  floatingIcons: FloatingIcon[];
  sparks: SparkParticle[];

  collection: CollectionData;
  nextToast: string | null;
}

const STORAGE_KEY = 'pulau-mini-save-v1';

interface SavedPayload {
  timePreset?: TimeOfDayPreset;
  weather?: WeatherKind;
  campfireLit?: boolean;
  collection?: Partial<CollectionData>;
}

export function loadSavedData(): SavedPayload {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as SavedPayload;
  } catch {
    return {};
  }
}

export function saveWorldData(state: WorldState): void {
  try {
    const payload: SavedPayload = {
      timePreset: state.timePreset,
      weather: state.weather,
      campfireLit: state.campfireLit,
      collection: state.collection,
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

export function createInitialWorldState(): WorldState {
  const saved = loadSavedData();

  const sheep: SheepEntity[] = [
    { id: 'sheep-0', x: 222, y: 126, vx: 0, vy: 0, facingLeft: false, state: 'idle', timer: 1.5, hopHeight: 0, hopVel: 0, stepTimer: 0 },
    { id: 'sheep-1', x: 242, y: 118, vx: 0, vy: 0, facingLeft: true, state: 'eat', timer: 2.8, hopHeight: 0, hopVel: 0, stepTimer: 0 },
    { id: 'sheep-2', x: 230, y: 138, vx: 0, vy: 0, facingLeft: false, state: 'walk', timer: 2.0, hopHeight: 0, hopVel: 0, stepTimer: 0 },
    { id: 'sheep-3', x: 160, y: 112, vx: 0, vy: 0, facingLeft: true, state: 'idle', timer: 3.1, hopHeight: 0, hopVel: 0, stepTimer: 0 },
  ];

  const fireflies: FireflyEntity[] = Array.from({ length: 16 }, (_, i) => ({
    x: 140 + ((i * 37) % 135),
    y: 66 + ((i * 23) % 80),
    phase: i * 1.3,
    speed: 0.9 + (i % 4) * 0.25,
    vx: 0,
    vy: 0,
  }));

  const rainDrops: RainDrop[] = Array.from({ length: 110 }, () => ({
    x: Math.random() * 520 - 68,
    y: Math.random() * 320 - 50,
    speed: 140 + Math.random() * 60,
    len: 5 + Math.floor(Math.random() * 5),
  }));

  const preset = saved.timePreset ?? 'auto';
  const startHour =
    preset === 'pagi' ? 7.5 : preset === 'siang' ? 12.5 : preset === 'senja' ? 17.8 : preset === 'malam' ? 22.0 : 10.5;

  return {
    started: false,
    zenMode: false,
    elapsed: 0,
    hour: startHour,
    timePreset: preset,
    weather: saved.weather ?? 'cerah',
    speed: 1,
    lighthouseOverride: null,
    lighthouseAngle: 0.4,
    windmillAngle: 0,
    windmillBoost: 0,
    campfireLit: saved.campfireLit ?? true,
    rainbowTimer: 0,

    trees: createInitialTrees(),
    flowers: createInitialFlowers(),
    shells: createInitialShells(),

    keeper: {
      x: 168,
      y: 124,
      targetX: null,
      targetY: null,
      facing: 'down',
      moving: false,
      stepTimer: 0,
      autoMode: true,
      idleTimer: 2.0,
      action: 'idle',
      actionTimer: 0,
    },
    fishing: {
      phase: 'idle',
      timer: 0,
      bobberX: 74,
      bobberY: 122,
    },
    sheep,
    birds: [],
    fireflies,
    shootingStars: [],
    rainDrops,
    leaves: [],
    ripples: [],
    passingBoats: [],
    jumpingFish: [],
    floatingIcons: [],
    sparks: [],

    collection: {
      fishCaught: saved.collection?.fishCaught ?? 0,
      shellsFound: saved.collection?.shellsFound ?? 0,
      sheepPetted: saved.collection?.sheepPetted ?? 0,
      flowersPlanted: saved.collection?.flowersPlanted ?? 0,
      discovered: Array.isArray(saved.collection?.discovered) ? saved.collection.discovered : [],
    },
    nextToast: null,
  };
}
