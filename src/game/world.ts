import { createNoise2D } from "simplex-noise";
import {
  AIR, BEDROCK, BIRCH_LOG, BLOCKS, CACTUS, CLAY, COAL, DIAMOND_ORE, DIRT, GOLD_ORE,
  GRASS, GRAVEL, IRON_ORE, LEAVES, LOG, SAND, SANDSTONE, SNOW, SPRUCE_LEAVES, STONE,
  WATER,
  type WorldType,
} from "./blocks";

export const CHUNK = 16;
export const SEA_LEVEL = 16;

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

function hashSeed(s: string): number {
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

// ---------- 3D-шум для пещер ----------
function hash3(x: number, y: number, z: number, seed: number): number {
  let h = (seed ^ Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1440662683)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}
const sm = (t: number) => t * t * (3 - 2 * t);
function noise3(x: number, y: number, z: number, seed: number): number {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = sm(x - xi), yf = sm(y - yi), zf = sm(z - zi);
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  const c = (i: number, j: number, k: number) => hash3(xi + i, yi + j, zi + k, seed);
  return lerp(
    lerp(
      lerp(c(0, 0, 0), c(1, 0, 0), xf),
      lerp(c(0, 1, 0), c(1, 1, 0), xf),
      yf,
    ),
    lerp(
      lerp(c(0, 0, 1), c(1, 0, 1), xf),
      lerp(c(0, 1, 1), c(1, 1, 1), xf),
      yf,
    ),
    zf,
  );
}

// ---------- биомы ----------
const B_PLAINS = 0;
const B_FOREST = 1;
const B_TAIGA = 2;
const B_SNOWY = 3;
const B_DESERT = 4;

interface Preset {
  base: number;
  amp: number;
  ridge: number; // доля «хребтовости» рельефа 0..1
}

const PRESETS: Record<WorldType, Preset> = {
  classic: { base: 17.5, amp: 10, ridge: 0.1 },
  islands: { base: 18, amp: 9, ridge: 0 },
  mountains: { base: 21, amp: 15, ridge: 0.55 },
  plains: { base: 18, amp: 4, ridge: 0 },
};

export class World {
  sx: number;
  sy: number;
  sz: number;
  data: Uint8Array;
  private heights: Int16Array;
  private biomes: Uint8Array;
  skyH: Uint16Array;

  constructor(sx: number, sy: number, sz: number) {
    this.sx = sx;
    this.sy = sy;
    this.sz = sz;
    this.data = new Uint8Array(sx * sy * sz);
    this.heights = new Int16Array(sx * sz);
    this.biomes = new Uint8Array(sx * sz);
    this.skyH = new Uint16Array(sx * sz);
  }

  idx(x: number, y: number, z: number) {
    return (y * this.sz + z) * this.sx + x;
  }

  inBounds(x: number, y: number, z: number) {
    return x >= 0 && y >= 0 && z >= 0 && x < this.sx && y < this.sy && z < this.sz;
  }

  get(x: number, y: number, z: number): number {
    if (!this.inBounds(x, y, z)) return AIR;
    return this.data[this.idx(x, y, z)];
  }

  set(x: number, y: number, z: number, id: number) {
    if (!this.inBounds(x, y, z)) return;
    this.data[this.idx(x, y, z)] = id;
  }

  loadFrom(data: Uint8Array) {
    if (data.length !== this.data.length) {
      throw new Error("Несоответствие размера мира");
    }
    this.data.set(data);
    for (let x = 0; x < this.sx; x++)
      for (let z = 0; z < this.sz; z++) this.recomputeColumn(x, z);
  }

  recomputeColumn(x: number, z: number) {
    if (x < 0 || z < 0 || x >= this.sx || z >= this.sz) return;
    let h = 0;
    for (let y = this.sy - 1; y >= 0; y--) {
      const id = this.data[this.idx(x, y, z)];
      const def = BLOCKS[id];
      if (def && (def.opaque || def.cutout)) { h = y + 1; break; }
    }
    this.skyH[x + z * this.sx] = h;
  }

  skyAt(x: number, z: number): number {
    if (x < 0 || z < 0 || x >= this.sx || z >= this.sz) return 0;
    return this.skyH[x + z * this.sx];
  }

  topWater(x: number, z: number): number {
    if (x < 0 || z < 0 || x >= this.sx || z >= this.sz) return -1;
    for (let y = this.sy - 1; y >= 0; y--) {
      const id = this.data[this.idx(x, y, z)];
      if (id === WATER) return y;
      if (id !== AIR && id !== LEAVES && id !== SPRUCE_LEAVES) break;
    }
    return -1;
  }

  topSolid(x: number, z: number): number {
    for (let y = this.sy - 1; y >= 0; y--) {
      const id = this.get(x, y, z);
      if (id !== AIR && id !== WATER && id !== LEAVES && id !== SPRUCE_LEAVES) return y;
    }
    return 0;
  }

  generate(type: WorldType, seedInput: number | string) {
    const seed =
      typeof seedInput === "string"
        ? seedInput.trim()
          ? hashSeed(seedInput)
          : Math.floor(Math.random() * 1e9)
        : seedInput >>> 0;
    const rnd = mulberry32(seed);
    const nElev = createNoise2D(rnd);
    const nRidge = createNoise2D(rnd);
    const nTemp = createNoise2D(rnd);
    const nHum = createNoise2D(rnd);
    const P = PRESETS[type];

    // ---------- 1. высоты и биомы ----------
    for (let x = 0; x < this.sx; x++) {
      for (let z = 0; z < this.sz; z++) {
        // рельеф: fBm + хребты для гор
        const e =
          nElev(x * 0.018, z * 0.018) +
          nElev(x * 0.055 + 37, z * 0.055 + 37) * 0.45 +
          nElev(x * 0.12 + 91, z * 0.12 + 91) * 0.16;
        const ridgeRaw = 1 - Math.abs(nRidge(x * 0.03 + 421, z * 0.03 - 260));
        const ridge = ridgeRaw * ridgeRaw;
        let h = P.base + e * P.amp * (1 - P.ridge) + ridge * P.amp * 1.6 * P.ridge;

        if (type === "islands") {
          const dx = x / this.sx - 0.5;
          const dz = z / this.sz - 0.5;
          const d = Math.sqrt(dx * dx + dz * dz) * 2;
          const land = 1 - smooth(0.42, 0.98, d);
          const base = SEA_LEVEL - 7;
          h = base + (h - base) * land;
        }

        let hi = Math.round(h);
        hi = Math.max(3, Math.min(this.sy - 13, hi));
        const zi = x + z * this.sx;
        this.heights[zi] = hi;

        // биом по температуре и влажности
        const temp = nTemp(x * 0.011 + 997, z * 0.011 - 991) * 0.5 + 0.5;
        const hum = nHum(x * 0.013 + 555, z * 0.013 - 555) * 0.5 + 0.5;
        let biome = B_PLAINS;
        if (temp > 0.62) biome = B_DESERT;
        else if (temp < 0.32) biome = B_SNOWY;
        else if (temp < 0.43) biome = B_TAIGA;
        else if (hum > 0.58) biome = B_FOREST;
        this.biomes[zi] = biome;
      }
    }

    // ---------- 2. заполнение колонн ----------
    for (let x = 0; x < this.sx; x++) {
      for (let z = 0; z < this.sz; z++) {
        const zi = x + z * this.sx;
        const hi = this.heights[zi];
        const biome = this.biomes[zi];
        const beach = hi <= SEA_LEVEL + 1;
        const underwater = hi < SEA_LEVEL;

        let surface = GRASS;
        let sub = DIRT;
        if (biome === B_DESERT) { surface = SAND; sub = SAND; }
        else if (biome === B_SNOWY) { surface = SNOW; sub = DIRT; }
        else if (beach || underwater) { surface = SAND; sub = SAND; }

        this.set(x, 0, z, BEDROCK);
        for (let y = 1; y <= hi; y++) {
          let id: number;
          if (y === hi) {
            // снежные «заплатки» в тайге
            id = biome === B_TAIGA && !beach && rnd() < 0.12 ? SNOW : surface;
          } else if (y >= hi - 2) id = sub;
          else if (biome === B_DESERT && y >= hi - 5) id = SANDSTONE;
          else id = STONE;
          this.set(x, y, z, id);
        }
        for (let y = hi + 1; y <= SEA_LEVEL; y++) this.set(x, y, z, WATER);
      }
    }

    // ---------- 3. пещеры (3D-шум) ----------
    const caveSeed = seed ^ 0x5f356495;
    for (let x = 0; x < this.sx; x++) {
      for (let z = 0; z < this.sz; z++) {
        const hi = this.heights[x + z * this.sx];
        const yEnd = hi - 3;
        for (let y = 3; y <= yEnd; y++) {
          const th = y < 12 ? 0.67 : 0.71;
          const n =
            noise3(x * 0.075, y * 0.13, z * 0.075, caveSeed) * 0.7 +
            noise3(x * 0.18 + 31, y * 0.24, z * 0.18 - 17, caveSeed ^ 0x2545) * 0.3;
          if (n > th) this.set(x, y, z, AIR);
        }
      }
    }

    // ---------- 4. рудные жилы ----------
    const area = this.sx * this.sz;
    const vein = (block: number, count: number, minY: number, maxY: number, sizeMin: number, sizeVar: number) => {
      for (let v = 0; v < count; v++) {
        const x = 1 + Math.floor(rnd() * (this.sx - 2));
        const z = 1 + Math.floor(rnd() * (this.sz - 2));
        const h = this.heights[x + z * this.sx];
        const top = Math.min(maxY, h - 4);
        if (top <= minY) continue;
        const y = minY + Math.floor(rnd() * (top - minY));
        const size = sizeMin + Math.floor(rnd() * sizeVar);
        for (let i = 0; i < size; i++) {
          const bx = x + Math.floor(rnd() * 2) - (rnd() < 0.5 ? 1 : 0);
          const by = y + Math.floor(rnd() * 2) - (rnd() < 0.5 ? 1 : 0);
          const bz = z + Math.floor(rnd() * 2) - (rnd() < 0.5 ? 1 : 0);
          if (this.get(bx, by, bz) === STONE) this.set(bx, by, bz, block);
        }
      }
    };
    vein(COAL, Math.floor(area / 55), 2, 40, 3, 3);
    vein(IRON_ORE, Math.floor(area / 70), 2, 24, 2, 3);
    vein(GOLD_ORE, Math.floor(area / 150), 2, 12, 2, 2);
    vein(DIAMOND_ORE, Math.floor(area / 230), 1, 8, 1, 2);

    // ---------- 5. гравийные карманы ----------
    for (let v = 0, n = Math.floor(area / 170); v < n; v++) {
      const x = 1 + Math.floor(rnd() * (this.sx - 2));
      const z = 1 + Math.floor(rnd() * (this.sz - 2));
      const h = this.heights[x + z * this.sx];
      const y = 2 + Math.floor(rnd() * Math.max(1, h - 5));
      const size = 3 + Math.floor(rnd() * 4);
      for (let i = 0; i < size; i++) {
        const bx = x + Math.floor(rnd() * 2) - (rnd() < 0.5 ? 1 : 0);
        const by = y + Math.floor(rnd() * 2) - (rnd() < 0.5 ? 1 : 0);
        const bz = z + Math.floor(rnd() * 2) - (rnd() < 0.5 ? 1 : 0);
        const cur = this.get(bx, by, bz);
        if (cur === STONE || cur === DIRT) this.set(bx, by, bz, GRAVEL);
      }
    }

    // ---------- 6. песчаник под песком, глина на дне ----------
    for (let x = 0; x < this.sx; x++) {
      for (let z = 0; z < this.sz; z++) {
        const h = this.heights[x + z * this.sx];
        if (h <= SEA_LEVEL + 1 && this.get(x, h, z) === SAND) {
          if (h - 2 >= 1) this.set(x, h - 2, z, SANDSTONE);
          if (h - 3 >= 1 && this.get(x, h - 3, z) === STONE) this.set(x, h - 3, z, SANDSTONE);
          if (rnd() < 0.16 && h - 1 >= 1) this.set(x, h - 1, z, CLAY);
        }
      }
    }

    // ---------- 7. растительность по биомам ----------
    for (let x = 2; x < this.sx - 2; x++) {
      for (let z = 2; z < this.sz - 2; z++) {
        const zi = x + z * this.sx;
        const h = this.heights[zi];
        const biome = this.biomes[zi];
        const top = this.get(x, h, z);
        if (h <= SEA_LEVEL) continue;

        if (biome === B_DESERT) {
          if (top === SAND && rnd() < 0.02) this.plantCactus(x, h, z, rnd);
        } else if (biome === B_SNOWY) {
          if ((top === SNOW || top === GRASS) && rnd() < 0.05) this.plantSpruce(x, h, z, rnd);
        } else if (biome === B_TAIGA) {
          if ((top === GRASS || top === SNOW) && rnd() < 0.09) this.plantSpruce(x, h, z, rnd);
        } else if (biome === B_FOREST) {
          if (top !== GRASS) continue;
          const r = rnd();
          if (r < 0.1) this.plantBigOak(x, h, z, rnd);
          else if (r < 0.16) this.plantBirch(x, h, z, rnd);
          else if (r < 0.24) this.plantOak(x, h, z, rnd);
        } else {
          // равнины
          if (top !== GRASS) continue;
          const r = rnd();
          if (r < 0.018) this.plantOak(x, h, z, rnd);
          else if (r < 0.026) this.plantBirch(x, h, z, rnd);
        }
      }
    }

    // ---------- карта неба для освещения ----------
    for (let x = 0; x < this.sx; x++) {
      for (let z = 0; z < this.sz; z++) {
        this.recomputeColumn(x, z);
      }
    }
  }

  // ---------- деревья ----------
  private plantOak(x: number, groundY: number, z: number, rnd: () => number) {
    const th = 4 + Math.floor(rnd() * 2);
    const topY = groundY + th;
    for (let y = topY - 2; y <= topY + 1; y++) {
      const r = y >= topY ? 1 : 2;
      for (let dx = -r; dx <= r; dx++) {
        for (let dz = -r; dz <= r; dz++) {
          if (r === 2 && Math.abs(dx) === 2 && Math.abs(dz) === 2 && rnd() < 0.6) continue;
          if (y === topY + 1 && Math.abs(dx) + Math.abs(dz) > 1) continue;
          if (this.get(x + dx, y, z + dz) === AIR) this.set(x + dx, y, z + dz, LEAVES);
        }
      }
    }
    for (let y = groundY + 1; y <= topY; y++) this.set(x, y, z, LOG);
  }

  private plantBigOak(x: number, groundY: number, z: number, rnd: () => number) {
    const th = 5 + Math.floor(rnd() * 2);
    const topY = groundY + th;
    for (let y = topY - 3; y <= topY + 1; y++) {
      const t = y - (topY - 3);
      const r = t === 0 ? 3 : t === 1 ? 2 : 1;
      for (let dx = -r; dx <= r; dx++) {
        for (let dz = -r; dz <= r; dz++) {
          if (Math.abs(dx) === r && Math.abs(dz) === r && rnd() < 0.55) continue;
          if (this.get(x + dx, y, z + dz) === AIR) this.set(x + dx, y, z + dz, LEAVES);
        }
      }
    }
    // ствол 2×2
    for (let y = groundY + 1; y <= topY; y++) {
      this.set(x, y, z, LOG);
      this.set(x + 1, y, z, LOG);
      this.set(x, y, z + 1, LOG);
      this.set(x + 1, y, z + 1, LOG);
    }
  }

  private plantBirch(x: number, groundY: number, z: number, rnd: () => number) {
    const th = 4 + Math.floor(rnd() * 2);
    const topY = groundY + th;
    for (let y = topY - 1; y <= topY + 1; y++) {
      const r = y === topY + 1 ? 1 : 2;
      for (let dx = -r; dx <= r; dx++) {
        for (let dz = -r; dz <= r; dz++) {
          if (r === 2 && Math.abs(dx) === 2 && Math.abs(dz) === 2 && rnd() < 0.65) continue;
          if (this.get(x + dx, y, z + dz) === AIR) this.set(x + dx, y, z + dz, LEAVES);
        }
      }
    }
    for (let y = groundY + 1; y <= topY; y++) this.set(x, y, z, BIRCH_LOG);
  }

  private plantSpruce(x: number, groundY: number, z: number, rnd: () => number) {
    const th = 7 + Math.floor(rnd() * 3);
    const topY = groundY + th;
    // конус: слои еловой листвы
    for (let i = 0; i <= th - 2; i++) {
      const y = topY - i;
      const r = i <= 1 ? 1 : i <= 3 ? 2 : 3;
      for (let dx = -r; dx <= r; dx++) {
        for (let dz = -r; dz <= r; dz++) {
          if (Math.abs(dx) === r && Math.abs(dz) === r && rnd() < 0.5) continue;
          if (dx === 0 && dz === 0 && i < th - 2) continue; // ствол внутри
          if (this.get(x + dx, y, z + dz) === AIR) this.set(x + dx, y, z + dz, SPRUCE_LEAVES);
        }
      }
    }
    this.set(x, topY + 1, z, SPRUCE_LEAVES);
    for (let y = groundY + 1; y <= topY; y++) this.set(x, y, z, LOG);
  }

  private plantCactus(x: number, groundY: number, z: number, rnd: () => number) {
    const ch = 2 + Math.floor(rnd() * 3);
    for (let i = 1; i <= ch; i++) this.set(x, groundY + i, z, CACTUS);
  }
}
