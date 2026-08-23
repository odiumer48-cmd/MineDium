/**
 * Система скинов: канонический формат 64×64 (как в Minecraft),
 * поддержка legacy 64×32 и произвольных разрешений (масштабируются nearest-ом).
 */

export const SKIN_W = 64;
export const SKIN_H = 64;

const LS_KEY = "minedium_skin_v1";

let current: HTMLCanvasElement | null = null;

function makeCanvas(): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = SKIN_W;
  c.height = SKIN_H;
  return c;
}

/** Рисует стандартного Стива попиксельно */
export function paintSteve(c: HTMLCanvasElement) {
  const ctx = c.getContext("2d")!;
  ctx.clearRect(0, 0, SKIN_W, SKIN_H);
  const px = (x: number, y: number, col: string) => {
    ctx.fillStyle = col;
    ctx.fillRect(x, y, 1, 1);
  };
  const rect = (x: number, y: number, w: number, h: number, col: string) => {
    ctx.fillStyle = col;
    ctx.fillRect(x, y, w, h);
  };

  const SKIN = "#c68e63";
  const SKIN_D = "#a9714b";
  const HAIR = "#3b2a1e";
  const HAIR_L = "#4d3a28";
  const SHIRT = "#00a8a8";
  const SHIRT_D = "#008b8b";
  const PANTS = "#4a5bb5";
  const PANTS_D = "#3a4894";
  const SHOE = "#6e6e6e";
  const WHITE = "#f4f4f4";
  const IRIS = "#4a3fb5";

  // ---------- голова ----------
  rect(8, 0, 8, 8, HAIR); // верх
  rect(16, 0, 8, 8, SKIN_D); // низ
  rect(0, 8, 8, 8, HAIR); // правый бок
  rect(16, 8, 8, 8, HAIR); // левый бок
  rect(24, 8, 8, 8, HAIR); // затылок
  // бока: волосы сверху, кожа снизу
  for (const bx of [0, 16, 24]) {
    rect(bx, 12, 8, 4, SKIN);
    for (let i = 0; i < 8; i++) if ((i * 7 + bx) % 5 === 0) px(bx + i, 11, HAIR_L);
  }
  // лицо
  rect(8, 8, 8, 8, SKIN);
  rect(8, 8, 8, 2, HAIR); // чёлка
  px(8, 10, HAIR); px(15, 10, HAIR);
  // глаза: белок снаружи, радужка к носу
  px(9, 12, WHITE); px(10, 12, IRIS);
  px(13, 12, IRIS); px(14, 12, WHITE);
  // нос и рот
  px(11, 13, SKIN_D); px(12, 13, SKIN_D);
  px(10, 14, SKIN_D); px(11, 14, "#8a5a3a"); px(12, 14, "#8a5a3a"); px(13, 14, SKIN_D);

  // ---------- тело ----------
  rect(20, 16, 8, 4, SHIRT_D); // верх/низ
  rect(28, 16, 8, 4, SHIRT_D);
  rect(16, 20, 4, 12, SHIRT); // бока
  rect(28, 20, 4, 12, SHIRT);
  rect(20, 20, 8, 12, SHIRT); // перед
  rect(32, 20, 8, 12, SHIRT); // спина
  for (let i = 0; i < 8; i += 2) px(20 + i, 21, SHIRT_D);

  // ---------- правая рука (и зеркало для левой в legacy-зоне) ----------
  rect(44, 16, 4, 4, SKIN_D); rect(48, 16, 4, 4, SKIN_D);
  rect(40, 20, 4, 12, SKIN); rect(48, 20, 4, 12, SKIN);
  rect(44, 20, 4, 2, SHIRT); rect(52, 20, 4, 2, SHIRT);
  rect(44, 22, 4, 10, SKIN);
  rect(52, 22, 4, 10, SKIN);

  // ---------- правая нога ----------
  rect(4, 16, 4, 4, PANTS_D); rect(8, 16, 4, 4, PANTS_D);
  rect(0, 20, 4, 12, PANTS); rect(8, 20, 4, 12, PANTS);
  rect(4, 20, 4, 10, PANTS); rect(12, 20, 4, 10, PANTS);
  rect(0, 30, 4, 2, SHOE); rect(4, 30, 4, 2, SHOE); rect(8, 30, 4, 2, SHOE); rect(12, 30, 4, 2, SHOE);

  // ---------- левая рука / нога (современная зона, зеркалим правые) ----------
  const mirror = (sx: number, sy: number, dx: number, dy: number, w: number, h: number) => {
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const d = ctx.getImageData(sx + (w - 1 - x), sy + y, 1, 1).data;
        ctx.fillStyle = `rgba(${d[0]},${d[1]},${d[2]},${d[3] / 255})`;
        ctx.fillRect(dx + x, dy + y, 1, 1);
      }
  };
  mirror(40, 16, 32, 48, 16, 16); // рука → (32..48, 48..64)
  mirror(0, 16, 16, 48, 16, 16); // нога → (16..32, 48..64)
}

