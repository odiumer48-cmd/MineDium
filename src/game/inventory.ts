import {
  BLOCKS,
  BIRCH_LOG, BOOKSHELF, BRICK, BRICK_SLAB, CACTUS, CHISELED_STONE_BRICK, CLAY, COAL,
  COBBLE, COBBLE_SLAB, CRAFTING_TABLE, DARK_PLANKS, DIAMOND_ORE, DIRT, DOOR_BOT, FENCE,
  FURNACE, GLASS, GLOWSTONE, GOLD_ORE, GRASS, GRAVEL, IRON_ORE, LEAVES, LOG,
  MOSSY_COBBLE, MOSSY_STONE_BRICK, OBSIDIAN, OAK_SLAB, PLANKS, SAND, SANDSTONE,
  SANDSTONE_SLAB, SNOW, SPRUCE_LEAVES, STONE, STONE_BRICK, STONE_BRICK_SLAB, STONE_SLAB,
  TERRACOTTA,
  type BlockDef, type SoundKind,
} from "./blocks";
import {
  getTileDataURL, getToolIconDataURL, getFoodIconDataURL, getSpecialIconDataURL,
  type ItemIconKind, type SpecialIconKind,
} from "./textures";

export interface Stack {
  id: number;
  n: number;
  /** для инструментов: уровень 1..5 */
  tier?: number;
  /** прочность (инструменты и броня) */
  dur?: number;
}
export type Slot = Stack | null;
export const STACK_MAX = 64;

// ================= ЕДА =================
export const APPLE = 201;
export const PORK = 202;
export const BEEF = 203;
export const CHICKEN = 204;
export const COOKED_PORK = 205;
export const COOKED_BEEF = 206;
export const COOKED_CHICKEN = 207;
export const FISH = 214;
export const COOKED_FISH = 215;
export const IRON_INGOT = 208;
export const GOLD_INGOT = 209;
export const DIAMOND = 210;
export const FEATHER = 211;
export const ENDER_PEARL = 212;
export const ELYTRA = 213;

export const FOOD_VALUE: Record<number, number> = {
  [APPLE]: 4,
  [PORK]: 3,
  [BEEF]: 3,
  [CHICKEN]: 2,
  [COOKED_PORK]: 8,
  [COOKED_BEEF]: 8,
  [COOKED_CHICKEN]: 6,
  [FISH]: 3,
  [COOKED_FISH]: 7,
};

const FOOD_NAMES: Record<number, string> = {
  [APPLE]: "Яблоко",
  [PORK]: "Свинина",
  [BEEF]: "Говядина",
  [CHICKEN]: "Курятина",
  [COOKED_PORK]: "Жареная свинина",
  [COOKED_BEEF]: "Жареная говядина",
  [COOKED_CHICKEN]: "Жареная курятина",
  [FISH]: "Сырая рыба",
  [COOKED_FISH]: "Жареная рыба",
};

export const isFood = (id: number) =>
  (id >= APPLE && id <= COOKED_CHICKEN) || id === FISH || id === COOKED_FISH;
export const isMaterial = (id: number) => id >= IRON_INGOT && id <= DIAMOND;
export const isSpecial = (id: number) => id === FEATHER || id === ENDER_PEARL || id === ELYTRA;
const MATERIAL_NAMES: Record<number, string> = {
  [IRON_INGOT]: "Железный слиток",
  [GOLD_INGOT]: "Золотой слиток",
  [DIAMOND]: "Алмаз",
};
const SPECIAL_NAMES: Record<number, string> = {
  [FEATHER]: "Перо",
  [ENDER_PEARL]: "Эндер-жемчуг",
  [ELYTRA]: "Элитры",
};
/** Элитры занимают слот нагрудника */
export const isChestEquipment = (id: number) => id === ELYTRA;

// ================= ПЛАВКА (печь) =================
/** вход → выход */
export const SMELT: Record<number, number> = {
  [IRON_ORE]: IRON_INGOT,
  [GOLD_ORE]: GOLD_INGOT,
  [DIAMOND_ORE]: DIAMOND,
  [SAND]: GLASS,
  [COBBLE]: STONE,
  [CLAY]: BRICK,
  [PORK]: COOKED_PORK,
  [BEEF]: COOKED_BEEF,
  [CHICKEN]: COOKED_CHICKEN,
  [FISH]: COOKED_FISH,
};

