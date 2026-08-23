import { useMemo, useState } from "react";
import {
  WORLD_TYPES,
  type GameMode,
  type WorldConfig,
  type WorldType,
} from "../game/blocks";
import { T, getTileDataURL } from "../game/textures";

interface Props {
  onBack: () => void;
  onStart: (cfg: WorldConfig, name: string) => void;
}

function Check() {
  return (
    <svg className="check" width="16" height="16" viewBox="0 0 8 8" shapeRendering="crispEdges">
      <rect x={1} y={4} width={1} height={1} fill="#8dff5a" />
      <rect x={2} y={5} width={1} height={1} fill="#8dff5a" />
      <rect x={3} y={4} width={1} height={1} fill="#8dff5a" />
      <rect x={4} y={3} width={1} height={1} fill="#8dff5a" />
      <rect x={5} y={2} width={1} height={1} fill="#8dff5a" />
      <rect x={6} y={1} width={1} height={1} fill="#8dff5a" />
    </svg>
  );
}

/** Пиксельная мини-иллюстрация типа мира */
function WorldPreview({ type }: { type: WorldType }) {
  const sky = "#8fc7ec";
  const scenes: Record<WorldType, React.ReactNode> = {
    classic: (
      <>
        <rect width="96" height="60" fill={sky} />
        <rect x="70" y="6" width="10" height="10" fill="#fff6b8" />
        <path d="M0 38 L14 26 L30 36 L48 22 L66 34 L82 28 L96 36 L96 60 L0 60 Z" fill="#5c9c40" />
        <path d="M0 46 L24 42 L52 47 L78 43 L96 46 L96 60 L0 60 Z" fill="#4a8634" />
        <rect x="20" y="18" width="3" height="12" fill="#6d4c2a" />
        <rect x="14" y="10" width="15" height="10" fill="#3c7a26" />
      </>
    ),
    islands: (
      <>
        <rect width="96" height="60" fill="#6fb3e8" />
        <rect x="8" y="8" width="12" height="6" fill="#ffffff" opacity="0.85" />
        <path d="M0 40 Q12 30 26 38 Q40 46 52 36 Q66 28 80 38 Q90 44 96 40 L96 60 L0 60 Z" fill="#3d78c9" />
        <path d="M12 40 Q22 30 34 40 Z" fill="#e8d9a0" />
        <path d="M58 38 Q70 26 84 38 Z" fill="#e8d9a0" />
        <rect x="21" y="26" width="3" height="8" fill="#6d4c2a" />
        <rect x="16" y="20" width="13" height="8" fill="#3c7a26" />
      </>
    ),
    mountains: (
      <>
        <rect width="96" height="60" fill="#a9d4ee" />
        <path d="M0 48 L18 20 L30 38 L48 8 L66 40 L78 24 L96 46 L96 60 L0 60 Z" fill="#8a8a92" />
        <path d="M42 17 L48 8 L54 17 L50 15 L48 18 L45 14 Z" fill="#f2f6fa" />
        <path d="M13 27 L18 20 L23 27 L20 25 L18 28 L15 24 Z" fill="#f2f6fa" />
        <path d="M0 52 L96 50 L96 60 L0 60 Z" fill="#4a8634" />
      </>
    ),
    plains: (
      <>
        <rect width="96" height="60" fill={sky} />
        <rect x="10" y="8" width="16" height="6" fill="#ffffff" opacity="0.85" />
        <rect x="60" y="14" width="14" height="5" fill="#ffffff" opacity="0.75" />
        <path d="M0 40 Q24 34 48 39 Q72 44 96 38 L96 60 L0 60 Z" fill="#5c9c40" />
        <rect x="14" y="30" width="2" height="9" fill="#6d4c2a" />
        <rect x="10" y="24" width="10" height="7" fill="#3c7a26" />
        <rect x="44" y="32" width="2" height="8" fill="#6d4c2a" />
        <rect x="40" y="26" width="10" height="7" fill="#3c7a26" />
        <rect x="72" y="30" width="2" height="9" fill="#6d4c2a" />
        <rect x="68" y="24" width="10" height="7" fill="#3c7a26" />
      </>
    ),
  };
  return (
    <svg viewBox="0 0 96 60" className="w-full h-[64px] md:h-[72px] pixelated" shapeRendering="crispEdges" preserveAspectRatio="xMidYMid slice">
      {scenes[type]}
    </svg>
  );
}

