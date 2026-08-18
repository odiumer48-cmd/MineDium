import { createNoise2D } from "simplex-noise";
import { AIR, BEDROCK, COAL, DIRT, GRASS, LEAVES, LOG, SAND, STONE, WATER } from "./blocks";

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

export class World {
  sx: number;
  sy: number;
  sz: number;
  data: Uint8Array;
  private heights: Int16Array;

  constructor(sx: number, sy: number, sz: number) {
    this.sx = sx;
    this.sy = sy;
    this.sz = sz;
    this.data = new Uint8Array(sx * sy * sz);
    this.heights = new Int16Array(sx * sz);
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

  /** Высота верхнего твёрдого блока в колонке (для спавна) */
  topSolid(x: number, z: number): number {
    for (let y = this.sy - 1; y >= 0; y--) {
      const id = this.get(x, y, z);
      if (id !== AIR && id !== WATER && id !== LEAVES) return y;
    }
    return 0;
  }

  generate(seed: number) {
    const rnd = mulberry32(seed);
    const n1 = createNoise2D(rnd);
    const n2 = createNoise2D(rnd);
    const n3 = createNoise2D(rnd);

    for (let x = 0; x < this.sx; x++) {
      for (let z = 0; z < this.sz; z++) {
        const e =
          n1(x * 0.018, z * 0.018) +
          n2(x * 0.055 + 37, z * 0.055 + 37) * 0.45 +
          n3(x * 0.12 + 91, z * 0.12 + 91) * 0.16;
        let h = Math.round(16.5 + e * 10.5);
        h = Math.max(3, Math.min(this.sy - 12, h));
        this.heights[x + z * this.sx] = h;

        this.set(x, 0, z, BEDROCK);
        for (let y = 1; y <= h; y++) {
          let id: number;
          if (y === h) id = h <= SEA_LEVEL + 1 ? SAND : GRASS;
          else if (y >= h - 2) id = h <= SEA_LEVEL + 1 ? SAND : DIRT;
          else id = STONE;
          this.set(x, y, z, id);
        }
        for (let y = h + 1; y <= SEA_LEVEL; y++) this.set(x, y, z, WATER);
      }
    }

    // угольные жилы
    const veins = Math.floor((this.sx * this.sz) / 55);
    for (let v = 0; v < veins; v++) {
      const x = 1 + Math.floor(rnd() * (this.sx - 2));
      const z = 1 + Math.floor(rnd() * (this.sz - 2));
      const h = this.heights[x + z * this.sx];
      const y = 2 + Math.floor(rnd() * Math.max(1, h - 5));
      const size = 2 + Math.floor(rnd() * 3);
      for (let i = 0; i < size; i++) {
        const bx = x + Math.floor(rnd() * 2) - (rnd() < 0.5 ? 1 : 0);
        const by = y + Math.floor(rnd() * 2) - (rnd() < 0.5 ? 1 : 0);
        const bz = z + Math.floor(rnd() * 2) - (rnd() < 0.5 ? 1 : 0);
        if (this.get(bx, by, bz) === STONE) this.set(bx, by, bz, COAL);
      }
    }

    // деревья
    for (let x = 2; x < this.sx - 2; x++) {
      for (let z = 2; z < this.sz - 2; z++) {
        const h = this.heights[x + z * this.sx];
        if (this.get(x, h, z) !== GRASS) continue;
        if (rnd() >= 0.013) continue;
        this.plantTree(x, h, z, rnd);
      }
    }
  }

  private plantTree(x: number, groundY: number, z: number, rnd: () => number) {
    const th = 4 + Math.floor(rnd() * 2);
    const topY = groundY + th;
    // крона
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
    // ствол
    for (let y = groundY + 1; y <= topY; y++) this.set(x, y, z, LOG);
  }
}
