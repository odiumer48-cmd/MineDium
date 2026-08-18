import {
  BLOCKS,
  BIRCH_LOG, BOOKSHELF, BRICK, CACTUS, CLAY, COAL, COBBLE, CRAFTING_TABLE, DIAMOND_ORE,
  DIRT, FURNACE, GLASS, GLOWSTONE, GOLD_ORE, GRASS, GRAVEL, IRON_ORE, LEAVES, LOG,
  MOSSY_COBBLE, OBSIDIAN, PLANKS, SAND, SANDSTONE, SNOW, SPRUCE_LEAVES, STONE, STONE_BRICK,
} from "./blocks";
import { getTileDataURL, getToolIconDataURL } from "./textures";

export interface Stack {
  id: number;
  n: number;
  /** для инструментов: уровень кирки 1..4 */
  tier?: number;
  /** для инструментов: оставшаяся прочность */
  dur?: number;
}
export type Slot = Stack | null;
export const STACK_MAX = 64;

// ---------- инструменты ----------
/** id предметов-инструментов: PICK_BASE + уровень */
export const PICK_BASE = 100;
export const PICK_MAX_DUR = [0, 60, 132, 251, 1562];
export const PICK_NAMES = ["", "Деревянная кирка", "Каменная кирка", "Железная кирка", "Алмазная кирка"];
/** множитель скорости копания по уровню (0 = рука) */
export const PICK_SPEED = [1, 2.6, 4, 5.5, 8];

export const isTool = (id: number) => id >= PICK_BASE;
export const toolTier = (id: number) => id - PICK_BASE;

/** Время разрушения блока с учётом инструмента в руке */
export function breakTime(hardness: number, minPick: number, tier: number): number {
  if (minPick > 0 && tier < minPick) return hardness * 2.2; // голыми руками — медленно
  const m = PICK_SPEED[tier] || 1;
  return hardness / m;
}
/** Дропнет ли блок при разрушении этим инструментом */
export function canHarvest(minPick: number, tier: number): boolean {
  return tier >= minPick;
}

export interface Recipe {
  name: string;
  out: { id: number; n: number };
  /** shapeless — важен только набор, shaped — точный рисунок */
  kind: "shapeless" | "shaped";
  inputs?: { id: number; n: number }[];
  /** 0 = пустая клетка */
  pattern?: (number | 0)[][];
  /** требует верстак 3×3 */
  bench?: boolean;
}

const P = PLANKS, S = STONE, C = COBBLE, SA = SAND;

