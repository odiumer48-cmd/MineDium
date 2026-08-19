import { useMemo, useState } from "react";
import { NetSession, type NetMsg } from "../game/net";
import type { WorldConfig } from "../game/blocks";
import { CREATIVE_DEFAULT, type Slot } from "../game/inventory";
import { listWorlds, formatDate, type WorldRecord } from "../game/save";
import { getTileDataURL, T } from "../game/textures";
import type { RestoreData } from "../game/save";

interface Props {
  onBack: () => void;
  onHosted: (session: NetSession, rec: WorldRecord, name: string) => void;
  onJoined: (session: NetSession, name: string, config: WorldConfig, restore: RestoreData) => void;
}

export function NetLobby({ onBack, onHosted, onJoined }: Props) {
  const bg = useMemo(() => getTileDataURL(T.dirt), []);
  const worlds = useMemo(() => listWorlds(), []);
  const [tab, setTab] = useState<"host" | "join">("host");
  const [name, setName] = useState("Стив");
  const [selId, setSelId] = useState<string | null>(worlds[0]?.id ?? null);
  const [session, setSession] = useState<NetSession | null>(null);
  const [invite, setInvite] = useState("");
  const [answerIn, setAnswerIn] = useState("");
  const [inviteIn, setInviteIn] = useState("");
  const [answerOut, setAnswerOut] = useState("");
  const [status, setStatus] = useState("");
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState("");

  const copy = (text: string, what: string) => {
    try {
      void navigator.clipboard?.writeText(text);
      setCopied(what);
      setTimeout(() => setCopied(""), 1400);
    } catch {
      setCopied("");
    }
  };

  // ---------- хост ----------
  const startHost = async () => {
    setErr("");
    const rec = worlds.find((w) => w.id === selId);
    if (!rec) { setErr("Выберите мир из списка."); return; }
    if (!Array.isArray(rec.edits)) { setErr("Этот мир в старом формате и не поддерживается по сети."); return; }
    try {
      setStatus("Создаём сессию…");
      const s = await NetSession.host(name.trim() || "Хост");
      setSession(s);
      setInvite(s.inviteCode());
      setStatus("Шаг 1: отправьте код приглашения второму игроку (через чат Radmin VPN, мессенджер…).");
    } catch (e) {
      setErr(`Не удалось создать сессию: ${e instanceof Error ? e.message : e}`);
      setStatus("");
    }
  };

  const acceptAnswer = async () => {
    if (!session) return;
    setErr("");
    const rec = worlds.find((w) => w.id === selId)!;
    try {
      setStatus("Подключаем…");
      await session.acceptAnswer(answerIn);
      setStatus("Шаг 3: ждём соединения…");
      session.onOpen = () => onHosted(session, rec, name.trim() || "Хост");
      if (session.open) session.onOpen();
    } catch (e) {
      setErr(`Неверный код ответа: ${e instanceof Error ? e.message : e}`);
      setStatus("");
    }
  };

  // ---------- гость ----------
  const startJoin = async () => {
    setErr("");
    try {
      setStatus("Подключаемся по приглашению…");
      const s = await NetSession.join(name.trim() || "Гость", inviteIn);
      setSession(s);
      setAnswerOut(s.answerCode());
      setStatus("Шаг 2: отправьте код-ответ хосту и ждите — мир придёт автоматически.");
      s.onOpen = () => setStatus("Соединение установлено. Ждём мир от хоста…");
      s.onMsg = (m: NetMsg) => {
        if (m.t !== "world") return;
        const restore: RestoreData = {
          edits: m.edits,
          player: {
            x: m.spawn[0], y: m.spawn[1] + 0.5, z: m.spawn[2],
            yaw: 0, pitch: 0, health: 20, air: 10,
            flying: m.mode === "creative", slot: 0, hunger: 20,
          },
          inv: {
            hotbar: Array(9).fill(null) as Slot[],
            main: Array(27).fill(null) as Slot[],
            grid: Array(4).fill(null) as Slot[],
            gridSize: 2,
            hotbarIds: [...CREATIVE_DEFAULT],
            armor: Array(4).fill(null) as Slot[],
          },
        };
        onJoined(s, name.trim() || "Гость", { type: m.type, mode: m.mode, seed: m.seed }, restore);
      };
      if (s.open) s.onOpen();
    } catch (e) {
      setErr(`Неверный код приглашения: ${e instanceof Error ? e.message : e}`);
      setStatus("");
    }
  };

  const inputCls = "mc-input w-full font-body text-[13px]";

  return (
    <div className="fixed inset-0 overflow-hidden font-body">
      <div
        className="title-bg pixelated absolute -inset-20"
        style={{ backgroundImage: `url(${bg})`, backgroundSize: "64px 64px", filter: "brightness(0.3) saturate(0.8)" }}
      />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_35%,rgba(0,0,0,0)_0%,rgba(0,0,0,0.65)_100%)]" />

      <div className="relative h-full flex items-center justify-center p-4 overflow-y-auto">
        <div className="mc-panel w-full max-w-[640px] p-5 md:p-7 fade-up my-6">
          <div className="flex items-baseline justify-between gap-3 flex-wrap">
            <h2 className="font-display text-white text-[13px] md:text-base mc-shadow">СЕТЕВАЯ ИГРА</h2>
            <span className="font-body text-white/50 text-[13px]">WebRTC · работает в одной сети Radmin VPN</span>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3">
            <button className={`mc-btn ${tab === "host" ? "" : "opacity-70"}`} onClick={() => { setTab("host"); setErr(""); }}>
              Создать (хост)
            </button>
            <button className={`mc-btn ${tab === "join" ? "" : "opacity-70"}`} onClick={() => { setTab("join"); setErr(""); }}>
              Присоединиться
            </button>
          </div>

          <div className="mt-4">
            <div className="font-display text-[9px] text-white/70 mc-shadow mb-2">ВАШЕ ИМЯ</div>
            <input className={inputCls} value={name} maxLength={14} onChange={(e) => setName(e.target.value)} />
          </div>

          {tab === "host" ? (
            <div className="mt-5 space-y-4">
              <div>
                <div className="font-display text-[9px] text-white/70 mc-shadow mb-2">МИР ДЛЯ ИГРЫ</div>
                {worlds.length === 0 && (
                  <p className="text-white/55 text-[14px]">Сначала создайте мир в одиночной игре.</p>
                )}
                <div className="space-y-2 max-h-[150px] overflow-y-auto pr-1">
                  {worlds.map((w) => (
                    <button
                      key={w.id}
                      onClick={() => setSelId(w.id)}
                      className={`w-full text-left px-3 py-2 border-2 transition-colors ${
                        selId === w.id
                          ? "border-amber-300 bg-amber-300/15"
                          : "border-white/20 bg-black/30 hover:border-white/50"
                      }`}
                    >
                      <div className="font-display text-[9px] text-white mc-shadow">{w.name}</div>
                      <div className="text-white/55 text-[12px] mt-1">
                        {w.mode === "creative" ? "Креатив" : "Выживание"} · {formatDate(w.updated)}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {!session && (
                <button className="mc-btn w-full" onClick={startHost}>Создать код приглашения</button>
              )}

              {invite && (
                <div>
                  <div className="flex justify-between items-center mb-2">
                    <div className="font-display text-[9px] text-emerald-300 mc-shadow">КОД ПРИГЛАШЕНИЯ (шаг 1)</div>
                    <button className="mc-btn !py-2 !px-3 !text-[8px]" onClick={() => copy(invite, "inv")}>
                      {copied === "inv" ? "Скопировано!" : "Скопировать"}
                    </button>
                  </div>
                  <textarea
                    className={inputCls + " h-[74px] resize-none text-[11px]"}
                    readOnly
                    value={invite}
                    onFocus={(e) => e.currentTarget.select()}
                  />
                </div>
              )}

              {invite && (
                <div>
                  <div className="font-display text-[9px] text-white/70 mc-shadow mb-2">КОД ОТВЕТА ИГРОКА (шаг 2)</div>
                  <textarea
                    className={inputCls + " h-[74px] resize-none text-[11px]"}
                    placeholder="Вставьте код-ответ сюда…"
                    value={answerIn}
                    onChange={(e) => setAnswerIn(e.target.value)}
                  />
                  <button className="mc-btn w-full mt-2" onClick={acceptAnswer} disabled={!answerIn.trim()}>
                    Подключить игрока (шаг 3)
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="mt-5 space-y-4">
              <div>
                <div className="font-display text-[9px] text-white/70 mc-shadow mb-2">КОД ПРИГЛАШЕНИЯ (шаг 1)</div>
                <textarea
                  className={inputCls + " h-[74px] resize-none text-[11px]"}
                  placeholder="Вставьте код приглашения от хоста…"
                  value={inviteIn}
                  onChange={(e) => setInviteIn(e.target.value)}
                />
                <button className="mc-btn w-full mt-2" onClick={startJoin} disabled={!!session || !inviteIn.trim()}>
                  Подключиться
                </button>
              </div>

              {answerOut && (
                <div>
                  <div className="flex justify-between items-center mb-2">
                    <div className="font-display text-[9px] text-emerald-300 mc-shadow">КОД ОТВЕТА (шаг 2)</div>
                    <button className="mc-btn !py-2 !px-3 !text-[8px]" onClick={() => copy(answerOut, "ans")}>
                      {copied === "ans" ? "Скопировано!" : "Скопировать"}
                    </button>
                  </div>
                  <textarea
                    className={inputCls + " h-[74px] resize-none text-[11px]"}
                    readOnly
                    value={answerOut}
                    onFocus={(e) => e.currentTarget.select()}
                  />
                </div>
              )}
            </div>
          )}

          {status && <p className="text-amber-300/90 text-[13px] mt-4 leading-snug">{status}</p>}
          {err && <p className="text-red-400 text-[13px] mt-3 leading-snug">{err}</p>}

          <div className="mt-5 flex justify-between items-center gap-3 flex-wrap">
            <p className="text-white/40 text-[12px] max-w-[380px] leading-snug">
              Оба игрока должны быть в одной сети Radmin VPN. Коды можно переслать в любом чате.
            </p>
            <button className="mc-btn" onClick={onBack}>Назад</button>
          </div>
        </div>
      </div>
    </div>
  );
}
