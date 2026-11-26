import { WeatherKind } from '../art/palette';

export type SfxKind = 'click' | 'sheep' | 'splash' | 'chime' | 'fire' | 'bird' | 'wind';

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private ambientGain: GainNode | null = null;
  private musicGain: GainNode | null = null;

  private oceanGain: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private windGain: GainNode | null = null;

  private muted = false;
  private ambientVol = 0.65;
  private musicVol = 0.45;
  private musicTimer = 0;
  private noteIndex = 0;

  // Cozy C-major / pentatonic coastal chord progression frequencies
  private readonly melodyNotes = [
    261.63, 329.63, 392.0, 523.25, 440.0, 392.0, 329.63, 293.66,
    261.63, 329.63, 440.0, 523.25, 587.33, 523.25, 392.0, 329.63,
  ];
  private readonly bassNotes = [130.81, 146.83, 174.61, 196.0];

  public unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : 1;
    this.masterGain.connect(this.ctx.destination);

    this.ambientGain = this.ctx.createGain();
    this.ambientGain.gain.value = this.ambientVol;
    this.ambientGain.connect(this.masterGain);

    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = this.musicVol;
    this.musicGain.connect(this.masterGain);

    this.setupAmbientBeds();
  }

  private createNoiseBuffer(seconds = 3): AudioBuffer {
    const ctx = this.ctx!;
    const length = ctx.sampleRate * seconds;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      // Soft pink/brownish warmth
      data[i] = (lastOut + 0.06 * white) / 1.06;
      lastOut = data[i];
      data[i] *= 2.4;
    }
    return buffer;
  }

  private setupAmbientBeds(): void {
    if (!this.ctx || !this.ambientGain) return;
    const noiseBuf = this.createNoiseBuffer(4);

    // 1. Gentle rhythmic coastal waves
    const oceanSrc = this.ctx.createBufferSource();
    oceanSrc.buffer = noiseBuf;
    oceanSrc.loop = true;

    const oceanFilter = this.ctx.createBiquadFilter();
    oceanFilter.type = 'lowpass';
    oceanFilter.frequency.value = 380;

    this.oceanGain = this.ctx.createGain();
    this.oceanGain.gain.value = 0.16;

    // Slow breathing LFO for wave swell
    const waveLfo = this.ctx.createOscillator();
    waveLfo.type = 'sine';
    waveLfo.frequency.value = 0.16;
    const lfoGain = this.ctx.createGain();
    lfoGain.gain.value = 160;
    waveLfo.connect(lfoGain);
    lfoGain.connect(oceanFilter.frequency);
    waveLfo.start();

    oceanSrc.connect(oceanFilter);
    oceanFilter.connect(this.oceanGain);
    this.oceanGain.connect(this.ambientGain);
    oceanSrc.start();

    // 2. Soft rain bed
    const rainSrc = this.ctx.createBufferSource();
    rainSrc.buffer = noiseBuf;
    rainSrc.loop = true;

    const rainFilter = this.ctx.createBiquadFilter();
    rainFilter.type = 'bandpass';
    rainFilter.frequency.value = 1850;
    rainFilter.Q.value = 0.7;

    this.rainGain = this.ctx.createGain();
    this.rainGain.gain.value = 0;

    rainSrc.connect(rainFilter);
    rainFilter.connect(this.rainGain);
    this.rainGain.connect(this.ambientGain);
    rainSrc.start();

    // 3. Breezy wind bed
    const windSrc = this.ctx.createBufferSource();
    windSrc.buffer = noiseBuf;
    windSrc.loop = true;

    const windFilter = this.ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 540;
    windFilter.Q.value = 2.1;

    this.windGain = this.ctx.createGain();
    this.windGain.gain.value = 0.02;

    windSrc.connect(windFilter);
    windFilter.connect(this.windGain);
    this.windGain.connect(this.ambientGain);
    windSrc.start();
  }

  public update(dt: number, weather: WeatherKind, speed: number, nightFactor: number): void {
    if (!this.ctx || this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime;
    if (this.rainGain) {
      const targetRain = weather === 'hujan' ? 0.22 : 0;
      this.rainGain.gain.setTargetAtTime(targetRain, now, 0.45);
    }
    if (this.windGain) {
      const targetWind = weather === 'berangin' ? 0.16 : weather === 'hujan' ? 0.07 : 0.02;
      this.windGain.gain.setTargetAtTime(targetWind, now, 0.5);
    }

    // Gentle chill retro music pulse (pauses when world is paused or volume is 0)
    if (speed > 0 && !this.muted && this.musicVol > 0.01) {
      this.musicTimer -= dt * (speed === 2 ? 1.2 : 1);
      if (this.musicTimer <= 0) {
        this.playMusicStep(nightFactor);
        this.musicTimer = nightFactor > 0.6 ? 1.65 : 1.25;
      }
    }
  }

  private playMusicStep(nightFactor: number): void {
    if (!this.ctx || !this.musicGain) return;
    const now = this.ctx.currentTime;

    const freq = this.melodyNotes[this.noteIndex % this.melodyNotes.length];
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();

    // Softer sine at night, cozy warm triangle by day
    osc.type = nightFactor > 0.55 ? 'sine' : 'triangle';
    osc.frequency.setValueAtTime(freq, now);

    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.085, now + 0.04);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 1.15);

    osc.connect(env);
    env.connect(this.musicGain);
    osc.start(now);
    osc.stop(now + 1.2);

    // Soft warm bass pad every 4 notes
    if (this.noteIndex % 4 === 0) {
      const bassFreq = this.bassNotes[Math.floor(this.noteIndex / 4) % this.bassNotes.length];
      const bass = this.ctx.createOscillator();
      const bEnv = this.ctx.createGain();
      bass.type = 'sine';
      bass.frequency.setValueAtTime(bassFreq, now);
      bEnv.gain.setValueAtTime(0.0001, now);
      bEnv.gain.linearRampToValueAtTime(0.07, now + 0.15);
      bEnv.gain.exponentialRampToValueAtTime(0.0001, now + 2.4);
      bass.connect(bEnv);
      bEnv.connect(this.musicGain);
      bass.start(now);
      bass.stop(now + 2.5);
    }

    this.noteIndex += 1;
  }

  public playSfx(kind: SfxKind): void {
    if (this.muted) return;
    if (!this.ctx) this.unlock();
    if (!this.ctx || !this.masterGain) return;

    const now = this.ctx.currentTime;

    if (kind === 'click') {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(340, now + 0.06);
      g.gain.setValueAtTime(0.08, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.07);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.08);
    } else if (kind === 'sheep') {
      const osc = this.ctx.createOscillator();
      const vib = this.ctx.createOscillator();
      const vibGain = this.ctx.createGain();
      const g = this.ctx.createGain();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(310, now);
      osc.frequency.linearRampToValueAtTime(265, now + 0.28);

      vib.frequency.value = 18;
      vibGain.gain.value = 14;
      vib.connect(vibGain);
      vibGain.connect(osc.frequency);

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 820;
      filter.Q.value = 2.5;

      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.11, now + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.3);

      osc.connect(filter);
      filter.connect(g);
      g.connect(this.masterGain);
      osc.start(now);
      vib.start(now);
      osc.stop(now + 0.32);
      vib.stop(now + 0.32);
    } else if (kind === 'splash') {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(540, now);
      osc.frequency.exponentialRampToValueAtTime(220, now + 0.12);
      g.gain.setValueAtTime(0.09, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.15);
    } else if (kind === 'chime') {
      const notes = [523.25, 659.25, 783.99];
      notes.forEach((f, idx) => {
        const osc = this.ctx!.createOscillator();
        const g = this.ctx!.createGain();
        osc.type = 'triangle';
        const t0 = now + idx * 0.07;
        osc.frequency.setValueAtTime(f, t0);
        g.gain.setValueAtTime(0.001, t0);
        g.gain.linearRampToValueAtTime(0.1, t0 + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.36);
        osc.connect(g);
        g.connect(this.masterGain!);
        osc.start(t0);
        osc.stop(t0 + 0.38);
      });
    } else if (kind === 'fire') {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(170, now);
      osc.frequency.exponentialRampToValueAtTime(95, now + 0.15);
      g.gain.setValueAtTime(0.11, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.17);
    } else if (kind === 'bird') {
      [0, 0.11].forEach((offset, i) => {
        const osc = this.ctx!.createOscillator();
        const g = this.ctx!.createGain();
        osc.type = 'sine';
        const t0 = now + offset;
        osc.frequency.setValueAtTime(1450 + i * 240, t0);
        osc.frequency.exponentialRampToValueAtTime(2100 + i * 280, t0 + 0.07);
        g.gain.setValueAtTime(0.001, t0);
        g.gain.linearRampToValueAtTime(0.06, t0 + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.09);
        osc.connect(g);
        g.connect(this.masterGain!);
        osc.start(t0);
        osc.stop(t0 + 0.1);
      });
    } else if (kind === 'wind') {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(260, now);
      osc.frequency.exponentialRampToValueAtTime(420, now + 0.18);
      osc.frequency.exponentialRampToValueAtTime(210, now + 0.42);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.06, now + 0.12);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.44);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.46);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(m: boolean): void {
    this.muted = m;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(m ? 0 : 1, this.ctx.currentTime, 0.05);
    }
  }

  public getAmbientVolume(): number {
    return this.ambientVol;
  }

  public setAmbientVolume(v: number): void {
    this.ambientVol = Math.max(0, Math.min(1, v));
    if (this.ambientGain && this.ctx) {
      this.ambientGain.gain.setTargetAtTime(this.ambientVol, this.ctx.currentTime, 0.06);
    }
  }

  public getMusicVolume(): number {
    return this.musicVol;
  }

  public setMusicVolume(v: number): void {
    this.musicVol = Math.max(0, Math.min(1, v));
    if (this.musicGain && this.ctx) {
      this.musicGain.gain.setTargetAtTime(this.musicVol, this.ctx.currentTime, 0.06);
    }
  }
}
