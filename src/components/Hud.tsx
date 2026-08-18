import { useEffect, useRef } from "react";
import type { HudData } from "../game/engine";
import { PAGES, PAGE_NAMES } from "../game/blocks";
import { getTileCanvas } from "../game/textures";

interface Props {
  hud: HudData;
  slot: number;
  toast: { name: string; key: number } | null;
}

function Heart({ state }: { state: "full" | "half" | "empty" }) {
  const shape = ".XX.XX.".split("").map((_, x) => x);
  const rows = [".XX.XX.", "XXXXXXX", "XXXXXXX", ".XXXXX.", "..XXX..", "...X..."];
  return (
    <svg width="18" height="16" viewBox="0 0 7 6" shapeRendering="crispEdges" className="drop-shadow-[1px_1px_0_rgba(0,0,0,0.9)]">
      {rows.map((row, y) =>
        row.split("").map((ch, x) => {
          if (ch !== "X") return null;
          let fill = "#3a0a0a";
          if (state === "full") fill = "#e52521";
          else if (state === "half" && x <= 2) fill = "#e52521";
          return <rect key={`${x}${y}`} x={shape[x] - x + x} y={y} width={1.06} height={1.06} fill={fill} />;
        }),
      )}
      {state !== "empty" && <rect x={1} y={1} width={1} height={1} fill="#ff8b8b" />}
    </svg>
  );
}

function Bubble({ dim }: { dim: boolean }) {
  return (
    <svg width="16" height="16" viewBox="0 0 8 8" shapeRendering="crispEdges" className="drop-shadow-[1px_1px_0_rgba(0,0,0,0.9)]">
      <rect x={2} y={1} width={4} height={1} fill={dim ? "#27405e" : "#9fd0f0"} />
      <rect x={1} y={2} width={1} height={4} fill={dim ? "#27405e" : "#9fd0f0"} />
      <rect x={6} y={2} width={1} height={4} fill={dim ? "#27405e" : "#9fd0f0"} />
      <rect x={2} y={6} width={4} height={1} fill={dim ? "#27405e" : "#9fd0f0"} />
      <rect x={3} y={3} width={1} height={1} fill={dim ? "#27405e" : "#e8f7ff"} />
    </svg>
  );
}

export function Hud({ hud, slot, toast }: Props) {
  const canvasRefs = useRef<(HTMLCanvasElement | null)[]>([]);
  const page = hud.page;
  const row = PAGES[page];

  useEffect(() => {
    row.forEach((def, i) => {
      const c = canvasRefs.current[i];
      if (!c) return;
      c.width = 40;
      c.height = 40;
      const ctx = c.getContext("2d")!;
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, 40, 40);
      ctx.drawImage(getTileCanvas(def.tiles[2]), 0, 0, 16, 16, 2, 2, 36, 36);
    });
  }, [page]); // eslint-disable-line react-hooks/exhaustive-deps

  const hearts: ("full" | "half" | "empty")[] = [];
  if (hud.mode === "survival") {
    for (let i = 0; i < 10; i++) {
      const v = hud.health - i * 2;
      hearts.push(v >= 2 ? "full" : v === 1 ? "half" : "empty");
    }
  }
  const bubbles: boolean[] = [];
  if (hud.mode === "survival" && (hud.underwater || hud.air < 10)) {
    for (let i = 0; i < 10; i++) bubbles.push(hud.air > i);
  }

  return (
    <div className="fixed inset-0 pointer-events-none select-none z-20">
      {/* подводная тонировка */}
      {hud.underwater && <div className="absolute inset-0 bg-[#173f8c]/45" />}
      {/* красная виньетка урона */}
      {hud.hurtT > 0 && (
        <div
          className="absolute inset-0"
          style={{
            opacity: hud.hurtT * 0.85,
            background: "radial-gradient(ellipse at center, rgba(255,0,0,0) 42%, rgba(200,0,0,0.55) 100%)",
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
        Minecraft Classic 0.0.14a (web)
        <br />
        FPS: {hud.fps} · XYZ: {hud.x} / {hud.y} / {hud.z}
      </div>

      {/* чипы режима */}
      <div className="absolute top-2 right-3 flex flex-col items-end gap-1.5">
        <div className="font-display text-[8px] px-3 py-2 bg-black/55 border-2 border-black text-white/90 mc-shadow">
          {hud.mode === "creative" ? "КРЕАТИВ" : "ВЫЖИВАНИЕ"}
        </div>
        {hud.flying && (
          <div className="font-display text-[7px] px-3 py-2 bg-sky-900/60 border-2 border-black text-sky-200 mc-shadow">
            ПОЛЁТ · F — ВЫКЛ
          </div>
        )}
      </div>

      {/* здоровье и воздух */}
      {hud.mode === "survival" && (
        <div className="absolute bottom-[108px] inset-x-0 flex justify-center">
          <div className="relative w-[490px] max-w-[92vw]">
            <div className="absolute left-0 bottom-0 flex gap-[2px]">
              {hearts.map((h, i) => (
                <Heart key={i} state={h} />
              ))}
            </div>
            {bubbles.length > 0 && (
              <div className="absolute right-0 bottom-0 flex gap-[2px]">
                {bubbles.map((b, i) => (
                  <Bubble key={i} dim={!b} />
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* название выбранного блока */}
      {toast && (
        <div
          key={toast.key}
          className="block-toast absolute bottom-[138px] inset-x-0 text-center font-body text-xl md:text-[22px] text-white mc-shadow"
        >
          {toast.name}
        </div>
      )}

      {/* хотбар + страницы */}
      <div className="absolute bottom-3 inset-x-0 flex flex-col items-center gap-1.5">
        <div className="font-body text-[12px] text-white/75 mc-shadow tracking-wide">
          <span className="text-white/45">[Q]</span> {PAGE_NAMES[page]} · стр. {page + 1}/{PAGES.length}{" "}
          <span className="text-white/45">[E]</span>
        </div>
        <div className="flex gap-[3px] p-[3px] bg-black/50 border-2 border-black/80">
          {row.map((def, i) => (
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
