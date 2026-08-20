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

// Классическое плоское затенение граней
const SHADE = [0.62, 0.62, 0.5, 1.0, 0.8, 0.8];
/** насколько далеко за пределы чанка считаем свет */
const B = 4;

class Builder {
  positions: number[] = [];
  uvs: number[] = [];
  colors: number[] = [];
  indices: number[] = [];

  addFace(x: number, y: number, z: number, face: Face, tile: number, cornerShade: number[]) {
    this.addFaceH(x, y, z, face, tile, cornerShade, 1);
  }

  /** Грань с частичной высотой (плиты): верхние углы на y+h вместо y+1 */
  addFaceH(x: number, y: number, z: number, face: Face, tile: number, cornerShade: number[], h: number) {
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
      const s = cornerShade[ci];
      this.colors.push(s, s, s);
    }
    this.indices.push(ndx, ndx + 1, ndx + 2, ndx + 2, ndx + 1, ndx + 3);
  }

  build(): THREE.BufferGeometry | null {
    if (this.indices.length === 0) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.positions, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uvs, 2));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.colors, 3));
    g.setIndex(this.indices);
    g.computeBoundingSphere();
    return g;
  }
}

export interface ChunkMeshes {
  solid: THREE.BufferGeometry | null;
  cutout: THREE.BufferGeometry | null;
  trans: THREE.BufferGeometry | null;
}

export function buildChunkMeshes(world: World, cx: number, cz: number): ChunkMeshes {
  const x0 = cx * CHUNK;
  const z0 = cz * CHUNK;
  const rx0 = x0 - B;
  const rz0 = z0 - B;
  const rw = CHUNK + 2 * B;
  const rd = CHUNK + 2 * B;
  const rh = world.sy;

  // ---------- динамическое освещение: BFS-распространение ----------
  const light = new Uint8Array(rw * rd * rh);
  const li = (x: number, y: number, z: number) => ((x - rx0) * rd + (z - rz0)) * rh + y;
  const queue: number[] = [];
  let head = 0;

  // небесный свет: всё, что выше первого непрозрачного блока колонки
  for (let x = rx0; x < x0 + CHUNK + B; x++) {
    for (let z = rz0; z < z0 + CHUNK + B; z++) {
      const startY = world.skyAt(x, z);
      for (let y = startY; y < rh; y++) {
        const i = li(x, y, z);
        if (light[i] < 15) {
          light[i] = 15;
          queue.push(x, y, z);
        }
      }
    }
  }
  // источники света (светящийся камень)
  for (let x = rx0; x < x0 + CHUNK + B; x++) {
    for (let z = rz0; z < z0 + CHUNK + B; z++) {
      for (let y = 0; y < rh; y++) {
        const lid = world.get(x, y, z);
        if (lid === GLOWSTONE || lid === FURNACE) {
          const i = li(x, y, z);
          const lv = lid === GLOWSTONE ? 15 : 12;
          if (light[i] < lv) {
            light[i] = lv;
            queue.push(x, y, z);
          }
        }
      }
    }
  }

  const trySpread = (x: number, y: number, z: number, nl: number) => {
    if (y < 0 || y >= rh || x < rx0 || x >= rx0 + rw || z < rz0 || z >= rz0 + rd) return;
    const id = world.get(x, y, z);
    if (id !== AIR && BLOCKS[id]?.opaque) return;
    const i = li(x, y, z);
    if (nl > light[i]) {
      light[i] = nl;
      queue.push(x, y, z);
    }
  };

  while (head < queue.length) {
    const x = queue[head++];
    const y = queue[head++];
    const z = queue[head++];
    const L = light[li(x, y, z)];
    if (L <= 1) continue;
    const nl = L - 1;
    trySpread(x - 1, y, z, nl);
    trySpread(x + 1, y, z, nl);
    trySpread(x, y - 1, z, nl);
    trySpread(x, y + 1, z, nl);
    trySpread(x, y, z - 1, nl);
    trySpread(x, y, z + 1, nl);
  }

  const lightAt = (x: number, y: number, z: number): number => {
    if (y >= rh) return 15;
    if (y < 0) return 0;
    if (x < rx0 || x >= rx0 + rw || z < rz0 || z >= rz0 + rd) {
      return y >= world.skyAt(x, z) ? 15 : 2;
    }
    return light[li(x, y, z)];
  };

  // ---------- ambient occlusion по углам грани ----------
  const aoAt = (x: number, y: number, z: number, face: Face, corner: Corner): number => {
    const nx = x + face.dir[0];
    const ny = y + face.dir[1];
    const nz = z + face.dir[2];
    let a1 = -1;
    let a2 = -1;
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
    const solid = (o: [number, number, number]) =>
      BLOCKS[world.get(nx + o[0], ny + o[1], nz + o[2])]?.opaque ? 1 : 0;
    const sA = solid(o1);
    const sB = solid(o2);
    const sC = solid(oc);
    if (sA && sB) return 0.58;
    return 1 - 0.13 * (sA + sB + sC);
  };

  // ---------- обход блоков ----------
  const solid = new Builder();
  const cutout = new Builder();
  const trans = new Builder();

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
          const L = def.id === GLOWSTONE ? 15 : def.id === FURNACE ? 12 : lightAt(nx, ny, nz);
          const lightMul = 0.07 + 0.93 * (L / 15);
          const base = SHADE[f] * lightMul * (def.transparent ? 0.94 : 1);
          const cornerShade = [0, 0, 0, 0];
          for (let ci = 0; ci < 4; ci++) {
            cornerShade[ci] = base * (def.transparent ? 1 : aoAt(x, y, z, face, face.corners[ci]));
          }
          const builder = def.transparent ? trans : def.cutout ? cutout : solid;
          let bh = def.height ?? 1;
          if (id === WATER) {
            const lv = world.waterLevel(x, y, z);
            // 8 = водопад (полная высота), 0 = исток 14/16, 1..7 = поток ступенями
            bh = lv === 8 ? 1 : lv === 0 ? 0.875 : (8 - lv) / 8;
          }
          builder.addFaceH(x, y, z, face, tile, cornerShade, bh);
        }
      }
    }
  }

  return { solid: solid.build(), cutout: cutout.build(), trans: trans.build() };
}
