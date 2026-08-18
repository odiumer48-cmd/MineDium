import { useEffect, useRef, useState } from "react";
import { TitleScreen } from "./components/TitleScreen";
import { HelpOverlay } from "./components/HelpOverlay";
import { Hud } from "./components/Hud";
import { GameEngine, type HudData } from "./game/engine";
import { HOTBAR } from "./game/blocks";

export default function App() {
  const [screen, setScreen] = useState<"title" | "game">("title");
  const [titleHelp, setTitleHelp] = useState(false);

  if (screen === "title") {
    return (
      <>
        <TitleScreen onPlay={() => setScreen("game")} onHelp={() => setTitleHelp(true)} />
        {titleHelp && <HelpOverlay onClose={() => setTitleHelp(false)} />}
      </>
    );
  }
  return <GameView onExit={() => setScreen("title")} />;
}

function GameView({ onExit }: { onExit: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const [hud, setHud] = useState<HudData>({ fps: 0, x: 0, y: 0, z: 0, underwater: false });
  const [slot, setSlot] = useState(0);
  const [locked, setLocked] = useState(false);
  const [started, setStarted] = useState(false);
  const [toast, setToast] = useState<{ name: string; key: number } | null>(null);
  const [help, setHelp] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const engine = new GameEngine(canvas, {
      onHud: setHud,
      onLock: (l) => {
        setLocked(l);
        if (l) setStarted(true);
      },
      onSlot: (i) => {
        setSlot(i);
        setToast({ name: HOTBAR[i].name, key: Date.now() });
      },
    });
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 1600);
    return () => clearTimeout(t);
  }, [toast]);

  const paused = started && !locked && !help;

  return (
    <div className="fixed inset-0 bg-black">
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full cursor-crosshair" />
      <Hud hud={hud} slot={slot} toast={toast} />

      {/* стартовая подсказка до первого захвата мыши */}
      {!started && (
        <div className="absolute inset-0 z-30 flex items-center justify-center pointer-events-none">
          <div className="mc-panel px-9 py-8 text-center fade-up">
            <div className="font-display text-white text-[13px] md:text-sm mb-4 mc-shadow">
              НАЖМИТЕ, ЧТОБЫ ИГРАТЬ
            </div>
            <div className="font-body text-white/70 text-[15px]">
              Клик захватит мышь<span className="blink">_</span>
              <br />
              Esc — пауза
            </div>
          </div>
        </div>
      )}

      {/* меню паузы */}
      {paused && (
        <div className="absolute inset-0 z-30 bg-black/55 flex items-center justify-center">
          <div className="flex flex-col gap-3 w-[400px] max-w-[88vw] fade-up">
            <div className="font-display text-white text-center text-base mb-2 mc-shadow">
              Пауза
            </div>
            <button className="mc-btn" onClick={() => engineRef.current?.lock()}>
              Продолжить
            </button>
            <button className="mc-btn" onClick={() => setHelp(true)}>
              Управление
            </button>
            <button className="mc-btn" onClick={onExit}>
              Покинуть мир
            </button>
          </div>
        </div>
      )}

      {help && <HelpOverlay onClose={() => setHelp(false)} />}
    </div>
  );
}
