import { Component, useCallback, useEffect, useState, type ReactNode } from "react";
import { TitleScreen } from "./components/TitleScreen";
import { HelpOverlay } from "./components/HelpOverlay";
import { GameScreen, type WorldMeta } from "./components/GameScreen";
import { WorldCreateScreen } from "./components/WorldCreateScreen";
import { WorldsScreen } from "./components/WorldsScreen";
import { WORLD_TYPES, type WorldConfig } from "./game/blocks";
import { T, getTileDataURL } from "./game/textures";
import { getWorld, newWorldId, type RestoreData, type WorldRecord } from "./game/save";
import { loadSettings, saveSettings, type Settings } from "./game/settings";
import { uiTick } from "./game/uisound";
import { NetLobby } from "./components/NetLobby";
import { SettingsScreen } from "./components/SettingsScreen";
import { SkinsScreen } from "./components/SkinsScreen";
import type { NetSession } from "./game/net";

type Screen = "title" | "create" | "worlds" | "net" | "loading" | "game" | "error" | "settings" | "skins";

/** Чтобы ни одна ошибка не оставляла игрока на чёрном экране */
class ErrorBoundary extends Component<{ children: ReactNode }, { error: string | null }> {
  state = { error: null as string | null };
  static getDerivedStateFromError(e: unknown) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
  render() {
    if (this.state.error) {
      return (
        <div className="fixed inset-0 flex items-center justify-center bg-black/90 p-4">
          <div className="mc-panel p-8 max-w-[560px] text-center">
            <div className="font-display text-red-400 text-[13px] mb-5 mc-shadow">ЧТО-ТО СЛОМАЛОСЬ</div>
            <p className="font-body text-white/80 text-[14px] mb-7 leading-relaxed break-words">
              {this.state.error}
            </p>
            <button className="mc-btn" onClick={() => window.location.reload()}>
              Перезапустить игру
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

interface Pending {
  meta: WorldMeta;
  config: WorldConfig;
  record?: WorldRecord;
}

function LoadingScreen({ pending, decoding }: { pending: Pending; decoding: boolean }) {
  const [dots, setDots] = useState("");
  useEffect(() => {
    const t = setInterval(() => setDots((d) => (d.length >= 3 ? "" : d + ".")), 320);
    return () => clearInterval(t);
  }, []);
  const typeName = WORLD_TYPES.find((w) => w.id === pending.config.type)?.name ?? pending.config.type;
  return (
    <div className="fixed inset-0 flex flex-col items-center justify-center overflow-hidden">
      <div
        className="title-bg pixelated absolute -inset-20"
        style={{ backgroundImage: `url(${getTileDataURL(T.dirt)})`, backgroundSize: "64px 64px", filter: "brightness(0.5)" }}
      />
      <div className="absolute inset-0 bg-black/45" />
      <div className="relative z-10 text-center fade-up px-4">
        <div className="font-display text-white text-base md:text-xl mc-shadow mb-7">
          {decoding ? "ЗАГРУЗКА МИРА" : "ГЕНЕРАЦИЯ МИРА"}{dots}
        </div>
        <div className="w-[300px] md:w-[420px] h-[22px] mx-auto border-[3px] border-black bg-[#161618] shadow-[inset_0_0_0_2px_rgba(255,255,255,0.14)] overflow-hidden">
          <div className="h-full w-full bg-[#7cbd4a] loadbar" style={{ transformOrigin: "left" }} />
        </div>
        <p className="font-body text-white/65 text-[14px] mt-6">
          «{pending.meta.name}» · {typeName} · {pending.config.mode === "creative" ? "Креатив" : "Выживание"}
          {!decoding && <> · сид {String(pending.config.seed)}</>}
          <br />
          <span className="text-white/45 text-[13px]">
            {decoding
              ? "Достаём мир из сундука сохранений…"
              : "Насыпаем холмы, разливаем озёра, сажаем деревья, вешаем солнце…"}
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
  const [pending, setPending] = useState<Pending | null>(null);
  const [restore, setRestore] = useState<RestoreData | null>(null);
  const [decoding, setDecoding] = useState(false);
  const [netSession, setNetSession] = useState<NetSession | null>(null);
  const [netName, setNetName] = useState("Игрок");
  const [settings, setSettings] = useState<Settings>(() => loadSettings());

  // фирменный «тик» на всех кнопках меню
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      const t = e.target as HTMLElement | null;
      if (t?.closest?.(".mc-btn")) uiTick();
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, []);

  const handleGameError = useCallback((message: string) => {
    setGameError(message);
    setScreen("error");
  }, []);

  // новый мир
  const startNew = useCallback((cfg: WorldConfig, name: string) => {
    const p: Pending = {
      meta: { id: newWorldId(), name: name.trim() || "Безымянный мир", created: Date.now() },
      config: cfg,
    };
    setPending(p);
    setRestore(null);
    setDecoding(false);
    setScreen("loading");
  }, []);

  // загрузка существующего мира
  const openWorld = useCallback((id: string) => {
    const rec = getWorld(id);
    if (!rec) return;
    const p: Pending = {
      meta: { id: rec.id, name: rec.name, created: rec.created },
      config: { type: rec.type, mode: rec.mode, seed: rec.seed },
      record: rec,
    };
    setPending(p);
    // миры v2 хранят правки поверх детерминированной генерации — грузим мгновенно
    if (Array.isArray(rec.edits)) {
      setRestore({ edits: rec.edits, player: rec.player, inv: rec.inv });
      setDecoding(false);
      setScreen("loading");
      return;
    }
    // старые миры v1 (массив блоков) не совместимы с бесконечной генерацией
    setDecoding(false);
    setGameError(
      "Этот мир сохранён в старом формате (до бесконечной генерации) и не может быть открыт. Создайте новый мир.",
    );
    setScreen("error");
  }, []);

  // сетевая игра: хост запускает свой мир, гость получает мир от хоста
  const handleHosted = useCallback(
    (session: NetSession, rec: WorldRecord, name: string) => {
      setNetSession(session);
      setNetName(name);
      openWorld(rec.id);
    },
    [openWorld],
  );

  const handleJoined = useCallback(
    (session: NetSession, name: string, config: WorldConfig, rest: RestoreData) => {
      setNetSession(session);
      setNetName(name);
      setPending({
        meta: { id: "net-" + Date.now().toString(36), name: "Сетевой мир", created: Date.now() },
        config,
      });
      setRestore(rest);
      setDecoding(false);
      setScreen("loading");
    },
    [],
  );

  // даём экрану загрузки отрисоваться до тяжёлого конструктора движка
  useEffect(() => {
    if (screen !== "loading") return;
    if (decoding) return; // ждём окончания декодирования
    const t = setTimeout(() => setScreen("game"), 220);
    return () => clearTimeout(t);
  }, [screen, decoding]);

  return (
    <ErrorBoundary>
    <div className="fixed inset-0 bg-black">
      {screen === "title" && (
        <TitleScreen
          onPlay={() => setScreen("worlds")}
          onNet={() => setScreen("net")}
          onHelp={() => setShowHelp(true)}
          onSettings={() => setScreen("settings")}
          onSkins={() => setScreen("skins")}
        />
      )}
      {screen === "settings" && (
        <SettingsScreen
          settings={settings}
          onChange={setSettings}
          onClose={() => setScreen("title")}
        />
      )}
      {screen === "skins" && <SkinsScreen onClose={() => setScreen("title")} />}
      {screen === "create" && (
        <WorldCreateScreen
          onBack={() => setScreen("title")}
          onStart={startNew}
        />
      )}
      {screen === "worlds" && (
        <WorldsScreen
          onBack={() => setScreen("title")}
          onNew={() => setScreen("create")}
          onOpen={openWorld}
        />
      )}
      {screen === "net" && (
        <NetLobby
          onBack={() => setScreen("title")}
          onHosted={handleHosted}
          onJoined={handleJoined}
        />
      )}
      {screen === "loading" && pending && <LoadingScreen pending={pending} decoding={decoding} />}
      {screen === "game" && pending && (
        <GameScreen
          key={pending.meta.id}
          config={pending.config}
          meta={pending.meta}
          restore={restore ?? undefined}
          net={netSession}
          netName={netName}
          settings={settings}
          onSettingsChange={setSettings}
          onError={handleGameError}
          onExit={() => {
            netSession?.close();
            setNetSession(null);
            setScreen("title");
          }}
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
    </ErrorBoundary>
  );
}
