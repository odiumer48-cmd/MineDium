import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { GameEngine, type HudData, type HotbarCell, type InvSnapshot } from "../game/engine";
import { Hud } from "./Hud";
import { PauseMenu } from "./PauseMenu";
import { HelpOverlay } from "./HelpOverlay";
import { InventoryScreen } from "./InventoryScreen";
import { BLOCKS, WORLD_TYPES, type WorldConfig } from "../game/blocks";
import { CREATIVE_DEFAULT, TOOL_DUR, isTool, parseTool } from "../game/inventory";
import { saveWorld, type RestoreData } from "../game/save";
import type { NetSession } from "../game/net";
import type { Settings } from "../game/settings";
import { SettingsScreen } from "./SettingsScreen";

export interface WorldMeta {
  id: string;
  name: string;
  created: number;
}

interface Props {
  config: WorldConfig;
  meta: WorldMeta;
  restore?: RestoreData;
  net?: NetSession | null;
  netName?: string;
  settings: Settings;
  onSettingsChange: (s: Settings) => void;
  onError: (message: string) => void;
  onExit: () => void;
}

type InvKind = null | "inv" | "bench" | "palette" | "furnace";

const EMPTY_HUD: HudData = {
  fps: 0, x: 0, y: 0, z: 0, underwater: false,
  mode: "creative", health: 20, air: 10, hurtT: 0, dead: false, flying: false, daylight: 1,
  armorPoints: 0, hunger: 20, camMode: 0,
};

