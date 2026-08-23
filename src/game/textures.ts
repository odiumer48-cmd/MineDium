// Процедурный атлас пиксельных текстур 16x16 (в духе Classic 2009)
export const TILE = 16;
export const ATLAS_COLS = 8;
export const ATLAS_ROWS = 8;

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
  glowstone: 16,
  stoneBrick: 17,
  mossyCobble: 18,
  gravel: 19,
  clay: 20,
  sandstoneTop: 21,
  sandstoneSide: 22,
  ironOre: 23,
  goldOre: 24,
  diamondOre: 25,
  bookshelfSide: 26,
  obsidian: 27,
  craftTop: 28,
  craftSide: 29,
  furnaceFront: 30,
  fence: 36,
  rail: 37,
  birchLogSide: 31,
  birchLogTop: 32,
  spruceLeaves: 33,
  cactusSide: 34,
  cactusTop: 35,
  mossyStoneBrick: 38,
  terracotta: 39,
  chiseledStoneBrick: 40,
  darkPlanks: 41,
  door: 42,
  blank: 43,
  chestFront: 44,
  chestSide: 45,
  chestTop: 46,
  swampGrassTop: 48,
  swampGrassSide: 49,
  ironBars: 50,
  lilyPad: 51,
  cauldronTop: 52,
  cauldronSide: 53,
  mushroomRed: 54,
  mushroomBrown: 55,
  cobweb: 56,
  pumpkinSide: 57,
  pumpkinTop: 58,
  pumpkinFace: 59,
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

  // вспомогательное: рудные пятна на каменной основе
  const oreSpots = (i: number, seed: number, rgb: [number, number, number]) => {
    noise(i, [125, 125, 125], 9, seed, 0.05);
    const rnd = mulberry32(seed + 10);
    for (let k = 0; k < 4; k++) {
      const x = 2 + Math.floor(rnd() * 11), y = 2 + Math.floor(rnd() * 11);
      const blob = [[0, 0], [1, 0], [0, 1], [1, 1], [rnd() < 0.5 ? -1 : 2, rnd() < 0.5 ? 0 : 1]];
      for (const [dx, dy] of blob) {
        const v = rnd() * 14;
        px(i, x + dx, y + dy, rgb[0] + v, rgb[1] + v, rgb[2] + v);
      }
    }
  };

  // 16 — светящийся камень
  {
    const rnd = mulberry32(201);
    for (let y = 0; y < TILE; y++)
      for (let x = 0; x < TILE; x++) {
        const v = (rnd() - 0.5) * 30;
        const clump = rnd() < 0.24 ? 36 : 0;
        px(T.glowstone, x, y, 198 + v + clump, 168 + v + clump, 82 + v * 0.5 + clump);
      }
  }
  // 17 — каменный кирпич
  {
    const rnd = mulberry32(211);
    for (let y = 0; y < TILE; y++)
      for (let x = 0; x < TILE; x++) {
        const v = (rnd() - 0.5) * 14;
        const row = Math.floor(y / 4);
        const off = (row % 2) * 4;
        const mortar = y % 4 === 3 || (x + off) % 8 === 7;
        if (mortar) px(T.stoneBrick, x, y, 88 + v, 88 + v, 90 + v);
        else px(T.stoneBrick, x, y, 126 + v, 126 + v, 128 + v);
      }
  }
  // 18 — замшелый булыжник
  {
    const rnd = mulberry32(221);
    const cellTint: number[] = [];
    for (let i = 0; i < 16; i++) cellTint.push((rnd() - 0.5) * 30);
    for (let y = 0; y < TILE; y++)
      for (let x = 0; x < TILE; x++) {
        const mossy = (x * 7 + y * 13) % 17 < 5 || rnd() < 0.14;
        if (x % 4 === 0 || y % 4 === 0) {
          if (mossy) px(T.mossyCobble, x, y, 52 + rnd() * 10, 72 + rnd() * 10, 44 + rnd() * 8);
          else px(T.mossyCobble, x, y, 66 + rnd() * 10, 66 + rnd() * 10, 68 + rnd() * 10);
        } else {
          const t = cellTint[Math.floor(y / 4) * 4 + Math.floor(x / 4)];
          const v = (rnd() - 0.5) * 14;
          if (mossy) px(T.mossyCobble, x, y, 84 + t * 0.5 + v, 118 + t * 0.5 + v, 60 + v);
          else px(T.mossyCobble, x, y, 122 + t + v, 122 + t + v, 124 + t + v);
        }
      }
  }
  // 19 — гравий
  {
    const rnd = mulberry32(231);
    for (let y = 0; y < TILE; y++)
      for (let x = 0; x < TILE; x++) {
        const cell = Math.floor(x / 2) + Math.floor(y / 2) * 8;
        const base = 96 + ((cell * 37) % 40);
        const v = (rnd() - 0.5) * 18;
        const edge = x % 2 === 0 && y % 2 === 0 ? -20 : 0;
        px(T.gravel, x, y, base + v + edge, base - 6 + v + edge, base - 12 + v + edge);
      }
  }
  // 20 — глина
  noise(T.clay, [158, 164, 176], 7, 241);
  // 21/22 — песчаник (верх и бок с полосами)
  {
    const rnd = mulberry32(251);
    for (let y = 0; y < TILE; y++)
      for (let x = 0; x < TILE; x++) {
        const v = (rnd() - 0.5) * 12;
        px(T.sandstoneTop, x, y, 228 + v, 216 + v, 172 + v);
        const line = y === 3 || y === 12 ? -36 : y === 4 || y === 13 ? -16 : 0;
        px(T.sandstoneSide, x, y, 220 + v + line, 207 + v + line, 160 + v + line);
      }
  }
  // 23/24/25 — руды: железо, золото, алмазы
  oreSpots(T.ironOre, 261, [214, 176, 142]);
  oreSpots(T.goldOre, 271, [248, 214, 78]);
  oreSpots(T.diamondOre, 281, [92, 228, 222]);
  // 26 — книжная полка
  {
    const rnd = mulberry32(291);
    const bookCols: [number, number, number][] = [
      [140, 60, 48], [64, 88, 140], [92, 120, 60], [120, 90, 50], [80, 60, 112], [152, 122, 60],
    ];
    for (let y = 0; y < TILE; y++)
      for (let x = 0; x < TILE; x++) {
        const v = (rnd() - 0.5) * 14;
        if (y <= 1 || y >= 14) {
          px(T.bookshelfSide, x, y, 152 + v, 120 + v, 72 + v);
        } else if (y === 2 || y === 7 || y === 8 || y === 13) {
          px(T.bookshelfSide, x, y, 104 + v * 0.5, 80 + v * 0.5, 48 + v * 0.5);
        } else {
          const shelf = y > 8 ? 3 : 0;
          const col = bookCols[(Math.floor(x / 2) + shelf) % bookCols.length];
          px(T.bookshelfSide, x, y, col[0] + v, col[1] + v, col[2] + v);
        }
      }
  }
  // 27 — обсидиан
  {
    const rnd = mulberry32(301);
    for (let y = 0; y < TILE; y++)
      for (let x = 0; x < TILE; x++) {
        const v = (rnd() - 0.5) * 16;
        const sparkle = rnd() < 0.06 ? 42 : 0;
        px(T.obsidian, x, y, 24 + v + sparkle * 0.6, 18 + v + sparkle * 0.4, 32 + v + sparkle);
      }
  }
  // 28 — верстак (верх с сеткой)
  {
    const rnd = mulberry32(311);
    for (let y = 0; y < TILE; y++)
      for (let x = 0; x < TILE; x++) {
        const v = (rnd() - 0.5) * 14;
        if (x === 0 || y === 0 || x === 15 || y === 15) {
          px(T.craftTop, x, y, 104 + v * 0.5, 80 + v * 0.5, 48 + v * 0.5);
        } else if (x === 7 || x === 8 || y === 7 || y === 8) {
          px(T.craftTop, x, y, 122 + v * 0.5, 96 + v * 0.5, 58 + v * 0.5);
        } else {
          const row = Math.floor(y / 4);
          const tint = ((row * 53) % 3) * 5;
          px(T.craftTop, x, y, 164 + tint + v, 132 + tint + v, 80 + tint * 0.6 + v);
        }
      }
  }
  // 29 — верстак (бок с панелями)
  {
    const rnd = mulberry32(321);
    for (let y = 0; y < TILE; y++)
      for (let x = 0; x < TILE; x++) {
        const v = (rnd() - 0.5) * 14;
        const panel =
          (x >= 2 && x <= 6 && y >= 3 && y <= 12) || (x >= 9 && x <= 13 && y >= 3 && y <= 12);
        const border =
          panel && (x === 2 || x === 6 || x === 9 || x === 13 || y === 3 || y === 12);
        if (border) px(T.craftSide, x, y, 96 + v * 0.5, 72 + v * 0.5, 42 + v * 0.5);
        else if (panel) px(T.craftSide, x, y, 148 + v, 116 + v, 68 + v);
        else px(T.craftSide, x, y, 164 + v, 132 + v, 80 + v);
      }
  }
  // 30 — печь (передняя панель с горящим зевом)
  {
    const rnd = mulberry32(331);
    for (let y = 0; y < TILE; y++)
      for (let x = 0; x < TILE; x++) {
        const v = (rnd() - 0.5) * 14;
        const inMouth = x >= 4 && x <= 11 && y >= 5 && y <= 13;
        const frame = x >= 3 && x <= 12 && y >= 4 && y <= 14 && !inMouth;
        if (inMouth) {
          const flame = y >= 10 && rnd() < 0.75;
          if (flame) {
            const hot = y >= 12 || rnd() < 0.35;
            px(T.furnaceFront, x, y, hot ? 250 : 210, hot ? 190 : 110, hot ? 60 : 26);
          } else {
            px(T.furnaceFront, x, y, 26 + v * 0.4, 22 + v * 0.4, 24 + v * 0.4);
          }
        } else if (frame) {
          px(T.furnaceFront, x, y, 96 + v, 96 + v, 98 + v);
        } else {
          px(T.furnaceFront, x, y, 122 + v, 122 + v, 124 + v);
        }
      }
  }
  // 31 — берёза (бок): белая кора с тёмными штрихами
  {
    const rnd = mulberry32(341);
    for (let y = 0; y < TILE; y++)
      for (let x = 0; x < TILE; x++) {
        const v = (rnd() - 0.5) * 12;
        const streak = ((x * 7 + y * 3) % 19 < 2 && rnd() < 0.5) || ((y % 5 === 2) && rnd() < 0.16);
        if (streak) px(T.birchLogSide, x, y, 58 + v, 54 + v, 50 + v);
        else px(T.birchLogSide, x, y, 226 + v, 224 + v, 216 + v);
      }
  }
  // 32 — берёза (верх)
  {
    const rnd = mulberry32(351);
    for (let y = 0; y < TILE; y++)
      for (let x = 0; x < TILE; x++) {
        const v = (rnd() - 0.5) * 14;
        const dx = x - 7.5, dy = y - 7.5;
        const ring = Math.floor(Math.sqrt(dx * dx + dy * dy)) % 3 === 0;
        if (ring) px(T.birchLogTop, x, y, 200 + v, 196 + v, 186 + v);
        else px(T.birchLogTop, x, y, 226 + v, 222 + v, 212 + v);
      }
  }
  // 33 — еловая листва (тёмная)
  {
    const rnd = mulberry32(361);
    for (let y = 0; y < TILE; y++)
      for (let x = 0; x < TILE; x++) {
        const v = (rnd() - 0.5) * 26;
        const dot = rnd() < 0.2 ? 16 : 0;
        px(T.spruceLeaves, x, y, 30 + v * 0.7 + dot * 0.4, 74 + v + dot, 34 + v * 0.7 + dot * 0.4);
      }
  }
  // 34 — кактус (бок): зелёные вертикальные рёбра
  {
    const rnd = mulberry32(371);
    for (let y = 0; y < TILE; y++)
      for (let x = 0; x < TILE; x++) {
        const v = (rnd() - 0.5) * 14;
        const edge = x === 0 || x === 15;
        const ridge = x % 4 === 0 || x % 4 === 3;
        const spine = y % 5 === 2 && x % 4 === 1;
        if (edge) px(T.cactusSide, x, y, 40 + v * 0.5, 88 + v * 0.5, 34 + v * 0.5);
        else if (spine) px(T.cactusSide, x, y, 210 + v, 216 + v, 180 + v);
        else if (ridge) px(T.cactusSide, x, y, 58 + v, 116 + v, 46 + v);
        else px(T.cactusSide, x, y, 84 + v, 152 + v, 62 + v);
      }
  }
  // 35 — кактус (верх)
  {
    const rnd = mulberry32(381);
    for (let y = 0; y < TILE; y++)
      for (let x = 0; x < TILE; x++) {
        const v = (rnd() - 0.5) * 14;
        const border = x === 0 || y === 0 || x === 15 || y === 15;
        if (border) px(T.cactusTop, x, y, 48 + v * 0.5, 96 + v * 0.5, 38 + v * 0.5);
        else px(T.cactusTop, x, y, 92 + v, 158 + v, 66 + v);
      }
  }
  // 36 — забор (штакетник)
  {
    const rnd = mulberry32(401);
    for (let y = 0; y < TILE; y++)
      for (let x = 0; x < TILE; x++) {
        const v = (rnd() - 0.5) * 14;
        const post = (x >= 1 && x <= 3) || (x >= 12 && x <= 14);
        const rail1 = y >= 3 && y <= 5;
        const rail2 = y >= 10 && y <= 12;
        if (post) px(T.fence, x, y, 140 + v, 108 + v, 62 + v);
        else if (rail1 || rail2) px(T.fence, x, y, 158 + v, 124 + v, 72 + v);
        else px(T.fence, x, y, 88 + v * 0.4, 68 + v * 0.4, 40 + v * 0.4);
      }
  }
  // 37 — рельсы
  {
    const rnd = mulberry32(411);
    for (let y = 0; y < TILE; y++)
      for (let x = 0; x < TILE; x++) {
        const v = (rnd() - 0.5) * 12;
        const sleeper = y % 4 === 0 || y % 4 === 1;
        const steel = x === 3 || x === 4 || x === 11 || x === 12;
        if (steel) px(T.rail, x, y, 190 + v, 190 + v, 196 + v);
        else if (sleeper) px(T.rail, x, y, 122 + v, 94 + v, 56 + v);
        else px(T.rail, x, y, 104 + v * 0.5, 80 + v * 0.5, 48 + v * 0.5);
      }
  }
  // 38 — замшелый каменный кирпич
  {
    const rnd = mulberry32(421);
    for (let y = 0; y < TILE; y++)
      for (let x = 0; x < TILE; x++) {
        const v = (rnd() - 0.5) * 12;
        const row = Math.floor(y / 4);
        const off = (row % 2) * 4;
        const mortar = y % 4 === 3 || (x + off) % 8 === 7;
        const mossy = ((x * 5 + y * 11) % 13 < 3) || rnd() < 0.12;
        if (mortar) {
          if (mossy) px(T.mossyStoneBrick, x, y, 70 + v, 92 + v, 58 + v);
          else px(T.mossyStoneBrick, x, y, 86 + v, 86 + v, 88 + v);
        } else if (mossy) {
          px(T.mossyStoneBrick, x, y, 92 + v, 126 + v, 72 + v);
        } else {
          px(T.mossyStoneBrick, x, y, 124 + v, 124 + v, 126 + v);
        }
      }
  }
  // 39 — терракота
  {
    const rnd = mulberry32(431);
    for (let y = 0; y < TILE; y++)
      for (let x = 0; x < TILE; x++) {
        const v = (rnd() - 0.5) * 16;
        const band = y % 8 < 4 ? 6 : -6;
        px(T.terracotta, x, y, 158 + v + band, 92 + v * 0.8 + band * 0.6, 62 + v * 0.6 + band * 0.4);
      }
  }
  // 40 — резной каменный кирпич
  {
    const rnd = mulberry32(441);
    for (let y = 0; y < TILE; y++)
      for (let x = 0; x < TILE; x++) {
        const v = (rnd() - 0.5) * 12;
        const cx = x - 7.5, cy = y - 7.5;
        const d = Math.max(Math.abs(cx), Math.abs(cy));
        const inner = d < 5.5;
        const rim = d >= 5.5 && d < 6.5;
        if (inner) px(T.chiseledStoneBrick, x, y, 108 + v, 108 + v, 110 + v);
        else if (rim) px(T.chiseledStoneBrick, x, y, 78 + v, 78 + v, 80 + v);
        else px(T.chiseledStoneBrick, x, y, 126 + v, 126 + v, 128 + v);
      }
  }
  // 41 — тёмные доски
  {
    const rnd = mulberry32(451);
    for (let y = 0; y < TILE; y++)
      for (let x = 0; x < TILE; x++) {
        const v = (rnd() - 0.5) * 14;
        const plank = Math.floor(x / 4);
        const tint = (plank % 2) * 8;
        const seam = x % 4 === 0;
        if (seam) px(T.darkPlanks, x, y, 58 + v * 0.5, 42 + v * 0.5, 24 + v * 0.5);
        else px(T.darkPlanks, x, y, 98 + tint + v, 70 + tint + v, 42 + tint * 0.6 + v);
      }
  }
  // 42 — дверь (панель)
  {
    const rnd = mulberry32(461);
    for (let y = 0; y < TILE; y++)
      for (let x = 0; x < TILE; x++) {
        const v = (rnd() - 0.5) * 12;
        const frame = x === 0 || x === 15 || y === 0 || y === 15;
        const panel = (x >= 3 && x <= 12 && y >= 3 && y <= 12) &&
          !(x >= 5 && x <= 10 && y >= 5 && y <= 10);
        const windowP = x >= 5 && x <= 10 && y >= 3 && y <= 6;
        if (frame) px(T.door, x, y, 96 + v * 0.5, 68 + v * 0.5, 38 + v * 0.5);
        else if (windowP) px(T.door, x, y, 150 + v, 190 + v, 205 + v);
        else if (panel) px(T.door, x, y, 128 + v, 94 + v, 54 + v);
        else px(T.door, x, y, 112 + v, 82 + v, 46 + v);
      }
  }
  // 43 — пустой (полностью прозрачный, для открытой двери)
  for (let y = 0; y < TILE; y++)
    for (let x = 0; x < TILE; x++) px(T.blank, x, y, 0, 0, 0, 0);
  // 44 — сундук (передняя панель с замком)
  {
    const rnd = mulberry32(471);
    for (let y = 0; y < TILE; y++)
      for (let x = 0; x < TILE; x++) {
        const v = (rnd() - 0.5) * 14;
        const seam = y === 7;
        const latch = (x === 7 || x === 8) && (y === 6 || y === 7 || y === 8);
        if (latch) px(T.chestFront, x, y, 210 + v * 0.4, 210 + v * 0.4, 216 + v * 0.4);
        else if (seam) px(T.chestFront, x, y, 74 + v * 0.5, 52 + v * 0.5, 26 + v * 0.5);
        else px(T.chestFront, x, y, 148 + v, 104 + v, 52 + v);
      }
  }
  // 45 — сундук (бок с обвязкой)
  {
    const rnd = mulberry32(481);
    for (let y = 0; y < TILE; y++)
      for (let x = 0; x < TILE; x++) {
        const v = (rnd() - 0.5) * 14;
        const band = y === 3 || y === 12;
        if (band) px(T.chestSide, x, y, 96 + v * 0.5, 66 + v * 0.5, 32 + v * 0.5);
        else px(T.chestSide, x, y, 142 + v, 98 + v, 48 + v);
      }
  }
  // 46 — сундук (верх с крышкой)
  {
    const rnd = mulberry32(491);
    for (let y = 0; y < TILE; y++)
      for (let x = 0; x < TILE; x++) {
        const v = (rnd() - 0.5) * 14;
        const edge = x === 0 || y === 0 || x === 15 || y === 15;
        const mid = y === 7 || y === 8;
        if (edge) px(T.chestTop, x, y, 96 + v * 0.5, 66 + v * 0.5, 32 + v * 0.5);
        else if (mid) px(T.chestTop, x, y, 118 + v * 0.6, 84 + v * 0.6, 42 + v * 0.6);
        else px(T.chestTop, x, y, 150 + v, 106 + v, 54 + v);
      }
  }
  // 48 — болотная трава (верх, тёмно-зелёная)
  {
    const rnd = mulberry32(501);
    for (let y = 0; y < TILE; y++)
      for (let x = 0; x < TILE; x++) {
        const v = (rnd() - 0.5) * 22;
        px(T.swampGrassTop, x, y, 72 + v * 0.6, 106 + v, 52 + v * 0.5);
      }
  }
  // 49 — болотная трава (бок)
  {
    const rnd = mulberry32(502);
    for (let y = 0; y < TILE; y++)
      for (let x = 0; x < TILE; x++) {
        const v = (rnd() - 0.5) * 18;
        if (y < 3) px(T.swampGrassSide, x, y, 72 + v * 0.6, 106 + v, 52 + v * 0.5);
        else px(T.swampGrassSide, x, y, 122 + v, 90 + v, 60 + v);
      }
  }
  // 50 — железная решётка
  {
    const rnd = mulberry32(503);
    for (let y = 0; y < TILE; y++)
      for (let x = 0; x < TILE; x++) {
        const v = (rnd() - 0.5) * 20;
        const bar = x % 4 === 2 || y % 4 === 2;
        if (bar) px(T.ironBars, x, y, 140 + v, 140 + v, 148 + v);
        else px(T.ironBars, x, y, 0, 0, 0, 0);
      }
  }
  // 51 — кувшинка
  {
    const rnd = mulberry32(504);
    for (let y = 0; y < TILE; y++)
      for (let x = 0; x < TILE; x++) {
        const dx = x - 7.5, dy = y - 7.5;
        const d = Math.sqrt(dx * dx + dy * dy);
        const v = (rnd() - 0.5) * 20;
        const notch = Math.atan2(dy, dx);
        const cut = d > 4 && notch > -0.4 && notch < 0.4;
        if (d < 7.4 && !cut) px(T.lilyPad, x, y, 52 + v * 0.5, 130 + v, 48 + v * 0.5);
        else if (d < 7.4 && cut) px(T.lilyPad, x, y, 0, 0, 0, 0);
        else px(T.lilyPad, x, y, 0, 0, 0, 0);
      }
  }
  // 52 — котёл (верх)
  {
    const rnd = mulberry32(505);
    for (let y = 0; y < TILE; y++)
      for (let x = 0; x < TILE; x++) {
        const v = (rnd() - 0.5) * 16;
        const dx = x - 7.5, dy = y - 7.5;
        const d = Math.sqrt(dx * dx + dy * dy);
        const rim = d >= 6 && d < 8;
        const water = d < 6;
        if (water) px(T.cauldronTop, x, y, 60 + v * 0.4, 110 + v, 90 + v);
        else if (rim) px(T.cauldronTop, x, y, 60 + v, 60 + v, 66 + v);
        else px(T.cauldronTop, x, y, 44 + v, 44 + v, 50 + v);
      }
  }
  // 53 — котёл (бок)
  {
    const rnd = mulberry32(506);
    for (let y = 0; y < TILE; y++)
      for (let x = 0; x < TILE; x++) {
        const v = (rnd() - 0.5) * 14;
        const leg = y >= 13 && (x < 2 || x > 13);
        const band = y === 4 || y === 11;
        if (leg) px(T.cauldronSide, x, y, 0, 0, 0, 0);
        else if (band) px(T.cauldronSide, x, y, 84 + v, 84 + v, 92 + v);
        else px(T.cauldronSide, x, y, 56 + v, 56 + v, 62 + v);
      }
  }
  // 54 — красный гриб
  {
    const rnd = mulberry32(507);
    for (let y = 0; y < TILE; y++)
      for (let x = 0; x < TILE; x++) {
        const v = (rnd() - 0.5) * 14;
        const cap = y >= 3 && y <= 8 && Math.abs(x - 7.5) < (9 - y) * 1.1 && y >= 9 - Math.abs(x - 7.5);
        const stem = y > 8 && y <= 13 && x >= 6 && x <= 9;
        const spot = cap && ((x === 5 && y === 5) || (x === 10 && y === 6) || (x === 8 && y === 4));
        if (cap) px(T.mushroomRed, x, y, spot ? 240 : 196 + v, 40 + v * 0.4, 36 + v * 0.4);
        else if (stem) px(T.mushroomRed, x, y, 226 + v, 216 + v, 198 + v);
        else px(T.mushroomRed, x, y, 0, 0, 0, 0);
      }
  }
  // 55 — коричневый гриб
  {
    const rnd = mulberry32(508);
    for (let y = 0; y < TILE; y++)
      for (let x = 0; x < TILE; x++) {
        const v = (rnd() - 0.5) * 14;
        const cap = y >= 4 && y <= 9 && y >= 10 - Math.abs(x - 7.5) * 1.2;
        const stem = y > 9 && y <= 13 && x >= 6 && x <= 9;
        if (cap) px(T.mushroomBrown, x, y, 150 + v, 112 + v, 78 + v);
        else if (stem) px(T.mushroomBrown, x, y, 210 + v, 200 + v, 182 + v);
        else px(T.mushroomBrown, x, y, 0, 0, 0, 0);
      }
  }
  // 56 — паутина
  {
    const rnd = mulberry32(509);
    for (let y = 0; y < TILE; y++)
      for (let x = 0; x < TILE; x++) {
        const v = (rnd() - 0.5) * 16;
        const diag1 = Math.abs(x - y) <= 1;
        const diag2 = Math.abs(x + y - 15) <= 1;
        const ring = Math.abs(Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)) - 4) < 1.2;
        if (diag1 || diag2 || ring) px(T.cobweb, x, y, 224 + v, 224 + v, 228 + v);
        else px(T.cobweb, x, y, 0, 0, 0, 0);
      }
  }
  // 57 — тыква (бок)
  {
    const rnd = mulberry32(510);
    for (let y = 0; y < TILE; y++)
      for (let x = 0; x < TILE; x++) {
        const v = (rnd() - 0.5) * 16;
        const ridge = x % 4 === 0;
        px(T.pumpkinSide, x, y, 206 + v + (ridge ? -30 : 0), 116 + v * 0.7 + (ridge ? -20 : 0), 30 + v * 0.5);
      }
  }
  // 58 — тыква (верх со стеблем)
  {
    const rnd = mulberry32(511);
    for (let y = 0; y < TILE; y++)
      for (let x = 0; x < TILE; x++) {
        const v = (rnd() - 0.5) * 14;
        const stem = Math.abs(x - 7.5) < 2 && Math.abs(y - 7.5) < 2;
        px(T.pumpkinTop, x, y, stem ? 96 + v : 196 + v, stem ? 70 + v : 110 + v * 0.7, stem ? 40 + v : 26 + v * 0.5);
      }
  }
  // 59 — тыква (морда)
  {
    const rnd = mulberry32(512);
    for (let y = 0; y < TILE; y++)
      for (let x = 0; x < TILE; x++) {
        const v = (rnd() - 0.5) * 14;
        const eye = (Math.abs(x - 4.5) < 1.5 && y >= 5 && y <= 7) || (Math.abs(x - 10.5) < 1.5 && y >= 5 && y <= 7);
        const mouth = y >= 10 && y <= 11 && x >= 3 && x <= 12 && ((x + y) % 2 === 0);
        if (eye || mouth) px(T.pumpkinFace, x, y, 20 + v * 0.4, 12 + v * 0.3, 6);
        else {
          const ridge = x % 4 === 0;
          px(T.pumpkinFace, x, y, 206 + v + (ridge ? -30 : 0), 116 + v * 0.7 + (ridge ? -20 : 0), 30 + v * 0.5);
        }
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

// ---------- иконки предметов: инструменты и броня ----------
export type ItemIconKind =
  | "pickaxe" | "axe" | "shovel" | "sword"
  | "helmet" | "chest" | "legs" | "boots";

const MAT_COLORS: Record<number, { head: string; hi: string; lo: string }> = {
  1: { head: "#a8824c", hi: "#c9a266", lo: "#7d5f35" }, // дерево
  2: { head: "#9a9a9a", hi: "#c0c0c0", lo: "#6e6e6e" }, // камень
  3: { head: "#e0e0e0", hi: "#ffffff", lo: "#a4a4a4" }, // железо
  4: { head: "#f5d93f", hi: "#fff3a0", lo: "#b89a1e" }, // золото
  5: { head: "#4aedd9", hi: "#a6fff2", lo: "#22b3a0" }, // алмаз
};
// дубовая броня
const OAK = { head: "#b08a52", hi: "#d3b277", lo: "#7c5c33", out: "#4e3a1e" };

const toolIconCache = new Map<string, string>();

export function getToolIconDataURL(kind: ItemIconKind, tier: number): string {
  const key = `${kind}:${tier}`;
  const hit = toolIconCache.get(key);
  if (hit) return hit;
  const c = document.createElement("canvas");
  c.width = c.height = TILE;
  const ctx = c.getContext("2d")!;
  const col = MAT_COLORS[tier] ?? MAT_COLORS[1];
  const px = (x: number, y: number, color: string) => {
    if (x < 0 || y < 0 || x >= TILE || y >= TILE) return;
    ctx.fillStyle = color;
    ctx.fillRect(x, y, 1, 1);
  };
  const handleDiag = () => {
    for (let i = 0; i < 12; i++) {
      const x = 10 - Math.round(i * 0.75);
      const y = 3 + i;
      px(x, y, "#6d4c2a");
      px(x - 1, y, "#8a6238");
      px(x, y - 1, "#8a6238");
    }
  };

  if (kind === "pickaxe") {
    handleDiag();
    for (let x = 2; x <= 13; x++) {
      px(x, 1, col.head);
      px(x, 2, x <= 4 || x >= 11 ? col.lo : col.head);
    }
    for (let x = 4; x <= 11; x++) px(x, 0, col.hi);
    px(2, 3, col.lo); px(3, 3, col.head);
    px(13, 3, col.lo); px(12, 3, col.head);
    px(2, 4, col.lo); px(13, 4, col.lo);
  } else if (kind === "axe") {
    handleDiag();
    // лезвие — слева от верхушки рукояти
    for (let y = 0; y <= 4; y++) for (let x = 2; x <= 9; x++) {
      const edge = x === 2 || y === 0;
      const inner = x >= 8 && y >= 3;
      if (inner) continue;
      px(x, y, edge ? col.hi : x <= 3 ? col.lo : col.head);
    }
    px(10, 1, col.head); px(10, 2, col.lo);
    px(2, 5, col.lo); px(3, 5, col.head);
  } else if (kind === "shovel") {
    // вертикальная лопата
    for (let y = 1; y <= 5; y++) {
      const w = y <= 2 ? 2 : y <= 4 ? 2 : 1;
      for (let x = 7 - w + 1; x <= 8 + w - 1; x++) {
        px(x, y, x === 7 - w + 1 ? col.hi : x === 8 + w - 1 ? col.lo : col.head);
      }
    }
    px(7, 0, col.hi); px(8, 0, col.head);
    for (let y = 6; y <= 14; y++) {
      px(7, y, y % 2 ? "#6d4c2a" : "#8a6238");
      px(8, y, "#5f3f20");
    }
  } else if (kind === "sword") {
    // клинок
    for (let y = 0; y <= 8; y++) {
      px(7, y, y === 0 ? col.hi : col.head);
      px(8, y, col.lo);
    }
    px(7, 0, col.hi);
    // гарда, рукоять, навершие
    for (let x = 5; x <= 10; x++) px(x, 9, "#6d4c2a");
    px(5, 9, "#8a6238"); px(10, 9, "#5f3f20");
    for (let y = 10; y <= 12; y++) { px(7, y, "#8a6238"); px(8, y, "#6d4c2a"); }
    for (let x = 6; x <= 9; x++) px(x, 13, "#5f3f20");
  } else if (kind === "helmet") {
    const rows: [number, number, number][] = [[2, 5, 10], [3, 4, 11], [4, 3, 12], [5, 3, 12], [6, 3, 12], [7, 3, 12]];
    for (const [y, x0, x1] of rows)
      for (let x = x0; x <= x1; x++) {
        const border = x === x0 || x === x1 || y === 2 || y === 7;
        px(x, y, border ? (y === 2 ? OAK.hi : OAK.lo) : y === 3 ? OAK.hi : OAK.head);
      }
    for (let x = 4; x <= 11; x++) px(x, 8, OAK.out);
  } else if (kind === "chest") {
    // плечи и руки
    for (let y = 2; y <= 6; y++) {
      for (let x = 2; x <= 13; x++) {
        const inArms = y >= 3 && (x <= 3 || x >= 12);
        const inBody = x >= 4 && x <= 11 && y >= 2 && y <= 10;
        if (!inArms && !inBody) continue;
        const border = x === 2 || x === 13 || x === 4 || x === 11 || y === 2 || y === 10;
        px(x, y, border ? (y === 2 ? OAK.hi : OAK.lo) : OAK.head);
      }
    }
    for (let y = 7; y <= 10; y++) for (let x = 4; x <= 11; x++) {
      const border = x === 4 || x === 11 || y === 10;
      px(x, y, border ? OAK.lo : OAK.head);
    }
    for (let x = 4; x <= 11; x++) px(x, 11, OAK.out);
    px(7, 4, OAK.hi); px(8, 4, OAK.hi);
  } else if (kind === "legs") {
    for (let x = 4; x <= 11; x++) px(x, 2, OAK.hi);
    for (let y = 3; y <= 12; y++) {
      for (let x = 4; x <= 6; x++) px(x, y, x === 4 || x === 6 || y === 12 ? OAK.lo : y === 3 ? OAK.head : OAK.head);
      for (let x = 9; x <= 11; x++) px(x, y, x === 9 || x === 11 || y === 12 ? OAK.lo : OAK.head);
    }
    for (let x = 4; x <= 11; x++) px(x, 3, x === 7 || x === 8 ? OAK.out : OAK.head);
  } else if (kind === "boots") {
    // левый ботинок
    for (let y = 8; y <= 12; y++) for (let x = 3; x <= 6; x++) {
      const border = x === 3 || x === 6 || y === 8 || y === 12;
      px(x, y, border ? (y === 8 ? OAK.hi : OAK.lo) : OAK.head);
    }
    for (let x = 2; x <= 3; x++) { px(x, 11, OAK.head); px(x, 12, OAK.lo); }
    // правый ботинок
    for (let y = 8; y <= 12; y++) for (let x = 9; x <= 12; x++) {
      const border = x === 9 || x === 12 || y === 8 || y === 12;
      px(x, y, border ? (y === 8 ? OAK.hi : OAK.lo) : OAK.head);
    }
    for (let x = 12; x <= 13; x++) { px(x, 11, OAK.head); px(x, 12, OAK.lo); }
  }
  const url = c.toDataURL();
  toolIconCache.set(key, url);
  return url;
}

// ---------- иконки еды ----------
const foodIconCache = new Map<number, string>();

/** kind: 0 яблоко · 1 свинина · 2 говядина · 3 курятина */
export function getFoodIconDataURL(kind: number): string {
  const hit = foodIconCache.get(kind);
  if (hit) return hit;
  const c = document.createElement("canvas");
  c.width = c.height = TILE;
  const ctx = c.getContext("2d")!;
  const px = (x: number, y: number, color: string) => {
    if (x < 0 || y < 0 || x >= TILE || y >= TILE) return;
    ctx.fillStyle = color;
    ctx.fillRect(x, y, 1, 1);
  };
  const blob = (cx: number, cy: number, r: number, color: string) => {
    for (let y = -r; y <= r; y++)
      for (let x = -r; x <= r; x++)
        if (x * x + y * y <= r * r + r * 0.6) px(cx + x, cy + y, color);
  };
  if (kind === 0) {
    // яблоко
    blob(8, 9, 5, "#d1352a");
    blob(6, 8, 3, "#e8564a");
    px(5, 7, "#ff9a8a");
    px(7, 4, "#6d4c2a"); px(7, 3, "#6d4c2a");
    px(8, 3, "#4a9a34"); px(9, 2, "#5cb444"); px(10, 2, "#4a9a34");
  } else if (kind === 1) {
    // свиная отбивная с косточкой
    blob(6, 6, 3, "#f2e4d6");
    px(4, 4, "#ffffff"); px(8, 4, "#ffffff");
    blob(9, 9, 5, "#e89090");
    blob(8, 8, 3, "#f2a8a0");
    px(7, 7, "#f8c8c0");
    px(12, 12, "#c96a68"); px(11, 13, "#c96a68");
  } else if (kind === 2) {
    // стейк
    for (let y = 4; y <= 13; y++)
      for (let x = 3; x <= 13; x++) {
        const edge = x === 3 || x === 13 || y === 4 || y === 13;
        if ((x - 8) * (x - 8) * 0.8 + (y - 8.5) * (y - 8.5) < 26)
          px(x, y, edge ? "#f0d8c0" : "#a03828");
      }
    px(6, 7, "#c86050"); px(9, 9, "#c86050"); px(7, 11, "#c86050"); px(10, 7, "#c86050");
    px(8, 8, "#e0a090");
  } else if (kind === 13 || kind === 14) {
    // рыба (13 сырая, 14 жареная)
    const body = kind === 13 ? "#5a86c8" : "#c89858";
    const belly = kind === 13 ? "#9ab8e0" : "#e0c090";
    const tail = kind === 13 ? "#4a70b0" : "#b08048";
    for (let y = 6; y <= 11; y++)
      for (let x = 4; x <= 12; x++) {
        const d = Math.abs(y - 8.5);
        if (d < 2.6 - Math.abs(x - 8) * 0.15) px(x, y, y >= 10 ? belly : body);
      }
    px(3, 7, tail); px(3, 8, tail); px(3, 9, tail); px(2, 6, tail); px(2, 10, tail);
    px(12, 7, "#1a1a1a");
    px(8, 5, tail); px(9, 5, tail);
  } else {
    // куриная ножка
    blob(9, 7, 4, "#c89858");
    blob(8, 6, 2, "#dcb070");
    px(7, 5, "#e8c890");
    for (let i = 0; i < 4; i++) px(5 - i, 10 + i, "#f2ecdc");
    px(3, 14, "#ffffff"); px(2, 13, "#ffffff"); px(4, 14, "#ffffff"); px(2, 14, "#e0d8c8");
  }
  const url = c.toDataURL();
  foodIconCache.set(kind, url);
  return url;
}

// ---------- трещины разрушения (5 стадий) ----------
const crackCache = new Map<number, HTMLCanvasElement>();

export function getCrackCanvas(stage: number): HTMLCanvasElement {
  const hit = crackCache.get(stage);
  if (hit) return hit;
  const c = document.createElement("canvas");
  c.width = c.height = TILE;
  const ctx = c.getContext("2d")!;
  ctx.clearRect(0, 0, TILE, TILE);
  const rnd = mulberry32(777 + stage * 31);
  const cracks = 2 + stage * 2;
  for (let k = 0; k < cracks; k++) {
    let x = Math.floor(rnd() * TILE);
    let y = Math.floor(rnd() * TILE);
    const steps = 4 + stage * 3 + Math.floor(rnd() * 4);
    for (let s = 0; s < steps; s++) {
      ctx.fillStyle = rnd() < 0.3 ? "rgba(0,0,0,0.75)" : "rgba(20,18,16,0.6)";
      ctx.fillRect(x, y, 1, 1);
      if (stage >= 2 && rnd() < 0.4) ctx.fillRect(x + 1, y, 1, 1);
      const d = Math.floor(rnd() * 4);
      x += d === 0 ? 1 : d === 1 ? -1 : 0;
      y += d === 2 ? 1 : d === 3 ? -1 : 0;
      x = (x + TILE) % TILE;
      y = (y + TILE) % TILE;
    }
  }
  if (stage >= 3) {
    ctx.fillStyle = "rgba(0,0,0,0.4)";
    for (let i = 0; i < TILE; i++) {
      if (rnd() < 0.5) ctx.fillRect(i, 0, 1, 1);
      if (rnd() < 0.5) ctx.fillRect(i, TILE - 1, 1, 1);
      if (rnd() < 0.5) ctx.fillRect(0, i, 1, 1);
      if (rnd() < 0.5) ctx.fillRect(TILE - 1, i, 1, 1);
    }
  }
  crackCache.set(stage, c);
  return c;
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

// ---------- иконки особых предметов ----------
export type SpecialIconKind = "feather" | "pearl" | "elytra";
const specialIconCache = new Map<string, string>();

export function getSpecialIconDataURL(kind: SpecialIconKind): string {
  const hit = specialIconCache.get(kind);
  if (hit) return hit;
  const c = document.createElement("canvas");
  c.width = c.height = TILE;
  const ctx = c.getContext("2d")!;
  const px = (x: number, y: number, color: string) => {
    if (x < 0 || y < 0 || x >= TILE || y >= TILE) return;
    ctx.fillStyle = color;
    ctx.fillRect(x, y, 1, 1);
  };
  if (kind === "feather") {
    for (let i = 0; i < 12; i++) {
      const x = 13 - i, y = 3 + i;
      px(x, y, "#f4f0e6");
      if (i < 9) { px(x - 1, y, "#e8e2d4"); px(x, y - 1, "#e8e2d4"); }
      if (i < 6) px(x - 2, y, "#dcd6c6");
    }
    for (let i = 0; i < 12; i++) px(13 - i, 3 + i, i < 10 ? "#cfc9ba" : "#b8b2a2");
    px(2, 14, "#b8b2a2"); px(1, 15, "#a8a294");
  } else if (kind === "pearl") {
    const cx = 8, cy = 8;
    for (let y = -6; y <= 6; y++)
      for (let x = -6; x <= 6; x++) {
        const d = Math.sqrt(x * x + y * y);
        if (d > 6.2) continue;
        const shade = Math.max(0, 1 - d / 7);
        const g = Math.floor(90 + shade * 100);
        px(cx + x, cy + y, `rgb(${Math.floor(40 + shade * 60)},${g},${Math.floor(110 + shade * 80)})`);
      }
    px(5, 5, "#b6f0c8"); px(6, 5, "#8fd8a8"); px(5, 6, "#8fd8a8");
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      px(cx + Math.round(Math.cos(a) * 4), cy + Math.round(Math.sin(a) * 4), "rgba(180,240,200,0.5)");
    }
  } else {
    // элитры: два серо-белых крыла
    for (let w = 0; w < 2; w++) {
      const bx = w === 0 ? 1 : 8;
      for (let i = 0; i < 6; i++) {
        const len = 7 - Math.floor(i / 2);
        for (let j = 0; j < len; j++) {
          const edge = j === 0 || j === len - 1 || i === 0;
          px(bx + (w === 0 ? 6 - j : j), 3 + i, edge ? "#8a8478" : "#c9c2b4");
        }
      }
      px(bx + (w === 0 ? 6 : 0), 10, "#8a8478");
      px(bx + (w === 0 ? 5 : 1), 11, "#6e6a60");
    }
  }
  const url = c.toDataURL();
  specialIconCache.set(kind, url);
  return url;
}
