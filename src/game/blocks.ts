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
export const FURNACE = 27;
export const FENCE = 31;
export const RAIL = 32;
export const BIRCH_LOG = 28;
export const SPRUCE_LEAVES = 29;
export const CACTUS = 30;
// плиты (полублоки)
export const OAK_SLAB = 33;
export const STONE_SLAB = 34;
export const COBBLE_SLAB = 35;
export const SANDSTONE_SLAB = 36;
export const BRICK_SLAB = 37;
export const STONE_BRICK_SLAB = 38;
// декор
export const MOSSY_STONE_BRICK = 39;
export const TERRACOTTA = 40;
export const CHISELED_STONE_BRICK = 41;
export const DARK_PLANKS = 42;
// двери (закрытая/открытая, низ/верх)
export const DOOR_BOT = 43;
export const DOOR_TOP = 44;
export const DOOR_BOT_O = 45;
export const DOOR_TOP_O = 46;
export const CHEST = 47;
export const IRON_BARS = 48;
export const LILY_PAD = 49;
export const CAULDRON = 50;
export const MUSHROOM_RED = 51;
export const MUSHROOM_BROWN = 52;
export const COBWEB = 53;
export const PUMPKIN = 54;
export const SWAMP_GRASS = 55;

export const SLABS = [OAK_SLAB, STONE_SLAB, COBBLE_SLAB, SANDSTONE_SLAB, BRICK_SLAB, STONE_BRICK_SLAB];
export const DOORS = [DOOR_BOT, DOOR_TOP, DOOR_BOT_O, DOOR_TOP_O];
export const isSlab = (id: number) => SLABS.includes(id);
export const isDoor = (id: number) => DOORS.includes(id);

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
  /** время разрушения рукой, секунды */
  hardness: number;
  /** минимальный уровень кирки для дропа (0 — кирка не нужна) */
  minPick: number;
  /** высота блока (1 — полный, 0.5 — плита). По умолчанию 1 */
  height?: number;
}

