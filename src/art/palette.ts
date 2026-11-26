export type TimeOfDayPreset = 'auto' | 'pagi' | 'siang' | 'senja' | 'malam';
export type WeatherKind = 'cerah' | 'berangin' | 'hujan';

export const PALETTE = {
  outline: '#1a232e',
  outlineSoft: '#2b3340',

  // Ocean & foam
  oceanDeep: '#0d7e98',
  oceanMid: '#159ab4',
  oceanLight: '#28b9cc',
  oceanCrest: '#87f0f5',
  oceanGlint: '#e8ffff',
  foam: '#f5ffff',
  foamSoft: '#b3f3f7',

  // Beach sand
  sandShadow: '#c78c41',
  sandMid: '#e8b962',
  sandLight: '#f6d687',
  sandHighlight: '#fff0ba',

  // Grass & meadow
  grassDark: '#236e24',
  grassMid: '#3ca32c',
  grassLight: '#58c93a',
  grassBright: '#82e252',

  // Dirt trail
  dirtBorder: '#a87035',
  dirtMid: '#d59a50',
  dirtLight: '#e7b971',

  // Rocky cliff
  rockDark: '#483b36',
  rockMid: '#766153',
  rockLight: '#9c8570',
  rockHighlight: '#c4ae93',

  // Trees
  leafShadow: '#164d24',
  leafDark: '#206b2b',
  leafMid: '#319634',
  leafLight: '#57c242',
  leafHighlight: '#90e35f',
  trunkDark: '#4e2f1d',
  trunkMid: '#784a2c',
  trunkLight: '#9c663d',

  // Wood (pier, windmill, boat)
  woodDark: '#4d2c1c',
  woodMid: '#7e4d2d',
  woodLight: '#a96e40',
  woodHighlight: '#cf955d',
  sailCloth: '#f4e3bd',
  sailShade: '#cbb184',

  // Lighthouse
  lhRedDark: '#9e2626',
  lhRed: '#d93d38',
  lhRedLight: '#f26659',
  lhWhiteShade: '#bfc9d4',
  lhWhite: '#eff5fa',
  lhGlass: '#fff199',
  lhGold: '#ffca47',

  // Sheep & creatures
  woolShade: '#cbd7e0',
  woolLight: '#ffffff',
  sheepFace: '#2e2930',

  // Warm lights & fire
  fireCore: '#fff7b2',
  fireMid: '#ffb838',
  fireOuter: '#eb5a2b',
  glowWarm: '#ffd26e',

  // Flowers
  flowers: ['#f25c54', '#ffd152', '#52b2ff', '#fff7e8', '#f582c4'],
} as const;

export interface LightingStyle {
  /** Tint overlay color [r, g, b, alpha] */
  tint: [number, number, number, number];
  /** Warm light intensity (0 = day, 1 = night) */
  warmGlow: number;
  /** Star & firefly visibility (0..1) */
  nightFactor: number;
  /** Sky/label name in Indonesian */
  label: string;
}

/**
 * Compute smooth lighting parameters from normalized time of day in [0, 24).
 */
export function getLightingForHour(hour: number): LightingStyle {
  const h = ((hour % 24) + 24) % 24;

  // Keyframes: [hour, r, g, b, a, warmGlow, nightFactor]
  const keys: Array<[number, number, number, number, number, number, number]> = [
    [0, 12, 24, 62, 0.56, 1.0, 1.0],
    [4.5, 16, 28, 66, 0.54, 1.0, 0.95],
    [6.2, 242, 165, 118, 0.22, 0.45, 0.2],
    [8.0, 255, 232, 185, 0.08, 0.05, 0.0],
    [12.5, 255, 255, 255, 0.0, 0.0, 0.0],
    [16.2, 255, 210, 145, 0.1, 0.12, 0.0],
    [18.0, 232, 108, 68, 0.32, 0.72, 0.35],
    [19.5, 38, 36, 84, 0.48, 0.95, 0.85],
    [21.0, 14, 24, 62, 0.56, 1.0, 1.0],
    [24.0, 12, 24, 62, 0.56, 1.0, 1.0],
  ];

  let k0 = keys[0];
  let k1 = keys[keys.length - 1];
  for (let i = 0; i < keys.length - 1; i++) {
    if (h >= keys[i][0] && h <= keys[i + 1][0]) {
      k0 = keys[i];
      k1 = keys[i + 1];
      break;
    }
  }

  const span = Math.max(0.0001, k1[0] - k0[0]);
  const t = (h - k0[0]) / span;
  const lerp = (a: number, b: number) => a + (b - a) * t;

  let label = 'Siang';
  if (h >= 5.2 && h < 9.5) label = 'Pagi';
  else if (h >= 9.5 && h < 16.2) label = 'Siang';
  else if (h >= 16.2 && h < 19.2) label = 'Senja';
  else label = 'Malam';

  return {
    tint: [lerp(k0[1], k1[1]), lerp(k0[2], k1[2]), lerp(k0[3], k1[3]), lerp(k0[4], k1[4])],
    warmGlow: lerp(k0[5], k1[5]),
    nightFactor: lerp(k0[6], k1[6]),
    label,
  };
}
