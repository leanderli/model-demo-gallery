import { rand, clamp } from './util.js';

/** 全程序化合成音效（无外部音频资源） */
export class SFX {
  constructor() { this.ctx = null; this.volume = 0.7; }

  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.volume;
    this.master.connect(this.ctx.destination);
    this.comp = this.ctx.createDynamicsCompressor();
    this.comp.threshold.value = -12;
    this.comp.ratio.value = 6;
    this.comp.connect(this.master);
    // 白噪声缓冲
    const len = this.ctx.sampleRate * 2;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noiseBuf = buf;
    this.startAmbient();
  }

  setVolume(v) { this.volume = v; if (this.master) this.master.gain.value = v; }

  _noise({ dur = 0.3, vol = 0.5, type = 'bandpass', freq = 1000, freqEnd = null, Q = 0.8, pan = 0, attack = 0.002, delay = 0 }) {
    if (!this.ctx) return;
    const ctx = this.ctx, t0 = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf; src.loop = true; src.playbackRate.value = rand(0.9, 1.1);
    const f = ctx.createBiquadFilter();
    f.type = type; f.Q.value = Q;
    f.frequency.setValueAtTime(freq, t0);
    if (freqEnd) f.frequency.exponentialRampToValueAtTime(freqEnd, t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    const p = ctx.createStereoPanner(); p.pan.value = pan;
    src.connect(f).connect(g).connect(p).connect(this.comp);
    src.start(t0, rand(0, 1.5));
    src.stop(t0 + dur + 0.05);
  }

  _tone({ freq = 440, freqEnd = null, dur = 0.2, vol = 0.3, type = 'sine', pan = 0, delay = 0, attack = 0.003 }) {
    if (!this.ctx) return;
    const ctx = this.ctx, t0 = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    if (freqEnd) o.frequency.exponentialRampToValueAtTime(freqEnd, t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    const p = ctx.createStereoPanner(); p.pan.value = pan;
    o.connect(g).connect(p).connect(this.comp);
    o.start(t0); o.stop(t0 + dur + 0.05);
  }

  /* ---------- 武器 ---------- */
  playerShot() {
    this._noise({ dur: 0.26, vol: 0.8, freq: 1900, freqEnd: 260, Q: 0.6 });
    this._noise({ dur: 0.05, vol: 0.55, type: 'highpass', freq: 3200 });
    this._tone({ freq: 165, freqEnd: 45, dur: 0.13, vol: 0.6 });
    this._noise({ dur: 0.5, vol: 0.12, type: 'lowpass', freq: 500, freqEnd: 120, delay: 0.03 });
  }
  enemyShot(dist, pan) {
    const v = clamp(1.3 / (1 + dist * 0.055), 0.07, 0.75);
    this._noise({ dur: 0.34, vol: v, freq: 1000, freqEnd: 160, Q: 0.7, pan });
    this._noise({ dur: 0.06, vol: v * 0.7, type: 'highpass', freq: 2400, pan });
    this._tone({ freq: 125, freqEnd: 38, dur: 0.2, vol: v * 0.9, pan });
  }
  dryFire() { this._noise({ dur: 0.03, vol: 0.25, freq: 3000, Q: 4 }); }
  reload() {
    const clicks = [[0.08, 2400, 0.3], [0.4, 1800, 0.35], [1.25, 1500, 0.4], [2.5, 2600, 0.4], [2.75, 3200, 0.3]];
    for (const [d, f, v] of clicks) this._noise({ dur: 0.05, vol: v, freq: f, Q: 3, delay: d });
  }
  hit() { this._tone({ freq: 1500, dur: 0.05, vol: 0.22, type: 'square' }); this._noise({ dur: 0.03, vol: 0.12, type: 'highpass', freq: 4000 }); }
  headshot() {
    this._tone({ freq: 1175, dur: 0.28, vol: 0.3 });
    this._tone({ freq: 1760, dur: 0.2, vol: 0.15 });
    this._noise({ dur: 0.04, vol: 0.2, type: 'highpass', freq: 5000 });
  }
  kill() { this._tone({ freq: 392, dur: 0.12, vol: 0.18, type: 'triangle' }); this._tone({ freq: 523, dur: 0.18, vol: 0.18, type: 'triangle', delay: 0.09 }); }
  whiz(pan) { this._noise({ dur: 0.14, vol: 0.32, freq: 5200, freqEnd: 700, Q: 2.5, pan }); }
  footstep(walk) { this._noise({ dur: 0.09, vol: walk ? 0.05 : 0.13, type: 'lowpass', freq: walk ? 260 : 520 }); }
  land() { this._noise({ dur: 0.12, vol: 0.2, type: 'lowpass', freq: 350 }); }

  /* ---------- 受伤 / 回合 ---------- */
  damage() { this._tone({ freq: 210, freqEnd: 65, dur: 0.25, vol: 0.45 }); this._noise({ dur: 0.12, vol: 0.3, type: 'lowpass', freq: 800 }); }
  death() { this._tone({ freq: 110, freqEnd: 28, dur: 1.4, vol: 0.55 }); this._noise({ dur: 0.9, vol: 0.25, type: 'lowpass', freq: 420, freqEnd: 90 }); }
  roundStart() { this._tone({ freq: 660, dur: 0.12, vol: 0.22 }); this._tone({ freq: 880, dur: 0.22, vol: 0.22, delay: 0.15 }); }
  roundWin() { [523, 659, 784].forEach((f, i) => this._tone({ freq: f, dur: 0.38, vol: 0.22, delay: i * 0.13 })); }
  victory() { [523, 659, 784, 1046].forEach((f, i) => this._tone({ freq: f, dur: 0.6, vol: 0.22, delay: i * 0.18 })); }
  click() { this._noise({ dur: 0.03, vol: 0.2, freq: 2200, Q: 2 }); }

  /* ---------- 环境 ---------- */
  startAmbient() {
    const ctx = this.ctx;
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 220; f.Q.value = 0.4;
    const g = ctx.createGain(); g.gain.value = 0.045;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.11;
    const lg = ctx.createGain(); lg.gain.value = 0.02;
    lfo.connect(lg).connect(g.gain);
    src.connect(f).connect(g).connect(this.master);
    src.start(); lfo.start();
  }
}
