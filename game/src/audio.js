// Tumbleworks — audio.js
// All sound is synthesized live with WebAudio: no audio files, no network.
// Thuds, snaps, clicks, a win chime, and a quiet pentatonic music bed.

import { AUDIO } from './config.js';

export class SoundBank {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.musicOn = false;
    this.musicTimer = null;
    this.noteIndex = 0;
  }

  ensure() {
    if (!this.ctx) {
      try {
        this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      } catch {
        this.ctx = null;
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
    return this.ctx;
  }

  tone(freq, dur, type = 'sine', gain = 0.12, when = 0) {
    const ctx = this.ensure();
    if (!ctx || this.muted) return;
    const t = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  noise(dur, gain = 0.15, lowpass = 1200, when = 0) {
    const ctx = this.ensure();
    if (!ctx || this.muted) return;
    const t = ctx.currentTime + when;
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass'; filter.frequency.value = lowpass;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filter).connect(g).connect(ctx.destination);
    src.start(t);
  }

  thud(strength) {
    this.tone(90 - strength * 30, 0.12, 'sine', 0.1 + strength * 0.2);
    this.noise(0.08, 0.05 + strength * 0.12, 500);
  }

  snap() {
    this.noise(0.09, 0.22, 3200);
    this.tone(220, 0.06, 'square', 0.06);
  }

  click() { this.tone(660, 0.05, 'triangle', 0.08); }

  place() {
    this.tone(330, 0.06, 'triangle', 0.1);
    this.tone(495, 0.07, 'triangle', 0.07, 0.04);
  }

  erase() { this.noise(0.12, 0.12, 900); }

  win() {
    [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.35, 'triangle', 0.12, i * 0.11));
  }

  lose() {
    [392, 330, 262].forEach((f, i) => this.tone(f, 0.3, 'sine', 0.1, i * 0.13));
  }

  startMusic() {
    if (this.musicOn || !this.ensure()) return;
    this.musicOn = true;
    const stepMs = 60000 / AUDIO.musicBpm / 2;
    const base = 220; // A3
    const tick = () => {
      if (!this.musicOn) return;
      if (!this.muted) {
        const step = AUDIO.musicNotes[this.noteIndex % AUDIO.musicNotes.length];
        const freq = base * Math.pow(2, step / 12);
        this.tone(freq, 0.5, 'sine', 0.035);
        if (this.noteIndex % 4 === 0) this.tone(base / 2, 0.9, 'sine', 0.03);
      }
      this.noteIndex++;
      this.musicTimer = setTimeout(tick, stepMs);
    };
    tick();
  }

  stopMusic() {
    this.musicOn = false;
    if (this.musicTimer) clearTimeout(this.musicTimer);
    this.musicTimer = null;
  }

  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }
}
