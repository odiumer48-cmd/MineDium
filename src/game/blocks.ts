import { T } from "./textures";

export const AIR = 0;
export const GRASS = 1;
export const DIRT = 2;
export const STONE = 3;
export const COBBLE = 4;
export const PLANKS = 5;
export const LOG = 6;
export const LEAVES = 7;
export const SAND = 8;
export const GLASS = 9;
export const BRICK = 10;
export const BEDROCK = 11;
export const WATER = 12;
export const COAL = 13;

export type SoundKind = "soft" | "hard" | "wood" | "plant" | "glass" | "sand";

export interface BlockDef {
  id: number;
  name: string;
  /** [верх, низ, бок] — индексы тайлов в атласе */
  tiles: [number, number, number];
  solid: boolean;
  /** полностью непрозрачный (скрывает грани соседей) */
  opaque: boolean;
  /** рисуется с alphaTest (листва) */
  cutout?: boolean;
  /** рисуется в прозрачном проходе (вода, стекло) */
  transparent?: boolean;
  breakable: boolean;
  sound: SoundKind;
}

export const BLOCKS: Record<number, BlockDef> = {
  [GRASS]: { id: GRASS, name: "Трава", tiles: [T.grassTop, T.dirt, T.grassSide], solid: true, opaque: true, breakable: true, sound: "soft" },
  [DIRT]: { id: DIRT, name: "Земля", tiles: [T.dirt, T.dirt, T.dirt], solid: true, opaque: true, breakable: true, sound: "soft" },
  [STONE]: { id: STONE, name: "Камень", tiles: [T.stone, T.stone, T.stone], solid: true, opaque: true, breakable: true, sound: "hard" },
  [COBBLE]: { id: COBBLE, name: "Булыжник", tiles: [T.cobble, T.cobble, T.cobble], solid: true, opaque: true, breakable: true, sound: "hard" },
  [PLANKS]: { id: PLANKS, name: "Доски", tiles: [T.planks, T.planks, T.planks], solid: true, opaque: true, breakable: true, sound: "wood" },
  [LOG]: { id: LOG, name: "Бревно", tiles: [T.logTop, T.logTop, T.logSide], solid: true, opaque: true, breakable: true, sound: "wood" },
  [LEAVES]: { id: LEAVES, name: "Листва", tiles: [T.leaves, T.leaves, T.leaves], solid: true, opaque: false, cutout: true, breakable: true, sound: "plant" },
  [SAND]: { id: SAND, name: "Песок", tiles: [T.sand, T.sand, T.sand], solid: true, opaque: true, breakable: true, sound: "sand" },
  [GLASS]: { id: GLASS, name: "Стекло", tiles: [T.glass, T.glass, T.glass], solid: true, opaque: false, transparent: true, breakable: true, sound: "glass" },
  [BRICK]: { id: BRICK, name: "Кирпич", tiles: [T.brick, T.brick, T.brick], solid: true, opaque: true, breakable: true, sound: "hard" },
  [BEDROCK]: { id: BEDROCK, name: "Коренная порода", tiles: [T.bedrock, T.bedrock, T.bedrock], solid: true, opaque: true, breakable: false, sound: "hard" },
  [WATER]: { id: WATER, name: "Вода", tiles: [T.water, T.water, T.water], solid: false, opaque: false, transparent: true, breakable: false, sound: "soft" },
  [COAL]: { id: COAL, name: "Угольная руда", tiles: [T.coalOre, T.coalOre, T.coalOre], solid: true, opaque: true, breakable: true, sound: "hard" },
};

/** Хотбар в духе Classic: 9 слотов */
export const HOTBAR: BlockDef[] = [
  BLOCKS[GRASS],
  BLOCKS[DIRT],
  BLOCKS[STONE],
  BLOCKS[COBBLE],
  BLOCKS[PLANKS],
  BLOCKS[LOG],
  BLOCKS[LEAVES],
  BLOCKS[GLASS],
  BLOCKS[BRICK],
];
