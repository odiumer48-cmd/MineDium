import { useEffect, useRef } from "react";
import type { HudData, HotbarCell } from "../game/engine";
import { itemIcon } from "../game/inventory";

interface Props {
  hud: HudData;
  hotbar: HotbarCell[];
  selected: number;
  toast: { name: string; key: number } | null;
  showFps?: boolean;
}

function Heart({ kind }: { kind: "full" | "half" | "empty" }) {
  return (
    <svg width="18" height="18" viewBox="0 0 7 6" shapeRendering="crispEdges">
      <path d="M1 0h2v1h1v-1h2v1h1v3h-1v1h-1v1h-1v1h-1v1h-1v-1h-1v-1h-1v-1h-1v-1h-1v-3h1z" fill="#1a0505" />
      {kind !== "empty" && (
        <path
          d={kind === "full" ? "M1 1h5v2h-1v1h-1v1h-1v-1h-1v-1h-1z" : "M1 1h2v3h-1v-1h-1z"}
          fill="#e52521"
        />
      )}
      {kind === "full" && <rect x="1" y="1" width="1" height="1" fill="#ff8b8b" />}
    </svg>
  );
}

function Drumstick({ kind }: { kind: "full" | "half" | "empty" }) {
  return (
    <svg width="18" height="18" viewBox="0 0 9 9" shapeRendering="crispEdges">
      {/* кость */}
      <rect x="0" y="6" width="2" height="2" fill="#f0ead8" />
      <rect x="1" y="5" width="2" height="2" fill="#e0d8c4" />
      {/* мясо */}
      <rect x="2" y="1" width="5" height="5" fill={kind === "empty" ? "#3a2420" : "#a86838"} />
      <rect x="3" y="0" width="4" height="1" fill={kind === "empty" ? "#3a2420" : "#a86838"} />
      <rect x="2" y="6" width="4" height="1" fill={kind === "empty" ? "#3a2420" : "#a86838"} />
      {kind !== "empty" && <rect x="3" y="1" width="2" height="2" fill="#d09058" />}
      {kind === "half" && <rect x="5" y="1" width="2" height="5" fill="#3a2420" />}
    </svg>
  );
}

function BubbleIcon({ on }: { on: boolean }) {
  return (
    <svg width="16" height="16" viewBox="0 0 6 6" shapeRendering="crispEdges">
      <rect x="1" y="0" width="4" height="1" fill={on ? "#9fd0f2" : "#20344a"} />
      <rect x="0" y="1" width="1" height="4" fill={on ? "#9fd0f2" : "#20344a"} />
      <rect x="5" y="1" width="1" height="4" fill={on ? "#9fd0f2" : "#20344a"} />
      <rect x="1" y="5" width="4" height="1" fill={on ? "#9fd0f2" : "#20344a"} />
      {on && <rect x="1" y="1" width="1" height="1" fill="#e8f6ff" />}
    </svg>
  );
}

