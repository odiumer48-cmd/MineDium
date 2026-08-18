// Процедурный атлас пиксельных текстур 16x16 (в духе Classic 2009)
export const TILE = 16;
export const ATLAS_COLS = 8;
export const ATLAS_ROWS = 3;

export const T = {
  grassTop: 0,
  grassSide: 1,
  dirt: 2,
  stone: 3,
  cobble: 4,
  planks: 5,
  logSide: 6,
  logTop: 7,
  leaves: 8,
  sand: 9,
  glass: 10,
  brick: 11,
  water: 12,
  bedrock: 13,
  coalOre: 14,
  snow: 15,
} as const;

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let atlasCanvas: HTMLCanvasElement | null = null;
const tileCanvases = new Map<number, HTMLCanvasElement>();
const colorCache = new Map<number, [number, number, number][]>();

function paintAtlas(): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = ATLAS_COLS * TILE;
  c.height = ATLAS_ROWS * TILE;
  const ctx = c.getContext("2d")!;
  ctx.clearRect(0, 0, c.width, c.height);

  const ox = (i: number) => (i % ATLAS_COLS) * TILE;
  const oy = (i: number) => Math.floor(i / ATLAS_COLS) * TILE;

  const px = (i: number, x: number, y: number, r: number, g: number, b: number, a = 255) => {
    ctx.fillStyle = `rgba(${r | 0},${g | 0},${b | 0},${a / 255})`;
    ctx.fillRect(ox(i) + x, oy(i) + y, 1, 1);
  };

  const noise = (
    i: number,
    base: [number, number, number],
    jit: number,
    seed: number,
    spotProb = 0.08,
  ) => {
    const rnd = mulberry32(seed);
    for (let y = 0; y < TILE; y++)
      for (let x = 0; x < TILE; x++) {
        const v = (rnd() - 0.5) * 2 * jit;
        const spot = rnd() < spotProb ? -20 : 0;
        px(i, x, y, base[0] + v + spot, base[1] + v + spot, base[2] + v + spot);
      }
  };

  // 0 — трава (верх)
  noise(T.grassTop, [106, 170, 64], 17, 11);
  // 2 — земля
  noise(T.dirt, [134, 96, 67], 15, 22);
  // 1 — бок травы: земля + зелёная кромка
  {
    const rnd = mulberry32(33);
    noise(T.grassSide, [134, 96, 67], 15, 44);
    for (let x = 0; x < TILE; x++) {
      const d = 2 + Math.floor(rnd() * 3);
      for (let y = 0; y <= d; y++) {
        const v = (rnd() - 0.5) * 26;
        const g = y === d ? 128 : 158;
        px(T.grassSide, x, y, 90 + v, g + v, 52 + v);
      }
    }
  }
  // 3 — камень
  {
    noise(T.stone, [125, 125, 125], 9, 55, 0.05);
    const rnd = mulberry32(56);
    for (let k = 0; k < 7; k++) {
      const x = Math.floor(rnd() * 13), y = Math.floor(rnd() * 13), s = 2 + Math.floor(rnd() * 2);
      for (let dy = 0; dy < s; dy++)
        for (let dx = 0; dx < s; dx++) px(T.stone, x + dx, y + dy, 100, 100, 102);
    }
  }
  // 4 — булыжник
  {
    const rnd = mulberry32(66);
    const cellTint: number[] = [];
    for (let i = 0; i < 16; i++) cellTint.push((rnd() - 0.5) * 30);
    for (let y = 0; y < TILE; y++)
      for (let x = 0; x < TILE; x++) {
        if (x % 4 === 0 || y % 4 === 0) {
          px(T.cobble, x, y, 66 + rnd() * 10, 66 + rnd() * 10, 68 + rnd() * 10);
        } else {
          const t = cellTint[Math.floor(y / 4) * 4 + Math.floor(x / 4)];
          const v = (rnd() - 0.5) * 14;
          px(T.cobble, x, y, 122 + t + v, 122 + t + v, 124 + t + v);
        }
      }
  }
  // 5 — доски
  {
    const rnd = mulberry32(77);
    for (let y = 0; y < TILE; y++) {
      const row = Math.floor(y / 4);
      const tint = (rnd() - 0.5) * 14;
      for (let x = 0; x < TILE; x++) {
        if (y % 4 === 3) {
          px(T.planks, x, y, 104, 80, 48);
        } else if (x === (row * 7 + 3) % TILE) {
          px(T.planks, x, y, 112, 86, 52);
        } else {
          const v = (rnd() - 0.5) * 16;
          px(T.planks, x, y, 164 + tint + v, 132 + tint + v, 80 + tint * 0.6 + v);
        }
      }
    }
  }
  // 6 — бревно (бок)
  {
    const rnd = mulberry32(88);
    for (let y = 0; y < TILE; y++)
      for (let x = 0; x < TILE; x++) {
        const v = (rnd() - 0.5) * 16;
        if (x % 4 === 0) px(T.logSide, x, y, 76 + v, 58 + v, 34 + v);
        else if (x % 4 === 2) px(T.logSide, x, y, 122 + v, 98 + v, 60 + v);
        else px(T.logSide, x, y, 104 + v, 82 + v, 50 + v);
      }
  }
  // 7 — бревно (спил)
  {
    const rnd = mulberry32(99);
    for (let y = 0; y < TILE; y++)
      for (let x = 0; x < TILE; x++) {
        const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));
        const v = (rnd() - 0.5) * 10;
        if (d > 6.5) px(T.logTop, x, y, 76 + v, 58 + v, 34 + v);
        else if (Math.floor(d) % 2 === 0) px(T.logTop, x, y, 186 + v, 150 + v, 96 + v);
        else px(T.logTop, x, y, 124 + v, 98 + v, 60 + v);
      }
  }
  // 8 — листва (с прозрачными дырками)
  {
    const rnd = mulberry32(111);
    for (let y = 0; y < TILE; y++)
      for (let x = 0; x < TILE; x++) {
        if (rnd() < 0.17) continue;
        const v = (rnd() - 0.5) * 34;
        const light = rnd() < 0.22 ? 26 : 0;
        px(T.leaves, x, y, 46 + v + light, 100 + v + light, 28 + v * 0.6 + light);
      }
  }
  // 9 — песок
  noise(T.sand, [218, 205, 160], 11, 121);
  // 10 — стекло
  {
    const rnd = mulberry32(131);
    for (let y = 0; y < TILE; y++)
      for (let x = 0; x < TILE; x++) {
        const edge = x === 0 || y === 0 || x === 15 || y === 15;
        if (edge) px(T.glass, x, y, 205, 232, 244, 235);
        else if (x + y === 7 || x + y === 8) px(T.glass, x, y, 255, 255, 255, 90);
        else if (rnd() < 0.02) px(T.glass, x, y, 230, 245, 250, 60);
      }
    px(T.glass, 3, 3, 255, 255, 255, 200);
    px(T.glass, 4, 2, 255, 255, 255, 200);
  }
  // 11 — кирпич
  {
    const rnd = mulberry32(141);
    for (let y = 0; y < TILE; y++)
      for (let x = 0; x < TILE; x++) {
        const row = Math.floor(y / 4);
        const off = (row % 2) * 4;
        if (y % 4 === 3 || (x + off) % 8 === 0) {
          px(T.brick, x, y, 186, 176, 170);
        } else {
          const v = (rnd() - 0.5) * 18;
          px(T.brick, x, y, 148 + v, 62 + v * 0.5, 48 + v * 0.4);
        }
      }
  }
  // 12 — вода
  {
    const rnd = mulberry32(151);
    for (let y = 0; y < TILE; y++)
      for (let x = 0; x < TILE; x++) {
        const v = (rnd() - 0.5) * 20;
        const wave = (x + y * 3) % 16 < 2 ? 26 : 0;
        px(T.water, x, y, 42 + v + wave, 92 + v + wave, 214 + v + wave, 168);
      }
  }
  // 13 — бедрок
  noise(T.bedrock, [56, 56, 58], 34, 161, 0.2);
  // 14 — угольная руда
  {
    noise(T.coalOre, [125, 125, 125], 9, 171, 0.05);
    const rnd = mulberry32(181);
    for (let k = 0; k < 4; k++) {
      const x = 2 + Math.floor(rnd() * 11), y = 2 + Math.floor(rnd() * 11);
      const blob = [
        [0, 0], [1, 0], [0, 1], [1, 1], [rnd() < 0.5 ? -1 : 2, rnd() < 0.5 ? 0 : 1],
      ];
      for (const [dx, dy] of blob) {
        const v = rnd() * 14;
        px(T.coalOre, x + dx, y + dy, 34 + v, 34 + v, 36 + v);
      }
    }
  }
  // 15 — снег
  {
    const rnd = mulberry32(191);
    for (let y = 0; y < TILE; y++)
      for (let x = 0; x < TILE; x++) {
        const v = (rnd() - 0.5) * 14;
        const sparkle = rnd() < 0.05 ? 12 : 0;
        px(T.snow, x, y, 236 + v * 0.5 + sparkle, 242 + v * 0.5 + sparkle, 250 + v * 0.4);
      }
  }
  return c;
}

