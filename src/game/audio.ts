import type { SoundKind } from "./blocks";

/**
 * WebAudio-синтезатор: блочные звуки + фоновая музыка.
 * Музыка — процедурный эмбиент в духе ранних саундтреков Minecraft:
 * спокойные аккорды, арпеджио, бас и «космический» дилэй.
 */
export class GameAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private delaySend: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;

  // музыкальное состояние
  private musicOn = true;
  private soundVol = 0.8;
  private musicVol = 0.55;
  private mStarted = false;
  private mNextT = 0; // время следующей восьмой (ctx.currentTime)
  private mBeat = 0; // счётчик восьмых
  private mChord = 0;
  private mOrder: number[] = [0, 1, 2, 3];
  private mWalk = 2;

  constructor() {
    try {
      this.musicOn = localStorage.getItem("mc_music") !== "0";
    } catch { /* приватный режим — музыка просто включена */ }
  }

  ensure() {
    if (!this.ctx) {
      try {
        this.ctx = new AudioContext();
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.62 * this.soundVol;
        this.master.connect(this.ctx.destination);
        const len = Math.floor(this.ctx.sampleRate * 0.3);
        this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const d = this.noiseBuf.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
        this.buildMusicBus();
      } catch {
        this.ctx = null;
      }
    }
    if (this.ctx && this.ctx.state === "suspended") void this.ctx.resume();
  }

  get ready() {
    return !!this.ctx && !!this.master;
  }

  private buildMusicBus() {
    const ctx = this.ctx!;
    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = this.musicOn ? 0.55 * this.musicVol : 0;
    this.musicBus.connect(this.master!);
    // дилэй для «пространства»
    const delay = ctx.createDelay(1.2);
    delay.delayTime.value = 0.42;
    const fb = ctx.createGain();
    fb.gain.value = 0.34;
    const wet = ctx.createGain();
    wet.gain.value = 0.3;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 1800;
    delay.connect(fb).connect(delay);
    delay.connect(lp).connect(wet).connect(this.musicBus);
    this.delaySend = ctx.createGain();
    this.delaySend.gain.value = 1;
    this.delaySend.connect(delay);
  }

  /** Громкости из настроек: звуки и музыка (0..1) */
  setVolumes(sound: number, music: number) {
    this.soundVol = Math.max(0, Math.min(1, sound));
    this.musicVol = Math.max(0, Math.min(1, music));
    if (this.master) this.master.gain.value = 0.62 * this.soundVol;
    if (this.musicBus && this.ctx) {
      this.musicBus.gain.setTargetAtTime(
        this.musicOn ? 0.55 * this.musicVol : 0,
        this.ctx.currentTime,
        0.1,
      );
    }
  }

  /** Вкл/выкл музыку из настроек (без инверсии) */
  setMusicEnabled(on: boolean) {
    if (this.musicOn === on) return;
    this.toggleMusic();
  }

  toggleMusic(): boolean {
    this.musicOn = !this.musicOn;
    try {
      localStorage.setItem("mc_music", this.musicOn ? "1" : "0");
    } catch { /* ignore */ }
    if (this.musicBus && this.ctx) {
      const t = this.ctx.currentTime;
      this.musicBus.gain.cancelScheduledValues(t);
      this.musicBus.gain.setValueAtTime(this.musicBus.gain.value, t);
      this.musicBus.gain.linearRampToValueAtTime(this.musicOn ? 0.5 : 0, t + 0.5);
    }
    return this.musicOn;
  }

  // ---------- примитивы ----------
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

  /** Нота для музыки (в будущем времени, через musicBus + дилэй) */
  private note(freq: number, t: number, dur: number, gain: number, type: OscillatorType, sendDelay = 1) {
    if (!this.ctx || !this.musicBus || !this.delaySend) return;
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    o.detune.value = (Math.random() - 0.5) * 7;
    const lp = this.ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = Math.min(5200, freq * 6);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.025);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(lp).connect(g);
    g.connect(this.musicBus);
    if (sendDelay > 0) {
      const s = this.ctx.createGain();
      s.gain.value = sendDelay * 0.5;
      g.connect(s).connect(this.delaySend);
    }
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  // ---------- музыкальный секвенсор ----------
  private static ROOTS = [130.81, 110.0, 87.31, 98.0]; // C Am F G
  private static MINOR = [false, true, false, false];
  private static VOICE_MAJ = [0, 7, 12, 16, 19];
  private static VOICE_MIN = [0, 7, 12, 15, 19];
  private static EIGHTH = 60 / 72 / 2; // 72 BPM, восьмые

  private scheduleMusic() {
    if (!this.ctx) return;
    const ahead = this.ctx.currentTime + 0.7;
    if (!this.mStarted) {
      this.mStarted = true;
      this.mNextT = this.ctx.currentTime + 0.3;
      this.shuffleOrder();
    }
    while (this.mNextT < ahead) {
      this.playStep(this.mBeat, this.mNextT);
      this.mBeat++;
      this.mNextT += GameAudio.EIGHTH;
    }
  }

  private shuffleOrder() {
    this.mOrder = [0, 1, 2, 3].sort(() => Math.random() - 0.5);
  }

  private playStep(beat: number, t: number) {
    const eighthInBar = beat % 16; // 2 такта по 4 доли на аккорд
    const chordIdx = this.mOrder[Math.floor(beat / 16) % 4];
    if (eighthInBar === 0) {
      this.mChord = chordIdx;
      if (Math.floor(beat / 16) % 4 === 3 && Math.random() < 0.5) this.shuffleOrder();
    }
    const root = GameAudio.ROOTS[this.mChord];
    const voice = GameAudio.MINOR[this.mChord] ? GameAudio.VOICE_MIN : GameAudio.VOICE_MAJ;

    // бас на каждую долю
    if (beat % 2 === 0) {
      const b = root / 2 * (eighthInBar === 8 && Math.random() < 0.4 ? 1.5 : 1);
      this.note(b, t, 2.6, 0.085, "sine", 0);
    }
    // арпеджио — случайное блуждание по голосам аккорда
    if (Math.random() < 0.82) {
      const step = Math.random() < 0.7 ? (Math.random() < 0.5 ? 1 : -1) : Math.floor(Math.random() * 3) - 1;
      this.mWalk = Math.max(0, Math.min(voice.length - 1, this.mWalk + step));
      const f = root * Math.pow(2, voice[this.mWalk] / 12);
      this.note(f, t, 1.5, 0.05, "triangle", 1);
    }
    // редкая «мелодия» октавой выше
    if (beat % 2 === 1 && Math.random() < 0.16) {
      const iv = voice[Math.floor(Math.random() * voice.length)] + 12;
      this.note(root * Math.pow(2, iv / 12) * 2, t, 3.2, 0.035, "sine", 1);
    }
    // воздушная подложка в начале аккорда
    if (eighthInBar === 0) {
      this.note(root, t, 6.5, 0.03, "sine", 0.4);
      this.note(root * Math.pow(2, (voice[3] ?? 16) / 12), t, 6.5, 0.022, "sine", 0.4);
    }
  }

  /** Вызывать каждый кадр */
  update() {
    if (!this.ready) return;
    this.scheduleMusic();
  }

  // ---------- звуки ----------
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

  /** Тик копания (частота зависит от материала) */
  digTick(kind: SoundKind) {
    const base =
      kind === "hard" ? 240 : kind === "wood" ? 330 : kind === "sand" ? 640 :
      kind === "plant" ? 1000 : kind === "glass" ? 2600 : 420;
    this.noiseBurst(base + Math.random() * base * 0.35, 1.6, 0.05, 0.16);
  }

  toolBreak() {
    this.blip(320, 90, 0.22, 0.2, "sawtooth");
    this.noiseBurst(900, 1.5, 0.12, 0.2);
  }

  place() {
    this.blip(330, 235, 0.06, 0.14, "square");
    this.noiseBurst(900, 1.5, 0.05, 0.1);
  }

  pickup() {
    this.blip(660 + Math.random() * 120, 1180, 0.07, 0.11, "square");
  }

  craft() {
    this.noiseBurst(1500, 2.5, 0.04, 0.12);
    this.blip(520, 780, 0.12, 0.09, "triangle");
  }

  deny() {
    this.blip(180, 120, 0.06, 0.08, "square");
  }

  /** Кусание еды */
  eat() {
    this.noiseBurst(1200 + Math.random() * 400, 2, 0.05, 0.13);
    this.blip(240, 180, 0.04, 0.05, "square");
  }

  /** Доел */
  eatDone() {
    this.blip(300, 170, 0.14, 0.1, "sine");
    this.noiseBurst(500, 1, 0.08, 0.08);
  }

  /** Мобу больно */
  mobHurt() {
    this.blip(300 + Math.random() * 60, 140, 0.1, 0.13, "square");
  }

  /** Моб погиб */
  mobDeath() {
    this.blip(210, 55, 0.22, 0.11, "sawtooth");
  }

  /** Выстрел из лука */
  bow() {
    this.noiseBurst(2600, 3.5, 0.09, 0.14);
    this.blip(900, 300, 0.07, 0.05, "triangle");
  }

  /** Входящее сообщение чата */
  chatMsg() {
    this.blip(1180, 1560, 0.055, 0.06, "square");
  }

  /** Бросок предмета */
  throwItem() {
    this.noiseBurst(1600, 2.5, 0.08, 0.08);
    this.blip(380, 560, 0.06, 0.05, "sine");
  }

  /** Бульканье воды (приток) */
  waterIn() {
    this.blip(520 + Math.random() * 120, 220, 0.16, 0.05, "sine");
  }

  /** Шипение крипера */
  creeperHiss() {
    if (!this.ready) return;
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = "highpass";
    f.frequency.value = 3200;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.22, t + 0.15);
    g.gain.setValueAtTime(0.22, t + 1.1);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.5);
    src.connect(f).connect(g).connect(this.master!);
    src.start(t);
    src.stop(t + 1.6);
  }

  /** Взрыв */
  explode() {
    this.noiseBurst(90, 0.5, 0.6, 0.7);
    this.noiseBurst(320, 0.8, 0.35, 0.4);
    this.blip(70, 30, 0.5, 0.4, "sine");
  }

  /** Житель: «хмм» */
  villagerHmm() {
    this.blip(190, 150, 0.16, 0.08, "sawtooth");
    this.blip(150, 120, 0.2, 0.06, "sawtooth");
  }

  /** Паук: стрёкот */
  spiderHiss() {
    this.noiseBurst(4200, 5, 0.08, 0.09);
    this.noiseBurst(3600, 5, 0.06, 0.07);
  }

  /** Треск горящей печи */
  furnaceCrackle() {
    this.noiseBurst(1800 + Math.random() * 900, 3, 0.04, 0.04);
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
}