export function WorldCreateScreen({ onBack, onStart }: Props) {
  const bg = useMemo(() => getTileDataURL(T.dirt), []);
  const [mode, setMode] = useState<GameMode>("creative");
  const [type, setType] = useState<WorldType>("classic");
  const [seedText, setSeedText] = useState("");
  const [name, setName] = useState("");

  const randomize = () => setSeedText(String(Math.floor(Math.random() * 900000) + 100000));
  const typeName = WORLD_TYPES.find((w) => w.id === type)?.name ?? "";

  return (
    <div className="fixed inset-0 overflow-hidden font-body">
      <div
        className="title-bg pixelated absolute -inset-20"
        style={{ backgroundImage: `url(${bg})`, backgroundSize: "64px 64px", filter: "brightness(0.35) saturate(0.8)" }}
      />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_35%,rgba(0,0,0,0)_0%,rgba(0,0,0,0.62)_100%)]" />

      <div className="relative h-full flex items-center justify-center p-4 overflow-y-auto">
        <div className="mc-panel w-full max-w-[680px] p-5 md:p-7 fade-up my-6">
          <div className="flex items-baseline justify-between gap-4 flex-wrap">
            <h2 className="font-display text-white text-[13px] md:text-base mc-shadow">СОЗДАНИЕ МИРА</h2>
            <span className="font-body text-white/50 text-[13px]">
              {mode === "creative" ? "Креатив" : "Выживание"} · {typeName}
              {seedText.trim() ? ` · сид «${seedText.trim()}»` : " · случайный сид"}
            </span>
          </div>

          {/* имя мира */}
          <div className="mt-5">
            <div className="font-display text-[9px] text-white/70 mc-shadow mb-2">НАЗВАНИЕ МИРА</div>
            <input
              className="mc-input"
              placeholder="Новый мир"
              value={name}
              maxLength={24}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          {/* режим игры */}
          <div className="mt-5">
            <div className="font-display text-[9px] text-white/70 mc-shadow mb-2">РЕЖИМ ИГРЫ</div>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                className={`pick-card ${mode === "creative" ? "selected" : ""}`}
                onClick={() => setMode("creative")}
              >
                <Check />
                <div className="flex items-center gap-3">
                  <svg width="34" height="34" viewBox="0 0 12 12" shapeRendering="crispEdges">
                    <path d="M6 0 L12 3 L6 6 L0 3 Z" fill="#9fd86a" />
                    <path d="M0 3 L6 6 L6 12 L0 9 Z" fill="#5c9c40" />
                    <path d="M12 3 L6 6 L6 12 L12 9 Z" fill="#4a8634" />
                    <rect x="1" y="1" width="1" height="1" fill="#ffffff" opacity="0.9" />
                    <rect x="10" y="0" width="1" height="1" fill="#ffffff" opacity="0.7" />
                    <rect x="0" y="5" width="1" height="1" fill="#ffffff" opacity="0.5" />
                  </svg>
                  <div>
                    <div className="font-display text-[10px] text-emerald-300 mc-shadow">КРЕАТИВ</div>
                    <div className="text-white/75 text-[13px] mt-1 leading-snug">
                      Полёт, неуязвимость, строй без ограничений
                    </div>
                  </div>
                </div>
              </button>
              <button
                type="button"
                className={`pick-card ${mode === "survival" ? "selected" : ""}`}
                onClick={() => setMode("survival")}
              >
                <Check />
                <div className="flex items-center gap-3">
                  <svg width="34" height="34" viewBox="0 0 7 6" shapeRendering="crispEdges">
                    {[".XX.XX.", "XXXXXXX", "XXXXXXX", ".XXXXX.", "..XXX..", "...X..."].map((row, y) =>
                      row.split("").map((ch, x) =>
                        ch === "X" ? <rect key={`${x}${y}`} x={x} y={y} width={1.05} height={1.05} fill="#e52521" /> : null,
                      ),
                    )}
                    <rect x={1} y={1} width={1} height={1} fill="#ff8b8b" />
                  </svg>
                  <div>
                    <div className="font-display text-[10px] text-amber-300 mc-shadow">ВЫЖИВАНИЕ</div>
                    <div className="text-white/75 text-[13px] mt-1 leading-snug">
                      Здоровье, дыхание под водой, урон от падения
                    </div>
                  </div>
                </div>
              </button>
            </div>
          </div>

          {/* тип мира */}
          <div className="mt-5">
            <div className="font-display text-[9px] text-white/70 mc-shadow mb-2">ТИП МИРА</div>
            <div className="grid grid-cols-2 gap-3">
              {WORLD_TYPES.map((w) => (
                <button
                  key={w.id}
                  type="button"
                  className={`pick-card ${type === w.id ? "selected" : ""}`}
                  onClick={() => setType(w.id)}
                >
                  <Check />
                  <div className="border-2 border-black/70 mb-2">
                    <WorldPreview type={w.id} />
                  </div>
                  <div className="font-display text-[9px] text-white mc-shadow">{w.name}</div>
                  <div className="text-white/65 text-[12px] mt-1 leading-snug">{w.desc}</div>
                </button>
              ))}
            </div>
          </div>

          {/* сид */}
          <div className="mt-5">
            <div className="font-display text-[9px] text-white/70 mc-shadow mb-2">СИД (ЗЕРНО ГЕНЕРАЦИИ)</div>
            <div className="flex gap-2">
              <input
                className="mc-input"
                placeholder="Пусто — случайный мир"
                value={seedText}
                maxLength={24}
                onChange={(e) => setSeedText(e.target.value)}
              />
              <button className="mc-btn shrink-0" onClick={randomize} title="Случайный сид">
                <svg width="16" height="16" viewBox="0 0 8 8" shapeRendering="crispEdges" className="inline-block -mt-0.5">
                  <rect x="0" y="0" width="8" height="8" fill="#ffffff" />
                  <rect x="1" y="1" width="2" height="2" fill="#1a1a1a" />
                  <rect x="5" y="1" width="2" height="2" fill="#1a1a1a" />
                  <rect x="3" y="3" width="2" height="2" fill="#1a1a1a" />
                  <rect x="1" y="5" width="2" height="2" fill="#1a1a1a" />
                  <rect x="5" y="5" width="2" height="2" fill="#1a1a1a" />
                </svg>
              </button>
            </div>
            <p className="text-white/45 text-[12px] mt-2">
              Одинаковый сид — одинаковый мир. Можно передать другу.
            </p>
          </div>

          <div className="mt-6 flex gap-3 justify-end flex-wrap">
            <button className="mc-btn" onClick={onBack}>
              Назад
            </button>
            <button
              className="mc-btn"
              style={{ background: "linear-gradient(180deg,#7ab648 0%,#5d9636 45%,#4c7d2b 100%)", textShadow: "2px 2px 0 #25400f" }}
              onClick={() =>
                onStart(
                  {
                    mode,
                    type,
                    seed: seedText.trim() ? seedText.trim() : Math.floor(Math.random() * 1e9),
                  },
                  name.trim() || "Новый мир",
                )
              }
            >
              Создать мир
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
