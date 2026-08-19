import { memo, useCallback, useMemo, useRef, useState } from "react";
import type { InvSnapshot } from "../game/engine";
import type { Slot } from "../game/inventory";
import {
  ALL_BLOCKS, RECIPES, itemIcon, itemTitle, isTool, isArmor,
  ARMOR_DUR, TOOL_DUR, parseTool, type Recipe,
} from "../game/inventory";
import { BLOCKS } from "../game/blocks";
import { getToolIconDataURL } from "../game/textures";

interface Props {
  snap: InvSnapshot;
  kind: "inv" | "bench" | "palette" | "furnace";
  onClickSlot: (i: number, right: boolean) => void;
  onCraftTake: () => void;
  onPickCreative: (id: number) => void;
  onSelectSlot: (i: number) => void;
  onClose: () => void;
}

const ARMOR_KINDS = ["helmet", "chest", "legs", "boots"] as const;
const ARMOR_HINTS = ["Шлем", "Нагрудник", "Поножи", "Ботинки"];

function maxDurOf(slot: Slot): number | null {
  if (!slot) return null;
  const tool = parseTool(slot.id);
  if (tool) return TOOL_DUR[tool.kind][tool.tier] || null;
  if (isArmor(slot.id)) return ARMOR_DUR;
  return null;
}

