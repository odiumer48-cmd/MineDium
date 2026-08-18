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
export const SNOW = 14;
export const GLOWSTONE = 15;
export const STONE_BRICK = 16;
export const MOSSY_COBBLE = 17;
export const GRAVEL = 18;
export const CLAY = 19;
export const SANDSTONE = 20;
export const IRON_ORE = 21;
export const GOLD_ORE = 22;
export const DIAMOND_ORE = 23;
export const BOOKSHELF = 24;
export const OBSIDIAN = 25;
export const CRAFTING_TABLE = 26;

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
  [SNOW]: { id: SNOW, name: "Снег", tiles: [T.snow, T.snow, T.snow], solid: true, opaque: true, breakable: true, sound: "soft" },
  [GLOWSTONE]: { id: GLOWSTONE, name: "Светящийся камень", tiles: [T.glowstone, T.glowstone, T.glowstone], solid: true, opaque: true, breakable: true, sound: "glass" },
  [STONE_BRICK]: { id: STONE_BRICK, name: "Каменный кирпич", tiles: [T.stoneBrick, T.stoneBrick, T.stoneBrick], solid: true, opaque: true, breakable: true, sound: "hard" },
  [MOSSY_COBBLE]: { id: MOSSY_COBBLE, name: "Замшелый булыжник", tiles: [T.mossyCobble, T.mossyCobble, T.mossyCobble], solid: true, opaque: true, breakable: true, sound: "hard" },
  [GRAVEL]: { id: GRAVEL, name: "Гравий", tiles: [T.gravel, T.gravel, T.gravel], solid: true, opaque: true, breakable: true, sound: "sand" },
  [CLAY]: { id: CLAY, name: "Глина", tiles: [T.clay, T.clay, T.clay], solid: true, opaque: true, breakable: true, sound: "soft" },
  [SANDSTONE]: { id: SANDSTONE, name: "Песчаник", tiles: [T.sandstoneTop, T.sandstoneTop, T.sandstoneSide], solid: true, opaque: true, breakable: true, sound: "hard" },
  [IRON_ORE]: { id: IRON_ORE, name: "Железная руда", tiles: [T.ironOre, T.ironOre, T.ironOre], solid: true, opaque: true, breakable: true, sound: "hard" },
  [GOLD_ORE]: { id: GOLD_ORE, name: "Золотая руда", tiles: [T.goldOre, T.goldOre, T.goldOre], solid: true, opaque: true, breakable: true, sound: "hard" },
  [DIAMOND_ORE]: { id: DIAMOND_ORE, name: "Алмазная руда", tiles: [T.diamondOre, T.diamondOre, T.diamondOre], solid: true, opaque: true, breakable: true, sound: "hard" },
  [BOOKSHELF]: { id: BOOKSHELF, name: "Книжная полка", tiles: [T.planks, T.planks, T.bookshelfSide], solid: true, opaque: true, breakable: true, sound: "wood" },
  [OBSIDIAN]: { id: OBSIDIAN, name: "Обсидиан", tiles: [T.obsidian, T.obsidian, T.obsidian], solid: true, opaque: true, breakable: true, sound: "hard" },
  [CRAFTING_TABLE]: { id: CRAFTING_TABLE, name: "Верстак", tiles: [T.craftTop, T.planks, T.craftSide], solid: true, opaque: true, breakable: true, sound: "wood" },
};

export type GameMode = "creative" | "survival";
export type WorldType = "classic" | "islands" | "mountains" | "plains";

export interface WorldConfig {
  type: WorldType;
  mode: GameMode;
  /** число или текст — текст хэшируется в зерно */
  seed: number | string;
}

export const WORLD_TYPES: { id: WorldType; name: string; desc: string }[] = [
  { id: "classic", name: "Классика", desc: "Холмы, озёра и леса — как в 2009-м" },
  { id: "islands", name: "Архипелаг", desc: "Острова, разбросанные по океану" },
  { id: "mountains", name: "Горы", desc: "Высокие пики со снежными шапками" },
  { id: "plains", name: "Равнины", desc: "Пологие луга, много деревьев" },
];

/** Хотбар: 3 страницы по 9 слотов, листаются клавишами Q / E */
export const PAGES: BlockDef[][] = [
  [
    BLOCKS[GRASS], BLOCKS[DIRT], BLOCKS[STONE], BLOCKS[COBBLE], BLOCKS[PLANKS],
    BLOCKS[LOG], BLOCKS[LEAVES], BLOCKS[GLASS], BLOCKS[BRICK],
  ],
  [
    BLOCKS[SAND], BLOCKS[SANDSTONE], BLOCKS[GRAVEL], BLOCKS[CLAY], BLOCKS[SNOW],
    BLOCKS[COAL], BLOCKS[IRON_ORE], BLOCKS[GOLD_ORE], BLOCKS[DIAMOND_ORE],
  ],
  [
    BLOCKS[STONE_BRICK], BLOCKS[MOSSY_COBBLE], BLOCKS[BOOKSHELF], BLOCKS[CRAFTING_TABLE],
    BLOCKS[GLOWSTONE], BLOCKS[OBSIDIAN], BLOCKS[WATER],
  ],
];

export const PAGE_NAMES = ["Строительство", "Природа и руды", "Декор и свет"];
