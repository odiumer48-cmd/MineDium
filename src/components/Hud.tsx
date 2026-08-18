import { useEffect, useRef } from "react";
import type { HudData } from "../game/engine";
import { HOTBAR } from "../game/blocks";
import { getTileCanvas } from "../game/textures";

interface Props {
  hud: HudData;
  slot: number;
  toast: { name: string; key: number } | null;
}

/** Пиксельное сердечко 7×6 */
function Heart({ filled }: { filled: boolean }) {
  const rows = [".XX.XX.", "XXXXXXX", "XXXXXXX", ".XXXXX.", "..XXX..", "...X..."];
  const c = filled ? "#e52521" : "rgba(20,20,20,0.72)";
  const h = filled ? "#ff8b8b" : "transparent";
  return (
    <svg width="21" height="18" viewBox="0 0 7 6" shapeRendering="crispEdges" className="heart">
      {rows.map((row, y) =>
        row.split("").map((ch, x) =>
          ch === "X" ? <rect key={`${x}-${y}`} x={x} y={y} width={1.05} height={1.05} fill={c} /> : null,
        ),
      )}
      {filled && (
        <>
          <rect x={1} y={1} width={1.05} height={1.05} fill={h} />
          <rect x={2} y={2} width={1.05} height={1.05} fill={h} opacity={0.6} />
        </>
      )}
    </svg>
  );
}

function Bubble({ filled }: { filled: boolean }) {
  return (
    <svg width="16" height="16" viewBox="0 0 8 8" shapeRendering="crispEdges">
      {filled ? (
        <>
          <rect x={2} y={1} width={4} height={1} fill="#cfeeff" />
          <rect x={1} y={2} width={1} height={4} fill="#cfeeff" />
          <rect x={6} y={2} width={1} height={4} fill="#7db8dd" />
          <rect x={2} y={6} width={4} height={1} fill="#7db8dd" />
          <rect x={2} y={2} width={4} height={4} fill="#3e7fb5" />
          <rect x={2} y={2} width={2} height={2} fill="#9fd4f2" />
        </>
      ) : (
        <rect x={2} y={2} width={4} height={4} fill="rgba(20,30,40,0.6)" />
      )}
    </svg>
  );
}

export function Hud({ hud, slot, toast }: Props) {
  const canvasRefs = useRef<(HTMLCanvasElement | null)[]>([]);

  useEffect(() => {
    HOTBAR.forEach((def, i) => {
      const c = canvasRefs.current[i];
      if (!c) return;
      c.width = 40;
      c.height = 40;
      const ctx = c.getContext("2d")!;
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, 40, 40);
      ctx.drawImage(getTileCanvas(def.tiles[2]), 0, 0, 16, 16, 2, 2, 36, 36);
    });
  }, []);

  const hearts = Math.ceil(hud.health / 2);
  const bubbles = Math.ceil(hud.air);
  const showAir = hud.underwater || hud.air < 10;
  const lowHealth = hud.mode === "survival" && hud.health <= 4 && hud.health > 0;

  return (
    <div className="fixed inset-0 pointer-events-none select-none z-20">
      {/* подводная тонировка */}
      {hud.underwater && <div className="absolute inset-0 bg-[#173f8c]/45" />}

      {/* виньетка урона */}
      {hud.hurtT > 0 && (
        <div className="hurt-vignette absolute inset-0" style={{ opacity: hud.hurtT * 0.7 }} />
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
        Minecraft Classic 0.0.14a (web)
        <br />
        FPS: {hud.fps}
        <br />
        XYZ: {hud.x} / {hud.y} / {hud.z}
      </div>

      {/* бейдж режима */}
      <div className="absolute top-2 right-3 text-right">
        <div className="mc-panel inline-block px-3 py-2">
          <div
            className={`font-display text-[8px] md:text-[9px] mc-shadow ${
              hud.mode === "creative" ? "text-emerald-300" : "text-amber-300"
            }`}
          >
            {hud.mode === "creative" ? "КРЕАТИВ" : "ВЫЖИВАНИЕ"}
          </div>
          {hud.mode === "creative" && (
            <div className="font-body text-[12px] text-white/70 mt-1">
              F — полёт {hud.flying ? <span className="text-sky-300">· ВКЛ</span> : "· выкл"}
              <br />
              Space / Shift — вверх / вниз
            </div>
          )}
        </div>
      </div>

      {/* название выбранного блока */}
      {toast && (
        <div
          key={toast.key}
          className="block-toast absolute bottom-[132px] inset-x-0 text-center font-body text-xl md:text-[22px] text-white mc-shadow"
        >
          {toast.name}
        </div>
      )}

      {/* здоровье и воздух */}
      {hud.mode === "survival" && (
        <div className="absolute bottom-[76px] inset-x-0 flex items-end justify-center gap-1">
          {Array.from({ length: 10 }, (_, i) => (
            <span key={i} className={lowHealth ? "heart lowbeat" : ""}>
              <Heart filled={i < hearts} />
            </span>
          ))}
        </div>
      )}
      {showAir && (
        <div className="absolute bottom-[76px] inset-x-0 flex justify-center">
          <div className="translate-x-[190px] flex gap-[1px]">
            {Array.from({ length: 10 }, (_, i) => (
              <Bubble key={i} filled={i < bubbles} />
            ))}
          </div>
        </div>
      )}

      {/* хотбар */}
      <div className="absolute bottom-3 inset-x-0 flex justify-center">
        <div className="flex gap-[3px] p-[3px] bg-black/50 border-2 border-black/80">
          {HOTBAR.map((def, i) => (
            <div key={def.id} className={`hotbar-slot ${i === slot ? "selected" : ""}`}>
              <canvas
                ref={(el) => {
                  canvasRefs.current[i] = el;
                }}
                className="absolute inset-0 m-auto w-10 h-10"
              />
              <span className="absolute top-[1px] left-[3px] font-display text-[7px] text-white/75 mc-shadow">
                {i + 1}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
