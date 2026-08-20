import { createNoise2D } from "simplex-noise";
import {
  AIR, BEDROCK, BIRCH_LOG, BLOCKS, CACTUS, CLAY, COAL, DIAMOND_ORE, DIRT, FENCE, GLOWSTONE,
  GOLD_ORE, GRASS, GRAVEL, IRON_ORE, LEAVES, LOG, PLANKS, RAIL, SAND, SANDSTONE, SNOW,
  SPRUCE_LEAVES, STONE, WATER,
  type WorldType,
} from "./blocks";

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
    lerp(lerp(c(0, 0, 1), c(1, 0, 1), xf), lerp(c(0, 1, 1), c(1, 1, 1), xf), yf),
    zf,
  );
}

// ---------- биомы ----------
const B_PLAINS = 0;
const B_FOREST = 1;
const B_TAIGA = 2;
const B_SNOWY = 3;
const B_DESERT = 4;

interface Preset { base: number; amp: number; ridge: number }
const PRESETS: Record<WorldType, Preset> = {
  classic: { base: 17.5, amp: 10, ridge: 0.1 },
  islands: { base: 18, amp: 9, ridge: 0 },
  mountains: { base: 21, amp: 15, ridge: 0.55 },
  plains: { base: 18, amp: 4, ridge: 0 },
};

export interface Poi {
  kind: "village" | "outpost";
  x: number; y: number; z: number;
}

type Noise2D = ReturnType<typeof createNoise2D>;

export class World {
  sy = SY;
  type: WorldType;
  seed: number;
  pois: Poi[] = [];

  private chunks = new Map<string, Uint8Array>();
  private chunkEdits = new Map<string, Map<number, number>>();
  private heights = new Map<string, number>();
  private biomeCache = new Map<string, number>();
  private skyCache = new Map<string, number>();
  private poiKeys = new Set<string>();

  private nElev: Noise2D;
  private nRidge: Noise2D;
  private nTemp: Noise2D;
  private nHum: Noise2D;
  private nIsle: Noise2D;
  private P: Preset;

  // мемо последних чанков (избавляет от аллокаций в горячих get())
  private mKeys = ["", "", "", ""];
  private mChunks: (Uint8Array | null)[] = [null, null, null, null];
  private mEdits: (Map<number, number> | null)[] = [null, null, null, null];

  constructor(type: WorldType, seedInput: number | string) {
    this.type = type;
    this.seed =
      typeof seedInput === "string"
        ? seedInput.trim() ? hashSeed(seedInput) : Math.floor(Math.random() * 1e9)
        : seedInput >>> 0;
    const rnd = mulberry32(this.seed);
    this.nElev = createNoise2D(rnd);
    this.nRidge = createNoise2D(rnd);
    this.nTemp = createNoise2D(rnd);
    this.nHum = createNoise2D(rnd);
    this.nIsle = createNoise2D(rnd);
    this.P = PRESETS[type];
  }

  // ---------- базовые ----------
  private chunkKey(cx: number, cz: number) { return cx + "," + cz; }
  private colKey(x: number, z: number) { return x + "," + z; }
  private cidx(lx: number, y: number, lz: number) { return (y * 16 + lz) * 16 + lx; }

  hasChunk(cx: number, cz: number) { return this.chunks.has(this.chunkKey(cx, cz)); }

  private memoLookup(cx: number, cz: number, key: string): number {
    for (let i = 0; i < 4; i++) if (this.mKeys[i] === key) return i;
    const i = (cx ^ cz ^ (cx >>> 3)) & 3;
    this.mKeys[i] = key;
    this.mChunks[i] = this.chunks.get(key) ?? null;
    this.mEdits[i] = this.chunkEdits.get(key) ?? null;
    return i;
  }

  chunkAt(cx: number, cz: number): Uint8Array {
    const key = this.chunkKey(cx, cz);
    let c = this.chunks.get(key);
    if (!c) {
      c = new Uint8Array(16 * this.sy * 16);
      this.chunks.set(key, c);
      this.genChunk(cx, cz, c);
      // ограничение памяти: выкидываем самые старые (правки хранятся отдельно)
      if (this.chunks.size > 1600) {
        const first = this.chunks.keys().next().value;
        if (first !== undefined && first !== key) {
          this.chunks.delete(first);
          this.chunkEdits.delete(first);
          this.mKeys.fill("");
        }
      }
    }
    return c;
  }

