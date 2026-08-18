import * as THREE from "three";
import { CHUNK, World } from "./world";
import { AIR, BLOCKS } from "./blocks";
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

// Классическое плоское затенение ориентации граней
const SHADE = [0.62, 0.62, 0.5, 1.0, 0.8, 0.8];

// Соседи вершин для AO (в плоскости грани), по граням
const AO_CORNERS: number[][][] = [
  [[-1, 0, 0], [0, 0, -1], [-1, 0, -1]],
  [[1, 0, 0], [0, 0, -1], [1, 0, -1]],
  [[-1, 0, 0], [1, 0, 0], [0, 0, -1]],
  [[-1, 0, 0], [1, 0, 0], [0, 0, 1]],
  [[0, -1, 0], [0, 0, -1], [0, -1, -1]],
  [[0, -1, 0], [0, 0, 1], [0, -1, 1]],
];
// Слой, в котором лежит плоскость грани (для AO)
const AO_LAYER: number[][] = [
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
  [1, 0, 0],
  [-1, 0, 0],
];

/**
 * Динамическое освещение: свет грани зависит от того,
 * насколько глубоко соседняя ячейка находится под «открытым небом» своей колонки.
 * Под землёй — темно; выкопал пещеру — стало светлее.
 */
function faceShade(world: World, x: number, y: number, z: number, f: number): number {
  const dir = FACES[f].dir;
  const nx = x + dir[0];
  const ny = y + dir[1];
  const nz = z + dir[2];

  let light: number;
  if (ny < 0) {
    light = 0.07;
  } else {
    const sh = world.skyAt(nx, nz);
    const depth = sh - 1 - ny;
    light = depth <= 0 ? 1 : Math.max(0.05, Math.pow(0.78, depth));
    if (dir[1] === -1) light *= 0.6; // пол пещеры чуть темнее стен
  }

  let ao = 1;
  const layer = AO_LAYER[f];
  for (const c of AO_CORNERS[f]) {
    const id = world.get(x + layer[0] + c[0], y + layer[1] + c[1], z + layer[2] + c[2]);
    const def = BLOCKS[id];
    if (def && (def.solid || def.cutout)) ao -= 0.055;
  }

  return SHADE[f] * light * ao;
}

class Builder {
  positions: number[] = [];
  uvs: number[] = [];
  colors: number[] = [];
  indices: number[] = [];

  addFace(x: number, y: number, z: number, face: Face, tile: number, shade: number) {
    const tx = tile % ATLAS_COLS;
    const ty = Math.floor(tile / ATLAS_COLS);
    const ndx = this.positions.length / 3;
    for (const c of face.corners) {
      this.positions.push(x + c.pos[0], y + c.pos[1], z + c.pos[2]);
      this.uvs.push(
        (tx + c.uv[0]) / ATLAS_COLS,
        (ATLAS_ROWS - 1 - ty + c.uv[1]) / ATLAS_ROWS,
      );
      this.colors.push(shade, shade, shade);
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
  const solid = new Builder();
  const cutout = new Builder();
  const trans = new Builder();
  const x0 = cx * CHUNK;
  const z0 = cz * CHUNK;

  for (let lx = 0; lx < CHUNK; lx++) {
    for (let lz = 0; lz < CHUNK; lz++) {
      const x = x0 + lx;
      const z = z0 + lz;
      for (let y = 0; y < world.sy; y++) {
        const id = world.get(x, y, z);
        if (id === AIR) continue;
        const def = BLOCKS[id];
        if (!def) continue;

        for (let f = 0; f < 6; f++) {
          const face = FACES[f];
          const nx = x + face.dir[0];
          const ny = y + face.dir[1];
          const nz = z + face.dir[2];
          // ниже мира — «твёрдо», выше/сбоку за краем — воздух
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
          const shade = faceShade(world, x, y, z, f) * (def.transparent ? 0.94 : 1);
          const builder = def.transparent ? trans : def.cutout ? cutout : solid;
          builder.addFace(x, y, z, face, tile, shade);
        }
      }
    }
  }

  return { solid: solid.build(), cutout: cutout.build(), trans: trans.build() };
}
