import { useMemo, useState } from "react";
import { WORLD_TYPES } from "../game/blocks";
import { T, getTileDataURL } from "../game/textures";
import {
  deleteWorld, formatDate, formatSize, listWorlds, type WorldRecord,
} from "../game/save";

interface Props {
  onBack: () => void;
  onNew: () => void;
  onOpen: (id: string) => void;
}

export function WorldsScreen({ onBack, onNew, onOpen }: Props) {
  const bg = useMemo(() => getTileDataURL(T.dirt), []);
  const [worlds, setWorlds] = useState<WorldRecord[]>(() => listWorlds());
  const [confirmId, setConfirmId] = useState<string | null>(null);

  const remove = (id: string) => {
    deleteWorld(id);
    setWorlds(listWorlds());
    setConfirmId(null);
  };

  return (
    <div className="fixed inset-0 overflow-hidden font-body">
      <div
        className="title-bg pixelated absolute -inset-20"
        style={{ backgroundImage: `url(${bg})`, backgroundSize: "64px 64px", filter: "brightness(0.35) saturate(0.8)" }}
      />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_35%,rgba(0,0,0,0)_0%,rgba(0,0,0,0.62)_100%)]" />

      <div className="relative h-full flex items-center justify-center p-4 overflow-y-auto">
        <div className="mc-panel w-full max-w-[640px] p-5 md:p-7 fade-up my-6">
          <div className="flex items-center justify-between gap-4 flex-wrap">
            <h2 className="font-display text-white text-[13px] md:text-base mc-shadow">МОИ МИРЫ</h2>
            <span className="font-body text-white/50 text-[13px]">
              {worlds.length === 0 ? "пока пусто" : `${worlds.length} шт. · автосохранение включено`}
            </span>
          </div>

          <div className="mt-4 flex flex-col gap-3 max-h-[430px] overflow-y-auto pr-1">
            {worlds.length === 0 && (
              <div className="text-center py-10">
                <svg width="54" height="54" viewBox="0 0 12 12" shapeRendering="crispEdges" className="mx-auto mb-4 opacity-60">
                  <rect x="1" y="4" width="10" height="7" fill="#8a6238" />
                  <rect x="1" y="4" width="10" height="1" fill="#6d4c2a" />
                  <rect x="1" y="7" width="10" height="1" fill="#6d4c2a" />
                  <rect x="5" y="5" width="2" height="2" fill="#c9a266" />
                  <path d="M3 4 Q6 1 9 4" fill="none" stroke="#8a6238" strokeWidth="1.4" />
                </svg>
                <p className="text-white/60 text-[15px]">Сундук пока пуст.</p>
                <p className="text-white/40 text-[13px] mt-1">Создайте мир — он сохранится сам и появится здесь.</p>
              </div>
            )}

            {worlds.map((w) => {
              const typeName = WORLD_TYPES.find((t) => t.id === w.type)?.name ?? w.type;
              return (
                <div
                  key={w.id}
                  className="world-card"
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-display text-[10px] text-white mc-shadow truncate">{w.name}</span>
                      <span className={`mode-badge ${w.mode === "creative" ? "cre" : "srv"}`}>
                        {w.mode === "creative" ? "Креатив" : "Выживание"}
                      </span>
                    </div>
                    <div className="text-white/55 text-[12.5px] mt-1.5 leading-snug">
                      {typeName} · сид {String(w.seed)} · {w.blocks ? formatSize(w.blocks) : `${w.edits.length} правок`}
                      <br />
                      <span className="text-white/40">изменён {formatDate(w.updated)}</span>
                    </div>
                  </div>
                  <div className="flex gap-2 shrink-0">
                    <button
                      className="mc-btn !py-2.5 !px-4 !text-[9px]"
                      style={{ background: "linear-gradient(180deg,#7ab648 0%,#5d9636 45%,#4c7d2b 100%)", textShadow: "2px 2px 0 #25400f" }}
                      onClick={() => onOpen(w.id)}
                    >
                      Играть
                    </button>
                    {confirmId === w.id ? (
                      <button
                        className="mc-btn !py-2.5 !px-4 !text-[9px]"
                        style={{ background: "linear-gradient(180deg,#c0503e 0%,#9c3a2c 50%,#7d2c21 100%)", textShadow: "2px 2px 0 #3a120b" }}
                        onClick={() => remove(w.id)}
                      >
                        Точно?
                      </button>
                    ) : (
                      <button className="mc-btn !py-2.5 !px-4 !text-[9px]" onClick={() => setConfirmId(w.id)}>
                        Удалить
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-6 flex gap-3 justify-between flex-wrap">
            <button className="mc-btn" onClick={onBack}>
              Назад
            </button>
            <button className="mc-btn" onClick={onNew}>
              + Новый мир
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