/** Время плавки одной единицы, сек */
export const SMELT_TIME = 8;

export const SMELT_LIST: { input: number; out: number }[] = Object.entries(SMELT).map(
  ([k, v]) => ({ input: Number(k), out: v }),
);

/** топливо → секунд горения (1 предмет плавится 5 секунд) */
export const FUEL_TIME: Record<number, number> = {
  [COAL]: 40,
  [LOG]: 15,
  [BIRCH_LOG]: 15,
  [PLANKS]: 7.5,
  [CRAFTING_TABLE]: 15,
  [BOOKSHELF]: 15,
  [FENCE]: 7.5,
};
export const isFuel = (id: number) => id in FUEL_TIME;

// ================= ИНСТРУМЕНТЫ =================
export type ToolKind = "pickaxe" | "axe" | "shovel" | "sword";

const TOOL_BASE: Record<ToolKind, number> = { pickaxe: 1000, axe: 1010, shovel: 1020, sword: 1030 };

export interface Tool { kind: ToolKind; tier: number }

export function toolId(kind: ToolKind, tier: number) {
  return TOOL_BASE[kind] + tier;
}
export function parseTool(id: number): Tool | null {
  for (const kind of Object.keys(TOOL_BASE) as ToolKind[]) {
    const t = id - TOOL_BASE[kind];
    if (t >= 1 && t <= 5) return { kind, tier: t };
  }
  return null;
}
export const isTool = (id: number) => !!parseTool(id);

export const TOOL_SPEED: Record<ToolKind, number[]> = {
  pickaxe: [0, 2, 4, 6, 9],
  axe: [0, 2, 3.5, 5, 7],
  shovel: [0, 2, 3.5, 5, 7],
  sword: [0, 1, 1, 1, 1],
};
export const TOOL_DUR: Record<ToolKind, number[]> = {
  pickaxe: [0, 60, 132, 33, 251],
  axe: [0, 60, 132, 33, 251],
  shovel: [0, 60, 132, 33, 251],
  sword: [0, 60, 132, 33, 251],
};
const TOOL_AFFINITY: Record<ToolKind, SoundKind[]> = {
  pickaxe: ["hard", "glass"],
  axe: ["wood"],
  shovel: ["soft", "sand"],
  sword: [],
};
export const TOOL_NAMES: Record<ToolKind, string> = {
  pickaxe: "Кирка", axe: "Топор", shovel: "Лопата", sword: "Меч",
};
export const MAT_NAMES = ["", "Деревянная", "Каменная", "Железная", "Золотая", "Алмазная"];
export const MAT_NAMES_M = ["", "Деревянный", "Каменный", "Железный", "Золотой", "Алмазный"];

export function makeTool(kind: ToolKind, tier: number): Stack {
  return { id: toolId(kind, tier), n: 1, tier, dur: TOOL_DUR[kind][tier] };
}

// ================= БРОНЯ (дубовая) =================
export const ARMOR_IDS = { helmet: 1100, chest: 1101, legs: 1102, boots: 1103 } as const;
export type ArmorKind = keyof typeof ARMOR_IDS;

export const isArmor = (id: number) => id >= 1100 && id <= 1103;
export function armorSlotOf(id: number): number {
  return id - 1100; // 0 шлем, 1 нагрудник, 2 поножи, 3 ботинки
}
export const ARMOR_POINTS: Record<number, number> = { 1100: 1, 1101: 2, 1102: 2, 1103: 1 };
export const ARMOR_DUR = 64;
export const ARMOR_NAMES: Record<number, string> = {
  1100: "Дубовый шлем", 1101: "Дубовый нагрудник", 1102: "Дубовые поножи", 1103: "Дубовые ботинки",
};
export const makeArmor = (id: number): Stack => ({ id, n: 1, dur: ARMOR_DUR });

