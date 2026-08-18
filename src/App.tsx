import { useCallback, useEffect, useState } from "react";
import { TitleScreen } from "./components/TitleScreen";
import { HelpOverlay } from "./components/HelpOverlay";
import { GameScreen } from "./components/GameScreen";
import { WorldCreateScreen } from "./components/WorldCreateScreen";
import { WORLD_TYPES, type WorldConfig } from "./game/blocks";
import { T, getTileDataURL } from "./game/textures";

type Screen = "title" | "create" | "loading" | "game" | "error";

function LoadingScreen({ config }: { config: WorldConfig }) {
  const [dots, setDots] = useState("");
  useEffect(() => {
    const t = setInterval(() => setDots((d) => (d.length >= 3 ? "" : d + ".")), 320);
    return () => clearInterval(t);
  }, []);
  const typeName = WORLD_TYPES.find((w) => w.id === config.type)?.name ?? config.type;
  return (
    <div className="fixed inset-0 flex flex-col items-center justify-center overflow-hidden">
      <div
        className="title-bg pixelated absolute -inset-20"
        style={{ backgroundImage: `url(${getTileDataURL(T.dirt)})`, backgroundSize: "64px 64px", filter: "brightness(0.5)" }}
      />
      <div className="absolute inset-0 bg-black/45" />
      <div className="relative z-10 text-center fade-up px-4">
        <div className="font-display text-white text-base md:text-xl mc-shadow mb-7">
          ГЕНЕРАЦИЯ МИРА{dots}
        </div>
        <div className="w-[300px] md:w-[420px] h-[22px] mx-auto border-[3px] border-black bg-[#161618] shadow-[inset_0_0_0_2px_rgba(255,255,255,0.14)] overflow-hidden">
          <div className="h-full w-full bg-[#7cbd4a] loadbar" style={{ transformOrigin: "left" }} />
        </div>
        <p className="font-body text-white/65 text-[14px] mt-6">
          {typeName} · {config.mode === "creative" ? "Креатив" : "Выживание"} · сид {String(config.seed)}
          <br />
          <span className="text-white/45 text-[13px]">
            Насыпаем холмы, разливаем озёра, сажаем деревья, вешаем солнце…
          </span>
        </p>
      </div>
    </div>
  );
}

export default function App() {
  const [screen, setScreen] = useState<Screen>("title");
  const [showHelp, setShowHelp] = useState(false);
  const [gameError, setGameError] = useState("");
  const [config, setConfig] = useState<WorldConfig | null>(null);

  const handleGameError = useCallback((message: string) => {
    setGameError(message);
    setScreen("error");
  }, []);

  // даём экрану загрузки отрисоваться до тяжёлого конструктора движка
  useEffect(() => {
    if (screen !== "loading") return;
    const t = setTimeout(() => setScreen("game"), 220);
    return () => clearTimeout(t);
  }, [screen]);

  return (
    <div className="fixed inset-0 bg-black">
      {screen === "title" && (
        <TitleScreen
          onPlay={() => setScreen("create")}
          onHelp={() => setShowHelp(true)}
        />
      )}
      {screen === "create" && (
        <WorldCreateScreen
          onBack={() => setScreen("title")}
          onStart={(cfg) => {
            setConfig(cfg);
            setScreen("loading");
          }}
        />
      )}
      {screen === "loading" && config && <LoadingScreen config={config} />}
      {screen === "game" && config && (
        <GameScreen
          key={`${config.type}-${config.mode}-${String(config.seed)}`}
          config={config}
          onError={handleGameError}
          onExit={() => setScreen("title")}
        />
      )}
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