export const RECIPES: Recipe[] = [
  { name: "Доски", kind: "shapeless", inputs: [{ id: LOG, n: 1 }], out: { id: PLANKS, n: 4 } },
  { name: "Доски (берёза)", kind: "shapeless", inputs: [{ id: BIRCH_LOG, n: 1 }], out: { id: PLANKS, n: 4 } },
  { name: "Бревно из еловой листвы", kind: "shaped", pattern: [[SPRUCE_LEAVES, SPRUCE_LEAVES], [SPRUCE_LEAVES, SPRUCE_LEAVES]], out: { id: LOG, n: 1 } },
  { name: "Верстак", kind: "shaped", pattern: [[P, P], [P, P]], out: { id: CRAFTING_TABLE, n: 1 } },
  { name: "Стекло", kind: "shaped", pattern: [[SA, SA], [SA, SA]], out: { id: GLASS, n: 4 } },
  { name: "Песчаник", kind: "shaped", pattern: [[SA], [SA]], out: { id: SANDSTONE, n: 2 } },
  { name: "Каменный кирпич", kind: "shaped", pattern: [[S, S], [S, S]], out: { id: STONE_BRICK, n: 4 } },
  { name: "Дёрн", kind: "shaped", pattern: [[DIRT, DIRT], [DIRT, DIRT]], out: { id: GRASS, n: 4 } },
  { name: "Бревно из листвы", kind: "shaped", pattern: [[LEAVES, LEAVES], [LEAVES, LEAVES]], out: { id: LOG, n: 1 } },
  { name: "Светящийся камень", kind: "shaped", pattern: [[COAL, COAL], [COAL, COAL]], out: { id: GLOWSTONE, n: 4 } },
  { name: "Печь", kind: "shaped", bench: true, pattern: [[C, C, C], [C, 0, C], [C, C, C]], out: { id: FURNACE, n: 1 } },
  { name: "Книжная полка", kind: "shaped", bench: true, pattern: [[P, P, P], [P, P, P], [P, P, P]], out: { id: BOOKSHELF, n: 2 } },
  {
    name: "Обсидиан", kind: "shaped", bench: true,
    pattern: [[STONE_BRICK, GRAVEL, STONE_BRICK], [GRAVEL, GRAVEL, GRAVEL], [STONE_BRICK, GRAVEL, STONE_BRICK]],
    out: { id: OBSIDIAN, n: 1 },
  },
  // ---------- кирки ----------
  { name: "Деревянная кирка", kind: "shaped", bench: true, pattern: [[P, P, P], [0, LOG, 0], [0, LOG, 0]], out: { id: PICK_BASE + 1, n: 1 } },
  { name: "Каменная кирка", kind: "shaped", bench: true, pattern: [[C, C, C], [0, LOG, 0], [0, LOG, 0]], out: { id: PICK_BASE + 2, n: 1 } },
  { name: "Железная кирка", kind: "shaped", bench: true, pattern: [[IRON_ORE, IRON_ORE, IRON_ORE], [0, LOG, 0], [0, LOG, 0]], out: { id: PICK_BASE + 3, n: 1 } },
  { name: "Алмазная кирка", kind: "shaped", bench: true, pattern: [[DIAMOND_ORE, DIAMOND_ORE, DIAMOND_ORE], [0, LOG, 0], [0, LOG, 0]], out: { id: PICK_BASE + 4, n: 1 } },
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

/** Съесть по 1 предмету из клеток сетки по рецепту */
export function consumeGrid(grid: Slot[], size: 2 | 3, r: Recipe): Slot[] {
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
  GRASS, DIRT, STONE, COBBLE, STONE_BRICK, MOSSY_COBBLE, PLANKS, LOG, BIRCH_LOG,
  LEAVES, SPRUCE_LEAVES, SAND, SANDSTONE, GRAVEL, CLAY, GLASS, BRICK, BOOKSHELF,
  GLOWSTONE, OBSIDIAN, SNOW, CACTUS, CRAFTING_TABLE, FURNACE,
  COAL, IRON_ORE, GOLD_ORE, DIAMOND_ORE,
];

export const CREATIVE_DEFAULT: number[] = [
  GRASS, STONE, PLANKS, LOG, GLASS, BRICK, GLOWSTONE, CRAFTING_TABLE, FURNACE,
];

export class Inventory {
  hotbar: Slot[] = Array(9).fill(null);
  main: Slot[] = Array(27).fill(null);
  cursor: Slot = null;
  grid: Slot[] = Array(4).fill(null);

  setGridSize(n: 2 | 3) {
    const len = n * n;
    if (this.grid.length === len) return;
    for (const s of this.grid) if (s) this.give(s.id, s.n);
    this.grid = Array(len).fill(null);
  }

  /** Положить предметы; возвращает остаток, который не влез */
  give(id: number, n: number): number {
    // инструменты не стакаются
    if (isTool(id)) {
      for (let i = 0; i < 36; i++) {
        const arr = i < 9 ? this.hotbar : this.main;
        const j = i < 9 ? i : i - 9;
        if (!arr[j]) {
          arr[j] = { id, n: 1, tier: toolTier(id), dur: PICK_MAX_DUR[toolTier(id)] };
          return 0;
        }
      }
      return 1;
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

  consumeHotbar(i: number) {
    const s = this.hotbar[i];
    if (s) { s.n -= 1; if (s.n <= 0) this.hotbar[i] = null; }
  }

  private clickArr(arr: Slot[], j: number, right: boolean) {
    const slot = arr[j];
    const cur = this.cursor;
    if (right) {
      if (cur) {
        if (!slot) {
          if (isTool(cur.id)) { arr[j] = cur; this.cursor = null; }
          else {
            arr[j] = { id: cur.id, n: 1 }; cur.n -= 1;
            if (cur.n <= 0) this.cursor = null;
          }
        } else if (slot.id === cur.id && slot.n < STACK_MAX && !isTool(cur.id)) {
          slot.n += 1; cur.n -= 1;
          if (cur.n <= 0) this.cursor = null;
        }
      } else if (slot) {
        const take = Math.ceil(slot.n / 2);
        this.cursor = { ...slot, n: take };
        slot.n -= take;
        if (slot.n <= 0) arr[j] = null;
      }
    } else {
      if (!cur) {
        if (slot) { this.cursor = slot; arr[j] = null; }
      } else if (!slot) {
        arr[j] = cur; this.cursor = null;
      } else if (slot.id === cur.id && !isTool(cur.id)) {
        const t = Math.min(STACK_MAX - slot.n, cur.n);
        slot.n += t; cur.n -= t;
        if (cur.n <= 0) this.cursor = null;
      } else {
        arr[j] = cur; this.cursor = slot;
      }
    }
  }

  /** i: 0..8 хотбар, 9..35 основной, 100+ — сетка крафта */
  click(i: number, right: boolean) {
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
    if (isTool(out.id)) {
      if (cur) return false;
      const tier = toolTier(out.id);
      this.cursor = { id: out.id, n: 1, tier, dur: PICK_MAX_DUR[tier] };
    } else {
      if (cur && (cur.id !== out.id || cur.n + out.n > STACK_MAX || isTool(cur.id))) return false;
      if (cur) cur.n += out.n;
      else this.cursor = { id: out.id, n: out.n };
    }
    this.grid = consumeGrid(this.grid, size, recipe);
    return true;
  }
}

/** Иконка предмета: блок или инструмент */
export function itemIcon(id: number): string {
  if (isTool(id)) return getToolIconDataURL(toolTier(id));
  return getTileDataURL(BLOCKS[id].tiles[2]);
}

/** Название предмета */
export function itemName(id: number): string {
  if (isTool(id)) return PICK_NAMES[toolTier(id)] ?? "Кирка";
  return BLOCKS[id]?.name ?? "?";
}
