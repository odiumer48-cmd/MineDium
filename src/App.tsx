import { useCallback, useEffect, useState } from "react";
import { TitleScreen } from "./components/TitleScreen";
import { HelpOverlay } from "./components/HelpOverlay";
import { GameScreen } from "./components/GameScreen";

type Screen = "title" | "loading" | "game" | "error";

/** Промежуточный экран: мир генерируется синхронно, поэтому сначала даём нарисовать это */
function LoadingScreen() {
  const [dots, setDots] = useState("");
  useEffect(() => {
    const t = setInterval(() => setDots((d) => (d.length >= 3 ? "" : d + ".")), 320);
    return () => clearInterval(t);
  }, []);
  return (
    <div
      className="fixed inset-0 flex flex-col items-center justify-center title-bg"
      style={{ backgroundImage: "url('/tiles/dirt.png')", backgroundSize: "64px 64px" }}
    >
      <div className="absolute inset-0 bg-black/65" />
      <div className="relative z-10 text-center fade-up px-4">
        <div className="font-display text-white text-base md:text-xl mc-shadow mb-7">
          ГЕНЕРАЦИЯ МИРА{dots}
        </div>
        <div className="w-[300px] md:w-[420px] h-[22px] mx-auto border-[3px] border-black bg-[#161618] shadow-[inset_0_0_0_2px_rgba(255,255,255,0.14)] overflow-hidden">
          <div
            className="h-full w-full bg-[#7cbd4a] loadbar"
            style={{ transformOrigin: "left" }}
          />
        </div>
        <p className="font-body text-white/65 text-[14px] mt-6">
          Насыпаем холмы, разливаем озёра, сажаем деревья, прячем уголь…
        </p>
      </div>
    </div>
  );
}

export default function App() {
  const [screen, setScreen] = useState<Screen>("title");
  const [showHelp, setShowHelp] = useState(false);
  const [gameError, setGameError] = useState("");

  const handleGameError = useCallback((message: string) => {
    setGameError(message);
    setScreen("error");
  }, []);

  // даём экрану загрузки отрисоваться до тяжёлого конструктора движка
  useEffect(() => {
    if (screen !== "loading") return;
    const t = setTimeout(() => setScreen("game"), 160);
    return () => clearTimeout(t);
  }, [screen]);

  return (
    <div className="fixed inset-0 bg-black">
      {screen === "title" && (
        <TitleScreen onPlay={() => setScreen("loading")} onHelp={() => setShowHelp(true)} />
      )}
      {screen === "loading" && <LoadingScreen />}
      {screen === "game" && <GameScreen onError={handleGameError} />}
      {screen === "error" && (
        <div className="fixed inset-0 flex items-center justify-center bg-black/85 p-4">
          <div className="mc-panel p-8 max-w-[560px] text-center fade-up">
            <div className="font-display text-red-400 text-[13px] md:text-sm mb-5 mc-shadow">
              ОШИБКА ЗАПУСКА
            </div>
            <p className="font-body text-white/80 text-[15px] mb-7 leading-relaxed">{gameError}</p>
            <button className="mc-btn" onClick={() => setScreen("title")}>
              Вернуться в меню
            </button>
          </div>
        </div>
      )}
      {showHelp && screen === "title" && <HelpOverlay onClose={() => setShowHelp(false)} />}
    </div>
  );
}