export function GameScreen({ config, meta, restore, net, netName, settings, onSettingsChange, onError, onExit }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const [hud, setHud] = useState<HudData>(EMPTY_HUD);
  const [snap, setSnap] = useState<InvSnapshot | null>(null);
  const [selected, setSelected] = useState(restore?.player.slot ?? 0);
  const [locked, setLocked] = useState(false);
  const [lockError, setLockError] = useState(false);
  const [toast, setToast] = useState<{ name: string; key: number } | null>(null);
  const [paused, setPaused] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [deathCause, setDeathCause] = useState<string | null>(null);
  const [inv, setInv] = useState<InvKind>(null);
  const invRef = useRef<InvKind>(null);
  invRef.current = inv;
  // сетевой чат
  const [chatOpen, setChatOpen] = useState(false);
  const chatOpenRef = useRef(false);
  chatOpenRef.current = chatOpen;
  const [chatText, setChatText] = useState("");
  const [chatMsgs, setChatMsgs] = useState<{ who: string; text: string; key: number }[]>([]);
  const [peerName, setPeerName] = useState("");
  const netRef = useRef<NetSession | null>(null);
  netRef.current = net ?? null;
  const deadRef = useRef(false);
  deadRef.current = !!deathCause;
  const toastRef = useRef<typeof setToast>(() => {});
  toastRef.current = setToast;

  /** Сохранить мир в localStorage */
  const doSave = useCallback(
    (silent = true) => {
      const eng = engineRef.current;
      if (!eng) return;
      try {
        const s = eng.collectSave();
        saveWorld({
          id: meta.id,
          name: meta.name,
          type: config.type,
          mode: config.mode,
          seed: config.seed,
          created: meta.created,
          updated: Date.now(),
          edits: s.edits,
          water: s.water,
          player: s.player,
          inv: s.inv,
        });
        if (!silent) toastRef.current({ name: "Мир сохранён", key: Date.now() });
      } catch {
        toastRef.current({ name: "Не удалось сохранить мир", key: Date.now() });
      }
    },
    [meta, config],
  );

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
          onSlot: (i) => {
            setSelected(i);
          },
          onDeath: (cause) => setDeathCause(cause),
          onPauseRequest: () => {
            if (!invRef.current) setPaused((p) => !p);
          },
          onInventory: setSnap,
          onBench: () => {
            try {
              if (document.pointerLockElement) document.exitPointerLock();
            } catch { /* игнорируем */ }
            engineRef.current?.setCraftSize(3);
            setInv("bench");
          },
          onFurnace: () => {
            try {
              if (document.pointerLockElement) document.exitPointerLock();
            } catch { /* игнорируем */ }
            setInv("furnace");
          },
          onToast: (s) => setToast({ name: s, key: Date.now() }),
          onChat: (who, text) => {
            setChatMsgs((m) => [...m.slice(-6), { who, text, key: Date.now() + Math.random() }]);
          },
          onNetOpen: (p) => {
            setPeerName(p);
            setToast({ name: `${p} присоединился к миру`, key: Date.now() });
          },
          onNetClose: () => {
            setPeerName("");
            setToast({ name: "Соединение с игроком разорвано", key: Date.now() });
          },
        },
        config,
        restore,
        net ?? null,
        netName,
      );
    } catch (err) {
      onError(
        `Не удалось запустить игру. ${err instanceof Error ? err.message : String(err)}`,
      );
      return;
    }
    engineRef.current = engine;

    const onLockErr = () => setLockError(true);
    const closeInv = () => {
      if (invRef.current === "furnace") engineRef.current?.closeFurnace();
      setInv(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.code === "Escape") {
        if (invRef.current) closeInv();
        else if (chatOpenRef.current) {
          setChatOpen(false);
          engineRef.current?.setTyping(false);
        } else setPaused(true);
      }
      // чат: Enter или "/" (как в оригинале)
      if (
        (e.code === "Enter" || e.code === "Slash") &&
        !e.repeat &&
        netRef.current &&
        !invRef.current &&
        !chatOpenRef.current
      ) {
        if (e.code === "Slash") e.preventDefault(); // Firefox: быстрый поиск
        setChatOpen(true);
        engineRef.current?.setTyping(true);
      }
      if (e.code === "KeyE" && !e.repeat && !deadRef.current) {
        const eng = engineRef.current;
        if (!eng) return;
        if (invRef.current) {
          closeInv();
        } else {
          try {
            if (document.pointerLockElement) document.exitPointerLock();
          } catch { /* игнорируем */ }
          eng.setCraftSize(2);
          setInv(config.mode === "creative" ? "palette" : "inv");
        }
      }
    };
    const onUnload = () => doSave(true);
    document.addEventListener("pointerlockerror", onLockErr);
    document.addEventListener("keydown", onKey);
    window.addEventListener("beforeunload", onUnload);
    return () => {
      document.removeEventListener("pointerlockerror", onLockErr);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("beforeunload", onUnload);
      doSave(true);
      engine?.dispose();
      engineRef.current = null;
    };
  }, [config, restore, onError, doSave, net, netName]);

  // сообщения чата гаснут через 9 секунд
  useEffect(() => {
    if (chatMsgs.length === 0) return;
    const t = setTimeout(() => setChatMsgs((m) => m.slice(1)), 9000);
    return () => clearTimeout(t);
  }, [chatMsgs]);

  // применить настройки к движку (при старте и при каждом изменении)
  useEffect(() => {
    engineRef.current?.setSettings(settings);
  }, [settings]);

  // автосохранение каждые 25 секунд + при паузе/инвентаре
  useEffect(() => {
    const t = setInterval(() => doSave(true), 25000);
    return () => clearInterval(t);
  }, [doSave]);
  useEffect(() => {
    if (paused || inv !== null) doSave(true);
  }, [paused, inv, doSave]);

  const resume = useCallback(() => {
    setDeathCause(null);
    setPaused(false);
  }, []);

  /** Закрыть инвентарь / верстак / печь */
  const closeInv = useCallback(() => {
    if (invRef.current === "furnace") engineRef.current?.closeFurnace();
    setInv(null);
  }, []);

  const exitSave = useCallback(() => {
    doSave(true);
    onExit();
  }, [doSave, onExit]);

  const hotbar: HotbarCell[] = useMemo(() => {
    if (snap) {
      return snap.mode === "creative"
        ? snap.hotbarIds.map((id) => ({ id, count: null }))
        : snap.hotbar.map((s) => {
            if (!s) return { id: 0, count: null };
            const tool = parseTool(s.id);
            if (tool) {
              const max = TOOL_DUR[tool.kind][tool.tier] || 60;
              return { id: s.id, count: null, dur: s.dur, maxDur: max };
            }
            return { id: s.id, count: s.n };
          });
    }
    return config.mode === "creative"
      ? CREATIVE_DEFAULT.map((id) => ({ id, count: null }))
      : Array.from({ length: 9 }, () => ({ id: 0, count: null }));
  }, [snap, config.mode]);

  const selIdx = snap?.selected ?? selected;
  const typeName = WORLD_TYPES.find((w) => w.id === config.type)?.name ?? config.type;
  const worldLabel = `${meta.name} · ${typeName} · ${config.mode === "creative" ? "Креатив" : "Выживание"}`;

  return (
    <div className="fixed inset-0 bg-black">
      <canvas ref={canvasRef} className="fixed inset-0 w-full h-full block cursor-crosshair" />
      {!paused && !deathCause && !inv && (
        <Hud hud={hud} hotbar={hotbar} selected={selIdx} toast={toast} showFps={settings.showFps} />
      )}

      {/* сетевой чат */}
      {net && (
        <>
          <div className="fixed left-3 bottom-[118px] z-20 flex flex-col-reverse gap-1 pointer-events-none max-w-[48vw]">
            {[...chatMsgs].reverse().map((m) => (
              <div key={m.key} className="chat-msg font-body text-[14px] text-white bg-black/60 border-l-2 border-amber-300/70 px-2 py-[3px]">
                <span className="text-amber-300">{m.who}:</span> {m.text}
              </div>
            ))}
          </div>
          {chatOpen && !deathCause ? (
            <div className="fixed left-3 bottom-[80px] z-40 w-[430px] max-w-[82vw]">
              <input
                autoFocus
                className="mc-input w-full font-body text-[14px]"
                placeholder="Сообщение… (Enter — отправить, Esc — закрыть)"
                value={chatText}
                maxLength={120}
                onChange={(e) => setChatText(e.target.value)}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (e.key === "Enter") {
                    engineRef.current?.chat(chatText);
                    setChatText("");
                    setChatOpen(false);
                    engineRef.current?.setTyping(false);
                    canvasRef.current?.focus();
                  } else if (e.key === "Escape") {
                    setChatText("");
                    setChatOpen(false);
                    engineRef.current?.setTyping(false);
                  }
                }}
              />
            </div>
          ) : (
            !inv && !paused && !deathCause && peerName && (
              <div className="fixed right-3 bottom-[80px] z-20 font-body text-[13px] text-white/65 mc-shadow pointer-events-none">
                / или Enter — чат с {peerName}
              </div>
            )
          )}
        </>
      )}

      {/* подсказка, пока мышь не захвачена */}
      {!locked && !paused && !deathCause && !inv && (
        <div className="fixed top-16 inset-x-0 z-30 flex justify-center pointer-events-none px-4">
          <div className="mc-panel px-5 py-3 text-center max-w-[600px] fade-up">
            <div className="font-display text-[9px] md:text-[10px] text-amber-300 mc-shadow mb-2 tracking-wide">
              {lockError ? "ЗАХВАТ МЫШИ НЕДОСТУПЕН — РАБОТАЕТ ОБЗОР МЫШЬЮ" : "МЫШЬ ПОКА НЕ ЗАХВАЧЕНА"}
            </div>
            {lockError ? (
              <p className="font-body text-[14px] text-white/90 leading-relaxed">
                Ведите мышь — обзор (кнопки зажимать не нужно).
                <span className="text-amber-300 font-bold"> ЛКМ</span> — копать/ломать,{" "}
                <span className="text-amber-300 font-bold">ПКМ</span> — поставить/есть.
                Движение — <span className="text-amber-300 font-bold">WASD</span>, инвентарь — <span className="text-amber-300 font-bold">E</span>.
              </p>
            ) : (
              <p className="font-body text-[14px] text-white/90 leading-relaxed">
                Кликните по миру, чтобы захватить курсор.{" "}
                <span className="text-white/55 text-[12px]">
                  Удерживайте ЛКМ — копать · E — инвентарь · T — камера · C — зум · Esc — пауза · мир сохраняется сам.
                </span>
              </p>
            )}
          </div>
        </div>
      )}

      {/* инвентарь / крафт / палитра */}
      {inv && snap && !deathCause && (
        <InventoryScreen
          snap={snap}
          kind={inv}
          onClickSlot={(i, right) => {
            if (i >= 300) engineRef.current?.furnaceClick(i, right);
            else engineRef.current?.invClick(i, right);
          }}
          onCraftTake={() => engineRef.current?.invCraftTake()}
          onPickCreative={(id) => {
            engineRef.current?.creativePick(id);
            setToast({ name: BLOCKS[id].name, key: Date.now() });
          }}
          onSelectSlot={(i) => engineRef.current?.selectSlot(i)}
          onClose={closeInv}
        />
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
            <button className="mc-btn" onClick={exitSave}>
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
          onSettings={() => setSettingsOpen(true)}
          onTitle={exitSave}
        />
      )}

      {helpOpen && <HelpOverlay onClose={() => setHelpOpen(false)} />}

      {settingsOpen && (
        <SettingsScreen
          settings={settings}
          onChange={onSettingsChange}
          onClose={() => setSettingsOpen(false)}
        />
      )}
    </div>
  );
}
