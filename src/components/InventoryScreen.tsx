import { useMemo, useState } from "react";
import type { InvSnapshot } from "../game/engine";
import type { Slot } from "../game/inventory";
import { ALL_BLOCKS, RECIPES, itemIcon, itemName, type Recipe } from "../game/inventory";
import { BLOCKS } from "../game/blocks";
import { getTileDataURL } from "../game/textures";

interface Props {
  snap: InvSnapshot;
  kind: "inv" | "bench" | "palette";
  onClickSlot: (i: number, right: boolean) => void;
  onCraftTake: () => void;
  onPickCreative: (id: number) => void;
  onSelectSlot: (i: number) => void;
  onClose: () => void;
}

function SlotView({
  slot, size = 48, ghost, highlight, onDown,
}: {
  slot: Slot;
  size?: number;
  ghost?: boolean;
  highlight?: boolean;
  onDown?: (right: boolean) => void;
}) {
  const def = slot ? BLOCKS[slot.id] : null;
  const title = slot ? itemName(slot.id) : "";
  return (
    <div
      className={`inv-slot ${highlight ? "sel" : ""} ${ghost ? "ghost" : ""}`}
      style={{ width: size, height: size }}
      onMouseDown={(e) => {
        if (!onDown) return;
        e.preventDefault();
        onDown(e.button === 2);
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {slot && (
        <>
          <img
            src={itemIcon(slot.id)}
            alt={title}
            className="pixelated inv-icon"
            style={{ width: size - 12, height: size - 12 }}
            draggable={false}
          />
          {slot.n > 1 && (
            <span className="inv-count">{slot.n}</span>
          )}
          {slot.tier != null && (
            <span className="inv-tier">{slot.tier}</span>
          )}
        </>
      )}
    </div>
  );
}

function Arrow() {
  return (
    <svg width="34" height="26" viewBox="0 0 17 13" shapeRendering="crispEdges" className="mx-3 shrink-0">
      <rect x="0" y="5" width="10" height="3" fill="#c8c8c8" />
      <rect x="10" y="3" width="2" height="7" fill="#c8c8c8" />
      <rect x="12" y="5" width="2" height="3" fill="#c8c8c8" />
      <rect x="14" y="6" width="2" height="1" fill="#c8c8c8" />
    </svg>
  );
}

function RecipeCard({ r }: { r: Recipe }) {
  const size = r.bench ? 3 : r.kind === "shaped" ? (r.pattern!.length <= 2 ? 2 : 3) : 0;
  return (
    <div className="flex items-center gap-2 py-2 border-b border-white/10 last:border-b-0">
      <div className="grid gap-[2px]" style={{ gridTemplateColumns: `repeat(${size || r.inputs!.length}, 22px)` }}>
        {r.kind === "shaped"
          ? Array.from({ length: size * size }, (_, i) => {
              const x = i % size, z = Math.floor(i / size);
              const id = r.pattern![z]?.[x] ?? 0;
              return id ? (
                <img key={i} src={getTileDataURL(BLOCKS[id].tiles[2])} alt="" className="pixelated w-[22px] h-[22px] bg-black/40 border border-black/60" />
              ) : (
                <div key={i} className="w-[22px] h-[22px] bg-black/25 border border-black/40" />
              );
            })
          : r.inputs!.map((inp, i) => (
              <img key={i} src={getTileDataURL(BLOCKS[inp.id].tiles[2])} alt="" className="pixelated w-[22px] h-[22px] bg-black/40 border border-black/60" />
            ))}
      </div>
      <Arrow />
      <div className="flex items-center gap-2">
        <img
          src={itemIcon(r.out.id)}
          alt=""
          className="pixelated w-8 h-8 bg-black/40 border border-black/60"
        />
        <span className="font-display text-[7px] text-white/85 mc-shadow">×{r.out.n}</span>
      </div>
      <span className="ml-auto font-body text-[12px] text-white/55 text-right leading-tight">
        {r.name}
        {r.bench && <span className="block text-amber-300/80">нужен верстак</span>}
      </span>
    </div>
  );
}

export function InventoryScreen({
  snap, kind, onClickSlot, onCraftTake, onPickCreative, onSelectSlot, onClose,
}: Props) {
  const [mouse, setMouse] = useState({ x: 0, y: 0 });
  const [showRecipes, setShowRecipes] = useState(false);

  const gridSize = kind === "bench" ? 3 : 2;
  const title =
    kind === "palette" ? "ВЫБОР БЛОКОВ" : kind === "bench" ? "ВЕРСТАК" : "ИНВЕНТАРЬ";

  const recipes2 = useMemo(() => RECIPES.filter((r) => !r.bench), []);
  const recipes3 = useMemo(() => RECIPES.filter((r) => r.bench), []);

  return (
    <div
      className="fixed inset-0 z-40 bg-black/65 flex items-center justify-center p-3 font-body"
      onMouseMove={(e) => setMouse({ x: e.clientX, y: e.clientY })}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div className="mc-panel p-5 md:p-6 max-w-[780px] w-full fade-up max-h-[94vh] overflow-y-auto">
        {/* заголовок */}
        <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
          <h2 className="font-display text-white text-[12px] md:text-sm mc-shadow">{title}</h2>
          <div className="flex gap-2">
            {kind !== "palette" && (
              <button className="mc-btn !py-2 !px-3 !text-[9px]" onClick={() => setShowRecipes((s) => !s)}>
                {showRecipes ? "Скрыть рецепты" : "Рецепты"}
              </button>
            )}
            <button className="mc-btn !py-2 !px-3 !text-[9px]" onClick={onClose}>
              Закрыть (E)
            </button>
          </div>
        </div>

        {kind === "palette" ? (
          <>
            <p className="text-white/60 text-[13px] mb-3">
              Кликните блок — он попадёт в выбранный слот хотбара. Слоты — внизу.
            </p>
            <div className="grid grid-cols-5 sm:grid-cols-7 md:grid-cols-9 gap-[4px] justify-items-center">
              {ALL_BLOCKS.map((id) => (
                <div key={id} title={BLOCKS[id].name} className="cursor-pointer hover:brightness-125 transition-[filter]">
                  <SlotView slot={{ id, n: 1 }} size={52} onDown={() => onPickCreative(id)} />
                </div>
              ))}
            </div>
            <div className="mt-4 flex justify-center">
              <div className="flex gap-[3px] p-[3px] bg-black/40 border-2 border-black/70">
                {snap.hotbarIds.map((id, i) => (
                  <div key={i} onClick={() => onSelectSlot(i)} className="cursor-pointer">
                    <SlotView slot={{ id, n: 1 }} size={46} highlight={i === snap.selected} />
                  </div>
                ))}
              </div>
            </div>
          </>
        ) : (
          <div className="flex gap-4 flex-col md:flex-row">
            <div className="flex-1 min-w-0">
              {/* крафт */}
              <div className="flex items-center justify-center mb-5">
                <div
                  className="grid gap-[3px]"
                  style={{ gridTemplateColumns: `repeat(${gridSize}, 48px)` }}
                >
                  {Array.from({ length: gridSize * gridSize }, (_, i) => (
                    <SlotView
                      key={i}
                      slot={snap.grid[i] ?? null}
                      onDown={(right) => onClickSlot(100 + i, right)}
                    />
                  ))}
                </div>
                <Arrow />
                <SlotView slot={snap.result ? { ...snap.result } : null} ghost onDown={() => onCraftTake()} />
              </div>

              {/* основной инвентарь */}
              <div className="grid grid-cols-9 gap-[3px] justify-center mb-2">
                {snap.main.map((s, i) => (
                  <SlotView key={i} slot={s} size={46} onDown={(right) => onClickSlot(9 + i, right)} />
                ))}
              </div>
              <div className="h-[3px] bg-white/15 my-3" />
              {/* хотбар */}
              <div className="grid grid-cols-9 gap-[3px] justify-center">
                {snap.hotbar.map((s, i) => (
                  <SlotView
                    key={i}
                    slot={s}
                    size={46}
                    highlight={i === snap.selected}
                    onDown={(right) => onClickSlot(i, right)}
                  />
                ))}
              </div>
              <p className="text-white/45 text-[12px] mt-3 text-center">
                ЛКМ — взять / положить · ПКМ — взять половину или положить один
              </p>
            </div>

            {/* книга рецептов */}
            {showRecipes && (
              <div className="md:w-[300px] shrink-0 bg-black/35 border-2 border-black/60 p-3 md:max-h-[430px] overflow-y-auto">
                <div className="font-display text-[8px] text-amber-300 mc-shadow mb-1">КРАФТ 2×2</div>
                {recipes2.map((r) => <RecipeCard key={r.name} r={r} />)}
                <div className="font-display text-[8px] text-amber-300 mc-shadow mt-4 mb-1">ВЕРСТАК 3×3</div>
                {recipes3.map((r) => <RecipeCard key={r.name} r={r} />)}
                <p className="text-white/45 text-[11px] mt-3 leading-snug">
                  Верстак ставится в мире: кликните по нему ПКМ, чтобы открыть сетку 3×3.
                </p>
              </div>
            )}
          </div>
        )}
      </div>

      {/* стек в курсоре */}
      {snap.cursor && (
        <div
          className="fixed z-50 pointer-events-none"
          style={{ left: mouse.x - 18, top: mouse.y - 18 }}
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
