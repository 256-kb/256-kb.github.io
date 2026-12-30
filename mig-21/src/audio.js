/**
 * Procedural Web Audio Jet Engine Synthesizer for the MiG-21bis (Tumansky R-25-300)
 * Generates turbine whine, jet exhaust roar, afterburner crackle, wind rush,
 * Mach 1.0 sonic boom, and stall warning tone with zero external audio files.
 */
export class JetAudio {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.initialized = false;
    this.masterGain = null;
    this.turbineOsc = null;
    this.turbineGain = null;
    this.roarGain = null;
    this.roarFilter = null;
    this.abGain = null;
    this.abFilter = null;
    this.windGain = null;
    this.stallOsc = null;
    this.stallGain = null;
  }

  init() {
    if (this.initialized) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.enabled ? 0.42 : 0.0;
    this.masterGain.connect(this.ctx.destination);

    // Reusable 2-second filtered noise buffer
    const bufLen = this.ctx.sampleRate * 2;
    const noiseBuf = this.ctx.createBuffer(1, bufLen, this.ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < bufLen; i++) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.04 * white) / 1.04;
      data[i] = lastOut * 3.2;
    }

    // 1. Jet Exhaust Roar
    const roarSrc = this.ctx.createBufferSource();
    roarSrc.buffer = noiseBuf;
    roarSrc.loop = true;
    this.roarFilter = this.ctx.createBiquadFilter();
    this.roarFilter.type = 'bandpass';
    this.roarFilter.frequency.value = 260;
    this.roarFilter.Q.value = 0.7;
    this.roarGain = this.ctx.createGain();
    this.roarGain.gain.value = 0.1;
    roarSrc.connect(this.roarFilter).connect(this.roarGain).connect(this.masterGain);
    roarSrc.start();

    // 2. Afterburner Thunder / Crackle
    const abSrc = this.ctx.createBufferSource();
    abSrc.buffer = noiseBuf;
    abSrc.loop = true;
    this.abFilter = this.ctx.createBiquadFilter();
    this.abFilter.type = 'lowpass';
    this.abFilter.frequency.value = 180;
    this.abGain = this.ctx.createGain();
    this.abGain.gain.value = 0.0;
    abSrc.connect(this.abFilter).connect(this.abGain).connect(this.masterGain);
    abSrc.start();

    // 3. Compressor Turbine Whine
    this.turbineOsc = this.ctx.createOscillator();
    this.turbineOsc.type = 'sawtooth';
    this.turbineOsc.frequency.value = 420;
    const turbFilter = this.ctx.createBiquadFilter();
    turbFilter.type = 'bandpass';
    turbFilter.frequency.value = 1100;
    turbFilter.Q.value = 3.0;
    this.turbineGain = this.ctx.createGain();
    this.turbineGain.gain.value = 0.02;
    this.turbineOsc.connect(turbFilter).connect(this.turbineGain).connect(this.masterGain);
    this.turbineOsc.start();

    // 4. High-speed Airflow / Wind Rush
    const windSrc = this.ctx.createBufferSource();
    windSrc.buffer = noiseBuf;
    windSrc.loop = true;
    const windFilter = this.ctx.createBiquadFilter();
    windFilter.type = 'highpass';
    windFilter.frequency.value = 900;
    this.windGain = this.ctx.createGain();
    this.windGain.gain.value = 0.0;
    windSrc.connect(windFilter).connect(this.windGain).connect(this.masterGain);
    windSrc.start();

    // 5. Soviet Stall Warning Tone
    this.stallOsc = this.ctx.createOscillator();
    this.stallOsc.type = 'square';
    this.stallOsc.frequency.value = 680;
    this.stallGain = this.ctx.createGain();
    this.stallGain.gain.value = 0.0;
    this.stallOsc.connect(this.stallGain).connect(this.masterGain);
    this.stallOsc.start();

    this.initialized = true;
  }

  toggleMute() {
    this.enabled = !this.enabled;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.enabled ? 0.42 : 0.0, this.ctx.currentTime, 0.05);
    }
    return this.enabled;
  }

  triggerSwitchClick() {
    if (!this.initialized || !this.enabled) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1450, now);
    osc.frequency.exponentialRampToValueAtTime(220, now + 0.035);
    g.gain.setValueAtTime(0.45, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    osc.connect(g).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.05);
  }

  triggerSonicBoom() {
    if (!this.initialized || !this.enabled) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(115, now);
    osc.frequency.exponentialRampToValueAtTime(24, now + 0.45);
    g.gain.setValueAtTime(0.95, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
    osc.connect(g).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.58);
  }

  update(flight, isCockpitView, elapsed) {
    if (!this.initialized || !this.ctx) return;
    if (this.ctx.state === 'suspended') this.ctx.resume();

    const now = this.ctx.currentTime;
    const muffle = isCockpitView ? 0.55 : 1.0;

    // Turbine whine tracks RPM
    this.turbineOsc.frequency.setTargetAtTime(280 + flight.rpm * 780, now, 0.08);
    this.turbineGain.gain.setTargetAtTime((0.015 + flight.rpm * 0.035) * muffle, now, 0.08);

    // Exhaust roar
    this.roarFilter.frequency.setTargetAtTime(180 + flight.rpm * 480, now, 0.08);
    this.roarGain.gain.setTargetAtTime((0.12 + flight.rpm * 0.45) * muffle, now, 0.08);

    // Afterburner deep rumble
    this.abFilter.frequency.setTargetAtTime(140 + flight.afterburner * 320, now, 0.06);
    this.abGain.gain.setTargetAtTime(flight.afterburner * 0.72 * muffle, now, 0.06);

    // Airflow wind rush
    const windAmt = Math.min(0.28, (flight.speed / 450) * 0.25);
    this.windGain.gain.setTargetAtTime(windAmt, now, 0.1);

    // Pulsing stall warning beep
    const stallBeep = flight.isStalling && ((elapsed * 6) % 1 < 0.5) ? 0.08 : 0.0;
    this.stallGain.gain.setTargetAtTime(stallBeep, now, 0.02);

    if (flight.justCrossedMach1) {
      this.triggerSonicBoom();
    }
  }
}
