import {
  AIR, BEDROCK, BIRCH_LOG, BLOCKS, CACTUS, CAULDRON, CHEST, CHISELED_STONE_BRICK, CLAY,
  COAL, COBBLE, COBWEB, CRAFTING_TABLE, DARK_PLANKS, DIAMOND_ORE, DIRT, DOOR_BOT, DOOR_TOP,
  FENCE, GLASS, GLOWSTONE, GOLD_ORE, GRASS, GRAVEL, IRON_BARS, IRON_ORE, LEAVES,
  LILY_PAD, LOG, MOSSY_STONE_BRICK, MUSHROOM_BROWN, MUSHROOM_RED, PLANKS, PUMPKIN,
  RAIL, SAND, SANDSTONE, SNOW, SPRUCE_LEAVES, STONE, STONE_BRICK, SWAMP_GRASS, WATER,
  type WorldType,
} from "./blocks";
import {
  APPLE, COOKED_BEEF, DIAMOND, ENDER_PEARL, FEATHER, GOLD_INGOT, IRON_INGOT,
  makeArmor, makeTool, ARMOR_IDS,
  type Slot, type Stack,
} from "./inventory";

export const CHUNK = 16;
export const SEA_LEVEL = 16;
const SY = 48;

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

export function hashSeed(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

function hash3(x: number, y: number, z: number, seed: number): number {
  let h = (seed ^ Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1440662683)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}
function hash2(x: number, z: number, seed: number): number {
  return hash3(x, 131, z, seed);
}
const sm = (t: number) => t * t * (3 - 2 * t);
function noise3(x: number, y: number, z: number, seed: number): number {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = sm(x - xi), yf = sm(y - yi), zf = sm(z - zi);
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  const c = (i: number, j: number, k: number) => hash3(xi + i, yi + j, zi + k, seed);
  return lerp(
    lerp(lerp(c(0, 0, 0), c(1, 0, 0), xf), lerp(c(0, 1, 0), c(1, 1, 0), xf), yf),
    lerp(lerp(c(0, 0, 1), c(1, 0, 1), xf), lerp(c(1, 1, 1), c(1, 1, 1), xf), yf),
    zf,
  );
}
/** Фрактальный шум (fBm) на основе hash3 */
function fbm(x: number, z: number, seed: number, octaves: number): number {
  let v = 0, amp = 0.5, f = 1, tot = 0;
  for (let i = 0; i < octaves; i++) {
    v += amp * noise3(x * f, 7.3, z * f, seed + i * 101);
    tot += amp;
    amp *= 0.5;
    f *= 2;
  }
  return v / tot;
}
/** «Хребтовый» шум — для гор */
function ridge(x: number, z: number, seed: number): number {
  let v = 0, amp = 0.5, f = 1, tot = 0;
  for (let i = 0; i < 4; i++) {
    const n = noise3(x * f, 3.7, z * f, seed + 500 + i * 77);
    v += amp * (1 - Math.abs(n * 2 - 1));
    tot += amp;
    amp *= 0.5;
    f *= 2;
  }
  return v / tot;
}

// ---------- биомы ----------
const B_PLAINS = 0;
const B_FOREST = 1;
const B_TAIGA = 2;
const B_SNOWY = 3;
const B_DESERT = 4;
const B_SWAMP = 5;

interface Preset { base: number; amp: number; ridge: number }
const PRESETS: Record<WorldType, Preset> = {
  classic: { base: 17.5, amp: 10, ridge: 0.1 },
  islands: { base: 18, amp: 9, ridge: 0 },
  mountains: { base: 21, amp: 15, ridge: 0.55 },
  plains: { base: 18, amp: 4, ridge: 0 },
};

type Noise2D = (x: number, y: number) => number;
/** Простой детерминированный 2D-шум из hash3 */
function makeNoise(seed: number): Noise2D {
  return (x: number, z: number) => {
    const xi = Math.floor(x), zi = Math.floor(z);
    const xf = sm(x - xi), zf = sm(z - zi);
    const a = hash2(xi, zi, seed), b = hash2(xi + 1, zi, seed);
    const c = hash2(xi, zi + 1, seed), d = hash2(xi + 1, zi + 1, seed);
    return a + (b - a) * xf + (c - a) * zf + (a - b - c + d) * xf * zf;
  };
}

export class World {
  sy = SY;
  type: WorldType;
  seed: number;

  private chunks = new Map<string, Uint8Array>();
  private chunkEdits = new Map<string, Map<number, number>>();
  /** уровни текущей воды: 0 — исток, 1..7 — поток, 8 — водопад */
  private waterLvl = new Map<string, number>();
  private heights = new Map<string, number>();
  private biomeCache = new Map<string, number>();
  private skyCache = new Map<string, number>();

  /** точки интереса: деревни, хижины ведьм, данжи (для спавна мобов) */
  pois: { kind: "village" | "hut" | "dungeon"; x: number; y: number; z: number }[] = [];
  private poiKeys = new Set<string>();
  /** содержимое сундуков по координатам */
  private chestData = new Map<string, Slot[]>();

  private nElev: Noise2D;
  private nRidge: Noise2D;
  private nTemp: Noise2D;
  private nHum: Noise2D;
  private nIsle: Noise2D;
  private P: Preset;

  constructor(type: WorldType, seedInput: number | string) {
    this.type = type;
    this.seed =
      typeof seedInput === "string"
        ? seedInput.trim() ? hashSeed(seedInput) : Math.floor(Math.random() * 1e9)
        : seedInput >>> 0;
    this.nElev = makeNoise(this.seed ^ 0x1111);
    this.nRidge = makeNoise(this.seed ^ 0x2222);
    this.nTemp = makeNoise(this.seed ^ 0x3333);
    this.nHum = makeNoise(this.seed ^ 0x4444);
    this.nIsle = makeNoise(this.seed ^ 0x5555);
    this.P = PRESETS[type];
  }

  // ---------- базовые ----------
  private chunkKey(cx: number, cz: number) { return cx + "," + cz; }
  private colKey(x: number, z: number) { return x + "," + z; }
  private wkey(x: number, y: number, z: number) { return x + "," + y + "," + z; }
  private cidx(lx: number, y: number, lz: number) { return (y * 16 + lz) * 16 + lx; }

  chunkAt(cx: number, cz: number): Uint8Array {
    const key = this.chunkKey(cx, cz);
    let c = this.chunks.get(key);
    if (!c) {
      c = new Uint8Array(16 * SY * 16);
      // регистрируем ДО генерации: деревья и структуры читают соседние чанки,
      // а те могут читать обратно — без ранней регистрации была бесконечная рекурсия
      this.chunks.set(key, c);
      this.genChunk(cx, cz, c);
      // ограничение памяти: выкидываем самый старый чанк (правки сохранятся отдельно)
      if (this.chunks.size > 1600) {
        const first = this.chunks.keys().next().value;
        if (first !== undefined && first !== key) this.chunks.delete(first);
      }
    }
    return c;
  }

  get(x: number, y: number, z: number): number {
    if (y < 0) return BEDROCK;
    if (y >= SY) return AIR;
    const cx = x >> 4, cz = z >> 4;
    const c = this.chunkAt(cx, cz);
    return c[this.cidx(x & 15, y, z & 15)];
  }

  /** запись блока игроком (с правкой для сохранения) */
  set(x: number, y: number, z: number, id: number) {
    if (y < 1 || y >= SY) return;
    const cx = x >> 4, cz = z >> 4;
    const c = this.chunkAt(cx, cz);
    c[this.cidx(x & 15, y, z & 15)] = id;
    const key = this.chunkKey(cx, cz);
    let em = this.chunkEdits.get(key);
    if (!em) { em = new Map(); this.chunkEdits.set(key, em); }
    em.set(this.cidx(x & 15, y, z & 15), id);
    this.skyCache.delete(this.colKey(x, z));
  }

  /** применить сохранённые правки игрока */
  applyEdits(list: [number, number, number, number][]) {
    for (const [x, y, z, id] of list) this.set(x, y, z, id);
  }

  serializeEdits(): [number, number, number, number][] {
    const out: [number, number, number, number][] = [];
    for (const [key, em] of this.chunkEdits) {
      const [cx, cz] = key.split(",").map(Number);
      for (const [li, id] of em) {
        const y = Math.floor(li / 256);
        const rest = li - y * 256;
        const lz = Math.floor(rest / 16);
        const lx = rest - lz * 16;
        out.push([(cx << 4) + lx, y, (cz << 4) + lz, id]);
      }
    }
    return out;
  }

  // ---------- вода ----------
  waterLevel(x: number, y: number, z: number): number {
    return this.waterLvl.get(this.wkey(x, y, z)) ?? 0;
  }
  setWaterLevel(x: number, y: number, z: number, lv: number) {
    this.waterLvl.set(this.wkey(x, y, z), lv);
  }
  removeWaterLevel(x: number, y: number, z: number) {
    this.waterLvl.delete(this.wkey(x, y, z));
  }
  serializeWater(): [number, number, number, number][] {
    const out: [number, number, number, number][] = [];
    for (const [key, lv] of this.waterLvl) {
      const [x, y, z] = key.split(",").map(Number);
      out.push([x, y, z, lv]);
    }
    return out;
  }
  loadWater(list: [number, number, number, number][]) {
    this.waterLvl.clear();
    for (const [x, y, z, lv] of list) this.waterLvl.set(this.wkey(x, y, z), lv);
  }

  // ---------- сундуки ----------
  chestGet(x: number, y: number, z: number): Slot[] | undefined {
    return this.chestData.get(this.wkey(x, y, z));
  }
  chestSet(x: number, y: number, z: number, items: Slot[]) {
    this.chestData.set(this.wkey(x, y, z), items);
  }
  chestRemove(x: number, y: number, z: number) {
    this.chestData.delete(this.wkey(x, y, z));
  }
  serializeChests(): [number, number, number, Slot[]][] {
    const out: [number, number, number, Slot[]][] = [];
    for (const [key, items] of this.chestData) {
      const [x, y, z] = key.split(",").map(Number);
      out.push([x, y, z, items]);
    }
    return out;
  }
  loadChests(list: [number, number, number, Slot[]][]) {
    this.chestData.clear();
    for (const [x, y, z, items] of list) this.chestData.set(this.wkey(x, y, z), items);
  }

  /** Детерминированно наполнить сундук лутом (только если его ещё нет) */
  private seedChest(x: number, y: number, z: number, table: "dungeon" | "hut" | "village", salt: number) {
    const key = this.wkey(x, y, z);
    if (this.chestData.has(key)) return;
    const rnd = mulberry32(hash3(x, y, z, salt));
    const items: Slot[] = new Array(27).fill(null);
    const pool: { s: Stack; w: number }[] =
      table === "dungeon"
        ? [
            { s: { id: IRON_INGOT, n: 2 + Math.floor(rnd() * 4) }, w: 10 },
            { s: { id: GOLD_INGOT, n: 1 + Math.floor(rnd() * 3) }, w: 6 },
            { s: { id: DIAMOND, n: 1 }, w: 3 },
            { s: { id: APPLE, n: 1 + Math.floor(rnd() * 3) }, w: 8 },
            { s: { id: COOKED_BEEF, n: 1 + Math.floor(rnd() * 3) }, w: 6 },
            { s: { id: ENDER_PEARL, n: 1 }, w: 4 },
            { s: { id: GLOWSTONE, n: 2 + Math.floor(rnd() * 4) }, w: 5 },
            { s: makeTool("sword", 2), w: 4 },
            { s: makeTool("pickaxe", 2), w: 4 },
            { s: makeArmor(ARMOR_IDS.chest), w: 3 },
          ]
        : table === "hut"
        ? [
            { s: { id: FEATHER, n: 2 + Math.floor(rnd() * 3) }, w: 8 },
            { s: { id: GLOWSTONE, n: 2 + Math.floor(rnd() * 5) }, w: 8 },
            { s: { id: ENDER_PEARL, n: 1 }, w: 5 },
            { s: { id: APPLE, n: 1 + Math.floor(rnd() * 3) }, w: 6 },
            { s: makeTool("sword", 1), w: 3 },
          ]
        : [
            { s: { id: APPLE, n: 2 + Math.floor(rnd() * 3) }, w: 8 },
            { s: { id: COOKED_BEEF, n: 1 + Math.floor(rnd() * 2) }, w: 6 },
            { s: { id: IRON_INGOT, n: 1 + Math.floor(rnd() * 2) }, w: 5 },
            { s: { id: FEATHER, n: 1 + Math.floor(rnd() * 3) }, w: 5 },
            { s: { id: PLANKS, n: 4 + Math.floor(rnd() * 8) }, w: 6 },
          ];
    const total = pool.reduce((a, p) => a + p.w, 0);
    const count = table === "dungeon" ? 5 + Math.floor(rnd() * 3) : 3 + Math.floor(rnd() * 3);
    const used = new Set<number>();
    for (let i = 0; i < count; i++) {
      let roll = rnd() * total;
      let pick = pool[0];
      for (const p of pool) { roll -= p.w; if (roll <= 0) { pick = p; break; } }
      let slot = Math.floor(rnd() * 27);
      for (let k = 0; k < 27 && used.has(slot); k++) slot = (slot + 1) % 27;
      if (used.has(slot)) continue;
      used.add(slot);
      items[slot] = { ...pick.s };
    }
    this.chestData.set(key, items);
  }

  // ---------- рельеф и биомы ----------
  /** высота поверхности (Y верхнего твёрдого блока) */
  heightAt(x: number, z: number): number {
    const key = this.colKey(x, z);
    const hit = this.heights.get(key);
    if (hit !== undefined) return hit;

    const e = fbm(x * 0.011, z * 0.011, this.seed, 5);
    const r = ridge(x * 0.013, z * 0.013, this.seed);
    const P = this.P;
    let h = P.base + (e - 0.5) * 2 * P.amp + (r - 0.5) * 2 * P.amp * P.ridge * 2.2;
    if (this.type === "islands") {
      const isle = fbm(x * 0.02, z * 0.02, this.seed ^ 0x777, 3);
      const mask = smooth(0.38, 0.62, isle);
      h = SEA_LEVEL - 6 + mask * (h - (SEA_LEVEL - 6) + 8);
    }
    // болото: плоская низина у уровня моря с заводями
    const t = fbm(x * 0.006, z * 0.006, this.seed ^ 0xa1, 3);
    const m = fbm(x * 0.007, z * 0.007, this.seed ^ 0xb2, 3);
    if (!(t > 0.63 && m < 0.45) && !(t < 0.3) && t < 0.58 && m > 0.7) {
      h = h * 0.3 + (SEA_LEVEL + 0.4) * 0.7;
    }
    const hi = Math.max(2, Math.min(SY - 12, Math.floor(h)));
    this.heights.set(key, hi);
    return hi;
  }

  biomeAt(x: number, z: number): number {
    const key = this.colKey(x, z);
    const hit = this.biomeCache.get(key);
    if (hit !== undefined) return hit;
    const t = fbm(x * 0.006, z * 0.006, this.seed ^ 0xa1, 3);
    const m = fbm(x * 0.007, z * 0.007, this.seed ^ 0xb2, 3);
    let b: number;
    if (t > 0.63 && m < 0.45) b = B_DESERT;
    else if (t < 0.3) b = m > 0.5 ? B_TAIGA : B_SNOWY;
    else if (t < 0.58 && m > 0.7) b = B_SWAMP;
    else b = m > 0.52 ? B_FOREST : B_PLAINS;
    this.biomeCache.set(key, b);
    return b;
  }

  /** Y, начиная с которого колонка открыта небу (первый воздух над рельефом) */
  skyAt(x: number, z: number): number {
    const key = this.colKey(x, z);
    const hit = this.skyCache.get(key);
    if (hit !== undefined) return hit;
    let y = SY - 1;
    while (y > 0) {
      const id = this.get(x, y, z);
      if (id !== AIR && id !== LEAVES && id !== SPRUCE_LEAVES && id !== WATER) break;
      y--;
    }
    const v = y + 1;
    this.skyCache.set(key, v);
    return v;
  }

  /** Y верхнего блока воды в колонке (-1, если воды нет) */
  topWater(x: number, z: number): number {
    for (let y = SY - 1; y >= 0; y--) {
      const id = this.get(x, y, z);
      if (id === WATER) return y;
      if (id !== AIR && id !== LEAVES && id !== SPRUCE_LEAVES) break;
    }
    return -1;
  }

  /** Высота верхнего твёрдого блока в колонке (для спавна) */
  topSolid(x: number, z: number): number {
    for (let y = SY - 1; y >= 0; y--) {
      const id = this.get(x, y, z);
      if (BLOCKS[id]?.solid) return y;
    }
    return 0;
  }

  // ---------- генерация чанка ----------
  private genChunk(cx: number, cz: number, data: Uint8Array) {
    const x0 = cx << 4, z0 = cz << 4;
    const w = (x: number, y: number, z: number, id: number) => {
      const lx = (x | 0) - x0, lz = (z | 0) - z0, iy = y | 0;
      if (lx < 0 || lx > 15 || lz < 0 || lz > 15 || iy < 0 || iy >= SY) return;
      data[this.cidx(lx, iy, lz)] = id;
    };
    const read = (x: number, y: number, z: number) => {
      const lx = x - x0, lz = z - z0;
      if (lx < 0 || lx > 15 || lz < 0 || lz > 15 || y < 0 || y >= SY) return this.get(x, y, z);
      return data[this.cidx(lx, y, lz)];
    };

    // рельеф + биомы
    for (let lx = 0; lx < 16; lx++) {
      for (let lz = 0; lz < 16; lz++) {
        const x = x0 + lx, z = z0 + lz;
        const gh = this.heightAt(x, z);
        const biome = this.biomeAt(x, z);
        for (let y = 0; y <= gh; y++) {
          let id: number;
          if (y === 0) id = BEDROCK;
          else if (y === gh) {
            if (biome === B_DESERT) id = SAND;
            else if (biome === B_SNOWY || biome === B_TAIGA) id = gh <= SEA_LEVEL ? SAND : SNOW;
            else if (biome === B_SWAMP) id = gh <= SEA_LEVEL ? DIRT : SWAMP_GRASS;
            else id = gh <= SEA_LEVEL ? SAND : GRASS;
          } else if (y >= gh - 3) {
            if (biome === B_DESERT) id = y >= gh - 2 ? SAND : SANDSTONE;
            else if (gh <= SEA_LEVEL) id = SAND;
            else id = DIRT;
          } else {
            id = STONE;
          }
          w(x, y, z, id);
        }
        // вода
        if (gh < SEA_LEVEL) {
          for (let y = gh + 1; y <= SEA_LEVEL; y++) w(x, y, z, WATER);
        }
        // пляжный песок у воды
        if (gh > SEA_LEVEL && gh <= SEA_LEVEL + 1 && biome !== B_DESERT && biome !== B_SWAMP) {
          w(x, gh, z, SAND);
          w(x, gh - 1, z, SAND);
        }
        // болото: кувшинки на воде, грибы на земле
        if (biome === B_SWAMP) {
          if (gh < SEA_LEVEL && hash2(x, z, this.seed ^ 0xf1) < 0.3) w(x, SEA_LEVEL + 1, z, LILY_PAD);
          else if (gh > SEA_LEVEL) {
            const mr = hash2(x, z, this.seed ^ 0xf2);
            if (mr < 0.05) w(x, gh + 1, z, MUSHROOM_RED);
            else if (mr < 0.1) w(x, gh + 1, z, MUSHROOM_BROWN);
          }
        }
      }
    }

    // пещеры (3D-шум)
    for (let lx = 0; lx < 16; lx++) {
      for (let lz = 0; lz < 16; lz++) {
        const x = x0 + lx, z = z0 + lz;
        const gh = this.heightAt(x, z);
        for (let y = 2; y < gh - 1; y++) {
          const thr = y < 12 ? 0.72 : 0.78;
          if (noise3(x * 0.09, y * 0.11, z * 0.09, this.seed ^ 0xc4) > thr) {
            const cur = read(x, y, z);
            if (cur !== BEDROCK && cur !== WATER) w(x, y, z, AIR);
          }
        }
      }
    }

    // руды и карманы (детерминированные по колонке)
    for (let lx = 0; lx < 16; lx++) {
      for (let lz = 0; lz < 16; lz++) {
        const x = x0 + lx, z = z0 + lz;
        const gh = this.heightAt(x, z);
        for (let y = 1; y < gh - 3; y++) {
          if (read(x, y, z) !== STONE) continue;
          const roll = hash3(x, y, z, this.seed ^ 0xd5);
          if (roll < 0.011 && y < 9) w(x, y, z, DIAMOND_ORE);
          else if (roll < 0.024 && y < 14) w(x, y, z, GOLD_ORE);
          else if (roll < 0.046 && y < 26) w(x, y, z, IRON_ORE);
          else if (roll < 0.075) w(x, y, z, COAL);
          else if (roll > 0.985) w(x, y, z, GRAVEL);
        }
        // глина на дне водоёмов
        if (gh <= SEA_LEVEL && gh > 2 && hash2(x, z, this.seed ^ 0xe6) < 0.1) {
          w(x, gh, z, CLAY);
        }
      }
    }

    // деревья (сетка с джиттером — лес проходимый)
    this.plantTrees(cx, cz, w);

    // структуры (детерминированные — каждый чанк пишет только свою часть)
    this.genStructures(cx, cz, w);

    // правки игрока поверх генерации
    const em = this.chunkEdits.get(this.chunkKey(cx, cz));
    if (em) for (const [li, id] of em) data[li] = id;
  }

  /** Деревья: не более одного на ячейку сетки, детерминированно */
  private plantTrees(cx: number, cz: number, w: (x: number, y: number, z: number, id: number) => void) {
    // ячейки 4×4 чанка; дерево в каждой ячейке с вероятностью по биому.
    // Диапазон расширен на 1 ячейку, чтобы кроны деревьев у границы чанка
    // дорисовывались соседним чанком (иначе листва обрезается по границе).
    const gx0 = ((cx * 16) >> 2) - 1, gz0 = ((cz * 16) >> 2) - 1;
    const gx1 = ((cx * 16 + 15) >> 2) + 1, gz1 = ((cz * 16 + 15) >> 2) + 1;
    const salt = this.seed ^ 0xf7;
    for (let gx = gx0; gx <= gx1; gx++) {
      for (let gz = gz0; gz <= gz1; gz++) {
        const r = hash2(gx, gz, salt);
        const jx = (gx << 2) + 1 + Math.floor(hash2(gx, gz, salt ^ 1) * 2);
        const jz = (gz << 2) + 1 + Math.floor(hash2(gx, gz, salt ^ 2) * 2);
        const biome = this.biomeAt(jx, jz);
        let prob = 0;
        if (biome === B_FOREST) prob = 0.5;
        else if (biome === B_TAIGA) prob = 0.42;
        else if (biome === B_PLAINS) prob = 0.07;
        else if (biome === B_SNOWY) prob = 0.1;
        else if (biome === B_SWAMP) prob = 0.3;
        if (r >= prob) continue;
        const gh = this.heightAt(jx, jz);
        if (gh <= SEA_LEVEL || gh > SY - 14) continue;
        const top = this.get(jx, gh, jz);
        const kind = hash2(gx, gz, salt ^ 3);
        if (biome === B_SWAMP) {
          if (top !== SWAMP_GRASS && top !== DIRT && top !== GRASS) continue;
          this.treeSwamp(jx, gh, jz, w);
        } else if (biome === B_TAIGA || (biome === B_SNOWY && kind < 0.7)) {
          if (top !== SNOW && top !== GRASS) continue;
          this.treeSpruce(jx, gh, jz, w);
        } else if (biome === B_FOREST) {
          if (top !== GRASS) continue;
          if (kind < 0.25) this.treeBigOak(jx, gh, jz, w);
          else if (kind < 0.5) this.treeBirch(jx, gh, jz, w);
          else this.treeOak(jx, gh, jz, w);
        } else {
          if (top !== GRASS && top !== SNOW) continue;
          if (kind < 0.7) this.treeOak(jx, gh, jz, w);
          else this.treeBirch(jx, gh, jz, w);
        }
      }
    }
    // кактусы в пустыне
    if (this.biomeAt(cx * 16 + 8, cz * 16 + 8) === B_DESERT) {
      for (let i = 0; i < 3; i++) {
        const x = cx * 16 + Math.floor(hash3(cx, i, cz, salt ^ 4) * 16);
        const z = cz * 16 + Math.floor(hash3(cz, i, cx, salt ^ 5) * 16);
        const gh = this.heightAt(x, z);
        if (gh <= SEA_LEVEL || this.get(x, gh, z) !== SAND) continue;
        const h = 1 + Math.floor(hash2(x, z, salt ^ 6) * 3);
        for (let y = 1; y <= h; y++) w(x, gh + y, z, CACTUS);
      }
    }
  }

  private blob(x: number, y: number, z: number, r: number, id: number, w: (x: number, y: number, z: number, id: number) => void, skipSolid = true) {
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++)
        for (let dz = -r; dz <= r; dz++) {
          if (dx * dx + dy * dy + dz * dz > r * r + r * 0.6) continue;
          const tx = x + dx, ty = y + dy, tz = z + dz;
          if (skipSolid && BLOCKS[this.get(tx, ty, tz)]?.solid && this.get(tx, ty, tz) !== LEAVES && this.get(tx, ty, tz) !== SPRUCE_LEAVES) continue;
          w(tx, ty, tz, id);
        }
  }

  private treeOak(x: number, gh: number, z: number, w: (x: number, y: number, z: number, id: number) => void) {
    const h = 4 + Math.floor(hash2(x, z, this.seed ^ 0x1a) * 2);
    for (let y = gh + 1; y <= gh + h; y++) w(x, y, z, LOG);
    this.blob(x, gh + h, z, 2, LEAVES, w);
    this.blob(x, gh + h + 1, z, 1, LEAVES, w);
  }

  private treeBigOak(x: number, gh: number, z: number, w: (x: number, y: number, z: number, id: number) => void) {
    const h = 6 + Math.floor(hash2(x, z, this.seed ^ 0x2b) * 2);
    for (let y = gh + 1; y <= gh + h; y++) {
      w(x, y, z, LOG);
      w(x + 1, y, z, LOG);
      w(x, y, z + 1, LOG);
      w(x + 1, y, z + 1, LOG);
    }
    this.blob(x, gh + h, z, 3, LEAVES, w);
    this.blob(x + 1, gh + h + 1, z, 2, LEAVES, w);
    this.blob(x, gh + h + 2, z + 1, 1, LEAVES, w);
  }

  private treeBirch(x: number, gh: number, z: number, w: (x: number, y: number, z: number, id: number) => void) {
    const h = 5 + Math.floor(hash2(x, z, this.seed ^ 0x3c) * 2);
    for (let y = gh + 1; y <= gh + h; y++) w(x, y, z, BIRCH_LOG);
    this.blob(x, gh + h, z, 2, LEAVES, w);
    this.blob(x, gh + h + 1, z, 1, LEAVES, w);
  }

  /** Болотное дерево: раскидистый дуб с висящими лианами */
  private treeSwamp(x: number, gh: number, z: number, w: (x: number, y: number, z: number, id: number) => void) {
    const h = 5 + Math.floor(hash2(x, z, this.seed ^ 0x5e) * 2);
    for (let y = gh + 1; y <= gh + h; y++) w(x, y, z, LOG);
    this.blob(x, gh + h, z, 2, LEAVES, w);
    this.blob(x, gh + h + 1, z, 2, LEAVES, w);
    // лианы: свисающая листва под кроной
    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -2; dz <= 2; dz++) {
        if (Math.abs(dx) + Math.abs(dz) > 3) continue;
        if (hash3(x + dx, gh, z + dz, this.seed ^ 0x6f) < 0.45) {
          const len = 1 + Math.floor(hash3(x + dx, 0, z + dz, this.seed ^ 0x70) * 3);
          for (let dy = 1; dy <= len; dy++) {
            const vy = gh + h - 1 - dy;
            if (vy > gh + 1 && this.get(x + dx, vy, z + dz) === AIR) w(x + dx, vy, z + dz, LEAVES);
          }
        }
      }
    }
  }

  // ---------- структуры ----------
  private genStructures(cx: number, cz: number, w: (x: number, y: number, z: number, id: number) => void) {
    const run = (N: number, margin: number, fn: (gx: number, gz: number) => void) => {
      const gx0 = Math.floor((cx * 16 - margin) / N);
      const gx1 = Math.floor((cx * 16 + 15 + margin) / N);
      const gz0 = Math.floor((cz * 16 - margin) / N);
      const gz1 = Math.floor((cz * 16 + 15 + margin) / N);
      for (let gx = gx0; gx <= gx1; gx++)
        for (let gz = gz0; gz <= gz1; gz++) fn(gx, gz);
    };
    run(192, 48, (gx, gz) => this.genVillage(gx, gz, 192, w));
    run(288, 56, (gx, gz) => this.genOutpost(gx, gz, 288, w));
    run(176, 96, (gx, gz) => this.genShaft(gx, gz, 176, w));
    run(224, 60, (gx, gz) => this.genDungeon(gx, gz, 224, w));
    run(320, 64, (gx, gz) => this.genWitchHut(gx, gz, 320, w));
  }

  private addPoi(kind: "village" | "hut" | "dungeon", x: number, y: number, z: number) {
    const k = kind + x + "," + y + "," + z;
    if (this.poiKeys.has(k)) return;
    this.poiKeys.add(k);
    this.pois.push({ kind, x, y, z });
  }

  /** Гравийная дорожка по рельефу от (x1,z1) к (x2,z2) */
  private path(x1: number, z1: number, x2: number, z2: number, w: (x: number, y: number, z: number, id: number) => void) {
    const step = (x: number, z: number) => {
      const h = this.heightAt(x, z);
      if (h > SEA_LEVEL) w(x, h, z, GRAVEL);
    };
    let x = x1, z = z1;
    step(x, z);
    while (x !== x2) { x += Math.sign(x2 - x); step(x, z); }
    while (z !== z2) { z += Math.sign(z2 - z); step(x, z); }
  }

  private genVillage(gx: number, gz: number, N: number, w: (x: number, y: number, z: number, id: number) => void) {
    const salt = this.seed ^ 0x7711;
    const r = hash2(gx, gz, salt);
    if (r > 0.75) return;
    const cxp = gx * N + 24 + Math.floor(hash2(gx, gz, salt ^ 1) * (N - 48));
    const czp = gz * N + 24 + Math.floor(hash2(gx, gz, salt ^ 2) * (N - 48));
    const cy = this.heightAt(cxp, czp);
    if (cy <= SEA_LEVEL + 1) return;
    const biome = this.biomeAt(cxp, czp);
    if (biome === B_SNOWY) return;

    const vr = mulberry32(hash2(gx, gz, salt ^ 3));
    this.addPoi("village", cxp, cy + 1, czp);

    // центр: колодец
    this.well(cxp, cy, czp, w);

    // дома вокруг + дороги к ним
    const houses = 4 + Math.floor(vr() * 3);
    for (let i = 0; i < houses; i++) {
      const a = (i / houses) * Math.PI * 2 + vr() * 0.6;
      const d = 8 + vr() * 8;
      const hx = Math.floor(cxp + Math.cos(a) * d);
      const hz = Math.floor(czp + Math.sin(a) * d);
      const hy = this.heightAt(hx, hz);
      if (hy <= SEA_LEVEL + 1) continue;
      const size = 4 + Math.floor(vr() * 2);
      const hasChest = vr() < 0.5;
      this.house(hx, hy, hz, size, size, w, hasChest, salt ^ i);
      this.path(cxp, czp, hx, hz, w);
    }

    // ферма с грядками и водой
    const fa = vr() * Math.PI * 2;
    const fxx = Math.floor(cxp + Math.cos(fa) * 12);
    const fzz = Math.floor(czp + Math.sin(fa) * 12);
    this.farm(fxx, fzz, w);

    // фонари вдоль центра
    for (let i = 0; i < 4; i++) {
      const a = vr() * Math.PI * 2;
      const d = 4 + vr() * 10;
      const lx = Math.floor(cxp + Math.cos(a) * d);
      const lz = Math.floor(czp + Math.sin(a) * d);
      const ly = this.heightAt(lx, lz);
      if (ly <= SEA_LEVEL) continue;
      w(lx, ly + 1, lz, FENCE);
      w(lx, ly + 2, lz, GLOWSTONE);
    }
  }

  private well(x: number, y: number, z: number, w: (x: number, y: number, z: number, id: number) => void) {
    const floor = y + 1;
    for (let dx = -1; dx <= 1; dx++)
      for (let dz = -1; dz <= 1; dz++) {
        w(x + dx, floor - 1, z + dz, STONE);
        if (Math.abs(dx) === 1 || Math.abs(dz) === 1) w(x + dx, floor, z + dz, STONE);
      }
    w(x, floor - 1, z, WATER);
    // навес
    w(x - 1, floor + 1, z - 1, FENCE);
    w(x + 1, floor + 1, z + 1, FENCE);
    for (let dx = -1; dx <= 1; dx++)
      for (let dz = -1; dz <= 1; dz++) w(x + dx, floor + 2, z + dz, DARK_PLANKS);
  }

  /** Грядки: ряды земли с водным каналом и забором */
  private farm(x: number, z: number, w: (x: number, y: number, z: number, id: number) => void) {
    for (let dx = 0; dx < 6; dx++) {
      for (let dz = 0; dz < 4; dz++) {
        const h = this.heightAt(x + dx, z + dz);
        if (h <= SEA_LEVEL) continue;
        const id = dz === 1 ? WATER : DIRT;
        w(x + dx, h, z + dz, id);
      }
    }
    // забор по периметру
    for (let dx = -1; dx <= 6; dx++) {
      for (const dz of [-1, 4]) {
        const h = this.heightAt(x + dx, z + dz);
        if (h > SEA_LEVEL) w(x + dx, h + 1, z + dz, FENCE);
      }
    }
    // пугало: забор + тыква-голова, и пара тыкв на грядках
    const h0 = this.heightAt(x + 6, z + 2);
    if (h0 > SEA_LEVEL) {
      w(x + 6, h0 + 1, z + 2, FENCE);
      w(x + 6, h0 + 2, z + 2, PUMPKIN);
    }
    for (const [ox, oz] of [[1, 3], [4, 0]]) {
      const hp = this.heightAt(x + ox, z + oz);
      if (hp > SEA_LEVEL) w(x + ox, hp + 1, z + oz, PUMPKIN);
    }
  }

  private house(
    x: number, y: number, z: number, sx: number, sz: number,
    w: (x: number, y: number, z: number, id: number) => void,
    withChest: boolean, chestSalt: number,
  ) {
    const floor = y + 1;
    const wall = PLANKS;
    const roof = DARK_PLANKS;
    for (let dx = 0; dx < sx; dx++) {
      for (let dz = 0; dz < sz; dz++) {
        const bx = x + dx, bz = z + dz;
        const edge = dx === 0 || dz === 0 || dx === sx - 1 || dz === sz - 1;
        w(bx, floor - 1, bz, STONE);
        if (edge) {
          const doorHere = dx === Math.floor(sx / 2) && dz === sz - 1;
          const windowHere = dz === Math.floor(sz / 2) && (dx === 0 || dx === sx - 1);
          if (doorHere) {
            w(bx, floor, bz, DOOR_BOT);
            w(bx, floor + 1, bz, DOOR_TOP);
          } else if (windowHere) {
            w(bx, floor, bz, wall);
            w(bx, floor + 1, bz, hash2(bx, bz, chestSalt) < 0.35 ? IRON_BARS : GLASS);
          } else {
            w(bx, floor, bz, wall);
            w(bx, floor + 1, bz, wall);
          }
        } else {
          w(bx, floor, bz, AIR);
          w(bx, floor + 1, bz, AIR);
        }
        w(bx, floor + 2, bz, roof);
      }
    }
    // дымоход: булыжник + светящийся камень на крыше
    w(x + 1, floor + 3, z + 1, COBBLE);
    w(x + 1, floor + 4, z + 1, GLOWSTONE);
    // сундук в углу
    if (withChest) {
      const cx = x + 1, cz = z + 1;
      w(cx, floor, cz, CHEST);
      this.seedChest(cx, floor, cz, "village", chestSalt);
    }
  }

  private genOutpost(gx: number, gz: number, N: number, w: (x: number, y: number, z: number, id: number) => void) {
    const salt = this.seed ^ 0x99aa;
    const r = hash2(gx, gz, salt);
    if (r > 0.5) return;
    const cxp = gx * N + 24 + Math.floor(hash2(gx, gz, salt ^ 1) * (N - 48));
    const czp = gz * N + 24 + Math.floor(hash2(gx, gz, salt ^ 2) * (N - 48));
    const cy = this.heightAt(cxp, czp);
    if (cy <= SEA_LEVEL + 1) return;
    const floor = cy + 1;
    // тёмная башня 5×5, 6 этажей
    for (let dx = 0; dx < 5; dx++) {
      for (let dz = 0; dz < 5; dz++) {
        const edge = dx === 0 || dz === 0 || dx === 4 || dz === 4;
        for (let dy = 0; dy <= 6; dy++) {
          const bx = cxp + dx - 2, bz = czp + dz - 2;
          if (dy === 0) w(bx, floor + dy, bz, DARK_PLANKS);
          else if (dy === 6) w(bx, floor + dy, bz, DARK_PLANKS);
          else if (edge) w(bx, floor + dy, bz, dx === 2 && dz === 4 && dy <= 1 ? AIR : DARK_PLANKS);
          else w(bx, floor + dy, bz, AIR);
        }
      }
    }
    // флаг-фонарь наверху
    w(cxp, floor + 7, czp, FENCE);
    w(cxp, floor + 8, czp, GLOWSTONE);
  }

  private genShaft(gx: number, gz: number, N: number, w: (x: number, y: number, z: number, id: number) => void) {
    const salt = this.seed ^ 0x5151;
    const r = hash2(gx, gz, salt);
    if (r > 0.8) return;
    const cxp = gx * N + 24 + Math.floor(hash2(gx, gz, salt ^ 1) * (N - 48));
    const czp = gz * N + 24 + Math.floor(hash2(gx, gz, salt ^ 2) * (N - 48));
    const cy = this.heightAt(cxp, czp);
    if (cy <= SEA_LEVEL + 2) return;
    const sr = mulberry32(hash2(gx, gz, salt ^ 3));
    // горизонтальный туннель с рельсами на глубине
    const depth = 8 + Math.floor(sr() * 6);
    const tunnelY = Math.max(3, cy - depth);
    const len = 10 + Math.floor(sr() * 10);
    const horiz = sr() < 0.5;
    for (let i = 0; i < len; i++) {
      const tx = horiz ? cxp + i : cxp;
      const tz = horiz ? czp : czp + i;
      for (let dy = 0; dy <= 2; dy++)
        for (let dd = -1; dd <= 1; dd++) {
          const bx = horiz ? tx : tx + dd;
          const bz = horiz ? tz + dd : tz;
          const cur = this.get(bx, tunnelY + dy, bz);
          if (cur === BEDROCK) continue;
          if (dy === 0) w(bx, tunnelY + dy, bz, RAIL);
          else w(bx, tunnelY + dy, bz, AIR);
        }
      // опоры
      if (i % 4 === 0) {
        w(horiz ? tx : tx - 1, tunnelY + 1, horiz ? czp - 1 : tz, FENCE);
        w(horiz ? tx : tx - 1, tunnelY + 2, horiz ? czp - 1 : tz, FENCE);
      }
    }
    // вход-портал на поверхности
    w(cxp, cy + 1, czp, AIR);
    w(cxp, cy + 2, czp, AIR);
    w(cxp - 1, cy + 1, czp, FENCE);
    w(cxp + 1, cy + 1, czp, FENCE);
  }

  /** Древний данж: подземная комната из замшелого кирпича с сундуком */
  private genDungeon(gx: number, gz: number, N: number, w: (x: number, y: number, z: number, id: number) => void) {
    const salt = this.seed ^ 0xdd01;
    const r = hash2(gx, gz, salt);
    if (r > 0.55) return;
    const cxp = gx * N + 24 + Math.floor(hash2(gx, gz, salt ^ 1) * (N - 48));
    const czp = gz * N + 24 + Math.floor(hash2(gx, gz, salt ^ 2) * (N - 48));
    const surf = this.heightAt(cxp, czp);
    if (surf <= SEA_LEVEL + 1) return;
    const dr = mulberry32(hash2(gx, gz, salt ^ 3));
    // комната на глубине
    const ry = Math.max(4, surf - 9 - Math.floor(dr() * 5));
    const RW = 4, RH = 3; // полуширина, высота
    for (let dx = -RW - 1; dx <= RW + 1; dx++) {
      for (let dz = -RW - 1; dz <= RW + 1; dz++) {
        for (let dy = -1; dy <= RH; dy++) {
          const bx = cxp + dx, bz = czp + dz, by = ry + dy;
          if (by <= 0) continue;
          const wall = Math.abs(dx) === RW + 1 || Math.abs(dz) === RW + 1 || dy === -1 || dy === RH;
          let id: number;
          if (wall) {
            const mossy = hash3(bx, by, bz, salt ^ 4) < 0.4;
            const chisel = (Math.abs(dx) === RW + 1 && Math.abs(dz) === RW + 1);
            id = chisel ? CHISELED_STONE_BRICK : mossy ? MOSSY_STONE_BRICK : STONE_BRICK;
          } else {
            id = AIR;
          }
          if (this.get(bx, by, bz) !== BEDROCK) w(bx, by, bz, id);
        }
      }
    }
    // сундук в центре, окружённый клеткой спаунера
    w(cxp, ry, czp, CHEST);
    this.seedChest(cxp, ry, czp, "dungeon", salt ^ 5);
    // клетка спаунера: железные решётки вокруг сундука (2 блока высотой)
    for (let dx = -1; dx <= 1; dx++)
      for (let dz = -1; dz <= 1; dz++) {
        if (dx === 0 && dz === 0) continue;
        w(cxp + dx, ry, czp + dz, IRON_BARS);
        w(cxp + dx, ry + 1, czp + dz, IRON_BARS);
      }
    // факелы-светильники по углам
    for (const [ox, oz] of [[-RW, -RW], [RW, RW], [-RW, RW], [RW, -RW]]) {
      w(cxp + ox, ry, czp + oz, GLOWSTONE);
    }
    // паутина в случайных местах комнаты
    for (let dx = -RW; dx <= RW; dx++)
      for (let dz = -RW; dz <= RW; dz++) {
        if (Math.abs(dx) <= 1 && Math.abs(dz) <= 1) continue;
        if (hash3(cxp + dx, ry, czp + dz, salt ^ 6) < 0.12) w(cxp + dx, ry, czp + dz, COBWEB);
      }
    this.addPoi("dungeon", cxp, ry, czp);
  }

  /** Хижина ведьмы на сваях */
  private genWitchHut(gx: number, gz: number, N: number, w: (x: number, y: number, z: number, id: number) => void) {
    const salt = this.seed ^ 0xe770;
    const r = hash2(gx, gz, salt);
    if (r > 0.45) return;
    const cxp = gx * N + 24 + Math.floor(hash2(gx, gz, salt ^ 1) * (N - 48));
    const czp = gz * N + 24 + Math.floor(hash2(gx, gz, salt ^ 2) * (N - 48));
    const biome = this.biomeAt(cxp, czp);
    const inSwamp = biome === B_SWAMP;
    if (!inSwamp && biome !== B_FOREST) return;
    if (inSwamp ? r > 0.6 : r > 0.12) return;
    const gy = this.heightAt(cxp, czp);
    // в болоте хижина стоит на сваях над водой/зибью
    const base = inSwamp ? Math.max(gy, SEA_LEVEL) : gy;
    if (!inSwamp && base <= SEA_LEVEL + 1) return;
    const floor = base + 3; // на сваях

    // сваи (от дна/земли до пола)
    for (const [ox, oz] of [[0, 0], [4, 0], [0, 4], [4, 4]]) {
      for (let dy = gy + 1; dy <= base + 2; dy++) w(cxp + ox, dy, czp + oz, LOG);
    }
    // пол 5×5
    for (let dx = 0; dx < 5; dx++)
      for (let dz = 0; dz < 5; dz++) w(cxp + dx, floor, czp + dz, DARK_PLANKS);
    // стены высотой 2 с дверью
    for (let dx = 0; dx < 5; dx++) {
      for (let dz = 0; dz < 5; dz++) {
        const edge = dx === 0 || dz === 0 || dx === 4 || dz === 4;
        if (!edge) continue;
        const bx = cxp + dx, bz = czp + dz;
        const doorHere = dx === 2 && dz === 4;
        if (doorHere) {
          w(bx, floor + 1, bz, DOOR_BOT);
          w(bx, floor + 2, bz, DOOR_TOP);
        } else {
          w(bx, floor + 1, bz, DARK_PLANKS);
          w(bx, floor + 2, bz, DARK_PLANKS);
        }
      }
    }
    // крыша (ступенькой)
    for (let dx = -1; dx <= 5; dx++)
      for (let dz = -1; dz <= 5; dz++) w(cxp + dx, floor + 3, czp + dz, DARK_PLANKS);
    for (let dx = 0; dx <= 4; dx++)
      for (let dz = 0; dz <= 4; dz++) w(cxp + dx, floor + 4, czp + dz, DARK_PLANKS);
    // интерьер: котёл с зельем и сундук
    w(cxp + 1, floor + 1, czp + 1, CAULDRON);
    w(cxp + 3, floor + 1, czp + 1, CHEST);
    this.seedChest(cxp + 3, floor + 1, czp + 1, "hut", salt ^ 6);
    // верстак у стены
    w(cxp + 1, floor + 1, czp + 3, CRAFTING_TABLE);
    // лестница-заборчик к двери
    w(cxp + 2, base + 1, czp + 5, FENCE);
    w(cxp + 2, base + 2, czp + 5, FENCE);
    // декор: тыква у входа, грибы и котёл снаружи
    w(cxp + 2, base + 1, czp + 6, PUMPKIN);
    w(cxp + 4, base + 1, czp + 6, MUSHROOM_RED);
    w(cxp, base + 1, czp + 6, MUSHROOM_BROWN);
    w(cxp - 1, base + 1, czp + 3, CAULDRON);
    this.addPoi("hut", cxp + 2, floor + 1, czp + 2);
  }

  private treeSpruce(x: number, gh: number, z: number, w: (x: number, y: number, z: number, id: number) => void) {
    const h = 6 + Math.floor(hash2(x, z, this.seed ^ 0x4d) * 3);
    for (let y = gh + 1; y <= gh + h; y++) w(x, y, z, LOG);
    for (let i = 0; i < h - 2; i++) {
      const r = Math.max(1, Math.floor((h - 2 - i) / 2));
      const y = gh + 3 + i;
      for (let dx = -r; dx <= r; dx++)
        for (let dz = -r; dz <= r; dz++) {
          if (Math.abs(dx) === r && Math.abs(dz) === r && hash3(x + dx, y, z + dz, this.seed) < 0.5) continue;
          if (dx === 0 && dz === 0) continue;
          w(x + dx, y, z + dz, SPRUCE_LEAVES);
        }
    }
    w(x, gh + h + 1, z, SPRUCE_LEAVES);
  }
}
