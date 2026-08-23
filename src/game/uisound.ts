/**
 * Звук кнопок меню — отдельный лёгкий контекст, чтобы меню «кликало»
 * даже до запуска игрового движка.
 */
let ctx: AudioContext | null = null;
let tickBuf: AudioBuffer | null = null;

function ensure(): AudioContext | null {
  try {
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") void ctx.resume();
    if (!tickBuf) {
      const len = Math.floor(ctx.sampleRate * 0.05);
      tickBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = tickBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    return ctx;
  } catch {
    return null;
  }
}

/** Короткий «тик» при нажатии кнопки */
export function uiTick() {
  const c = ensure();
  if (!c || !tickBuf) return;
  const t = c.currentTime;
  const o = c.createOscillator();
  o.type = "square";
  o.frequency.setValueAtTime(2050, t);
  o.frequency.linearRampToValueAtTime(2450, t + 0.035);
  const g = c.createGain();
  g.gain.setValueAtTime(0.05, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
  o.connect(g).connect(c.destination);
  o.start(t);
  o.stop(t + 0.06);
}

/** Мягкое «открытие» панели (инвентарь, меню) */
export function uiOpen() {
  const c = ensure();
  if (!c) return;
  const t = c.currentTime;
  const o = c.createOscillator();
  o.type = "triangle";
  o.frequency.setValueAtTime(420, t);
  o.frequency.linearRampToValueAtTime(660, t + 0.07);
  const g = c.createGain();
  g.gain.setValueAtTime(0.06, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
  o.connect(g).connect(c.destination);
  o.start(t);
  o.stop(t + 0.1);
}