/** Текущий скин (кэш 64×64) */
export function getSkinCanvas(): HTMLCanvasElement {
  if (current) return current;
  const c = makeCanvas();
  try {
    const saved = localStorage.getItem(LS_KEY);
    if (saved) {
      const img = new Image();
      img.src = saved;
      // рисуем синхронно, если уже декодирован; иначе дорисуем асинхронно
      const ctx = c.getContext("2d")!;
      const draw = () => {
        ctx.clearRect(0, 0, SKIN_W, SKIN_H);
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(img, 0, 0, SKIN_W, SKIN_H);
      };
      if (img.complete && img.naturalWidth > 0) draw();
      else {
        paintSteve(c);
        img.onload = draw;
        current = c;
        return c;
      }
    } else {
      paintSteve(c);
    }
  } catch {
    paintSteve(c);
  }
  current = c;
  return c;
}

export function hasCustomSkin(): boolean {
  try {
    return !!localStorage.getItem(LS_KEY);
  } catch {
    return false;
  }
}

export function resetSkin() {
  try {
    localStorage.removeItem(LS_KEY);
  } catch { /* ignore */ }
  const c = makeCanvas();
  paintSteve(c);
  current = c;
}

export interface SkinLoadResult {
  width: number;
  height: number;
  legacy: boolean;
}

/** Загрузить скин из файла: .png/.jpg/.jpeg/.webp/.bmp, любое разрешение */
export async function loadSkinFromFile(file: File): Promise<SkinLoadResult> {
  const okType =
    file.type.startsWith("image/") ||
    /\.(png|jpe?g|webp|bmp|gif)$/i.test(file.name);
  if (!okType) throw new Error("Нужен файл изображения: .png, .jpg, .webp…");
  if (file.size > 8 * 1024 * 1024) throw new Error("Файл больше 8 МБ — это слишком много");

  const url = URL.createObjectURL(file);
  let img: HTMLImageElement;
  try {
    img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = () => rej(new Error("Не удалось прочитать изображение"));
      i.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }

  const sw = img.naturalWidth;
  const sh = img.naturalHeight;
  const legacy = sw === 64 && sh === 32;

  const c = makeCanvas();
  const ctx = c.getContext("2d")!;
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, SKIN_W, SKIN_H);

  if (legacy) {
    // старый формат: рисуем как есть, левые конечности достроим зеркалом
    ctx.drawImage(img, 0, 0);
    const mirror = (sx: number, sy: number, dx: number, dy: number, w: number, h: number) => {
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          ctx.save();
          ctx.translate(dx + x + 1, dy + y);
          ctx.scale(-1, 1);
          ctx.drawImage(c, sx + x, sy + y, 1, 1, 0, 0, 1, 1);
          ctx.restore();
        }
    };
    mirror(40, 16, 32, 48, 16, 16);
    mirror(0, 16, 16, 48, 16, 16);
  } else {
    // любое разрешение → 64×64 nearest-интерполяцией (пиксели остаются пикселями)
    ctx.drawImage(img, 0, 0, sw, sh, 0, 0, SKIN_W, SKIN_H);
  }

  try {
    localStorage.setItem(LS_KEY, c.toDataURL("image/png"));
  } catch {
    /* переполнение хранилища — скин применится, но не сохранится */
  }
  current = c;
  return { width: sw, height: sh, legacy };
}