// ================= ВРЕМЯ ЛОМАНИЯ =================
/** Эффективный уровень кирки для проверки minPick */
export function pickTier(tool: Tool | null): number {
  return tool && tool.kind === "pickaxe" ? tool.tier : 0;
}
export function canHarvest(minPick: number, tool: Tool | null): boolean {
  return minPick <= 0 || pickTier(tool) >= minPick;
}
export function breakTime(def: BlockDef, tool: Tool | null): number {
  // неподходящая кирка — очень медленно и без дропа
  if (def.minPick > 0 && !canHarvest(def.minPick, tool)) return def.hardness * 2.2;
  if (tool && TOOL_AFFINITY[tool.kind].includes(def.sound)) {
    return def.hardness / Math.max(0.1, TOOL_SPEED[tool.kind][tool.tier]);
  }
  return def.hardness; // голые руки / неподходящий инструмент
}

// ================= ИКОНКИ И НАЗВАНИЯ =================
export function itemIcon(id: number): string {
  if (isFood(id)) return getFoodIconDataURL(id - APPLE);
  if (isSpecial(id)) return getSpecialIconDataURL(SPECIAL_ICON_KIND[id] as SpecialIconKind);
  if (isMaterial(id)) return getToolIconDataURL(MATERIAL_ICON_KIND[id] as never, 0);
  const tool = parseTool(id);
  if (tool) return getToolIconDataURL(tool.kind, tool.tier);
  if (isArmor(id)) return getToolIconDataURL(ARMOR_ICON_KIND[id] as never, 0);
  return getTileDataURL(BLOCKS[id].tiles[2]);
}
const SPECIAL_ICON_KIND: Record<number, string> = {
  [FEATHER]: "feather",
  [ENDER_PEARL]: "pearl",
  [ELYTRA]: "elytra",
};
const MATERIAL_ICON_KIND: Record<number, string> = {
  [IRON_INGOT]: "ingot",
  [GOLD_INGOT]: "goldIngot",
  [DIAMOND]: "diamond",
};
const ARMOR_ICON_KIND: Record<number, string> = {
  1100: "helmet", 1101: "chest", 1102: "legs", 1103: "boots",
};
export function itemTitle(id: number): string {
  if (isFood(id)) return FOOD_NAMES[id] ?? "Еда";
  if (isSpecial(id)) return SPECIAL_NAMES[id] ?? "Предмет";
  if (isMaterial(id)) return MATERIAL_NAMES[id] ?? "Материал";
  const tool = parseTool(id);
  if (tool) {
    const base = TOOL_NAMES[tool.kind];
    // кирка/лопата — женский род, топор/меч — мужской
    const mat = tool.kind === "axe" || tool.kind === "sword"
      ? MAT_NAMES_M[tool.tier]
      : MAT_NAMES[tool.tier];
    return `${mat} ${base.toLowerCase()}`;
  }
  if (isArmor(id)) return ARMOR_NAMES[id];
  return BLOCKS[id].name;
}

// ================= РЕЦЕПТЫ =================
export interface Recipe {
  name: string;
  out: { id: number; n: number };
  kind: "shapeless" | "shaped";
  inputs?: { id: number; n: number }[];
  pattern?: (number | 0)[][];
  bench?: boolean;
}

const P = PLANKS, S = STONE, C = COBBLE, SA = SAND;

const MATS: { id: number; tier: number; short: string }[] = [
  { id: PLANKS, tier: 1, short: "Деревянный" },
  { id: COBBLE, tier: 2, short: "Каменный" },
  { id: IRON_ORE, tier: 3, short: "Железный" },
  { id: GOLD_ORE, tier: 4, short: "Золотой" },
  { id: DIAMOND_ORE, tier: 5, short: "Алмазный" },
];