export function Hud({ hud, hotbar, selected, toast, showFps = true }: Props) {
  const iconRefs = useRef<(HTMLImageElement | null)[]>([]);

  useEffect(() => {
    hotbar.forEach((cell, i) => {
      const el = iconRefs.current[i];
      if (!el) return;
      el.src = cell.id > 0 ? itemIcon(cell.id) : "";
      el.style.display = cell.id > 0 ? "block" : "none";
    });
  }, [hotbar]);

  const survival = hud.mode === "survival";
  const hearts = [];
  for (let i = 0; i < 10; i++) {
    const v = hud.health - i * 2;
    hearts.push(<Heart key={i} kind={v >= 2 ? "full" : v === 1 ? "half" : "empty"} />);
  }
  const bubbles = [];
  for (let i = 0; i < 10; i++) bubbles.push(<BubbleIcon key={i} on={hud.air > i} />);
  const food = [];
  for (let i = 0; i < 10; i++) {
    const v = hud.hunger - i * 2;
    food.push(<Drumstick key={i} kind={v >= 2 ? "full" : v >= 1 ? "half" : "empty"} />);
  }

  const day = hud.daylight > 0.45;

  return (
    <div className="fixed inset-0 pointer-events-none select-none z-20">
      {hud.underwater && <div className="absolute inset-0 bg-[#173f8c]/45" />}
      {hud.hurtT > 0 && (
        <div
          className="absolute inset-0"
          style={{
            background: "radial-gradient(ellipse at center, rgba(255,0,0,0) 42%, rgba(200,20,20,0.55) 100%)",
            opacity: hud.hurtT,
          }}
        />
      )}

      {/* прицел */}
      <svg
        className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2"
        width="22"
        height="22"
        viewBox="0 0 22 22"
        style={{ mixBlendMode: "difference" }}
      >
        <path d="M11 3v16M3 11h16" stroke="#ffffff" strokeWidth="2" opacity="0.9" />
      </svg>

      {/* отладочная строка */}
      <div className="absolute top-2 left-3 font-body text-[14px] md:text-[15px] text-white/90 mc-shadow leading-snug">
        MineDium 0.8.01a (web)
        {showFps && (
          <>
            <br />
            FPS: {hud.fps} · XYZ: {hud.x} / {hud.y} / {hud.z}
          </>
        )}
        <br />
        <span className="inline-flex items-center gap-1.5">
          {day ? (
            <svg width="14" height="14" viewBox="0 0 8 8" shapeRendering="crispEdges">
              <rect x="2" y="2" width="4" height="4" fill="#ffd94a" />
              <rect x="3" y="0" width="2" height="1" fill="#ffd94a" />
              <rect x="3" y="7" width="2" height="1" fill="#ffd94a" />
              <rect x="0" y="3" width="1" height="2" fill="#ffd94a" />
              <rect x="7" y="3" width="1" height="2" fill="#ffd94a" />
            </svg>
          ) : (
            <svg width="14" height="14" viewBox="0 0 8 8" shapeRendering="crispEdges">
              <rect x="2" y="1" width="4" height="6" fill="#cfd8e6" />
              <rect x="1" y="2" width="1" height="4" fill="#cfd8e6" />
              <rect x="3" y="2" width="2" height="2" fill="#9aa8bd" />
            </svg>
          )}
          {day ? "День" : "Ночь"} · {hud.mode === "creative" ? (hud.flying ? "Креатив · полёт" : "Креатив") : "Выживание"}
        </span>
      </div>

      {/* название блока */}
      {toast && (
        <div
          key={toast.key}
          className="block-toast absolute bottom-[118px] inset-x-0 text-center font-body text-xl md:text-[22px] text-white mc-shadow"
        >
          {toast.name}
        </div>
      )}

      {/* здоровье и воздух */}
      {survival && (
        <div className="absolute bottom-[74px] inset-x-0 flex flex-col items-center gap-[3px]">
          {hud.armorPoints > 0 && (
            <div className="w-[486px] max-w-[92vw] flex items-end justify-start px-1">
              <div className="flex gap-[1px] drop-shadow-[1px_1px_0_rgba(0,0,0,0.9)]">
                {Array.from({ length: Math.min(10, hud.armorPoints) }, (_, i) => (
                  <svg key={i} width="16" height="16" viewBox="0 0 7 7" shapeRendering="crispEdges">
                    <rect x="1" y="0" width="5" height="1" fill="#c9c9c9" />
                    <rect x="0" y="1" width="7" height="4" fill="#c9c9c9" />
                    <rect x="2" y="5" width="3" height="1" fill="#c9c9c9" />
                    <rect x="0" y="1" width="2" height="3" fill="#9a9a9a" />
                    <rect x="5" y="1" width="2" height="3" fill="#9a9a9a" />
                    <rect x="2" y="1" width="1" height="1" fill="#ffffff" />
                  </svg>
                ))}
              </div>
            </div>
          )}
          <div className="w-[486px] max-w-[92vw] flex items-end justify-between px-1">
            <div className="flex gap-[1px] drop-shadow-[1px_1px_0_rgba(0,0,0,0.9)]">{hearts}</div>
            <div className="flex flex-col items-end gap-[2px]">
              <div className="flex gap-[1px] drop-shadow-[1px_1px_0_rgba(0,0,0,0.9)] h-[16px]">
                {hud.air < 10 ? bubbles : null}
              </div>
              <div className="flex gap-[1px] drop-shadow-[1px_1px_0_rgba(0,0,0,0.9)]">{food}</div>
            </div>
          </div>
        </div>
      )}

      {/* хотбар */}
      <div className="absolute bottom-3 inset-x-0 flex justify-center">
        <div className="flex gap-[3px] p-[3px] bg-black/50 border-2 border-black/80">
          {hotbar.map((cell, i) => (
            <div key={i} className={`hotbar-slot ${i === selected ? "selected" : ""}`}>
              <img
                ref={(el) => {
                  iconRefs.current[i] = el;
                }}
                alt=""
                className="pixelated absolute inset-0 m-auto w-10 h-10"
              />
              {cell.count != null && (
                <span className="absolute bottom-[1px] right-[3px] font-display text-[8px] text-white mc-shadow">
                  {cell.count}
                </span>
              )}
              {cell.maxDur != null && cell.dur != null && (
                <span className="absolute bottom-[4px] left-[6px] right-[6px] h-[4px] bg-black/70 border border-black/80">
                  <span
                    className="block h-full"
                    style={{
                      width: `${Math.max(0, Math.min(100, (cell.dur / cell.maxDur) * 100))}%`,
                      background:
                        cell.dur / cell.maxDur > 0.5 ? "#5ee05e" : cell.dur / cell.maxDur > 0.2 ? "#ffd94a" : "#ff5a4a",
                    }}
                  />
                </span>
              )}
              <span className="absolute top-[1px] left-[3px] font-display text-[7px] text-white/70 mc-shadow">
                {i + 1}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
