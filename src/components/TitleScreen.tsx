import { useEffect, useState } from "react";
import { TitleBackground } from "./TitleBackground";
import { T, getTileDataURL } from "../game/textures";

const SPLASHES = [
  "Бесконечные миры!",
  "Теперь в браузере!",
  "Криперы уже здесь!",
  "Копай глубже!",
  "Теперь с деревнями!",
  "Алмазы — только глубоко!",
  "Вода теперь течёт!",
  "Жители ждут героя",
  "Осторожно: затягивает",
  "Бедрок не сломать!",
  "Шахты повсюду!",
  "Как в 2009-м. Почти.",
  "100% JavaScript!",
  "Скелеты метко стреляют",
  "Смотри под ноги!",
  "MineDium навсегда",
];

interface Props {
  onPlay: () => void;
  onNet: () => void;
  onHelp: () => void;
  onSettings: () => void;
}

export function TitleScreen({ onPlay, onNet, onHelp, onSettings }: Props) {
  const dirt = getTileDataURL(T.dirt);
  const [splash, setSplash] = useState(
    () => SPLASHES[Math.floor(Math.random() * SPLASHES.length)],
  );

  // новая случайная надпись каждые 6 секунд — каждый заход свой
  useEffect(() => {
    const t = setInterval(() => {
      setSplash((cur) => {
        let next = cur;
        while (next === cur) next = SPLASHES[Math.floor(Math.random() * SPLASHES.length)];
        return next;
      });
    }, 6000);
    return () => clearInterval(t);
  }, []);

  return (
    <div className="fixed inset-0 overflow-hidden font-body">
      {/* страховой фон из земли — всегда под живым миром */}
      <div
        className="title-bg pixelated fixed inset-0"
        style={{
          backgroundImage: `url(${dirt})`,
          backgroundSize: "64px 64px",
          filter: "brightness(0.42) saturate(0.85)",
        }}
      />
      {/* живой мир на фоне, как в оригинале */}
      <TitleBackground />
      {/* лёгкое затемнение для читаемости меню */}
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse at 50% 26%, rgba(0,0,0,0) 0%, rgba(0,0,0,0.42) 100%), linear-gradient(180deg, rgba(0,0,0,0.3), rgba(0,0,0,0.06) 38%, rgba(0,0,0,0.44))",
        }}
      />

      <div className="relative h-full flex flex-col items-center pt-[13vh]">
        {/* логотип */}
        <div className="relative fade-up">
          <h1
            className="font-display text-[#e9e9e9] leading-none whitespace-nowrap"
            style={{
              fontSize: "clamp(26px, 6.5vw, 62px)",
              letterSpacing: "0.03em",
              textShadow: "0 4px 0 #8a8a8a, 4px 4px 0 #383838, 8px 8px 0 rgba(0,0,0,0.45)",
            }}
          >
            MINEDIUM
          </h1>
          <span
            key={splash}
            className="splash-text absolute font-display text-[#ffff00] text-[11px] md:text-[13px] whitespace-nowrap fade-up"
            style={{ right: "-6rem", bottom: "-0.7rem", textShadow: "2px 2px 0 #3f3f00" }}
          >
            {splash}
          </span>
          <div
            className="font-display text-[#bdbdbd] text-center mt-4 text-[8px] md:text-[10px]"
            style={{ textShadow: "2px 2px 0 #2c2c2c", letterSpacing: "0.18em" }}
          >
            БРАУЗЕРНОЕ ИЗДАНИЕ
          </div>
        </div>

        {/* кнопки */}
        <div className="mt-11 flex flex-col gap-3 w-[400px] max-w-[88vw] fade-up fade-up-1">
          <button className="mc-btn" onClick={onPlay}>
            Одиночная игра
          </button>
          <button className="mc-btn" onClick={onNet}>
            Сетевая игра
          </button>
          <button className="mc-btn" onClick={onHelp}>
            Управление
          </button>
          <button className="mc-btn" onClick={onSettings}>
            Настройки
          </button>
        </div>
      </div>

      {/* нижний колонтитул */}
      <div className="absolute bottom-2 left-3 text-white/60 text-[14px] md:text-[15px] mc-shadow">
        <span>MineDium 0.8.01a (web)</span>
      </div>
    </div>
  );
}