export const BLOCKS: Record<number, BlockDef> = {
  [GRASS]: { id: GRASS, name: "Трава", tiles: [T.grassTop, T.dirt, T.grassSide], solid: true, opaque: true, breakable: true, sound: "soft", hardness: 0.6, minPick: 0 },
  [DIRT]: { id: DIRT, name: "Земля", tiles: [T.dirt, T.dirt, T.dirt], solid: true, opaque: true, breakable: true, sound: "soft", hardness: 0.5, minPick: 0 },
  [STONE]: { id: STONE, name: "Камень", tiles: [T.stone, T.stone, T.stone], solid: true, opaque: true, breakable: true, sound: "hard", hardness: 5, minPick: 1 },
  [COBBLE]: { id: COBBLE, name: "Булыжник", tiles: [T.cobble, T.cobble, T.cobble], solid: true, opaque: true, breakable: true, sound: "hard", hardness: 4.5, minPick: 1 },
  [PLANKS]: { id: PLANKS, name: "Доски", tiles: [T.planks, T.planks, T.planks], solid: true, opaque: true, breakable: true, sound: "wood", hardness: 1.4, minPick: 0 },
  [LOG]: { id: LOG, name: "Бревно", tiles: [T.logTop, T.logTop, T.logSide], solid: true, opaque: true, breakable: true, sound: "wood", hardness: 1.6, minPick: 0 },
  [LEAVES]: { id: LEAVES, name: "Листва", tiles: [T.leaves, T.leaves, T.leaves], solid: true, opaque: false, cutout: true, breakable: true, sound: "plant", hardness: 0.25, minPick: 0 },
  [SAND]: { id: SAND, name: "Песок", tiles: [T.sand, T.sand, T.sand], solid: true, opaque: true, breakable: true, sound: "sand", hardness: 0.5, minPick: 0 },
  [GLASS]: { id: GLASS, name: "Стекло", tiles: [T.glass, T.glass, T.glass], solid: true, opaque: false, transparent: true, breakable: true, sound: "glass", hardness: 0.3, minPick: 0 },
  [BRICK]: { id: BRICK, name: "Кирпич", tiles: [T.brick, T.brick, T.brick], solid: true, opaque: true, breakable: true, sound: "hard", hardness: 4.5, minPick: 1 },
  [BEDROCK]: { id: BEDROCK, name: "Коренная порода", tiles: [T.bedrock, T.bedrock, T.bedrock], solid: true, opaque: true, breakable: false, sound: "hard", hardness: 999, minPick: 0 },
  [WATER]: { id: WATER, name: "Вода", tiles: [T.water, T.water, T.water], solid: false, opaque: false, transparent: true, breakable: false, sound: "soft", hardness: 999, minPick: 0 },
  [COAL]: { id: COAL, name: "Угольная руда", tiles: [T.coalOre, T.coalOre, T.coalOre], solid: true, opaque: true, breakable: true, sound: "hard", hardness: 5.5, minPick: 1 },
  [SNOW]: { id: SNOW, name: "Снег", tiles: [T.snow, T.snow, T.snow], solid: true, opaque: true, breakable: true, sound: "soft", hardness: 0.4, minPick: 0 },
  [GLOWSTONE]: { id: GLOWSTONE, name: "Светящийся камень", tiles: [T.glowstone, T.glowstone, T.glowstone], solid: true, opaque: true, breakable: true, sound: "glass", hardness: 0.45, minPick: 0 },
  [STONE_BRICK]: { id: STONE_BRICK, name: "Каменный кирпич", tiles: [T.stoneBrick, T.stoneBrick, T.stoneBrick], solid: true, opaque: true, breakable: true, sound: "hard", hardness: 4.5, minPick: 1 },
  [MOSSY_COBBLE]: { id: MOSSY_COBBLE, name: "Замшелый булыжник", tiles: [T.mossyCobble, T.mossyCobble, T.mossyCobble], solid: true, opaque: true, breakable: true, sound: "hard", hardness: 4.5, minPick: 1 },
  [GRAVEL]: { id: GRAVEL, name: "Гравий", tiles: [T.gravel, T.gravel, T.gravel], solid: true, opaque: true, breakable: true, sound: "sand", hardness: 0.55, minPick: 0 },
  [CLAY]: { id: CLAY, name: "Глина", tiles: [T.clay, T.clay, T.clay], solid: true, opaque: true, breakable: true, sound: "soft", hardness: 0.55, minPick: 0 },
  [SANDSTONE]: { id: SANDSTONE, name: "Песчаник", tiles: [T.sandstoneTop, T.sandstoneTop, T.sandstoneSide], solid: true, opaque: true, breakable: true, sound: "hard", hardness: 4, minPick: 1 },
  [IRON_ORE]: { id: IRON_ORE, name: "Железная руда", tiles: [T.ironOre, T.ironOre, T.ironOre], solid: true, opaque: true, breakable: true, sound: "hard", hardness: 6, minPick: 2 },
  [GOLD_ORE]: { id: GOLD_ORE, name: "Золотая руда", tiles: [T.goldOre, T.goldOre, T.goldOre], solid: true, opaque: true, breakable: true, sound: "hard", hardness: 5.5, minPick: 2 },
  [DIAMOND_ORE]: { id: DIAMOND_ORE, name: "Алмазная руда", tiles: [T.diamondOre, T.diamondOre, T.diamondOre], solid: true, opaque: true, breakable: true, sound: "hard", hardness: 6.5, minPick: 3 },
  [BOOKSHELF]: { id: BOOKSHELF, name: "Книжная полка", tiles: [T.planks, T.planks, T.bookshelfSide], solid: true, opaque: true, breakable: true, sound: "wood", hardness: 1.4, minPick: 0 },
  [OBSIDIAN]: { id: OBSIDIAN, name: "Обсидиан", tiles: [T.obsidian, T.obsidian, T.obsidian], solid: true, opaque: true, breakable: true, sound: "hard", hardness: 15, minPick: 3 },
  [CRAFTING_TABLE]: { id: CRAFTING_TABLE, name: "Верстак", tiles: [T.craftTop, T.planks, T.craftSide], solid: true, opaque: true, breakable: true, sound: "wood", hardness: 1.5, minPick: 0 },
  [FURNACE]: { id: FURNACE, name: "Печь", tiles: [T.cobble, T.cobble, T.furnaceFront], solid: true, opaque: true, breakable: true, sound: "hard", hardness: 4.5, minPick: 1 },
  [BIRCH_LOG]: { id: BIRCH_LOG, name: "Берёза", tiles: [T.birchLogTop, T.birchLogTop, T.birchLogSide], solid: true, opaque: true, breakable: true, sound: "wood", hardness: 1.6, minPick: 0 },
  [SPRUCE_LEAVES]: { id: SPRUCE_LEAVES, name: "Еловая листва", tiles: [T.spruceLeaves, T.spruceLeaves, T.spruceLeaves], solid: true, opaque: false, cutout: true, breakable: true, sound: "plant", hardness: 0.25, minPick: 0 },
  [CACTUS]: { id: CACTUS, name: "Кактус", tiles: [T.cactusTop, T.cactusTop, T.cactusSide], solid: true, opaque: true, breakable: true, sound: "soft", hardness: 0.5, minPick: 0 },
  [FENCE]: { id: FENCE, name: "Забор", tiles: [T.fence, T.fence, T.fence], solid: true, opaque: true, breakable: true, sound: "wood", hardness: 1.2, minPick: 0 },
  [RAIL]: { id: RAIL, name: "Рельсы", tiles: [T.rail, T.rail, T.rail], solid: false, opaque: false, transparent: true, breakable: true, sound: "hard", hardness: 0.4, minPick: 0 },
  // плиты
  [OAK_SLAB]: { id: OAK_SLAB, name: "Дубовая плита", tiles: [T.planks, T.planks, T.planks], solid: true, opaque: false, breakable: true, sound: "wood", hardness: 1.4, minPick: 0, height: 0.5 },
  [STONE_SLAB]: { id: STONE_SLAB, name: "Каменная плита", tiles: [T.stone, T.stone, T.stone], solid: true, opaque: false, breakable: true, sound: "hard", hardness: 4, minPick: 1, height: 0.5 },
  [COBBLE_SLAB]: { id: COBBLE_SLAB, name: "Булыжная плита", tiles: [T.cobble, T.cobble, T.cobble], solid: true, opaque: false, breakable: true, sound: "hard", hardness: 4, minPick: 1, height: 0.5 },
  [SANDSTONE_SLAB]: { id: SANDSTONE_SLAB, name: "Песчаниковая плита", tiles: [T.sandstoneTop, T.sandstoneTop, T.sandstoneSide], solid: true, opaque: false, breakable: true, sound: "hard", hardness: 4, minPick: 1, height: 0.5 },
  [BRICK_SLAB]: { id: BRICK_SLAB, name: "Кирпичная плита", tiles: [T.brick, T.brick, T.brick], solid: true, opaque: false, breakable: true, sound: "hard", hardness: 4, minPick: 1, height: 0.5 },
  [STONE_BRICK_SLAB]: { id: STONE_BRICK_SLAB, name: "Плита из каменного кирпича", tiles: [T.stoneBrick, T.stoneBrick, T.stoneBrick], solid: true, opaque: false, breakable: true, sound: "hard", hardness: 4, minPick: 1, height: 0.5 },
  // декор
  [MOSSY_STONE_BRICK]: { id: MOSSY_STONE_BRICK, name: "Замшелый каменный кирпич", tiles: [T.mossyStoneBrick, T.mossyStoneBrick, T.mossyStoneBrick], solid: true, opaque: true, breakable: true, sound: "hard", hardness: 4.5, minPick: 1 },
  [TERRACOTTA]: { id: TERRACOTTA, name: "Терракота", tiles: [T.terracotta, T.terracotta, T.terracotta], solid: true, opaque: true, breakable: true, sound: "hard", hardness: 4, minPick: 1 },
  [CHISELED_STONE_BRICK]: { id: CHISELED_STONE_BRICK, name: "Резной каменный кирпич", tiles: [T.chiseledStoneBrick, T.chiseledStoneBrick, T.chiseledStoneBrick], solid: true, opaque: true, breakable: true, sound: "hard", hardness: 4.5, minPick: 1 },
  [DARK_PLANKS]: { id: DARK_PLANKS, name: "Тёмные доски", tiles: [T.darkPlanks, T.darkPlanks, T.darkPlanks], solid: true, opaque: true, breakable: true, sound: "wood", hardness: 1.4, minPick: 0 },
  // двери
  [DOOR_BOT]: { id: DOOR_BOT, name: "Дверь (низ)", tiles: [T.door, T.door, T.door], solid: true, opaque: true, breakable: true, sound: "wood", hardness: 1.5, minPick: 0 },
  [DOOR_TOP]: { id: DOOR_TOP, name: "Дверь (верх)", tiles: [T.door, T.door, T.door], solid: true, opaque: true, breakable: true, sound: "wood", hardness: 1.5, minPick: 0 },
  [DOOR_BOT_O]: { id: DOOR_BOT_O, name: "Дверь (низ, открыта)", tiles: [T.blank, T.blank, T.blank], solid: false, opaque: false, transparent: true, breakable: true, sound: "wood", hardness: 1.5, minPick: 0 },
  [DOOR_TOP_O]: { id: DOOR_TOP_O, name: "Дверь (верх, открыта)", tiles: [T.blank, T.blank, T.blank], solid: false, opaque: false, transparent: true, breakable: true, sound: "wood", hardness: 1.5, minPick: 0 },
  [CHEST]: { id: CHEST, name: "Сундук", tiles: [T.chestTop, T.chestTop, T.chestFront], solid: true, opaque: true, breakable: true, sound: "wood", hardness: 1.8, minPick: 0 },
  [IRON_BARS]: { id: IRON_BARS, name: "Железная решётка", tiles: [T.ironBars, T.ironBars, T.ironBars], solid: true, opaque: false, cutout: true, breakable: true, sound: "hard", hardness: 4, minPick: 1 },
  [LILY_PAD]: { id: LILY_PAD, name: "Кувшинка", tiles: [T.lilyPad, T.lilyPad, T.lilyPad], solid: false, opaque: false, transparent: true, breakable: true, sound: "plant", hardness: 0.1, minPick: 0, height: 0.06 },
  [CAULDRON]: { id: CAULDRON, name: "Котёл", tiles: [T.cauldronTop, T.cauldronSide, T.cauldronSide], solid: true, opaque: false, cutout: true, breakable: true, sound: "hard", hardness: 3, minPick: 1 },
  [MUSHROOM_RED]: { id: MUSHROOM_RED, name: "Красный гриб", tiles: [T.mushroomRed, T.mushroomRed, T.mushroomRed], solid: false, opaque: false, cutout: true, breakable: true, sound: "plant", hardness: 0.1, minPick: 0 },
  [MUSHROOM_BROWN]: { id: MUSHROOM_BROWN, name: "Коричневый гриб", tiles: [T.mushroomBrown, T.mushroomBrown, T.mushroomBrown], solid: false, opaque: false, cutout: true, breakable: true, sound: "plant", hardness: 0.1, minPick: 0 },
  [COBWEB]: { id: COBWEB, name: "Паутина", tiles: [T.cobweb, T.cobweb, T.cobweb], solid: false, opaque: false, cutout: true, breakable: true, sound: "plant", hardness: 0.4, minPick: 0 },
  [PUMPKIN]: { id: PUMPKIN, name: "Тыква", tiles: [T.pumpkinTop, T.pumpkinTop, T.pumpkinFace], solid: true, opaque: true, breakable: true, sound: "plant", hardness: 1, minPick: 0 },
  [SWAMP_GRASS]: { id: SWAMP_GRASS, name: "Болотная трава", tiles: [T.swampGrassTop, T.dirt, T.swampGrassSide], solid: true, opaque: true, breakable: true, sound: "soft", hardness: 0.6, minPick: 0 },
};