const toolRecipes: Recipe[] = [];
for (const m of MATS) {
  toolRecipes.push(
    { name: `${m.short} топор`, kind: "shaped", pattern: [[m.id, m.id], [m.id, 0]], out: { id: toolId("axe", m.tier), n: 1 } },
    { name: `${m.short} лопата`, kind: "shaped", pattern: [[m.id], [P]], out: { id: toolId("shovel", m.tier), n: 1 } },
    { name: `${m.short} кирка`, kind: "shaped", bench: true, pattern: [[m.id, m.id, m.id], [0, P, 0], [0, P, 0]], out: { id: toolId("pickaxe", m.tier), n: 1 } },
    { name: `${m.short} меч`, kind: "shaped", bench: true, pattern: [[0, m.id, 0], [0, m.id, 0], [0, P, 0]], out: { id: toolId("sword", m.tier), n: 1 } },
  );
}

const armorRecipes: Recipe[] = [
  { name: "Дубовый шлем", kind: "shaped", bench: true, pattern: [[P, P, P], [P, 0, P]], out: { id: ARMOR_IDS.helmet, n: 1 } },
  { name: "Дубовый нагрудник", kind: "shaped", bench: true, pattern: [[P, 0, P], [P, P, P], [P, P, P]], out: { id: ARMOR_IDS.chest, n: 1 } },
  { name: "Дубовые поножи", kind: "shaped", bench: true, pattern: [[P, P, P], [P, 0, P], [P, 0, P]], out: { id: ARMOR_IDS.legs, n: 1 } },
  { name: "Дубовые ботинки", kind: "shaped", bench: true, pattern: [[P, 0, P], [P, 0, P]], out: { id: ARMOR_IDS.boots, n: 1 } },
];

const SLAB_MATS: { id: number; out: number; name: string }[] = [
  { id: PLANKS, out: OAK_SLAB, name: "Дубовая плита" },
  { id: STONE, out: STONE_SLAB, name: "Каменная плита" },
  { id: COBBLE, out: COBBLE_SLAB, name: "Булыжная плита" },
  { id: SANDSTONE, out: SANDSTONE_SLAB, name: "Песчаниковая плита" },
  { id: BRICK, out: BRICK_SLAB, name: "Кирпичная плита" },
  { id: STONE_BRICK, out: STONE_BRICK_SLAB, name: "Плита из каменного кирпича" },
];
const slabRecipes: Recipe[] = SLAB_MATS.map((m) => ({
  name: m.name, kind: "shaped" as const, pattern: [[m.id, m.id, m.id]], out: { id: m.out, n: 6 },
}));

