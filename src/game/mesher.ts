import * as THREE from "three";
import { CHUNK, World } from "./world";
import { AIR, BLOCKS, FURNACE, GLOWSTONE, WATER } from "./blocks";
import { ATLAS_COLS, ATLAS_ROWS } from "./textures";

interface Corner {
  pos: [number, number, number];
  uv: [number, number];
}
interface Face {
  dir: [number, number, number];
  corners: Corner[];
}

// Порядок: -x, +x, -y, +y, -z, +z
const FACES: Face[] = [
  {
    dir: [-1, 0, 0],
    corners: [
      { pos: [0, 1, 0], uv: [0, 1] },
      { pos: [0, 0, 0], uv: [0, 0] },
      { pos: [0, 1, 1], uv: [1, 1] },
      { pos: [0, 0, 1], uv: [1, 0] },
    ],
  },
  {
    dir: [1, 0, 0],
    corners: [
      { pos: [1, 1, 1], uv: [0, 1] },
      { pos: [1, 0, 1], uv: [0, 0] },
      { pos: [1, 1, 0], uv: [1, 1] },
      { pos: [1, 0, 0], uv: [1, 0] },
    ],
  },
  {
    dir: [0, -1, 0],
    corners: [
      { pos: [1, 0, 1], uv: [1, 0] },
      { pos: [0, 0, 1], uv: [0, 0] },
      { pos: [1, 0, 0], uv: [1, 1] },
      { pos: [0, 0, 0], uv: [0, 1] },
    ],
  },
  {
    dir: [0, 1, 0],
    corners: [
      { pos: [0, 1, 1], uv: [1, 1] },
      { pos: [1, 1, 1], uv: [0, 1] },
      { pos: [0, 1, 0], uv: [1, 0] },
      { pos: [1, 1, 0], uv: [0, 0] },
    ],
  },
  {
    dir: [0, 0, -1],
    corners: [
      { pos: [1, 0, 0], uv: [0, 0] },
      { pos: [0, 0, 0], uv: [1, 0] },
      { pos: [1, 1, 0], uv: [0, 1] },
      { pos: [0, 1, 0], uv: [1, 1] },
    ],
  },
  {
    dir: [0, 0, 1],
    corners: [
      { pos: [0, 0, 1], uv: [0, 0] },
      { pos: [1, 0, 1], uv: [1, 0] },
      { pos: [0, 1, 1], uv: [0, 1] },
      { pos: [1, 1, 1], uv: [1, 1] },
    ],
  },
];

// Затенение граней (низ темнее, верх светлее — как в MC)
const SHADE = [0.6, 0.6, 0.5, 1.0, 0.8, 0.8];
/** насколько далеко за пределы чанка считаем свет */
const B = 4;
/** множители AO по уровням 0..3 (как в современном MC) */
const AO_MUL = [0.5, 0.68, 0.85, 1.0];

class Builder {
  positions: number[] = [];
  uvs: number[] = [];
  colors: number[] = [];
  indices: number[] = [];
  /** 1 — вершина поверхности воды (для волн в шейдере) */
  tops: number[] = [];
  private withTops = false;

  constructor(withTops = false) {
    this.withTops = withTops;
  }

  /** Грань с частичной высотой (плиты, вода) и попиксельным светом/AO по углам */
  addFaceH(
    x: number, y: number, z: number,
    face: Face, tile: number,
    cornerRGB: number[][], aos: number[],
    h: number, top: boolean,
  ) {
    const tx = tile % ATLAS_COLS;
    const ty = Math.floor(tile / ATLAS_COLS);
    const ndx = this.positions.length / 3;
    for (let ci = 0; ci < 4; ci++) {
      const c = face.corners[ci];
      const py = c.pos[1] === 1 ? h : 0;
      this.positions.push(x + c.pos[0], y + py, z + c.pos[2]);
      this.uvs.push(
        (tx + c.uv[0]) / ATLAS_COLS,
        (ATLAS_ROWS - 1 - ty + c.uv[1]) / ATLAS_ROWS,
      );
      const rgb = cornerRGB[ci];
      this.colors.push(rgb[0], rgb[1], rgb[2]);
      if (this.withTops) this.tops.push(top && c.pos[1] === 1 ? 1 : 0);
    }
    // MC-приём: переворачиваем диагональ, чтобы AO не давал швов
    if (aos[0] + aos[3] < aos[1] + aos[2]) {
      this.indices.push(ndx, ndx + 1, ndx + 3, ndx, ndx + 3, ndx + 2);
    } else {
      this.indices.push(ndx, ndx + 1, ndx + 2, ndx + 2, ndx + 1, ndx + 3);
    }
  }

