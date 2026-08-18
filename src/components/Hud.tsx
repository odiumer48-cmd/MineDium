import { useEffect, useRef } from "react";
import type { HudData } from "../game/engine";
import { HOTBAR } from "../game/blocks";
import { getTileCanvas } from "../game/textures";

interface Props {
  hud: HudData;
  slot: number;
  toast: { name: string; key: number } | null;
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

  return (
    <div className="fixed inset-0 pointer-events-none select-none z-20">
      {/* подводная тонировка */}
      {hud.underwater && <div className="absolute inset-0 bg-[#173f8c]/45" />}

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

      {/* название выбранного блока */}
      {toast && (
        <div
          key={toast.key}
          className="block-toast absolute bottom-[108px] inset-x-0 text-center font-body text-xl md:text-[22px] text-white mc-shadow"
        >
          {toast.name}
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