export const RECIPES: Recipe[] = [
  { name: "Доски", kind: "shapeless", inputs: [{ id: LOG, n: 1 }], out: { id: PLANKS, n: 4 } },
  { name: "Доски из берёзы", kind: "shapeless", inputs: [{ id: BIRCH_LOG, n: 1 }], out: { id: PLANKS, n: 4 } },
  { name: "Верстак", kind: "shaped", pattern: [[P, P], [P, P]], out: { id: CRAFTING_TABLE, n: 1 } },
  { name: "Стекло", kind: "shaped", pattern: [[SA, SA], [SA, SA]], out: { id: GLASS, n: 4 } },
  { name: "Песчаник", kind: "shaped", pattern: [[SA], [SA]], out: { id: SANDSTONE, n: 2 } },
  { name: "Каменный кирпич", kind: "shaped", pattern: [[S, S], [S, S]], out: { id: STONE_BRICK, n: 4 } },
  { name: "Дёрн", kind: "shaped", pattern: [[DIRT, DIRT], [DIRT, DIRT]], out: { id: GRASS, n: 4 } },
  { name: "Бревно из листвы", kind: "shaped", pattern: [[LEAVES, LEAVES], [LEAVES, LEAVES]], out: { id: LOG, n: 1 } },
  { name: "Бревно из ели", kind: "shaped", pattern: [[SPRUCE_LEAVES, SPRUCE_LEAVES], [SPRUCE_LEAVES, SPRUCE_LEAVES]], out: { id: LOG, n: 1 } },
  { name: "Светящийся камень", kind: "shaped", pattern: [[COAL, COAL], [COAL, COAL]], out: { id: GLOWSTONE, n: 4 } },
  ...toolRecipes,
  { name: "Печь", kind: "shaped", bench: true, pattern: [[C, C, C], [C, 0, C], [C, C, C]], out: { id: FURNACE, n: 1 } },
  { name: "Книжная полка", kind: "shaped", bench: true, pattern: [[P, P, P], [P, P, P], [P, P, P]], out: { id: BOOKSHELF, n: 2 } },
  ...armorRecipes,
  ...slabRecipes,
  { name: "Дверь", kind: "shaped", bench: true, pattern: [[P, P], [P, P], [P, P]], out: { id: DOOR_BOT, n: 1 } },
  { name: "Тёмные доски", kind: "shaped", pattern: [[P, P], [P, COAL]], out: { id: DARK_PLANKS, n: 4 } },
  { name: "Замшелый каменный кирпич", kind: "shapeless", inputs: [{ id: STONE_BRICK, n: 1 }, { id: LEAVES, n: 1 }], out: { id: MOSSY_STONE_BRICK, n: 1 } },
  { name: "Терракота", kind: "shaped", pattern: [[CLAY, CLAY], [CLAY, CLAY]], out: { id: TERRACOTTA, n: 4 } },
  { name: "Резной каменный кирпич", kind: "shaped", pattern: [[STONE_BRICK_SLAB], [STONE_BRICK_SLAB]], out: { id: CHISELED_STONE_BRICK, n: 1 } },
  {
    name: "Обсидиан", kind: "shaped", bench: true,
    pattern: [[STONE_BRICK, GRAVEL, STONE_BRICK], [GRAVEL, GRAVEL, GRAVEL], [STONE_BRICK, GRAVEL, STONE_BRICK]],
    out: { id: OBSIDIAN, n: 1 },
  },
  {
    name: "Эндер-жемчуг", kind: "shaped", bench: true,
    pattern: [[GLOWSTONE, 0, GLOWSTONE], [0, DIAMOND, 0], [GLOWSTONE, 0, GLOWSTONE]],
    out: { id: ENDER_PEARL, n: 1 },
  },
  {
    name: "Элитры", kind: "shaped", bench: true,
    pattern: [[0, FEATHER, 0], [FEATHER, GLOWSTONE, FEATHER], [0, FEATHER, 0]],
    out: { id: ELYTRA, n: 1 },
  },
];

/** Подбор рецепта под сетку крафта */
export function matchRecipe(grid: Slot[], size: 2 | 3): Recipe | null {
  const occupied: { id: number; n: number }[] = [];
  for (const s of grid) if (s) occupied.push(s);
  if (occupied.length === 0) return null;

  for (const r of RECIPES) {
    if (r.kind === "shapeless") {
      if (r.bench && size !== 3) continue;
      const need = new Map<number, number>();
      for (const inp of r.inputs!) need.set(inp.id, (need.get(inp.id) ?? 0) + inp.n);
      if (occupied.length > r.inputs!.length) continue;
      let ok = true;
      const used = new Map<number, number>();
      for (const s of occupied) {
        const w = used.get(s.id) ?? 0;
        if (w + 1 > (need.get(s.id) ?? 0)) { ok = false; break; }
        used.set(s.id, w + 1);
      }
      if (ok) return r;
    } else {
      const pat = r.pattern!;
      const psize = pat.length;
      if (psize > size) continue;
      if (r.bench && size !== 3) continue;
      outer: for (let oz = 0; oz <= size - psize; oz++) {
        for (let ox = 0; ox <= size - psize; ox++) {
          let ok = true;
          for (let z = 0; z < size && ok; z++) {
            for (let x = 0; x < size; x++) {
              const inPat = z >= oz && z < oz + psize && x >= ox && x < ox + psize;
              const want = inPat ? pat[z - oz][x - ox] : 0;
              const slot = grid[z * size + x];
              if (want === 0) { if (slot) { ok = false; break; } }
              else if (!slot || slot.id !== want || slot.n < 1) { ok = false; break; }
            }
          }
          if (ok) return r;
        }
        // eslint-disable-next-line no-labels
        continue outer;
      }
    }
  }
  return null;
}

