import { useEffect, useRef, useState } from "react";
import { GameEngine, type HudData } from "../game/engine";
import { Hud } from "./Hud";
import { HOTBAR } from "../game/blocks";

interface Props {
  onError: (message: string) => void;
}

export function GameScreen({ onError }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [hud, setHud] = useState<HudData>({ fps: 0, x: 0, y: 0, z: 0, underwater: false });
  const [slot, setSlot] = useState(0);
  const [locked, setLocked] = useState(false);
  const [lockError, setLockError] = useState(false);
  const [toast, setToast] = useState<{ name: string; key: number } | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let engine: GameEngine | null = null;
    try {
      engine = new GameEngine(canvas, {
        onHud: setHud,
        onLock: setLocked,
        onSlot: (i) => {
          setSlot(i);
          setToast({ name: HOTBAR[i].name, key: Date.now() });
        },
      });
    } catch (err) {
      onError(
        `Не удалось инициализировать WebGL. ${err instanceof Error ? err.message : String(err)}`,
      );
      return;
    }
    const onLockErr = () => setLockError(true);
    document.addEventListener("pointerlockerror", onLockErr);
    return () => {
      document.removeEventListener("pointerlockerror", onLockErr);
      engine?.dispose();
    };
  }, [onError]);

  return (
    <div className="fixed inset-0 bg-black">
      <canvas ref={canvasRef} className="fixed inset-0 w-full h-full block cursor-crosshair" />
      <Hud hud={hud} slot={slot} toast={toast} />

      {!locked && (
        <div className="fixed top-4 inset-x-0 z-30 flex justify-center pointer-events-none px-4">
          <div className="mc-panel px-6 py-4 text-center max-w-[560px] fade-up">
            <div className="font-display text-[10px] md:text-[11px] text-amber-300 mc-shadow mb-2 tracking-wide">
              {lockError ? "ЗАХВАТ МЫШИ НЕДОСТУПЕН В ЭТОМ ОКНЕ" : "МЫШЬ ПОКА НЕ ЗАХВАЧЕНА"}
            </div>
            {lockError ? (
              <p className="font-body text-[15px] text-white/90 leading-relaxed">
                Зажмите <span className="text-amber-300 font-bold">ЛКМ</span> и ведите — обзор.
                Короткий клик — сломать блок, <span className="text-amber-300 font-bold">ПКМ</span>{" "}
                — поставить. Движение — <span className="text-amber-300 font-bold">WASD</span>.
              </p>
            ) : (
              <p className="font-body text-[15px] text-white/90 leading-relaxed">
                Кликните по миру, чтобы захватить курсор, — и стройте.
                <br />
                <span className="text-white/55 text-[13px]">
                  Не сработало? Зажмите ЛКМ и ведите — обзор работает и без захвата.
                </span>
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
