import { useEffect, useRef, useState } from "react";
import type { ChatEntryData } from "../game/engine";

export interface ChatEntry extends ChatEntryData {
  id: number;
  time: Date;
}

interface Props {
  entries: ChatEntry[];
  open: boolean;
  peerName: string;
  typingPeer: string;
  onSend: (text: string) => void;
  onTypingKey: () => void;
  onOpenChange: (open: boolean) => void;
}

const KIND_COLOR: Record<string, string> = {
  me: "#55ffff",
  peer: "#ffff55",
  system: "#aaaaaa",
  alert: "#ff5555",
};

function Entry({ e, faded }: { e: ChatEntry; faded?: boolean }) {
  const color = KIND_COLOR[e.kind] ?? "#ffffff";
  const ts = e.time.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
  if (e.kind === "system" || e.kind === "alert") {
    return (
      <div className="chat-line mc-shadow" style={{ color }}>
        {!faded && <span className="text-white/35 text-[11px] mr-1.5">[{ts}]</span>}
        {e.text}
      </div>
    );
  }
  return (
    <div className="chat-line text-white mc-shadow">
      {!faded && <span className="text-white/35 text-[11px] mr-1.5">[{ts}]</span>}
      <span style={{ color }}>&lt;{e.who}&gt;</span> {e.text}
    </div>
  );
}

export function ChatOverlay({ entries, open, peerName, typingPeer, onSend, onTypingKey, onOpenChange }: Props) {
  const [text, setText] = useState("");
  const [hovered, setHovered] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const histRef = useRef<string[]>([]);
  const histIdx = useRef(-1);

  // автопрокрутка к низу
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [entries, typingPeer, open]);

  // фокус на поле при открытии
  useEffect(() => {
    if (open) inputRef.current?.focus();
    else {
      setText("");
      histIdx.current = -1;
    }
  }, [open]);

  // в закрытом виде показываем только свежие сообщения (10 с)
  const now = Date.now();
  const fresh = entries.filter((e) => now - e.time.getTime() < 10000);

  const submit = () => {
    const t = text.trim();
    if (t) {
      histRef.current.push(t);
      if (histRef.current.length > 24) histRef.current.shift();
      onSend(t);
    }
    setText("");
    histIdx.current = -1;
    onOpenChange(false);
  };

  const onKeyDown = (ev: React.KeyboardEvent<HTMLInputElement>) => {
    ev.stopPropagation();
    if (ev.key === "Enter") {
      submit();
      return;
    }
    if (ev.key === "Escape") {
      onOpenChange(false);
      return;
    }
    if (ev.key === "ArrowUp") {
      ev.preventDefault();
      const h = histRef.current;
      if (h.length === 0) return;
      histIdx.current = histIdx.current < 0 ? h.length - 1 : Math.max(0, histIdx.current - 1);
      setText(h[histIdx.current]);
      return;
    }
    if (ev.key === "ArrowDown") {
      ev.preventDefault();
      const h = histRef.current;
      if (histIdx.current < 0) return;
      histIdx.current++;
      if (histIdx.current >= h.length) {
        histIdx.current = -1;
        setText("");
      } else {
        setText(h[histIdx.current]);
      }
      return;
    }
    onTypingKey();
  };

  return (
    <>
      {/* закрытый чат — свежие сообщения поверх игры */}
      {!open && (
        <div
          className={`fixed left-3 bottom-[118px] z-20 flex flex-col-reverse gap-[3px] pointer-events-none max-w-[52vw] transition-opacity duration-300 ${hovered ? "opacity-100" : ""}`}
        >
          {[...fresh].reverse().map((e) => (
            <div key={e.id} className="chat-msg font-body text-[14px] leading-snug bg-black/45 border-l-2 px-2 py-[3px]" style={{ borderColor: KIND_COLOR[e.kind] ?? "#fff" }}>
              <Entry e={e} faded />
            </div>
          ))}
        </div>
      )}

      {/* открытый чат — полная история + ввод */}
      {open && (
        <div
          className="fixed left-3 bottom-[80px] z-40 w-[470px] max-w-[86vw] fade-up"
          onMouseEnter={() => setHovered(true)}
          onMouseLeave={() => setHovered(false)}
        >
          <div
            ref={listRef}
            className="h-[190px] overflow-y-auto bg-black/60 border-2 border-black/70 px-2.5 py-2 font-body text-[13.5px] leading-snug scroll-smooth"
          >
            {entries.length === 0 && (
              <div className="text-white/40 text-[12.5px]">
                Пусто. Наберите /help — список команд.
              </div>
            )}
            {entries.map((e) => (
              <Entry key={e.id} e={e} />
            ))}
            {typingPeer && (
              <div className="text-white/50 italic text-[12.5px] mt-1 typing-dots">
                {typingPeer} печатает
              </div>
            )}
          </div>
          <div className="flex items-center gap-2 mt-[3px]">
            <span className="text-white/50 font-display text-[9px] shrink-0">/</span>
            <input
              ref={inputRef}
              className="mc-input flex-1 font-body text-[14px]"
              placeholder={peerName ? `Сообщение или команда… (Enter — отправить)` : "Команда… (/help)"}
              value={text}
              maxLength={140}
              onChange={(ev) => {
                setText(ev.target.value);
                onTypingKey();
              }}
              onKeyDown={onKeyDown}
            />
          </div>
          <div className="text-white/40 text-[11.5px] font-body mt-1.5">
            ↑/↓ — история · Esc — закрыть {peerName && `· в сети: ${peerName}`}
          </div>
        </div>
      )}
    </>
  );
}