export type GameMode = "creative" | "survival";
export type WorldType = "classic" | "islands" | "mountains" | "plains";

export interface WorldConfig {
  type: WorldType;
  mode: GameMode;
  /** число или текст — текст хэшируется в зерно */
  seed: number | string;
  /** дальность прорисовки/генерации в чанках (по умолчанию 8) */
  renderDist?: number;
}

export const RENDER_DIST_OPTIONS = [
  { v: 4, label: "Минимум" },
  { v: 6, label: "Ближе" },
  { v: 8, label: "Норма" },
  { v: 10, label: "Дальше" },
  { v: 12, label: "Даль" },
  { v: 16, label: "Ультра" },
] as const;

export const clampRenderDist = (v: number | undefined): number =>
  Math.max(3, Math.min(16, Math.round(v ?? 8)));

export const WORLD_TYPES: { id: WorldType; name: string; desc: string }[] = [
  { id: "classic", name: "Классика", desc: "Все биомы, пещеры и руды — как положено" },
  { id: "islands", name: "Архипелаг", desc: "Острова в океане: пляжи, пальмы-кактусы, пещеры под водой" },
  { id: "mountains", name: "Горы", desc: "Хребты со снегом, глубокие пещеры с рудой" },
  { id: "plains", name: "Равнины", desc: "Пологие луга и рощи, пещеры неглубоко" },
];