export function getAtlasCanvas(): HTMLCanvasElement {
  if (!atlasCanvas) atlasCanvas = paintAtlas();
  return atlasCanvas;
}

export function getTileCanvas(tile: number): HTMLCanvasElement {
  let c = tileCanvases.get(tile);
  if (!c) {
    c = document.createElement("canvas");
    c.width = TILE;
    c.height = TILE;
    c.getContext("2d")!.drawImage(getAtlasCanvas(), (tile % ATLAS_COLS) * TILE, Math.floor(tile / ATLAS_COLS) * TILE, TILE, TILE, 0, 0, TILE, TILE);
    tileCanvases.set(tile, c);
  }
  return c;
}

export function getTileDataURL(tile: number): string {
  return getTileCanvas(tile).toDataURL();
}

/** Палитра цветов тайла — для частиц при разрушении блока */
export function sampleTileColors(tile: number, count = 8): [number, number, number][] {
  let cached = colorCache.get(tile);
  if (!cached) {
    const c = getTileCanvas(tile);
    const data = c.getContext("2d")!.getImageData(0, 0, TILE, TILE).data;
    const pool: [number, number, number][] = [];
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] > 128) pool.push([data[i] / 255, data[i + 1] / 255, data[i + 2] / 255]);
    }
    cached = pool;
    colorCache.set(tile, pool);
  }
  const rnd = mulberry32(tile * 1000 + count);
  const out: [number, number, number][] = [];
  for (let i = 0; i < count; i++) out.push(cached[Math.floor(rnd() * cached.length)]);
  return out;
}
