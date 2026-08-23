import type { GameMode, WorldType } from "./blocks";
import type { Slot } from "./inventory";

export interface PlayerSave {
  x: number; y: number; z: number;
  yaw: number; pitch: number;
  health: number; air: number;
  flying: boolean;
  slot: number;
  /** 0..20 (может отсутствовать в старых сохранениях) */
  hunger?: number;
}

export interface InvSave {
  hotbar: Slot[];
  main: Slot[];
  grid: Slot[];
  gridSize: 2 | 3;
  hotbarIds: number[];
  /** 0 шлем · 1 нагрудник · 2 поножи · 3 ботинки (может отсутствовать в старых сохранениях) */
  armor?: Slot[];
}

export interface WorldRecord {
  id: string;
  name: string;
  type: WorldType;
  mode: GameMode;
  seed: string | number;
  created: number;
  updated: number;
  /** v2: правки игрока поверх детерминированной генерации */
  edits: [number, number, number, number][];
  /** уровни текущей воды [x, y, z, level] */
  water?: [number, number, number, number][];
  /** содержимое сундуков [x, y, z, слоты] */
  chests?: [number, number, number, Slot[]][];
  /** дальность прорисовки в чанках */
  renderDist?: number;
  player: PlayerSave;
  inv: InvSave;
  /** v1 (устаревшее): сжатый массив блоков конечного мира */
  blocks?: string;
}

export interface RestoreData {
  edits: [number, number, number, number][];
  water?: [number, number, number, number][];
  chests?: [number, number, number, Slot[]][];
  player: PlayerSave;
  inv: InvSave;
}

const KEY = "mc_classic_worlds_v1";

// ---------- RLE + base64 ----------
export function encodeBlocks(data: Uint8Array): string {
  const out: number[] = [];
  let i = 0;
  while (i < data.length) {
    const v = data[i];
    let run = 1;
    while (i + run < data.length && data[i + run] === v && run < 65535) run++;
    out.push(run & 0xff, (run >> 8) & 0xff, v);
    i += run;
  }
  let bin = "";
  for (let k = 0; k < out.length; k += 4096) {
    bin += String.fromCharCode.apply(null, out.slice(k, k + 4096) as unknown as number[]);
  }
  return btoa(bin);
}

export function decodeBlocks(b64: string): Uint8Array {
  const bin = atob(b64);
  const res: number[] = [];
  for (let i = 0; i + 2 < bin.length; i += 3) {
    const run = bin.charCodeAt(i) | (bin.charCodeAt(i + 1) << 8);
    const v = bin.charCodeAt(i + 2);
    for (let k = 0; k < run; k++) res.push(v);
  }
  return Uint8Array.from(res);
}

// ---------- localStorage ----------
function readAll(): Record<string, WorldRecord> {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, WorldRecord>;
  } catch {
    return {};
  }
}

export function listWorlds(): WorldRecord[] {
  return Object.values(readAll()).sort((a, b) => b.updated - a.updated);
}

export function getWorld(id: string): WorldRecord | null {
  return readAll()[id] ?? null;
}

export function saveWorld(rec: WorldRecord) {
  const all = readAll();
  all[rec.id] = rec;
  localStorage.setItem(KEY, JSON.stringify(all));
}

export function deleteWorld(id: string) {
  const all = readAll();
  delete all[id];
  localStorage.setItem(KEY, JSON.stringify(all));
}

export function worldCount(): number {
  return Object.keys(readAll()).length;
}

export function newWorldId(): string {
  return Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36);
}

export function formatSize(b64: string): string {
  const kb = (b64.length * 0.75) / 1024;
  return kb < 1024 ? `${Math.max(1, Math.round(kb))} КБ` : `${(kb / 1024).toFixed(1)} МБ`;
}

export function formatDate(ts: number): string {
  try {
    return new Date(ts).toLocaleString("ru-RU", {
      day: "2-digit", month: "2-digit", year: "2-digit",
      hour: "2-digit", minute: "2-digit",
    });
  } catch {
    return "";
  }
}