  get(x: number, y: number, z: number): number {
    if (y < 0 || y >= this.sy) return AIR;
    const cx = x >> 4, cz = z >> 4;
    const key = this.chunkKey(cx, cz);
    const i = this.memoLookup(cx, cz, key);
    let chunk = this.mChunks[i];
    if (!chunk) chunk = this.chunkAt(cx, cz);
    const edits = this.mEdits[i];
    if (edits) {
      const e = edits.get(this.cidx(x & 15, y, z & 15));
      if (e !== undefined) return e;
    }
    return chunk[this.cidx(x & 15, y, z & 15)];
  }

  set(x: number, y: number, z: number, id: number) {
    if (y < 0 || y >= this.sy) return;
    const cx = x >> 4, cz = z >> 4;
    const chunk = this.chunkAt(cx, cz);
    const li = this.cidx(x & 15, y, z & 15);
    chunk[li] = id;
    const key = this.chunkKey(cx, cz);
    let em = this.chunkEdits.get(key);
    if (!em) { em = new Map(); this.chunkEdits.set(key, em); }
    em.set(li, id);
    this.skyCache.delete(this.colKey(x, z));
    this.mKeys.fill("");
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

  // ---------- колонки ----------
  heightAt(x: number, z: number): number {
    const key = this.colKey(x, z);
    const hit = this.heights.get(key);
    if (hit !== undefined) return hit;
    let e =
      this.nElev(x * 0.018, z * 0.018) +
      this.nElev(x * 0.055 + 37, z * 0.055 + 37) * 0.45 +
      this.nElev(x * 0.12 + 91, z * 0.12 + 91) * 0.16;
    const ridgeRaw = 1 - Math.abs(this.nRidge(x * 0.03 + 421, z * 0.03 - 260));
    const ridge = ridgeRaw * ridgeRaw;
    let h = this.P.base + e * this.P.amp * (1 - this.P.ridge) + ridge * this.P.amp * 1.6 * this.P.ridge;
    if (this.type === "islands") {
      const m = this.nIsle(x * 0.006 + 777, z * 0.006 - 777) * 0.5 + 0.5;
      const land = smooth(0.34, 0.62, m);
      const base = SEA_LEVEL - 8;
      h = base + (h - base) * land;
    }
    const hi = Math.max(3, Math.min(this.sy - 10, Math.round(h)));
    this.heights.set(key, hi);
    return hi;
  }

  biomeAt(x: number, z: number): number {
    const key = this.colKey(x, z);
    const hit = this.biomeCache.get(key);
    if (hit !== undefined) return hit;
    const temp = this.nTemp(x * 0.011 + 997, z * 0.011 - 991) * 0.5 + 0.5;
    const hum = this.nHum(x * 0.013 + 555, z * 0.013 - 555) * 0.5 + 0.5;
    let biome = B_PLAINS;
    if (temp > 0.62) biome = B_DESERT;
    else if (temp < 0.32) biome = B_SNOWY;
    else if (temp < 0.43) biome = B_TAIGA;
    else if (hum > 0.58) biome = B_FOREST;
    this.biomeCache.set(key, biome);
    return biome;
  }

  skyAt(x: number, z: number): number {
    const key = this.colKey(x, z);
    const hit = this.skyCache.get(key);
    if (hit !== undefined) return hit;
    let h = 0;
    for (let y = this.sy - 1; y >= 0; y--) {
      const def = BLOCKS[this.get(x, y, z)];
      if (def && (def.opaque || def.cutout)) { h = y + 1; break; }
    }
    this.skyCache.set(key, h);
    return h;
  }

  topSolid(x: number, z: number): number {
    for (let y = this.sy - 1; y >= 0; y--) {
      const id = this.get(x, y, z);
      if (id !== AIR && id !== WATER && id !== LEAVES && id !== SPRUCE_LEAVES) return y;
    }
    return 0;
  }

  topWater(x: number, z: number): number {
    for (let y = this.sy - 1; y >= 0; y--) {
      const id = this.get(x, y, z);
      if (id === WATER) return y;
      if (id !== AIR && id !== LEAVES && id !== SPRUCE_LEAVES) break;
    }
    return -1;
  }

  // ---------- генерация чанка (детерминированная) ----------
  private genChunk(cx: number, cz: number, data: Uint8Array) {
    const x0 = cx * 16, z0 = cz * 16;
    const w = (x: number, y: number, z: number, id: number) => {
      // floor — защита от дробных координат (Uint8Array молча игнорирует нецелые индексы)
      const lx = (x | 0) - x0, lz = (z | 0) - z0, iy = y | 0;
      if (lx < 0 || lx > 15 || lz < 0 || lz > 15 || iy < 0 || iy >= this.sy) return;
      data[this.cidx(lx, iy, lz)] = id;
    };
    const caveSeed = this.seed ^ 0x5f356495;

    // рельеф, вода, пещеры, руды — по колонкам
    for (let lx = 0; lx < 16; lx++) {
      for (let lz = 0; lz < 16; lz++) {
        const x = x0 + lx, z = z0 + lz;
        const hi = this.heightAt(x, z);
        const biome = this.biomeAt(x, z);
        const beach = hi <= SEA_LEVEL + 1;
        const underwater = hi < SEA_LEVEL;

        let surface = GRASS, sub = DIRT;
        if (biome === B_DESERT) { surface = SAND; sub = SAND; }
        else if (biome === B_SNOWY) { surface = SNOW; sub = DIRT; }
        else if (beach || underwater) { surface = SAND; sub = SAND; }

        w(x, 0, z, BEDROCK);
        for (let y = 1; y <= hi; y++) {
          let id: number;
          if (y === hi) {
            id = biome === B_TAIGA && !beach && hash3(x, y, z, this.seed ^ 0x77aa) < 0.12 ? SNOW : surface;
          } else if (y >= hi - 2) id = sub;
          else if (biome === B_DESERT && y >= hi - 5) id = SANDSTONE;
          else id = STONE;
          w(x, y, z, id);
        }
        for (let y = hi + 1; y <= SEA_LEVEL; y++) w(x, y, z, WATER);

        // песчаник и глина на дне
        if (hi <= SEA_LEVEL + 1 && surface === SAND) {
          if (hi - 2 >= 1) w(x, hi - 2, z, SANDSTONE);
          if (hi - 3 >= 1 && data[this.cidx(lx, hi - 3, lz)] === STONE) w(x, hi - 3, z, SANDSTONE);
          if (hash2(x, z, this.seed ^ 0x1234) < 0.16 && hi - 1 >= 1) w(x, hi - 1, z, CLAY);
        }

        // пещеры
        for (let y = 3; y <= hi - 3; y++) {
          const th = y < 12 ? 0.67 : 0.71;
          const n =
            noise3(x * 0.075, y * 0.13, z * 0.075, caveSeed) * 0.7 +
            noise3(x * 0.18 + 31, y * 0.24, z * 0.18 - 17, caveSeed ^ 0x2545) * 0.3;
          if (n > th) w(x, y, z, AIR);
        }

        // руды и гравий — шумовые «жилы»
        for (let y = 2; y <= hi - 3; y++) {
          const cur = data[this.cidx(lx, y, lz)];
          if (cur !== STONE && cur !== DIRT) continue;
          if (cur === DIRT) {
            if (noise3(x * 0.14 + 5, y * 0.14, z * 0.14 - 5, this.seed ^ 0x9e37) > 0.86) w(x, y, z, GRAVEL);
            continue;
          }
          if (y < 40 && noise3(x * 0.11, y * 0.11, z * 0.11, this.seed ^ 0xc0a1) > 0.815) w(x, y, z, COAL);
          else if (y < 24 && noise3(x * 0.12 + 40, y * 0.12, z * 0.12 + 40, this.seed ^ 0x1e52) > 0.845) w(x, y, z, IRON_ORE);
          else if (y < 12 && noise3(x * 0.13 - 40, y * 0.13, z * 0.13 - 40, this.seed ^ 0x601d) > 0.868) w(x, y, z, GOLD_ORE);
          else if (y < 8 && noise3(x * 0.14 + 9, y * 0.14, z * 0.14 + 9, this.seed ^ 0xd1a3) > 0.878) w(x, y, z, DIAMOND_ORE);
          else if (noise3(x * 0.14 + 5, y * 0.14, z * 0.14 - 5, this.seed ^ 0x9e37) > 0.875) w(x, y, z, GRAVEL);
        }

        // деревья: детерминированный опрос соседей (крона может расти из соседней колонки)
        if (hi > SEA_LEVEL) this.treesAt(x, z, hi, biome, w);
      }
    }

    // структуры (детерминированные по «ячейкам» мира)
    this.genStructures(cx, cz, w);
  }

  // ---------- деревья ----------
  private treeAt(tx: number, tz: number): { kind: number; h: number } | null {
    const biome = this.biomeAt(tx, tz);
    const hgt = this.heightAt(tx, tz);
    if (hgt <= SEA_LEVEL) return null;
    const top = (() => {
      const beach = hgt <= SEA_LEVEL + 1;
      if (biome === B_DESERT) return SAND;
      if (biome === B_SNOWY) return SNOW;
      if (beach) return SAND;
      return GRASS;
    })();
    // Проходимый лес: деревья на джиттер-сетке — не более одного на ячейку,
    // между стволами всегда минимум 3 блока.
    const inCell = (cell: number, prob: number, jmin: number, jvar: number) => {
      const cx = Math.floor(tx / cell), cz = Math.floor(tz / cell);
      if (hash2(cx, cz, this.seed ^ (0x7ee5 + cell)) >= prob) return false;
      const jx = cx * cell + jmin + Math.floor(hash2(cx, cz, this.seed ^ (cell * 7 + 11)) * jvar);
      const jz = cz * cell + jmin + Math.floor(hash2(cx, cz, this.seed ^ (cell * 13 + 29)) * jvar);
      return tx === jx && tz === jz;
    };
    const cellRnd = (cell: number) => {
      const cx = Math.floor(tx / cell), cz = Math.floor(tz / cell);
      return hash2(cx, cz, this.seed ^ (cell * 31 + 77));
    };
    let kind = -1;
    if (biome === B_DESERT) { if (top === SAND && inCell(6, 0.35, 1, 4)) kind = 4; }
    else if (biome === B_SNOWY) { if ((top === SNOW || top === GRASS) && inCell(6, 0.5, 1, 4)) kind = 3; }
    else if (biome === B_TAIGA) { if ((top === GRASS || top === SNOW) && inCell(4, 0.78, 1, 2)) kind = 3; }
    else if (biome === B_FOREST) {
      if (top === GRASS && inCell(5, 0.72, 1, 3)) {
        const r2 = cellRnd(5);
        kind = r2 < 0.3 ? 1 : r2 < 0.55 ? 2 : 0;
      }
    } else if (top === GRASS && inCell(7, 0.32, 1, 5)) {
      kind = cellRnd(7) < 0.7 ? 0 : 2;
    }
    if (kind < 0) return null;
    // ВАЖНО: высоты целочисленные — дробный y молча не пишется в Uint8Array
    const h = kind === 0 ? 4 + Math.floor(hash2(tx, tz, this.seed ^ 1) * 2)
      : kind === 1 ? 5 + Math.floor(hash2(tx, tz, this.seed ^ 2) * 2)
      : kind === 2 ? 4 + Math.floor(hash2(tx, tz, this.seed ^ 3) * 2)
      : kind === 3 ? 7 + Math.floor(hash2(tx, tz, this.seed ^ 4) * 3)
      : 2 + Math.floor(hash2(tx, tz, this.seed ^ 5) * 3);
    return { kind, h };
  }

  private treesAt(
    x: number, z: number, hi: number, _biome: number,
    w: (x: number, y: number, z: number, id: number) => void,
  ) {
    for (let tx = x - 3; tx <= x + 3; tx++) {
      for (let tz = z - 3; tz <= z + 3; tz++) {
        const t = this.treeAt(tx, tz);
        if (!t) continue;
        const gh = this.heightAt(tx, tz);
        if (gh <= SEA_LEVEL) continue;
        const dx = x - tx, dz = z - tz;
        const topY = gh + t.h;
        const ts = this.seed ^ (tx * 73856093) ^ (tz * 19349663);
        const cornerCut = (px: number, py: number, pz: number, p: number) =>
          hash3(px, py, pz, ts ^ 0x51ab) < p;

        if (t.kind === 4) {
          // кактус
          if (dx === 0 && dz === 0) for (let i = 1; i <= t.h; i++) w(tx, gh + i, tz, CACTUS);
          continue;
        }
        const logId = t.kind === 2 ? BIRCH_LOG : LOG;
        const leafId = t.kind === 3 ? SPRUCE_LEAVES : LEAVES;

        // стволы
        if (t.kind === 1) {
          if ((dx === 0 || dx === 1) && (dz === 0 || dz === 1))
            for (let y = gh + 1; y <= topY; y++) if (x === tx + dx && z === tz + dz) w(x, y, z, logId);
        } else if (dx === 0 && dz === 0) {
          for (let y = gh + 1; y <= topY; y++) w(x, y, z, logId);
        }

        // кроны
        if (t.kind === 0) {
          for (let y = topY - 2; y <= topY + 1; y++) {
            const r = y >= topY ? 1 : 2;
            if (Math.abs(dx) > r || Math.abs(dz) > r) continue;
            if (r === 2 && Math.abs(dx) === 2 && Math.abs(dz) === 2 && cornerCut(x, y, z, 0.6)) continue;
            if (y === topY + 1 && Math.abs(dx) + Math.abs(dz) > 1) continue;
            if (!(dx === 0 && dz === 0 && y <= topY)) w(x, y, z, leafId);
          }
        } else if (t.kind === 1) {
          const cx2 = tx + 0.5, cz2 = tz + 0.5;
          for (let y = topY - 3; y <= topY + 1; y++) {
            const tt = y - (topY - 3);
            const r = tt === 0 ? 3 : tt === 1 ? 2 : 1;
            const ax = x - cx2, az = z - cz2;
            if (Math.abs(ax) > r || Math.abs(az) > r) continue;
            if (Math.abs(ax) >= r - 0.5 && Math.abs(az) >= r - 0.5 && cornerCut(x, y, z, 0.55)) continue;
            if (!(dx >= 0 && dx <= 1 && dz >= 0 && dz <= 1 && y <= topY)) w(x, y, z, leafId);
          }
        } else if (t.kind === 2) {
          for (let y = topY - 1; y <= topY + 1; y++) {
            const r = y === topY + 1 ? 1 : 2;
            if (Math.abs(dx) > r || Math.abs(dz) > r) continue;
            if (r === 2 && Math.abs(dx) === 2 && Math.abs(dz) === 2 && cornerCut(x, y, z, 0.65)) continue;
            if (!(dx === 0 && dz === 0 && y <= topY)) w(x, y, z, leafId);
          }
        } else if (t.kind === 3) {
          // ель-конус
          if (dx === 0 && dz === 0 && topY + 1 < this.sy) w(x, topY + 1, z, leafId);
          for (let i = 0; i <= t.h - 2; i++) {
            const y = topY - i;
            const r = i <= 1 ? 1 : i <= 3 ? 2 : 3;
            if (Math.abs(dx) > r || Math.abs(dz) > r) continue;
            if (Math.abs(dx) === r && Math.abs(dz) === r && cornerCut(x, y, z, 0.5)) continue;
            if (dx === 0 && dz === 0 && i < t.h - 2) continue;
            w(x, y, z, leafId);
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
    // структуры встречаются заметно чаще: ячейки мельче, шанс выше
    run(208, 48, (gx, gz) => this.genVillage(gx, gz, 208, w));
    run(288, 56, (gx, gz) => this.genOutpost(gx, gz, 288, w));
    run(176, 96, (gx, gz) => this.genShaft(gx, gz, 176, w));
  }

  private genVillage(gx: number, gz: number, N: number, w: (x: number, y: number, z: number, id: number) => void) {
    const salt = this.seed ^ 0x7711;
    const r = hash2(gx, gz, salt);
    if (r > 0.75) return; // деревня в 75% ячеек
    const cxp = gx * N + 32 + Math.floor(hash2(gx, gz, salt ^ 1) * (N - 64));
    const czp = gz * N + 32 + Math.floor(hash2(gx, gz, salt ^ 2) * (N - 64));
    const cy = this.heightAt(cxp, czp);
    if (cy <= SEA_LEVEL + 1) return;
    const biome = this.biomeAt(cxp, czp);
    if (biome === B_SNOWY) return;

    const vr = mulberry32(hash2(gx, gz, salt ^ 3));
    const houses = 3 + Math.floor(vr() * 3);
    for (let i = 0; i < houses; i++) {
      const ang = (i / houses) * Math.PI * 2 + vr() * 0.8;
      const dist = 11 + vr() * 15;
      const hx = Math.round(cxp + Math.cos(ang) * dist);
      const hz = Math.round(czp + Math.sin(ang) * dist);
      const wdt = 5 + Math.floor(vr() * 3);
      const dpt = 5 + Math.floor(vr() * 3);
      const floorY = this.heightAt(hx, hz);
      if (floorY <= SEA_LEVEL + 1) continue;
      const doorX = hx + Math.floor(wdt / 2);

      for (let x = hx; x < hx + wdt; x++) {
        for (let z = hz; z < hz + dpt; z++) {
          const gh = this.heightAt(x, z);
          if (gh > floorY + 2) continue;
          // фундамент
          for (let y = gh + 1; y <= floorY; y++) w(x, y, z, STONE);
          // пол
          w(x, floorY, z, PLANKS);
          const edge = x === hx || x === hx + wdt - 1 || z === hz || z === hz + dpt - 1;
          for (let y = floorY + 1; y <= floorY + 3; y++) {
            if (!edge) { if (y === floorY + 1) w(x, y, z, AIR); continue; }
            const isDoor = z === hz && x === doorX && y <= floorY + 2;
            const isWin = y === floorY + 2 &&
              ((x === hx || x === hx + wdt - 1) && z === hz + Math.floor(dpt / 2)) ||
              (false);
            if (isDoor) w(x, y, z, AIR);
            else if (isWin) w(x, y, z, GLOWSTONE);
            else w(x, y, z, PLANKS);
          }
          // крыша
          w(x, floorY + 4, z, PLANKS);
          // лампа в центре
          if (x === hx + Math.floor(wdt / 2) && z === hz + Math.floor(dpt / 2)) {
            w(x, floorY + 3, z, GLOWSTONE);
            w(x, floorY + 1, z, AIR);
            w(x, floorY + 2, z, AIR);
          }
        }
      }
    }

    // центральная площадь: колодец-фонарь
    w(cxp, cy + 1, czp, FENCE);
    w(cxp, cy + 2, czp, GLOWSTONE);

    const pk = "v" + gx + "," + gz;
    if (!this.poiKeys.has(pk)) {
      this.poiKeys.add(pk);
      this.pois.push({ kind: "village", x: cxp + 0.5, y: cy + 1.1, z: czp + 0.5 });
    }
  }

  private genOutpost(gx: number, gz: number, N: number, w: (x: number, y: number, z: number, id: number) => void) {
    const salt = this.seed ^ 0x99aa;
    const r = hash2(gx, gz, salt);
    if (r > 0.5) return; // аванпост в 50% ячеек
    const cxp = gx * N + 40 + Math.floor(hash2(gx, gz, salt ^ 1) * (N - 80));
    const czp = gz * N + 40 + Math.floor(hash2(gx, gz, salt ^ 2) * (N - 80));
    const cy = this.heightAt(cxp, czp);
    if (cy <= SEA_LEVEL + 1) return;

    const S = 7;
    const x1 = cxp - 3, z1 = czp - 3;
    for (let x = x1; x < x1 + S; x++) {
      for (let z = z1; z < z1 + S; z++) {
        const gh = this.heightAt(x, z);
        for (let y = gh + 1; y <= cy; y++) w(x, y, z, STONE);
        w(x, cy, z, PLANKS);
        const edge = x === x1 || x === x1 + S - 1 || z === z1 || z === z1 + S - 1;
        for (let y = cy + 1; y <= cy + 5; y++) {
          if (edge) w(x, y, z, y <= cy + 4 ? COAL : FENCE);
          else if (y === cy + 3) w(x, y, z, PLANKS);
          else w(x, y, z, AIR);
        }
        w(x, cy + 6, z, PLANKS);
      }
    }
    // дверь
    w(cxp, cy + 1, z1, AIR);
    w(cxp, cy + 2, z1, AIR);
    // лампы
    w(cxp, cy + 4, czp, GLOWSTONE);

    const pk = "o" + gx + "," + gz;
    if (!this.poiKeys.has(pk)) {
      this.poiKeys.add(pk);
      this.pois.push({ kind: "outpost", x: cxp + 0.5, y: cy + 1.1, z: czp + 0.5 });
    }
  }

  private genShaft(gx: number, gz: number, N: number, w: (x: number, y: number, z: number, id: number) => void) {
    const salt = this.seed ^ 0x5151;
    const r = hash2(gx, gz, salt);
    if (r > 0.8) return; // шахта в 80% ячеек
    const rnd = mulberry32(hash2(gx, gz, salt ^ 7));
    const sx = gx * N + 24 + Math.floor(rnd() * (N - 48));
    const sz = gz * N + 24 + Math.floor(rnd() * (N - 48));
    const sy = 9 + Math.floor(rnd() * 8);
    const axisX = rnd() < 0.5;
    const mainLen = 44 + Math.floor(rnd() * 40);

    interface Seg { x: number; y: number; z: number; ax: boolean; len: number; main: boolean }
    const segs: Seg[] = [{ x: sx, y: sy, z: sz, ax: axisX, len: mainLen, main: true }];
    const branchCount = 2 + Math.floor(rnd() * 3);
    for (let b = 0; b < branchCount; b++) {
      const t = 8 + Math.floor(rnd() * (mainLen - 12));
      segs.push({
        x: sx + (axisX ? t : 0),
        y: sy + (rnd() < 0.3 ? 1 : 0),
        z: sz + (axisX ? 0 : t),
        ax: !axisX,
        len: 10 + Math.floor(rnd() * 16),
        main: false,
      });
    }

    for (const seg of segs) {
      for (let i = 0; i < seg.len; i++) {
        const x = seg.x + (seg.ax ? i : 0);
        const z = seg.z + (seg.ax ? 0 : i);
        const y = seg.y;
        const surf = this.heightAt(x, z);
        if (surf - 3 <= y + 2) continue; // не пробиваем поверхность
        // штрек 2×3
        for (let yy = y; yy <= y + 2; yy++)
          for (let o = 0; o <= 1; o++) {
            const bx = seg.ax ? x : x + o;
            const bz = seg.ax ? z + o : z;
            const cur = this.get(bx, yy, bz);
            if (cur !== AIR && cur !== WATER) w(bx, yy, bz, AIR);
          }
        // крепления каждые 4
        if (seg.main && i % 4 === 0) {
          for (let o = 0; o <= 1; o++) {
            const px = seg.ax ? x : x + (o === 0 ? -1 : 2);
            const pz = seg.ax ? z + (o === 0 ? -1 : 2) : z;
            const ppx = seg.ax ? px : x + (o === 0 ? -1 : 2);
            const ppz = seg.ax ? z + (o === 0 ? -1 : 2) : pz;
            w(ppx, y, ppz, FENCE);
            w(ppx, y + 1, ppz, FENCE);
          }
          for (let o = 0; o <= 1; o++) {
            const bx = seg.ax ? x : x + o;
            const bz = seg.ax ? z + o : z;
            w(bx, y + 2, bz, PLANKS);
          }
        }
        // рельсы по центру, лампы, угольные карманы
        if (seg.ax) w(x, y, z, RAIL); else w(x, y, z, RAIL);
        if (seg.main && i % 14 === 7) {
          const lx = seg.ax ? x : x + 1;
          const lz = seg.ax ? z + 1 : z;
          w(lx, y + 2, lz, GLOWSTONE);
        }
        if (!seg.main && i === seg.len - 1) {
          w(x, y, z, COAL);
          w(seg.ax ? x : x + 1, y, seg.ax ? z + 1 : z, COAL);
          w(x, y + 1, z, COAL);
        }
      }
    }
  }
}
