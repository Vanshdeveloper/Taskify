import type { FocusSoundscapeMode } from '../types';

export const FOCUS_SOUNDSCAPE_OPTIONS: ReadonlyArray<{
  id: FocusSoundscapeMode;
  label: string;
}> = [
  { id: 'off', label: 'Off' },
  { id: 'brown', label: 'Brown' },
  { id: 'rain', label: 'Rain' },
  { id: 'air', label: 'Air' },
];

export const FOCUS_SESSION_TAGS: readonly string[] = [
  'Deep Work',
  'Study',
  'Admin',
  'Creative',
];

/**
 * Zero-dependency procedural Web Audio soundscape generator for Focus sessions.
 * Synthesizes smooth brown noise, gentle rain, and warm room air with zero bundled audio files.
 */
class FocusSoundscapeEngine {
  private ctx: AudioContext | null = null;
  private sourceNode: AudioBufferSourceNode | null = null;
  private filterNode: BiquadFilterNode | null = null;
  private gainNode: GainNode | null = null;
  private lfoOsc: OscillatorNode | null = null;
  private lfoGain: GainNode | null = null;
  private activeMode: FocusSoundscapeMode = 'off';
  private activeVolume = 40;
  private isPlaying = false;
  private stopToken = 0;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    return this.ctx;
  }

  private createNoiseBuffer(ctx: AudioContext, mode: Exclude<FocusSoundscapeMode, 'off'>): AudioBuffer {
    const sampleRate = ctx.sampleRate || 44100;
    const durationSec = 4;
    const length = sampleRate * durationSec;
    const buffer = ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);

    if (mode === 'brown') {
      let lastOut = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        lastOut = (lastOut + 0.02 * white) / 1.02;
        data[i] = Math.max(-1, Math.min(1, lastOut * 3.2));
      }
    } else if (mode === 'rain') {
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + white * 0.029;
        b1 = 0.985 * b1 + white * 0.032;
        b2 = 0.950 * b2 + white * 0.048;
        data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.09) * 0.7));
      }
    } else {
      // Soft filtered room air
      let last = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        last = 0.94 * last + 0.06 * white;
        data[i] = Math.max(-1, Math.min(1, last * 1.8));
      }
    }

    return buffer;
  }

  private teardownNodes() {
    try {
      this.sourceNode?.stop();
    } catch {}
    try {
      this.lfoOsc?.stop();
    } catch {}
    try {
      this.sourceNode?.disconnect();
      this.filterNode?.disconnect();
      this.gainNode?.disconnect();
      this.lfoOsc?.disconnect();
      this.lfoGain?.disconnect();
    } catch {}
    this.sourceNode = null;
    this.filterNode = null;
    this.gainNode = null;
    this.lfoOsc = null;
    this.lfoGain = null;
    this.isPlaying = false;
  }

  public sync(shouldPlay: boolean, mode: FocusSoundscapeMode, volumePct: number) {
    const safeVol = Math.max(0, Math.min(100, Number.isFinite(volumePct) ? volumePct : 40));
    this.activeVolume = safeVol;

    if (!shouldPlay || mode === 'off' || safeVol <= 0) {
      this.stop();
      this.activeMode = mode;
      return;
    }

    if (this.isPlaying && this.activeMode === mode && this.gainNode && this.ctx) {
      const target = (safeVol / 100) * 0.24;
      this.gainNode.gain.setTargetAtTime(target, this.ctx.currentTime, 0.12);
      return;
    }

    this.start(mode, safeVol);
  }

  public start(mode: Exclude<FocusSoundscapeMode, 'off'>, volumePct = this.activeVolume) {
    if (typeof window === 'undefined') return;
    this.stopToken += 1;
    try {
      const ctx = this.ensureContext();
      if (!ctx) return;
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }

      this.teardownNodes();

      const source = ctx.createBufferSource();
      source.buffer = this.createNoiseBuffer(ctx, mode);
      source.loop = true;

      const filter = ctx.createBiquadFilter();
      if (mode === 'brown') {
        filter.type = 'lowpass';
        filter.frequency.value = 380;
        filter.Q.value = 0.6;
      } else if (mode === 'rain') {
        filter.type = 'bandpass';
        filter.frequency.value = 980;
        filter.Q.value = 0.5;
      } else {
        filter.type = 'lowpass';
        filter.frequency.value = 640;
        filter.Q.value = 0.8;
      }

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, ctx.currentTime);
      const targetGain = Math.max(0.001, (Math.max(0, Math.min(100, volumePct)) / 100) * 0.24);
      gain.gain.setTargetAtTime(targetGain, ctx.currentTime, 0.22);

      if (mode === 'rain') {
        const lfo = ctx.createOscillator();
        const lfoGain = ctx.createGain();
        lfo.type = 'sine';
        lfo.frequency.value = 0.11;
        lfoGain.gain.value = 180;
        lfo.connect(lfoGain);
        lfoGain.connect(filter.frequency);
        lfo.start();
        this.lfoOsc = lfo;
        this.lfoGain = lfoGain;
      }

      source.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      source.start();

      this.sourceNode = source;
      this.filterNode = filter;
      this.gainNode = gain;
      this.activeMode = mode;
      this.isPlaying = true;
    } catch {
      this.teardownNodes();
    }
  }

  public stop() {
    if (!this.isPlaying || !this.ctx || !this.gainNode) {
      this.teardownNodes();
      return;
    }
    const token = ++this.stopToken;
    this.isPlaying = false;
    try {
      const now = this.ctx.currentTime;
      this.gainNode.gain.cancelScheduledValues(now);
      this.gainNode.gain.setTargetAtTime(0.0001, now, 0.08);
      setTimeout(() => {
        if (token === this.stopToken && !this.isPlaying) {
          this.teardownNodes();
        }
      }, 220);
    } catch {
      this.teardownNodes();
    }
  }
}

export const focusSoundscapeEngine = new FocusSoundscapeEngine();