function SlotView({
  slot, size = 46, ghost, selected, title, onDown,
}: {
  slot: Slot;
  size?: number;
  ghost?: string; // путь к призрачной иконке
  selected?: boolean;
  title?: string;
  onDown?: (right: boolean) => void;
}) {
  const maxDur = maxDurOf(slot);
  const durFrac = slot && maxDur ? Math.max(0, (slot.dur ?? 0) / maxDur) : null;
  const durColor = durFrac != null
    ? `hsl(${Math.round(durFrac * 110)}, 85%, 45%)`
    : null;
  return (
    <div
      className={`mc-slot ${selected ? "mc-slot-sel" : ""}`}
      style={{ width: size, height: size }}
      title={slot ? `${itemTitle(slot.id)}${slot.dur != null ? ` · прочность ${slot.dur}` : ""}` : title}
      onMouseDown={(e) => {
        if (!onDown) return;
        e.preventDefault();
        onDown(e.button === 2);
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {slot ? (
        <>
          <img
            src={itemIcon(slot.id)}
            alt=""
            className="pixelated inv-icon"
            style={{ width: size - 12, height: size - 12 }}
            draggable={false}
          />
          {slot.n > 1 && <span className="inv-count">{slot.n}</span>}
          {durFrac != null && durFrac < 1 && (
            <span className="inv-dur" style={{ width: `${Math.round(durFrac * 100)}%`, background: durColor! }} />
          )}
        </>
      ) : ghost ? (
        <img
          src={ghost}
          alt=""
          className="pixelated inv-icon opacity-30 grayscale"
          style={{ width: size - 16, height: size - 16 }}
          draggable={false}
        />
      ) : null}
    </div>
  );
}

/** Иконка пламени, заполняющаяся снизу вверх по мере горения */
function FlameIcon({ fill, active }: { fill: number; active: boolean }) {
  const h = Math.round(Math.max(0, Math.min(1, fill)) * 9);
  return (
    <svg width="18" height="18" viewBox="0 0 9 9" shapeRendering="crispEdges">
      {/* контур пламени */}
      <path
        d="M4 0 L5 2 L7 3 L8 5 L8 7 L6 9 L3 9 L1 7 L1 5 L2 3 L3 2 Z"
        fill={active ? "#3f3f3f" : "#8b8b8b"}
        opacity="0.5"
      />
      {/* заполнение */}
      {active && h > 0 && (
        <rect x="2" y={9 - h} width="5" height={h} fill="#f0a028" />
      )}
    </svg>
  );
}

function Arrow({ big }: { big?: boolean }) {
  const s = big ? 1.4 : 1;
  return (
    <svg width={Math.round(22 * s)} height={Math.round(15 * s)} viewBox="0 0 22 15" shapeRendering="crispEdges" className="shrink-0 mx-2">
      <rect x="0" y="6" width="14" height="3" fill="#3f3f3f" />
      <rect x="14" y="3" width="3" height="9" fill="#3f3f3f" />
      <rect x="17" y="5" width="3" height="5" fill="#3f3f3f" />
      <rect x="20" y="7" width="2" height="1" fill="#3f3f3f" />
    </svg>
  );
}

const RecipeRow = memo(function RecipeRow({ r }: { r: Recipe }) {
  const psize = r.pattern?.length ?? 0;
  const cells: (number | 0)[] = [];
  if (r.kind === "shaped") {
    for (let z = 0; z < psize; z++) for (let x = 0; x < psize; x++) cells.push(r.pattern![z]?.[x] ?? 0);
  } else {
    for (const inp of r.inputs!) cells.push(inp.id);
  }
  const cols = r.kind === "shaped" ? psize : r.inputs!.length;
  return (
    <div className="flex items-center gap-2 py-[7px] border-b border-[#a8a8a8] last:border-b-0">
      <div className="grid gap-[2px]" style={{ gridTemplateColumns: `repeat(${cols}, 20px)` }}>
        {cells.map((id, i) =>
          id ? (
            <img key={i} src={itemIcon(id)} alt="" className="pixelated w-5 h-5 bg-[#8b8b8b] border border-[#5a5a5a]" />
          ) : (
            <div key={i} className="w-5 h-5 bg-[#8b8b8b] border border-[#5a5a5a]" />
          ),
        )}
      </div>
      <Arrow />
      <img src={itemIcon(r.out.id)} alt="" className="pixelated w-8 h-8 bg-[#8b8b8b] border border-[#5a5a5a]" />
      <span className="font-display text-[7px] text-[#3f3f3f]">×{r.out.n}</span>
      <span className="ml-auto font-body text-[12px] text-[#4a4a4a] text-right leading-tight max-w-[110px]">
        {r.name}
        {r.bench && <span className="block text-[10px] text-[#8a5a1e]">верстак</span>}
      </span>
    </div>
  );
});

export function InventoryScreen({
  snap, kind, onClickSlot, onCraftTake, onPickCreative, onSelectSlot, onClose,
}: Props) {
  const cursorRef = useRef<HTMLDivElement>(null);
  const [showRecipes, setShowRecipes] = useState(false);

  const onMove = useCallback((e: { clientX: number; clientY: number }) => {
    const el = cursorRef.current;
    if (el) el.style.transform = `translate(${e.clientX - 18}px, ${e.clientY - 18}px)`;
  }, []);

  const gridSize = kind === "bench" ? 3 : 2;
  const title =
    kind === "palette" ? "Выбор блоков"
    : kind === "bench" ? "Верстак"
    : kind === "furnace" ? "Печь"
    : "Инвентарь";

  const recipes2 = useMemo(() => RECIPES.filter((r) => !r.bench), []);
  const recipes3 = useMemo(() => RECIPES.filter((r) => r.bench), []);

  return (
    <div
      className="fixed inset-0 z-40 bg-black/65 flex items-center justify-center p-3 font-body"
      onMouseMove={onMove}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div className="mc-gui p-4 md:p-5 max-w-[860px] w-auto fade-up max-h-[94vh] overflow-y-auto">
        {/* заголовок */}
        <div className="flex items-center justify-between mb-3 gap-3 flex-wrap">
          <h2 className="font-display text-[#3f3f3f] text-[11px] md:text-[13px] mc-shadow-light">{title}</h2>
          <div className="flex gap-2 items-center">
            {kind !== "palette" && (
              <button className="mc-btn !py-2 !px-3 !text-[8px]" onClick={() => setShowRecipes((s) => !s)}>
                {showRecipes ? "Рецепты: вкл" : "Рецепты: выкл"}
              </button>
            )}
            <button className="mc-btn !py-2 !px-3 !text-[8px]" onClick={onClose}>
              Закрыть [E]
            </button>
          </div>
        </div>

        {kind === "palette" ? (
          <>
            <p className="text-[#4a4a4a] text-[13px] mb-3">
              Клик — блок попадает в выбранный слот хотбара.
            </p>
            <div className="grid grid-cols-7 sm:grid-cols-9 md:grid-cols-10 gap-[4px] justify-items-center bg-[#c6c6c6]">
              {ALL_BLOCKS.map((id) => (
                <div key={id} className="cursor-pointer hover:brightness-[1.28] transition-[filter]">
                  <SlotView slot={{ id, n: 1 }} size={50} onDown={() => onPickCreative(id)} />
                </div>
              ))}
            </div>
            <div className="mt-4 flex justify-center">
              <div className="flex gap-[4px] p-[6px] mc-gui-inset">
                {snap.hotbarIds.map((id, i) => (
                  <div key={i} onClick={() => onSelectSlot(i)} className="cursor-pointer">
                    <SlotView slot={{ id, n: 1 }} size={46} selected={i === snap.selected} title={BLOCKS[id].name} />
                  </div>
                ))}
              </div>
            </div>
          </>
        ) : kind === "furnace" ? (
          <>
            <div className="flex items-center justify-center gap-6 mb-5">
              {/* вход + топливо */}
              <div className="flex flex-col gap-[4px] items-center">
                <SlotView slot={snap.furnace?.input ?? null} title="Что плавить" onDown={(r) => onClickSlot(300, r)} />
                {/* индикатор горения */}
                <div className="w-[18px] h-[18px] relative my-[2px]">
                  <FlameIcon fill={snap.furnace?.burn01 ?? 0} active={!!snap.furnace?.active} />
                </div>
                <SlotView slot={snap.furnace?.fuel ?? null} title="Топливо (уголь, брёвна, доски)" onDown={(r) => onClickSlot(301, r)} />
              </div>
              {/* стрелка прогресса */}
              <div className="relative w-[64px] h-[26px]">
                <svg width="64" height="26" viewBox="0 0 32 13" shapeRendering="crispEdges" className="absolute inset-0 opacity-30">
                  <rect x="0" y="5" width="20" height="3" fill="#3f3f3f" />
                  <rect x="20" y="2" width="4" height="9" fill="#3f3f3f" />
                  <rect x="24" y="4" width="4" height="5" fill="#3f3f3f" />
                  <rect x="28" y="6" width="4" height="1" fill="#3f3f3f" />
                </svg>
                <svg
                  width="64" height="26" viewBox="0 0 32 13" shapeRendering="crispEdges"
                  className="absolute inset-0"
                  style={{ clipPath: `inset(0 ${100 - Math.round((snap.furnace?.progress01 ?? 0) * 100)}% 0 0)` }}
                >
                  <rect x="0" y="5" width="20" height="3" fill="#f0a028" />
                  <rect x="20" y="2" width="4" height="9" fill="#f0a028" />
                  <rect x="24" y="4" width="4" height="5" fill="#f0a028" />
                  <rect x="28" y="6" width="4" height="1" fill="#f0a028" />
                </svg>
              </div>
              {/* выход */}
              <SlotView slot={snap.furnace?.out ?? null} size={56} title="Результат — кликни, чтобы забрать" onDown={(r) => onClickSlot(302, r)} />
            </div>

            <p className="text-[#5a5a5a] text-[12px] mb-4 text-center leading-snug">
              Сверху — руда или сырое мясо, снизу — уголь / брёвна / доски.
              Железная руда → слиток, мясо → жареное (сытнее).
            </p>

            {/* рюкзак и хотбар */}
            <div className="grid grid-cols-9 gap-[4px] justify-center mb-[6px]">
              {snap.main.map((s, i) => (
                <SlotView key={i} slot={s} size={44} onDown={(right) => onClickSlot(9 + i, right)} />
              ))}
            </div>
            <div className="h-[2px] bg-[#9d9d9d] mb-[8px] mx-auto w-[88%]" />
            <div className="grid grid-cols-9 gap-[4px] justify-center">
              {snap.hotbar.map((s, i) => (
                <SlotView key={i} slot={s} size={44} selected={i === snap.selected} onDown={(right) => onClickSlot(i, right)} />
              ))}
            </div>
          </>
        ) : (
          <div className="flex gap-4 flex-col md:flex-row items-start">
            <div className="flex-1 min-w-0">
              {/* верхний ряд: броня + крафт */}
              <div className="flex items-center justify-center gap-5 mb-4 flex-wrap">
                {kind === "inv" && (
                  <div className="flex flex-col gap-[4px]">
                    {snap.armor.map((s, i) => (
                      <SlotView
                        key={i}
                        slot={s}
                        size={46}
                        ghost={getToolIconDataURL(ARMOR_KINDS[i], 0)}
                        title={ARMOR_HINTS[i]}
                        onDown={(right) => onClickSlot(200 + i, right)}
                      />
                    ))}
                  </div>
                )}

                <div className="flex items-center">
                  <div
                    className="grid gap-[4px]"
                    style={{ gridTemplateColumns: `repeat(${gridSize}, 46px)` }}
                  >
                    {Array.from({ length: gridSize * gridSize }, (_, i) => (
                      <SlotView
                        key={i}
                        slot={snap.grid[i] ?? null}
                        onDown={(right) => onClickSlot(100 + i, right)}
                      />
                    ))}
                  </div>
                  <Arrow big />
                  <SlotView slot={snap.result ? { ...snap.result } : null} size={56} ghost={undefined} onDown={() => onCraftTake()} />
                </div>
              </div>

              {/* основной инвентарь */}
              <div className="grid grid-cols-9 gap-[4px] justify-center mb-[6px]">
                {snap.main.map((s, i) => (
                  <SlotView key={i} slot={s} size={44} onDown={(right) => onClickSlot(9 + i, right)} />
                ))}
              </div>
              <div className="h-[2px] bg-[#9d9d9d] mb-[8px] mx-auto w-[88%]" />
              {/* хотбар */}
              <div className="grid grid-cols-9 gap-[4px] justify-center">
                {snap.hotbar.map((s, i) => (
                  <SlotView
                    key={i}
                    slot={s}
                    size={44}
                    selected={i === snap.selected}
                    onDown={(right) => onClickSlot(i, right)}
                  />
                ))}
              </div>
              <p className="text-[#5a5a5a] text-[12px] mt-3 text-center">
                ЛКМ — взять/положить · ПКМ — половина или по одному · броня надевается в левые слоты
              </p>
            </div>

            {/* книга рецептов */}
            {showRecipes && (
              <div className="md:w-[330px] shrink-0 mc-gui-inset p-3 md:max-h-[440px] overflow-y-auto">
                <div className="font-display text-[8px] text-[#3f3f3f] mb-1">Крафт 2×2</div>
                {recipes2.map((r) => <RecipeRow key={r.name} r={r} />)}
                <div className="font-display text-[8px] text-[#3f3f3f] mt-4 mb-1">Верстак 3×3</div>
                {recipes3.map((r) => <RecipeRow key={r.name} r={r} />)}
                <p className="text-[#5a5a5a] text-[11px] mt-3 leading-snug">
                  Верстак ставится в мире — кликни по нему ПКМ. Топор быстрее рубит дерево,
                  лопата — землю и песок, кирка ломает камень и руды.
                </p>
              </div>
            )}
          </div>
        )}
      </div>

      {/* стек в курсоре */}
      {snap.cursor && (
        <div
          ref={cursorRef}
          className="fixed z-50 pointer-events-none left-0 top-0 will-change-transform"
        >
          <img
            src={itemIcon(snap.cursor.id)}
            alt=""
            className="pixelated w-9 h-9 drop-shadow-[2px_2px_0_rgba(0,0,0,0.8)]"
          />
          {snap.cursor.n > 1 && (
            <span className="absolute -bottom-1 -right-1 font-display text-[8px] text-white mc-shadow">
              {snap.cursor.n}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
