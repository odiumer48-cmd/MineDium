import type { SoundKind } from "./blocks";

/** Крошечный WebAudio-синтезатор: звуки блоков + редкие эмбиент-аккорды «как у C418» */
export class GameAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private nextNoteAt = 0;
  private started = false;

  ensure() {
    if (!this.ctx) {
      try {
        this.ctx = new AudioContext();
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.5;
        this.master.connect(this.ctx.destination);
        const len = Math.floor(this.ctx.sampleRate * 0.3);
        this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const d = this.noiseBuf.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      } catch {
        this.ctx = null;
      }
    }
    if (this.ctx && this.ctx.state === "suspended") void this.ctx.resume();
  }

  get ready() {
    return !!this.ctx && !!this.master;
  }

  private noiseBurst(freq: number, q: number, dur: number, gain: number) {
    if (!this.ready) return;
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f).connect(g).connect(this.master!);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  private blip(from: number, to: number, dur: number, gain: number, type: OscillatorType = "square") {
    if (!this.ready) return;
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(1, to), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(this.master!);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  breakSound(kind: SoundKind) {
    switch (kind) {
      case "hard":
        this.noiseBurst(260 + Math.random() * 90, 1.2, 0.14, 0.5);
        this.blip(90, 55, 0.1, 0.22, "sine");
        break;
      case "wood":
        this.noiseBurst(340 + Math.random() * 80, 2, 0.11, 0.4);
        this.blip(170, 120, 0.08, 0.16, "triangle");
        break;
      case "plant":
        this.noiseBurst(1100 + Math.random() * 500, 1, 0.09, 0.35);
        break;
      case "glass":
        this.blip(1250, 620, 0.13, 0.2, "triangle");
        this.noiseBurst(3600, 3, 0.07, 0.14);
        break;
      case "sand":
        this.noiseBurst(700 + Math.random() * 200, 0.8, 0.12, 0.4);
        break;
      default:
        this.noiseBurst(430 + Math.random() * 140, 1, 0.13, 0.45);
    }
  }

  place() {
    this.blip(330, 235, 0.06, 0.14, "square");
    this.noiseBurst(900, 1.5, 0.05, 0.1);
  }

  /** Подбор предмета — короткий звонкий «поп» */
  pickup() {
    this.blip(660 + Math.random() * 120, 1180, 0.07, 0.11, "square");
  }

  /** Крафт — щелчок + мягкий звон */
  craft() {
    this.noiseBurst(1500, 2.5, 0.04, 0.12);
    this.blip(520, 780, 0.12, 0.09, "triangle");
  }

  /** Отказ (пустой слот / занято) */
  deny() {
    this.blip(180, 120, 0.06, 0.08, "square");
  }

  splash() {
    this.noiseBurst(820 + Math.random() * 200, 0.7, 0.28, 0.34);
    this.blip(340, 130, 0.22, 0.1, "sine");
  }

  hurt() {
    this.blip(210, 96, 0.16, 0.2, "sawtooth");
    this.noiseBurst(420, 1.2, 0.1, 0.16);
  }

  death() {
    this.blip(300, 150, 0.3, 0.2, "sawtooth");
    setTimeout(() => this.blip(200, 90, 0.4, 0.18, "sawtooth"), 160);
  }

  bubble() {
    this.blip(640 + Math.random() * 240, 980, 0.07, 0.07, "sine");
  }

  step() {
    this.noiseBurst(300 + Math.random() * 120, 1.4, 0.045, 0.05);
  }

  /** Редкие мягкие аккорды на фоне */
  update(timeSec: number) {
    if (!this.ready) return;
    if (!this.started) {
      this.started = true;
      this.nextNoteAt = timeSec + 4;
      return;
    }
    if (timeSec < this.nextNoteAt) return;
    this.nextNoteAt = timeSec + 9 + Math.random() * 9;
    const roots = [196.0, 220.0, 246.9, 261.6, 293.7, 329.6];
    const root = roots[Math.floor(Math.random() * roots.length)];
    const sets = [
      [0, 7, 12],
      [0, 4, 7],
      [0, 5, 12],
      [0, 7],
      [0, 12],
    ];
    const set = sets[Math.floor(Math.random() * sets.length)];
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    for (const iv of set) {
      const o = ctx.createOscillator();
      o.type = "sine";
      o.frequency.value = root * Math.pow(2, iv / 12);
      o.detune.value = (Math.random() - 0.5) * 8;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.045, t + 1.6);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 7);
      o.connect(g).connect(this.master!);
      o.start(t);
      o.stop(t + 7.2);
    }
  }
}