function consumeGrid(grid: Slot[], size: 2 | 3, r: Recipe): Slot[] {
  const g = grid.map((s) => (s ? { ...s } : null));
  const dec = (i: number) => {
    const s = g[i];
    if (s) { s.n -= 1; if (s.n <= 0) g[i] = null; }
  };
  if (r.kind === "shaped") {
    const psize = r.pattern!.length;
    for (let oz = 0; oz <= size - psize; oz++)
      for (let ox = 0; ox <= size - psize; ox++) {
        let ok = true;
        for (let z = 0; z < size && ok; z++)
          for (let x = 0; x < size; x++) {
            const inPat = z >= oz && z < oz + psize && x >= ox && x < ox + psize;
            const want = inPat ? r.pattern![z - oz][x - ox] : 0;
            const slot = g[z * size + x];
            if (want === 0 ? !!slot : !slot || slot.id !== want) { ok = false; break; }
          }
        if (ok) {
          for (let z = 0; z < size; z++)
            for (let x = 0; x < size; x++)
              if (g[z * size + x]) dec(z * size + x);
          return g;
        }
      }
  } else {
    for (const inp of r.inputs!) {
      const i = g.findIndex((s) => s && s.id === inp.id);
      if (i >= 0) dec(i);
    }
  }
  return g;
}

/** Что выпадает при разрушении блока (null — ничего) */
export function dropFor(id: number): number | null {
  switch (id) {
    case GRASS: return DIRT;
    case STONE: return COBBLE;
    case LEAVES: return null;
    case SPRUCE_LEAVES: return null;
    case GLASS: return null;
    default: return id;
  }
}

/** Палитра блоков (без бедрока и воды) */
export const ALL_BLOCKS: number[] = [
  GRASS, DIRT, STONE, COBBLE, STONE_BRICK, MOSSY_COBBLE, MOSSY_STONE_BRICK,
  CHISELED_STONE_BRICK, PLANKS, DARK_PLANKS, LOG, BIRCH_LOG,
  LEAVES, SPRUCE_LEAVES, SAND, SANDSTONE, TERRACOTTA, GRAVEL, CLAY, GLASS, BRICK, BOOKSHELF,
  OAK_SLAB, STONE_SLAB, COBBLE_SLAB, SANDSTONE_SLAB, BRICK_SLAB, STONE_BRICK_SLAB,
  DOOR_BOT, FENCE, GLOWSTONE, OBSIDIAN, SNOW, CACTUS, CRAFTING_TABLE, FURNACE,
  COAL, IRON_ORE, GOLD_ORE, DIAMOND_ORE,
];

export const CREATIVE_DEFAULT: number[] = [
  GRASS, STONE, PLANKS, LOG, GLASS, BRICK, GLOWSTONE, CRAFTING_TABLE, FURNACE,
];

// ================= ИНВЕНТАРЬ =================
export class Inventory {
  hotbar: Slot[] = Array(9).fill(null);
  main: Slot[] = Array(27).fill(null);
  cursor: Slot = null;
  grid: Slot[] = Array(4).fill(null);
  /** 0 шлем · 1 нагрудник · 2 поножи · 3 ботинки */
  armor: Slot[] = Array(4).fill(null);

  setGridSize(n: 2 | 3) {
    const len = n * n;
    if (this.grid.length === len) return;
    for (const s of this.grid) if (s) this.give(s.id, s.n);
    this.grid = Array(len).fill(null);
  }

  private nonStackable(id: number) {
    return isTool(id) || isArmor(id);
  }
  private freshStack(id: number, n: number): Stack {
    const tool = parseTool(id);
    if (tool) return makeTool(tool.kind, tool.tier);
    if (isArmor(id)) return makeArmor(id);
    return { id, n };
  }

