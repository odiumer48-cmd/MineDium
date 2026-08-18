import { useCallback, useEffect, useRef, useState } from "react";
import { GameEngine, type HudData } from "../game/engine";
import { Hud } from "./Hud";
import { PauseMenu } from "./PauseMenu";
import { HelpOverlay } from "./HelpOverlay";
import { PAGES, WORLD_TYPES, type WorldConfig } from "../game/blocks";

interface Props {
  config: WorldConfig;
  onError: (message: string) => void;
  onExit: () => void;
}

const EMPTY_HUD: HudData = {
  fps: 0, x: 0, y: 0, z: 0, page: 0, underwater: false,
  mode: "creative", health: 20, air: 10, hurtT: 0, dead: false, flying: false,
};

export function GameScreen({ config, onError, onExit }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const [hud, setHud] = useState<HudData>(EMPTY_HUD);
  const [slot, setSlot] = useState(0);
  const [locked, setLocked] = useState(false);
  const [lockError, setLockError] = useState(false);
  const [toast, setToast] = useState<{ name: string; key: number } | null>(null);
  const [paused, setPaused] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [deathCause, setDeathCause] = useState<string | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let engine: GameEngine | null = null;
    try {
      engine = new GameEngine(
        canvas,
        {
          onHud: setHud,
          onLock: setLocked,
          onSlot: (p, i) => {
            setSlot(i);
            setToast({ name: PAGES[p][i].name, key: Date.now() });
          },
          onDeath: (cause) => setDeathCause(cause),
          onPauseRequest: () => setPaused((p) => !p),
        },
        config,
      );
    } catch (err) {
      onError(
        `Не удалось инициализировать WebGL. ${err instanceof Error ? err.message : String(err)}`,
      );
      return;
    }
    engineRef.current = engine;

    const onLockErr = () => setLockError(true);
    const onKey = (e: KeyboardEvent) => {
      if (e.code === "Escape") setPaused(true);
    };
    document.addEventListener("pointerlockerror", onLockErr);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerlockerror", onLockErr);
      document.removeEventListener("keydown", onKey);
      engine?.dispose();
      engineRef.current = null;
    };
  }, [config, onError]);

  // синхронизация паузы с движком
  useEffect(() => {
    engineRef.current?.setPaused(paused);
  }, [paused]);

  const resume = useCallback(() => {
    setDeathCause(null);
    setPaused(false);
  }, []);

  const typeName = WORLD_TYPES.find((w) => w.id === config.type)?.name ?? config.type;
  const worldLabel = `${typeName} · ${config.mode === "creative" ? "Креатив" : "Выживание"} · сид ${String(config.seed)}`;

  return (
    <div className="fixed inset-0 bg-black">
      <canvas ref={canvasRef} className="fixed inset-0 w-full h-full block cursor-crosshair" />
      {!paused && !deathCause && <Hud hud={hud} slot={slot} toast={toast} />}

      {/* подсказка, пока мышь не захвачена */}
      {!locked && !paused && !deathCause && (
        <div className="fixed top-16 inset-x-0 z-30 flex justify-center pointer-events-none px-4">
          <div className="mc-panel px-5 py-3 text-center max-w-[560px] fade-up">
            <div className="font-display text-[9px] md:text-[10px] text-amber-300 mc-shadow mb-2 tracking-wide">
              {lockError ? "ЗАХВАТ МЫШИ НЕДОСТУПЕН В ЭТОМ ОКНЕ" : "МЫШЬ ПОКА НЕ ЗАХВАЧЕНА"}
            </div>
            {lockError ? (
              <p className="font-body text-[14px] text-white/90 leading-relaxed">
                Зажмите <span className="text-amber-300 font-bold">ЛКМ</span> и ведите — обзор.
                Короткий клик — сломать блок, <span className="text-amber-300 font-bold">ПКМ</span> — поставить.
                Движение — <span className="text-amber-300 font-bold">WASD</span>.
              </p>
            ) : (
              <p className="font-body text-[14px] text-white/90 leading-relaxed">
                Кликните по миру, чтобы захватить курсор — и стройте.{" "}
                <span className="text-white/55 text-[12px]">Esc — меню паузы.</span>
              </p>
            )}
          </div>
        </div>
      )}

      {/* экран смерти */}
      {deathCause && (
        <div className="fixed inset-0 z-40 bg-red-950/80 flex flex-col items-center justify-center p-4">
          <div className="text-center fade-up">
            <h2 className="font-display text-red-200 text-xl md:text-3xl mc-shadow">ВЫ ПОГИБЛИ</h2>
            <p className="font-body text-white/75 text-lg mt-4">{deathCause}</p>
          </div>
          <div className="mt-9 flex flex-col gap-3 w-[340px] max-w-[88vw] fade-up fade-up-1">
            <button
              className="mc-btn"
              style={{ background: "linear-gradient(180deg,#7ab648 0%,#5d9636 45%,#4c7d2b 100%)", textShadow: "2px 2px 0 #25400f" }}
              onClick={() => {
                engineRef.current?.respawn();
                resume();
              }}
            >
              Возродиться
            </button>
            <button className="mc-btn" onClick={onExit}>
              Выйти в главное меню
            </button>
          </div>
        </div>
      )}

      {/* меню паузы */}
      {paused && !deathCause && (
        <PauseMenu
          worldLabel={worldLabel}
          onResume={resume}
          onHelp={() => setHelpOpen(true)}
          onTitle={onExit}
        />
      )}

      {helpOpen && <HelpOverlay onClose={() => setHelpOpen(false)} />}
    </div>
  );
}
