import { createNoise2D } from "simplex-noise";
import {
  AIR, BEDROCK, BLOCKS, CLAY, COAL, DIAMOND_ORE, DIRT, GOLD_ORE, GRASS, GRAVEL,
  IRON_ORE, LEAVES, LOG, SAND, SANDSTONE, SNOW, STONE, WATER,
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

interface Preset {
  base: number;
  amp: number;
  tree: number;
  snow: number; // высота, выше которой снег (999 = нет снега)
}

const PRESETS: Record<WorldType, Preset> = {
  classic: { base: 17.5, amp: 10.5, tree: 0.013, snow: 999 },
  islands: { base: 18, amp: 9, tree: 0.012, snow: 999 },
  mountains: { base: 22, amp: 17, tree: 0.008, snow: 30 },
  plains: { base: 18, amp: 4.2, tree: 0.048, snow: 999 },
};

export class World {
  sx: number;
  sy: number;
  sz: number;
  data: Uint8Array;
  private heights: Int16Array;
  /** Для каждой колонки: y, с которого начинается «открытое небо» (для освещения) */
  skyH: Uint16Array;

  constructor(sx: number, sy: number, sz: number) {
    this.sx = sx;
    this.sy = sy;
    this.sz = sz;
    this.data = new Uint8Array(sx * sy * sz);
    this.heights = new Int16Array(sx * sz);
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

  /** Загрузить сохранённые данные и пересчитать свет */
  loadFrom(data: Uint8Array) {
    if (data.length !== this.data.length) {
      throw new Error("Несоответствие размера мира");
    }
    this.data.set(data);
    for (let x = 0; x < this.sx; x++)
      for (let z = 0; z < this.sz; z++) this.recomputeColumn(x, z);
  }

  /** Пересчёт столба света после изменения блока */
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

  /** Высота начала неба для колонки (за краем мира — открытое небо) */
  skyAt(x: number, z: number): number {
    if (x < 0 || z < 0 || x >= this.sx || z >= this.sz) return 0;
    return this.skyH[x + z * this.sx];
  }

  /** Y верхнего блока воды в колонке (-1, если воды нет) — для плавучести */
  topWater(x: number, z: number): number {
    if (x < 0 || z < 0 || x >= this.sx || z >= this.sz) return -1;
    for (let y = this.sy - 1; y >= 0; y--) {
      const id = this.data[this.idx(x, y, z)];
      if (id === WATER) return y;
      if (id !== AIR && id !== LEAVES) break;
    }
    return -1;
  }

  /** Высота верхнего твёрдого блока в колонке (для спавна) */
  topSolid(x: number, z: number): number {
    for (let y = this.sy - 1; y >= 0; y--) {
      const id = this.get(x, y, z);
      if (id !== AIR && id !== WATER && id !== LEAVES) return y;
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
    const n1 = createNoise2D(rnd);
    const n2 = createNoise2D(rnd);
    const n3 = createNoise2D(rnd);
    const P = PRESETS[type];

    for (let x = 0; x < this.sx; x++) {
      for (let z = 0; z < this.sz; z++) {
        const e =
          n1(x * 0.018, z * 0.018) +
          n2(x * 0.055 + 37, z * 0.055 + 37) * 0.45 +
          n3(x * 0.12 + 91, z * 0.12 + 91) * 0.16;

        let h = P.base + e * P.amp;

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
        this.heights[x + z * this.sx] = hi;

        this.set(x, 0, z, BEDROCK);
        for (let y = 1; y <= hi; y++) {
          let id: number;
          const beach = hi <= SEA_LEVEL + 1;
          const snowy = hi > P.snow;
          if (y === hi) id = snowy ? SNOW : beach ? SAND : GRASS;
          else if (y >= hi - 2) id = beach ? SAND : DIRT;
          else id = STONE;
          this.set(x, y, z, id);
        }
        for (let y = hi + 1; y <= SEA_LEVEL; y++) this.set(x, y, z, WATER);
      }
    }

    // рудные жилы: чем ценнее руда, тем глубже и реже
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

    // гравийные карманы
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

    // песчаник под песком и глина на дне водоёмов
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

    // деревья
    for (let x = 2; x < this.sx - 2; x++) {
      for (let z = 2; z < this.sz - 2; z++) {
        const h = this.heights[x + z * this.sx];
        if (this.get(x, h, z) !== GRASS) continue;
        if (rnd() >= P.tree) continue;
        this.plantTree(x, h, z, rnd);
      }
    }

    // карта неба для освещения
    for (let x = 0; x < this.sx; x++) {
      for (let z = 0; z < this.sz; z++) {
        this.recomputeColumn(x, z);
      }
    }
  }

  private plantTree(x: number, groundY: number, z: number, rnd: () => number) {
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
}
