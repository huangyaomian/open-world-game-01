// audio.js — every sound in the vale is synthesised here with WebAudio:
// footsteps, the runabout's putter, shard chimes, quest bells, rain hush.
// No audio files, no network. N mutes; the browser only lets us start
// after the player's first click or key, which the start screen provides.

export class ValeAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineNodes = null;
    this.rainNodes = null;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === "suspended") this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.55;
    this.master.connect(this.ctx.destination);
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.55;
    return this.muted;
  }

  // One soft oscillator note with a gentle envelope.
  tone(freq, { type = "sine", dur = 0.25, vol = 0.2, slideTo = null, delay = 0 } = {}) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  // Filtered noise burst: footsteps, thorns, splashes, UI clicks.
  noise({ dur = 0.12, vol = 0.12, freq = 900, q = 0.8, delay = 0 } = {}) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + delay;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = freq;
    filter.Q.value = q;
    const gain = this.ctx.createGain();
    gain.gain.value = vol;
    src.connect(filter).connect(gain).connect(this.master);
    src.start(t0);
  }

  footstep(surface) {
    const freq = surface === "snow" ? 500 : surface === "desert" ? 650 :
      surface === "lake" ? 1400 : 850;
    this.noise({ dur: 0.07, vol: 0.05, freq, q: 0.6 });
  }

  shard() {
    this.tone(1180, { dur: 0.32, vol: 0.16 });
    this.tone(1760, { dur: 0.4, vol: 0.12, delay: 0.06 });
  }

  coin() {
    this.tone(1320, { type: "triangle", dur: 0.14, vol: 0.14 });
    this.tone(1980, { type: "triangle", dur: 0.22, vol: 0.12, delay: 0.07 });
  }

  talk() {
    this.tone(520, { type: "triangle", dur: 0.1, vol: 0.1, slideTo: 660 });
  }

  thorn() {
    this.noise({ dur: 0.16, vol: 0.14, freq: 2400, q: 2 });
    this.tone(220, { type: "sawtooth", dur: 0.14, vol: 0.05, slideTo: 140 });
  }

  questDone() {
    // A little hand-bell figure: the vale answering back.
    [784, 988, 1175, 1568].forEach((f, i) =>
      this.tone(f, { dur: 0.55, vol: 0.16, delay: i * 0.13 }));
  }

  greatBell() {
    [392, 587, 784].forEach((f, i) =>
      this.tone(f, { dur: 2.4, vol: 0.22 - i * 0.05, delay: i * 0.02 }));
    this.tone(196, { dur: 3.0, vol: 0.2 });
  }

  door() {
    this.noise({ dur: 0.1, vol: 0.16, freq: 320, q: 1.4 });
    this.tone(180, { type: "triangle", dur: 0.16, vol: 0.12, slideTo: 120, delay: 0.03 });
  }

  // The runabout engine: a puttering low oscillator whose pitch follows speed.
  setEngine(on, speedRatio) {
    if (!this.ctx) return;
    if (on && !this.engineNodes) {
      const osc = this.ctx.createOscillator();
      osc.type = "sawtooth";
      const filter = this.ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 420;
      const gain = this.ctx.createGain();
      gain.gain.value = 0.045;
      const lfo = this.ctx.createOscillator();
      lfo.frequency.value = 11;
      const lfoGain = this.ctx.createGain();
      lfoGain.gain.value = 14;
      lfo.connect(lfoGain).connect(osc.frequency);
      osc.connect(filter).connect(gain).connect(this.master);
      osc.start(); lfo.start();
      this.engineNodes = { osc, gain, lfo };
    } else if (!on && this.engineNodes) {
      const { osc, gain, lfo } = this.engineNodes;
      gain.gain.linearRampToValueAtTime(0, this.ctx.currentTime + 0.18);
      osc.stop(this.ctx.currentTime + 0.25);
      lfo.stop(this.ctx.currentTime + 0.25);
      this.engineNodes = null;
    }
    if (this.engineNodes) {
      this.engineNodes.osc.frequency.value = 62 + speedRatio * 96;
    }
  }

  // Rain hush: looping filtered noise, faded in and out with the weather.
  setRain(on) {
    if (!this.ctx) return;
    if (on && !this.rainNodes) {
      const len = this.ctx.sampleRate * 2;
      const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      const src = this.ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      const filter = this.ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 1400;
      const gain = this.ctx.createGain();
      gain.gain.value = 0;
      gain.gain.linearRampToValueAtTime(0.035, this.ctx.currentTime + 1.2);
      src.connect(filter).connect(gain).connect(this.master);
      src.start();
      this.rainNodes = { src, gain };
    } else if (!on && this.rainNodes) {
      const { src, gain } = this.rainNodes;
      gain.gain.linearRampToValueAtTime(0, this.ctx.currentTime + 1.0);
      src.stop(this.ctx.currentTime + 1.1);
      this.rainNodes = null;
    }
  }
}
