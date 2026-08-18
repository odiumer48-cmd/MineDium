import { createNoise2D } from "simplex-noise";
import {
  AIR, BEDROCK, COAL, DIRT, GRASS, LEAVES, LOG, SAND, SNOW, STONE, WATER,
  BLOCKS, type WorldType,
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

export class World {
  sx: number;
  sy: number;
  sz: number;
  data: Uint8Array;
  private heights: Int16Array;
  /** Небесная карта: skyH[i] = первый (снизу) y, открытый небу. Нужно для освещения */
  skyH: Int16Array;

  constructor(sx: number, sy: number, sz: number) {
    this.sx = sx;
    this.sy = sy;
    this.sz = sz;
    this.data = new Uint8Array(sx * sy * sz);
    this.heights = new Int16Array(sx * sz);
    this.skyH = new Int16Array(sx * sz);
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
    this.recomputeColumn(x, z);
  }

  /** Высота верхнего твёрдого блока в колонке (для спавна) */
  topSolid(x: number, z: number): number {
    for (let y = this.sy - 1; y >= 0; y--) {
      const id = this.get(x, y, z);
      if (id !== AIR && id !== WATER && id !== LEAVES) return y;
    }
    return 0;
  }

  /** Освещённость неба для грани, обращённой в клетку (x,y,z): 1 на свету, ~0.08 в глубине */
  skyLight(x: number, y: number, z: number): number {
    let col: number;
    if (x < 0 || z < 0 || x >= this.sx || z >= this.sz) return 1; // за краем мира — всегда свет
    col = this.skyH[x + z * this.sx];
    const depth = col - y; // насколько клетка ниже поверхности
    if (depth <= 0) return 1;
    return Math.max(0.08, 1 - depth * 0.17);
  }

  private recomputeColumn(x: number, z: number) {
    let top = -1;
    for (let y = this.sy - 1; y >= 0; y--) {
      const id = this.data[this.idx(x, y, z)];
      if (id !== AIR && BLOCKS[id]?.opaque) {
        top = y;
        break;
      }
    }
    this.skyH[x + z * this.sx] = top + 1;
  }

  private recomputeSky() {
    for (let x = 0; x < this.sx; x++) for (let z = 0; z < this.sz; z++) this.recomputeColumn(x, z);
  }

  generate(seed: number, type: WorldType) {
    const rnd = mulberry32(seed);
    const n1 = createNoise2D(rnd);
    const n2 = createNoise2D(rnd);
    const n3 = createNoise2D(rnd);

    const heightAt = (x: number, z: number): number => {
      let h: number;
      switch (type) {
        case "plains": {
          const e = n1(x * 0.02, z * 0.02) + n2(x * 0.07 + 37, z * 0.07 + 37) * 0.3;
          h = 17.5 + e * 2.4;
          break;
        }
        case "islands": {
          const v = n1(x * 0.042, z * 0.042) * 0.62 + n2(x * 0.013, z * 0.013) * 0.38;
          h = SEA_LEVEL - 10 + (v + 1) * 13.5 + n3(x * 0.11, z * 0.11) * 1.2;
          break;
        }
        case "mountains": {
          const ridge = Math.pow(1 - Math.abs(n2(x * 0.028, z * 0.028)), 2.1);
          h = 7 + n1(x * 0.02, z * 0.02) * 5.5 + ridge * 27 + n3(x * 0.09, z * 0.09) * 2;
          break;
        }
        default: {
          const e =
            n1(x * 0.018, z * 0.018) +
            n2(x * 0.055 + 37, z * 0.055 + 37) * 0.45 +
            n3(x * 0.12 + 91, z * 0.12 + 91) * 0.16;
          h = 16.5 + e * 10.5;
        }
      }
      return Math.max(2, Math.min(this.sy - 11, Math.round(h)));
    };

    for (let x = 0; x < this.sx; x++) {
      for (let z = 0; z < this.sz; z++) {
        const h = heightAt(x, z);
        this.heights[x + z * this.sx] = h;
        const beach = h <= SEA_LEVEL + 1;
        const snowy = type === "mountains" && h >= 33;

        this.set(x, 0, z, BEDROCK);
        for (let y = 1; y <= h; y++) {
          let id: number;
          if (y === h) id = snowy ? SNOW : beach ? SAND : GRASS;
          else if (y >= h - 2) id = snowy ? (y >= h - 1 ? SNOW : STONE) : beach ? SAND : DIRT;
          else id = STONE;
          this.data[this.idx(x, y, z)] = id;
        }
        for (let y = h + 1; y <= SEA_LEVEL; y++) this.data[this.idx(x, y, z)] = WATER;
      }
    }

    // угольные жилы
    const veins = Math.floor((this.sx * this.sz) / 52);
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
        if (this.inBounds(bx, by, bz) && this.data[this.idx(bx, by, bz)] === STONE)
          this.data[this.idx(bx, by, bz)] = COAL;
      }
    }

    // пещеры (простые «червоточины» в камне) — чтобы было куда спускаться в темноту
    const caves = Math.floor((this.sx * this.sz) / 160);
    for (let c = 0; c < caves; c++) {
      let cx = 4 + rnd() * (this.sx - 8);
      let cz = 4 + rnd() * (this.sz - 8);
      let cy = 3 + rnd() * 9;
      let yaw = rnd() * Math.PI * 2;
      const len = 24 + Math.floor(rnd() * 40);
      for (let i = 0; i < len; i++) {
        yaw += (rnd() - 0.5) * 0.7;
        cx += Math.cos(yaw) * 1.1;
        cz += Math.sin(yaw) * 1.1;
        cy += (rnd() - 0.5) * 0.8;
        const r = 1 + Math.floor(rnd() * 2);
        for (let dx = -r; dx <= r; dx++)
          for (let dy = -r; dy <= r; dy++)
            for (let dz = -r; dz <= r; dz++) {
              if (dx * dx + dy * dy + dz * dz > r * r + 0.5) continue;
              const bx = Math.round(cx + dx), by = Math.round(cy + dy), bz = Math.round(cz + dz);
              if (by < 2) continue;
              if (!this.inBounds(bx, by, bz)) continue;
              const id = this.data[this.idx(bx, by, bz)];
              if (id === STONE || id === COAL) this.data[this.idx(bx, by, bz)] = AIR;
            }
      }
    }

    // деревья
    const treeDensity = type === "plains" ? 0.02 : type === "mountains" ? 0.008 : type === "islands" ? 0.012 : 0.013;
    for (let x = 2; x < this.sx - 2; x++) {
      for (let z = 2; z < this.sz - 2; z++) {
        const h = this.heights[x + z * this.sx];
        if (this.get(x, h, z) !== GRASS) continue;
        if (rnd() >= treeDensity) continue;
        this.plantTree(x, h, z, rnd);
      }
    }

    this.recomputeSky();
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
          if (this.get(x + dx, y, z + dz) === AIR) this.data[this.idx(x + dx, y, z + dz)] = LEAVES;
        }
      }
    }
    for (let y = groundY + 1; y <= topY; y++) this.data[this.idx(x, y, z)] = LOG;
  }
}