  /** Положить предметы; возвращает остаток, который не влез */
  give(id: number, n: number): number {
    if (this.nonStackable(id)) {
      for (let k = 0; k < n; k++) {
        const placed = this.giveOne(id);
        if (!placed) return n - k;
      }
      return 0;
    }
    let left = n;
    for (let pass = 0; pass < 2 && left > 0; pass++) {
      for (let i = 0; i < 36 && left > 0; i++) {
        const arr = i < 9 ? this.hotbar : this.main;
        const j = i < 9 ? i : i - 9;
        const s = arr[j];
        if (pass === 0) {
          if (s && s.id === id && s.n < STACK_MAX) {
            const t = Math.min(STACK_MAX - s.n, left);
            s.n += t; left -= t;
          }
        } else if (!s) {
          const t = Math.min(STACK_MAX, left);
          arr[j] = { id, n: t }; left -= t;
        }
      }
    }
    return left;
  }

  private giveOne(id: number): boolean {
    for (let i = 0; i < 36; i++) {
      const arr = i < 9 ? this.hotbar : this.main;
      const j = i < 9 ? i : i - 9;
      if (!arr[j]) { arr[j] = this.freshStack(id, 1); return true; }
    }
    return false;
  }

  consumeHotbar(i: number) {
    const s = this.hotbar[i];
    if (s) { s.n -= 1; if (s.n <= 0) this.hotbar[i] = null; }
  }

  private clickArr(arr: Slot[], j: number, right: boolean) {
    const slot = arr[j];
    const cur = this.cursor;
    const stackable = cur ? !this.nonStackable(cur.id) : true;
    if (right) {
      if (cur) {
        if (!slot && stackable) {
          arr[j] = { id: cur.id, n: 1 }; cur.n -= 1;
          if (cur.n <= 0) this.cursor = null;
        } else if (slot && stackable && slot.id === cur.id && slot.n < STACK_MAX) {
          slot.n += 1; cur.n -= 1;
          if (cur.n <= 0) this.cursor = null;
        } else if (!slot) {
          arr[j] = cur; this.cursor = null;
        }
      } else if (slot) {
        if (this.nonStackable(slot.id)) {
          this.cursor = slot; arr[j] = null;
        } else {
          const take = Math.ceil(slot.n / 2);
          this.cursor = { id: slot.id, n: take };
          slot.n -= take;
          if (slot.n <= 0) arr[j] = null;
        }
      }
    } else {
      if (!cur) {
        if (slot) { this.cursor = slot; arr[j] = null; }
      } else if (!slot) {
        arr[j] = cur; this.cursor = null;
      } else if (stackable && slot.id === cur.id) {
        const t = Math.min(STACK_MAX - slot.n, cur.n);
        slot.n += t; cur.n -= t;
        if (cur.n <= 0) this.cursor = null;
      } else {
        arr[j] = cur; this.cursor = slot;
      }
    }
  }

  private clickArmor(j: number) {
    const slot = this.armor[j];
    const cur = this.cursor;
    if (cur) {
      if (!isArmor(cur.id) || armorSlotOf(cur.id) !== j) return; // сюда можно только соответствующую броню
      this.armor[j] = cur;
      this.cursor = slot;
    } else if (slot) {
      this.cursor = slot;
      this.armor[j] = null;
    }
  }

  /** i: 0..8 хотбар, 9..35 основной, 100+ сетка крафта, 200+ броня */
  click(i: number, right: boolean) {
    if (i >= 200) {
      const a = i - 200;
      if (a >= 0 && a < 4) this.clickArmor(a);
      return;
    }
    if (i >= 100) {
      const g = i - 100;
      if (g < this.grid.length) this.clickArr(this.grid, g, right);
      return;
    }
    const arr = i < 9 ? this.hotbar : this.main;
    this.clickArr(arr, i < 9 ? i : i - 9, right);
  }

  craftTake(out: { id: number; n: number }, size: 2 | 3, recipe: Recipe): boolean {
    const cur = this.cursor;
    if (this.nonStackable(out.id)) {
      if (cur) return false; // инструмент/броню берём только пустой рукой
      this.cursor = this.freshStack(out.id, 1);
      this.grid = consumeGrid(this.grid, size, recipe);
      return true;
    }
    if (cur && (cur.id !== out.id || cur.n + out.n > STACK_MAX)) return false;
    if (cur) cur.n += out.n;
    else this.cursor = { id: out.id, n: out.n };
    this.grid = consumeGrid(this.grid, size, recipe);
    return true;
  }
}