  build(): THREE.BufferGeometry | null {
    if (this.indices.length === 0) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.positions, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uvs, 2));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.colors, 3));
    if (this.withTops) g.setAttribute("aTop", new THREE.Float32BufferAttribute(this.tops, 1));
    g.setIndex(this.indices);
    g.computeBoundingSphere();
    return g;
  }
}

export interface ChunkMeshes {
  solid: THREE.BufferGeometry | null;
  cutout: THREE.BufferGeometry | null;
  trans: THREE.BufferGeometry | null;
  water: THREE.BufferGeometry | null;
}

export function buildChunkMeshes(world: World, cx: number, cz: number): ChunkMeshes {
  const x0 = cx * CHUNK;
  const z0 = cz * CHUNK;
  const rx0 = x0 - B;
  const rz0 = z0 - B;
  const rw = CHUNK + 2 * B;
  const rd = CHUNK + 2 * B;
  const rh = world.sy;

  // ---------- раздельный свет: небо и источники ----------
  const skyL = new Uint8Array(rw * rd * rh);
  const blkL = new Uint8Array(rw * rd * rh);
  const li = (x: number, y: number, z: number) => ((x - rx0) * rd + (z - rz0)) * rh + y;
  const queue: number[] = [];
  let head = 0;

  // небесный свет: всё, что выше первого непрозрачного блока колонки
  for (let x = rx0; x < x0 + CHUNK + B; x++) {
    for (let z = rz0; z < z0 + CHUNK + B; z++) {
      const startY = world.skyAt(x, z);
      for (let y = startY; y < rh; y++) {
        const i = li(x, y, z);
        if (skyL[i] < 15) {
          skyL[i] = 15;
          queue.push(x, y, z, 0);
        }
      }
    }
  }
  // источники (светящийся камень, печь)
  for (let x = rx0; x < x0 + CHUNK + B; x++) {
    for (let z = rz0; z < z0 + CHUNK + B; z++) {
      for (let y = 0; y < rh; y++) {
        const lid = world.get(x, y, z);
        if (lid === GLOWSTONE || lid === FURNACE) {
          const i = li(x, y, z);
          const lv = lid === GLOWSTONE ? 15 : 12;
          if (blkL[i] < lv) {
            blkL[i] = lv;
            queue.push(x, y, z, 1);
          }
        }
      }
    }
  }

  const trySpread = (x: number, y: number, z: number, nl: number, ch: number) => {
    if (y < 0 || y >= rh || x < rx0 || x >= rx0 + rw || z < rz0 || z >= rz0 + rd) return;
    const id = world.get(x, y, z);
    if (id !== AIR && BLOCKS[id]?.opaque) return;
    const i = li(x, y, z);
    const arr = ch === 0 ? skyL : blkL;
    if (nl > arr[i]) {
      arr[i] = nl;
      queue.push(x, y, z, ch);
    }
  };

  while (head < queue.length) {
    const x = queue[head++];
    const y = queue[head++];
    const z = queue[head++];
    const ch = queue[head++];
    const arr = ch === 0 ? skyL : blkL;
    const L = arr[li(x, y, z)];
    if (L <= 1) continue;
    const nl = L - 1;
    trySpread(x - 1, y, z, nl, ch);
    trySpread(x + 1, y, z, nl, ch);
    trySpread(x, y - 1, z, nl, ch);
    trySpread(x, y + 1, z, nl, ch);
    trySpread(x, y, z - 1, nl, ch);
    trySpread(x, y, z + 1, nl, ch);
  }

  const skyAtCell = (x: number, y: number, z: number): number => {
    if (y >= rh) return 15;
    if (y < 0) return 0;
    if (x < rx0 || x >= rx0 + rw || z < rz0 || z >= rz0 + rd) {
      return y >= world.skyAt(x, z) ? 15 : 1;
    }
    return skyL[li(x, y, z)];
  };
  const blkAtCell = (x: number, y: number, z: number): number => {
    if (y < 0 || y >= rh) return 0;
    if (x < rx0 || x >= rx0 + rw || z < rz0 || z >= rz0 + rd) return 0;
    return blkL[li(x, y, z)];
  };

  const opaque = (x: number, y: number, z: number) => !!BLOCKS[world.get(x, y, z)]?.opaque;

  /** Попиксельный свет + AO: интерполяция 4 соседних ячеек угла (smooth lighting как в MC) */
  const vertexLight = (
    x: number, y: number, z: number, face: Face, corner: Corner,
  ): { rgb: number[]; ao: number } => {
    const nx = x + face.dir[0];
    const ny = y + face.dir[1];
    const nz = z + face.dir[2];
    // касательные оси грани
    let a1 = -1, a2 = -1;
    for (let a = 0; a < 3; a++) {
      if (face.dir[a] === 0) {
        if (a1 < 0) a1 = a;
        else a2 = a;
      }
    }
    const s1 = corner.pos[a1] === 1 ? 1 : -1;
    const s2 = corner.pos[a2] === 1 ? 1 : -1;
    const o1: [number, number, number] = [0, 0, 0];
    const o2: [number, number, number] = [0, 0, 0];
    const oc: [number, number, number] = [0, 0, 0];
    o1[a1] = s1;
    o2[a2] = s2;
    oc[a1] = s1;
    oc[a2] = s2;

    // AO (по правилам MC: если обе стороны твёрдые — угол тёмный)
    const sA = opaque(nx + o1[0], ny + o1[1], nz + o1[2]) ? 1 : 0;
    const sB = opaque(nx + o2[0], ny + o2[1], nz + o2[2]) ? 1 : 0;
    const sC = opaque(nx + oc[0], ny + oc[1], nz + oc[2]) ? 1 : 0;
    const aoLevel = sA && sB ? 0 : 3 - (sA + sB + sC);
    const aoMul = AO_MUL[aoLevel];

    // свет: среднее по 4 ячейкам вокруг угла (сама ячейка + два боковых смещения + диагональ)
    let skySum = 0, blkSum = 0, n = 0;
    const offs: [number, number, number][] = [
      [0, 0, 0], o1, o2, oc,
    ];
    for (const o of offs) {
      const cx2 = nx + o[0], cy2 = ny + o[1], cz2 = nz + o[2];
      skySum += skyAtCell(cx2, cy2, cz2);
      blkSum += blkAtCell(cx2, cy2, cz2);
      n++;
    }
    const skyC = skySum / (15 * n);
    const blkC = blkSum / (15 * n);

    // итог: ярче из двух; свет ламп — тёплый, небесный — чуть холодный
    const L = Math.max(skyC, blkC);
    const warm = (skyC + blkC) > 0 ? blkC / (skyC + blkC) : 0;
    const r = (0.05 + 0.95 * L) * (1.0 + 0.05 * warm);
    const g = (0.05 + 0.95 * L) * (1.0 - 0.15 * warm);
    const b = (0.05 + 0.95 * L) * (1.0 - 0.37 * warm + 0.04 * (1 - warm));
    return { rgb: [r * aoMul, g * aoMul, b * aoMul], ao: aoLevel };
  };

  // ---------- обход блоков ----------
  const solid = new Builder();
  const cutout = new Builder();
  const trans = new Builder();
  const water = new Builder(true);

  for (let lx = 0; lx < CHUNK; lx++) {
    for (let lz = 0; lz < CHUNK; lz++) {
      const x = x0 + lx;
      const z = z0 + lz;
      for (let y = 0; y < rh; y++) {
        const id = world.get(x, y, z);
        if (id === AIR) continue;
        const def = BLOCKS[id];
        if (!def) continue;

        for (let f = 0; f < 6; f++) {
          const face = FACES[f];
          const nx = x + face.dir[0];
          const ny = y + face.dir[1];
          const nz = z + face.dir[2];
          let nid: number;
          if (ny < 0) nid = -1;
          else nid = world.get(nx, ny, nz);
          if (nid === -1) continue;

          let visible: boolean;
          if (def.transparent) {
            visible = nid === AIR;
          } else {
            const ndef = BLOCKS[nid];
            visible = nid === AIR || (!!ndef && !ndef.opaque && nid !== id);
          }
          if (!visible) continue;

          const tile = face.dir[1] === 1 ? def.tiles[0] : face.dir[1] === -1 ? def.tiles[1] : def.tiles[2];
          const cornerRGB: number[][] = [];
          const aos: number[] = [];
          for (let ci = 0; ci < 4; ci++) {
            const vl = vertexLight(x, y, z, face, face.corners[ci]);
            const mul = SHADE[f] * (def.transparent ? 0.94 : 1);
            cornerRGB.push([vl.rgb[0] * mul, vl.rgb[1] * mul, vl.rgb[2] * mul]);
            aos.push(vl.ao);
          }

          let bh = def.height ?? 1;
          if (id === WATER) {
            const lv = world.waterLevel(x, y, z);
            bh = lv === 8 ? 1 : lv === 0 ? 0.875 : (8 - lv) / 8;
            water.addFaceH(x, y, z, face, tile, cornerRGB, aos, bh, true);
            continue;
          }
          const builder = def.transparent ? trans : def.cutout ? cutout : solid;
          builder.addFaceH(x, y, z, face, tile, cornerRGB, aos, bh, false);
        }
      }
    }
  }

  return {
    solid: solid.build(),
    cutout: cutout.build(),
    trans: trans.build(),
    water: water.build(),
  };
}
