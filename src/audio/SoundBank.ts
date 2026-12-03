export type SoundId =
  | 'hit'
  | 'explosion'
  | 'lightning'
  | 'gem'
  | 'levelUp'
  | 'playerHit'
  | 'bossSlam';

const MIN_INTERVAL: Record<SoundId, number> = {
  hit: 0.045,
  explosion: 0.09,
  lightning: 0.08,
  gem: 0.035,
  levelUp: 0.25,
  playerHit: 0.25,
  bossSlam: 0.3,
};

/**
 * Throttled Web Audio API procedural synthesizer.
 * Prevents audio clipping and CPU spikes during 2,000+ entity combat.
 */
export class SoundBank {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private gemPitchStep = 0;
  private readonly lastPlayed: Record<SoundId, number> = {
    hit: -1,
    explosion: -1,
    lightning: -1,
    gem: -1,
    levelUp: -1,
    playerHit: -1,
    bossSlam: -1,
  };

  unlock(): void {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.28;
      this.masterGain.connect(this.ctx.destination);
      this.noiseBuffer = this.createNoiseBuffer(this.ctx);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setValueAtTime(this.muted ? 0 : 0.28, this.ctx.currentTime);
    }
    return this.muted;
  }

  isMuted(): boolean {
    return this.muted;
  }

  play(id: SoundId): void {
    if (this.muted || !this.ctx || !this.masterGain || this.ctx.state !== 'running') {
      return;
    }

    const now = this.ctx.currentTime;
    if (now - this.lastPlayed[id] < MIN_INTERVAL[id]) return;
    this.lastPlayed[id] = now;

    switch (id) {
      case 'hit':
        this.playTone(now, 210, 90, 0.055, 'triangle', 0.25);
        break;
      case 'explosion':
        this.playNoise(now, 0.22, 420, 0.55);
        this.playTone(now, 130, 38, 0.22, 'sawtooth', 0.4);
        break;
      case 'lightning':
        this.playNoise(now, 0.14, 1800, 0.35);
        this.playTone(now, 880, 220, 0.12, 'square', 0.2);
        break;
      case 'gem': {
        if (now - this.lastPlayed.gem > 0.25) this.gemPitchStep = 0;
        const freq = 660 + Math.min(10, this.gemPitchStep++) * 45;
        this.playTone(now, freq, freq * 1.18, 0.06, 'sine', 0.22);
        break;
      }
      case 'levelUp':
        this.playTone(now, 523.25, 523.25, 0.12, 'triangle', 0.35);
        this.playTone(now + 0.08, 659.25, 659.25, 0.12, 'triangle', 0.35);
        this.playTone(now + 0.16, 783.99, 1046.5, 0.26, 'triangle', 0.4);
        break;
      case 'playerHit':
        this.playTone(now, 160, 55, 0.18, 'sawtooth', 0.5);
        break;
      case 'bossSlam':
        this.playNoise(now, 0.32, 260, 0.7);
        this.playTone(now, 95, 28, 0.35, 'sine', 0.65);
        break;
    }
  }

  private playTone(
    start: number,
    f0: number,
    f1: number,
    dur: number,
    type: OscillatorType,
    vol: number,
  ): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, start);
    if (f1 !== f0) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), start + dur);
    }
    gain.gain.setValueAtTime(vol, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + dur);

    osc.connect(gain);
    gain.connect(this.masterGain!);
    osc.start(start);
    osc.stop(start + dur + 0.01);
  }

  private playNoise(start: number, dur: number, cutoffHz: number, vol: number): void {
    if (!this.noiseBuffer) return;
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoffHz, start);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain!);
    src.start(start);
    src.stop(start + dur + 0.01);
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const len = Math.floor(ctx.sampleRate * 0.4);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buf;
  }
}
