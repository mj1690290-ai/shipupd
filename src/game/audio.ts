export class MaritimeAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;

  // Diesel engine synthesis nodes
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;
  private subOsc: OscillatorNode | null = null;
  private firingOsc: OscillatorNode | null = null;
  private exhaustOsc: OscillatorNode | null = null;
  private turboOsc: OscillatorNode | null = null;
  private turboGain: GainNode | null = null;
  private chugLfo: OscillatorNode | null = null;
  private chugDepth: GainNode | null = null;
  private exhaustNoiseGain: GainNode | null = null;

  // Ambient river water & propeller wash nodes
  private waterGain: GainNode | null = null;
  private waterFilter: BiquadFilterNode | null = null;

  // Dual-tone brass ship air horn nodes
  private hornGain: GainNode | null = null;

  private wasEngineOn = false;
  private lastUnlockTryMs = 0;

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const len = Math.floor(ctx.sampleRate * 2.5);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      // Smooth brown-pink noise for natural water & diesel exhaust rumble
      lastOut = (lastOut + 0.045 * white) / 1.045;
      data[i] = Math.max(-1, Math.min(1, lastOut * 3.1 + white * 0.14));
    }
    return buf;
  }

  init(): void {
    if (this.ctx) {
      this.unlock();
      return;
    }
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      this.ctx = ctx;
      this.noiseBuf = this.createNoiseBuffer(ctx);

      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -16;
      comp.knee.value = 12;
      comp.ratio.value = 3.5;
      comp.attack.value = 0.008;
      comp.release.value = 0.18;

      this.masterGain = ctx.createGain();
      this.masterGain.gain.value = 0.92;
      this.masterGain.connect(comp);
      comp.connect(ctx.destination);

      // 1. Heavy Marine Diesel Engine Chain
      this.engineFilter = ctx.createBiquadFilter();
      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.value = 260;
      this.engineFilter.Q.value = 1.65;

      this.engineGain = ctx.createGain();
      this.engineGain.gain.value = 0;
      this.engineFilter.connect(this.engineGain);
      this.engineGain.connect(this.masterGain);

      // Sub-bass cylinder thump + fundamental diesel firing wave + mid harmonic growl
      this.subOsc = ctx.createOscillator();
      this.subOsc.type = 'sine';
      this.subOsc.frequency.value = 34;

      const subG = ctx.createGain();
      subG.gain.value = 0.65;
      this.subOsc.connect(subG);
      subG.connect(this.engineFilter);
      this.subOsc.start();

      this.firingOsc = ctx.createOscillator();
      this.firingOsc.type = 'sawtooth';
      this.firingOsc.frequency.value = 46;

      const firingG = ctx.createGain();
      firingG.gain.value = 0.48;
      this.firingOsc.connect(firingG);
      firingG.connect(this.engineFilter);
      this.firingOsc.start();

      this.exhaustOsc = ctx.createOscillator();
      this.exhaustOsc.type = 'triangle';
      this.exhaustOsc.frequency.value = 92;

      const exhaustG = ctx.createGain();
      exhaustG.gain.value = 0.34;
      this.exhaustOsc.connect(exhaustG);
      exhaustG.connect(this.engineFilter);
      this.exhaustOsc.start();

      // Rhythmic cylinder firing LFO ("chug-chug-chug" modulation on engine filter & gain)
      this.chugLfo = ctx.createOscillator();
      this.chugLfo.type = 'sine';
      this.chugLfo.frequency.value = 5.4;

      this.chugDepth = ctx.createGain();
      this.chugDepth.gain.value = 65;
      this.chugLfo.connect(this.chugDepth);
      this.chugDepth.connect(this.engineFilter.frequency);
      this.chugLfo.start();

      // Diesel exhaust mechanical rumble noise layer
      const exSrc = ctx.createBufferSource();
      exSrc.buffer = this.noiseBuf;
      exSrc.loop = true;
      const exBp = ctx.createBiquadFilter();
      exBp.type = 'bandpass';
      exBp.frequency.value = 145;
      exBp.Q.value = 1.1;
      this.exhaustNoiseGain = ctx.createGain();
      this.exhaustNoiseGain.gain.value = 0.28;
      exSrc.connect(exBp);
      exBp.connect(this.exhaustNoiseGain);
      this.exhaustNoiseGain.connect(this.engineGain);
      exSrc.start();

      // Subtle turbocharger spool whine at higher gears & throttle
      this.turboOsc = ctx.createOscillator();
      this.turboOsc.type = 'sine';
      this.turboOsc.frequency.value = 340;
      const turboBp = ctx.createBiquadFilter();
      turboBp.type = 'bandpass';
      turboBp.frequency.value = 520;
      turboBp.Q.value = 2.0;
      this.turboGain = ctx.createGain();
      this.turboGain.gain.value = 0;
      this.turboOsc.connect(turboBp);
      turboBp.connect(this.turboGain);
      this.turboGain.connect(this.masterGain);
      this.turboOsc.start();

      // 2. Ambient River Water Lap & Propeller Wash Chain
      const waterSrc = ctx.createBufferSource();
      waterSrc.buffer = this.noiseBuf;
      waterSrc.loop = true;
      this.waterFilter = ctx.createBiquadFilter();
      this.waterFilter.type = 'lowpass';
      this.waterFilter.frequency.value = 340;
      this.waterFilter.Q.value = 0.55;
      this.waterGain = ctx.createGain();
      this.waterGain.gain.value = 0;
      waterSrc.connect(this.waterFilter);
      this.waterFilter.connect(this.waterGain);
      this.waterGain.connect(this.masterGain);
      waterSrc.start();

      // 3. Deep Dual-Tone Maritime Ship Air Horn
      const hornFilter = ctx.createBiquadFilter();
      hornFilter.type = 'lowpass';
      hornFilter.frequency.value = 580;
      hornFilter.Q.value = 1.2;
      this.hornGain = ctx.createGain();
      this.hornGain.gain.value = 0;
      hornFilter.connect(this.hornGain);
      this.hornGain.connect(this.masterGain);

      [
        [92, 'sawtooth', 0.52],
        [116, 'sawtooth', 0.45],
        [184, 'triangle', 0.25],
      ].forEach(([freq, type, lvl]) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = type as OscillatorType;
        osc.frequency.value = freq as number;
        g.gain.value = lvl as number;
        osc.connect(g);
        g.connect(hornFilter);
        osc.start();
      });

      this.unlock();
    } catch {
      // Ignore if AudioContext is unavailable
    }
  }

  unlock(): void {
    if (!this.ctx || this.ctx.state !== 'suspended') return;
    const now = performance.now();
    if (now - this.lastUnlockTryMs < 400) return;
    this.lastUnlockTryMs = now;
    this.ctx.resume().catch(() => {});
  }

  playEngineToggle(muted: boolean, starting: boolean): void {
    if (muted || !this.ctx || !this.masterGain) return;
    this.unlock();
    try {
      const now = this.ctx.currentTime;
      if (starting) {
        // Starter motor crank pulses + deep diesel ignition roar
        for (let i = 0; i < 3; i++) {
          const st = now + i * 0.11;
          const crank = this.ctx.createOscillator();
          const cg = this.ctx.createGain();
          crank.type = 'sawtooth';
          crank.frequency.setValueAtTime(52 + i * 4, st);
          crank.frequency.exponentialRampToValueAtTime(78 + i * 6, st + 0.08);
          cg.gain.setValueAtTime(0.08, st);
          cg.gain.exponentialRampToValueAtTime(0.002, st + 0.095);
          crank.connect(cg);
          cg.connect(this.masterGain);
          crank.start(st);
          crank.stop(st + 0.1);
        }

        // Ignition combustion boom settling to idle
        const boom = this.ctx.createOscillator();
        const lp = this.ctx.createBiquadFilter();
        const bg = this.ctx.createGain();
        boom.type = 'sawtooth';
        boom.frequency.setValueAtTime(92, now + 0.28);
        boom.frequency.exponentialRampToValueAtTime(44, now + 0.85);
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(480, now + 0.28);
        lp.frequency.exponentialRampToValueAtTime(190, now + 0.88);
        bg.gain.setValueAtTime(0.001, now + 0.26);
        bg.gain.linearRampToValueAtTime(0.24, now + 0.34);
        bg.gain.exponentialRampToValueAtTime(0.002, now + 0.92);
        boom.connect(lp);
        lp.connect(bg);
        bg.connect(this.masterGain);
        boom.start(now + 0.26);
        boom.stop(now + 0.94);

        if (this.noiseBuf) {
          const puff = this.ctx.createBufferSource();
          puff.buffer = this.noiseBuf;
          const bp = this.ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.setValueAtTime(280, now + 0.28);
          const pg = this.ctx.createGain();
          pg.gain.setValueAtTime(0.18, now + 0.28);
          pg.gain.exponentialRampToValueAtTime(0.002, now + 0.75);
          puff.connect(bp);
          bp.connect(pg);
          pg.connect(this.masterGain);
          puff.start(now + 0.28);
          puff.stop(now + 0.78);
        }
      } else {
        // Diesel shutdown spin-down + pneumatic air-brake hiss
        const down = this.ctx.createOscillator();
        const dg = this.ctx.createGain();
        down.type = 'triangle';
        down.frequency.setValueAtTime(64, now);
        down.frequency.exponentialRampToValueAtTime(20, now + 0.62);
        dg.gain.setValueAtTime(0.14, now);
        dg.gain.exponentialRampToValueAtTime(0.001, now + 0.65);
        down.connect(dg);
        dg.connect(this.masterGain);
        down.start(now);
        down.stop(now + 0.66);

        if (this.noiseBuf) {
          const hiss = this.ctx.createBufferSource();
          hiss.buffer = this.noiseBuf;
          const hp = this.ctx.createBiquadFilter();
          hp.type = 'highpass';
          hp.frequency.value = 1100;
          const hg = this.ctx.createGain();
          hg.gain.setValueAtTime(0.075, now);
          hg.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
          hiss.connect(hp);
          hp.connect(hg);
          hg.connect(this.masterGain);
          hiss.start(now);
          hiss.stop(now + 0.38);
        }
      }
    } catch {
      // Ignore audio errors
    }
  }

  update(
    muted: boolean,
    engineOn: boolean,
    rpm: number,
    hornPressed: boolean,
    gear = 1,
    shipSpeedAbs = 0,
    engineProximity = 1.0,
    seaLevel = 1.0
  ): void {
    if (!this.ctx) return;
    if (engineOn || hornPressed) this.unlock();

    if (engineOn !== this.wasEngineOn) {
      const prev = this.wasEngineOn;
      this.wasEngineOn = engineOn;
      if (engineOn || prev) {
        this.playEngineToggle(muted, engineOn);
      }
    }

    if (
      !this.engineGain ||
      !this.engineFilter ||
      !this.subOsc ||
      !this.firingOsc ||
      !this.exhaustOsc ||
      !this.turboOsc ||
      !this.turboGain ||
      !this.chugLfo ||
      !this.chugDepth ||
      !this.exhaustNoiseGain ||
      !this.waterGain ||
      !this.waterFilter ||
      !this.hornGain
    ) {
      return;
    }

    const t = this.ctx.currentTime;
    const clampedRpm = Math.max(0, Math.min(1, rpm));
    const clampedGear = Math.max(0, Math.min(5, gear));
    const prox = Math.max(0.45, Math.min(1.55, engineProximity));
    const loadNorm = Math.min(1, clampedRpm * 0.72 + (clampedGear / 5) * 0.28);

    // Rich continuous diesel rumble + cylinder chug cadence
    const targetEngineGain = !muted && engineOn ? (0.095 + 0.145 * loadNorm) * prox : 0;
    this.engineGain.gain.setTargetAtTime(targetEngineGain, t, 0.16);
    this.engineFilter.frequency.setTargetAtTime(175 + loadNorm * 245 + prox * 35, t, 0.16);

    const baseHz = 30 + clampedRpm * 28 + clampedGear * 4.2;
    this.subOsc.frequency.setTargetAtTime(baseHz * 0.75, t, 0.16);
    this.firingOsc.frequency.setTargetAtTime(baseHz, t, 0.16);
    this.exhaustOsc.frequency.setTargetAtTime(baseHz * 2.0, t, 0.16);
    this.chugLfo.frequency.setTargetAtTime(4.4 + clampedRpm * 7.8 + clampedGear * 1.1, t, 0.18);
    this.chugDepth.gain.setTargetAtTime(48 + loadNorm * 65, t, 0.18);
    this.exhaustNoiseGain.gain.setTargetAtTime(0.22 + loadNorm * 0.24, t, 0.18);

    // Subtle turbo whine only when throttle & gear are up
    const turboLevel = !muted && engineOn && clampedGear >= 2 ? Math.max(0, loadNorm - 0.35) * 0.032 * prox : 0;
    this.turboGain.gain.setTargetAtTime(turboLevel, t, 0.2);
    this.turboOsc.frequency.setTargetAtTime(320 + loadNorm * 480, t, 0.2);

    // Ambient river lap & bow/stern propeller wash
    const speedNorm = Math.min(1, Math.abs(shipSpeedAbs) / 14);
    const seaBase = 0.014 * Math.max(0.4, Math.min(1.8, seaLevel));
    const waterLevel = !muted ? (seaBase + speedNorm * 0.085) * (prox < 0.8 ? 0.62 : 1.0) : 0;
    this.waterGain.gain.setTargetAtTime(waterLevel, t, 0.25);
    this.waterFilter.frequency.setTargetAtTime(280 + speedNorm * 720, t, 0.25);

    // Dual-tone brass air horn
    this.hornGain.gain.setTargetAtTime(!muted && hornPressed ? 0.28 : 0, t, 0.045);
  }

  playAnchorSound(muted: boolean, dropping: boolean): void {
    if (muted || !this.ctx || !this.masterGain) return;
    this.unlock();
    try {
      const now = this.ctx.currentTime;
      for (let i = 0; i < 7; i++) {
        const st = now + i * 0.085;
        const o = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        o.type = 'triangle';
        o.frequency.setValueAtTime(dropping ? 240 - i * 20 : 125 + i * 16, st);
        g.gain.setValueAtTime(0.11, st);
        g.gain.exponentialRampToValueAtTime(0.001, st + 0.095);
        o.connect(g);
        g.connect(this.masterGain);
        o.start(st);
        o.stop(st + 0.1);
      }
      if (dropping && this.noiseBuf) {
        const splash = this.ctx.createBufferSource();
        splash.buffer = this.noiseBuf;
        const lp = this.ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(680, now + 0.42);
        lp.frequency.exponentialRampToValueAtTime(180, now + 1.05);
        const sg = this.ctx.createGain();
        sg.gain.setValueAtTime(0.18, now + 0.42);
        sg.gain.exponentialRampToValueAtTime(0.002, now + 1.1);
        splash.connect(lp);
        lp.connect(sg);
        sg.connect(this.masterGain);
        splash.start(now + 0.42);
        splash.stop(now + 1.12);
      }
    } catch {
      // Ignore audio errors
    }
  }

  playTelegraphBell(muted: boolean, isUp: boolean): void {
    if (muted || !this.ctx || !this.masterGain) return;
    this.unlock();
    try {
      const now = this.ctx.currentTime;
      const freqs = isUp ? [1040, 1360] : [820, 610];
      freqs.forEach((f, idx) => {
        const st = now + idx * 0.095;
        const o = this.ctx!.createOscillator();
        const g = this.ctx!.createGain();
        o.type = 'sine';
        o.frequency.setValueAtTime(f, st);
        g.gain.setValueAtTime(0.13, st);
        g.gain.exponentialRampToValueAtTime(0.001, st + 0.36);
        o.connect(g);
        g.connect(this.masterGain!);
        o.start(st);
        o.stop(st + 0.38);
      });
    } catch {
      // Ignore audio errors
    }
  }

  playGearSwitchClick(muted: boolean, isUp: boolean): void {
    if (muted || !this.ctx || !this.masterGain) return;
    this.unlock();
    try {
      const now = this.ctx.currentTime;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'square';
      o.frequency.setValueAtTime(isUp ? 250 : 185, now);
      o.frequency.exponentialRampToValueAtTime(isUp ? 420 : 115, now + 0.095);
      g.gain.setValueAtTime(0.095, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      o.connect(g);
      g.connect(this.masterGain);
      o.start(now);
      o.stop(now + 0.13);
    } catch {
      // Ignore audio errors
    }
  }

  playVhfRadioChime(muted: boolean): void {
    if (muted || !this.ctx || !this.masterGain) return;
    this.unlock();
    try {
      const now = this.ctx.currentTime;
      // Maritime VHF DSC/Channel 16 dual chirp + short squelch tail
      [1820, 2240].forEach((freq, idx) => {
        const st = now + idx * 0.085;
        const osc = this.ctx!.createOscillator();
        const g = this.ctx!.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, st);
        g.gain.setValueAtTime(0.085, st);
        g.gain.exponentialRampToValueAtTime(0.001, st + 0.09);
        osc.connect(g);
        g.connect(this.masterGain!);
        osc.start(st);
        osc.stop(st + 0.095);
      });
      if (this.noiseBuf) {
        const sq = this.ctx.createBufferSource();
        sq.buffer = this.noiseBuf;
        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 1650;
        bp.Q.value = 1.4;
        const sg = this.ctx.createGain();
        sg.gain.setValueAtTime(0.06, now + 0.16);
        sg.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
        sq.connect(bp);
        bp.connect(sg);
        sg.connect(this.masterGain);
        sq.start(now + 0.16);
        sq.stop(now + 0.36);
      }
    } catch {
      // Ignore audio errors
    }
  }

  dispose(): void {
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
