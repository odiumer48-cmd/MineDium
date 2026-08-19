import { useMemo, useState } from "react";
import { T, getTileDataURL } from "../game/textures";

const SPLASHES = [
  "Теперь в браузере!",
  "Как в 2009-м!",
  "100% JavaScript!",
  "Копай глубже!",
  "Криперов нет. Пока.",
  "Бесконечные миры*!",
  "*ну, 384×384",
  "Теперь с мобами!",
  "Биомы и пещеры!",
  "Notch бы одобрил",
  "Веб-GL внутри!",
  "Осторожно: затягивает",
  "Вода мокрая (почти)",
  "Бедрок не сломать!",
];

interface Props {
  onPlay: () => void;
  onNet: () => void;
  onHelp: () => void;
}

export function TitleScreen({ onPlay, onNet, onHelp }: Props) {
  const bg = useMemo(() => getTileDataURL(T.dirt), []);
  const [splash] = useState(() => SPLASHES[Math.floor(Math.random() * SPLASHES.length)]);

  return (
    <div className="fixed inset-0 overflow-hidden font-body">
      {/* фон из земли, медленно плывущий */}
      <div
        className="title-bg pixelated absolute -inset-20"
        style={{
          backgroundImage: `url(${bg})`,
          backgroundSize: "64px 64px",
          filter: "brightness(0.42) saturate(0.85)",
        }}
      />
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse at 50% 30%, rgba(0,0,0,0) 0%, rgba(0,0,0,0.55) 100%), linear-gradient(180deg, rgba(0,0,0,0.35), rgba(0,0,0,0.15) 40%, rgba(0,0,0,0.5))",
        }}
      />

      <div className="relative h-full flex flex-col items-center pt-[11vh]">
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
            MINECRAFT
          </h1>
          <span
            className="splash-text absolute font-display text-[#ffff00] text-[10px] md:text-[12px] whitespace-nowrap"
            style={{ right: "-5.5rem", bottom: "-0.6rem", textShadow: "2px 2px 0 #3f3f00" }}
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

        <p className="mt-4 text-white/70 text-[15px] md:text-lg mc-shadow fade-up fade-up-1 text-center px-4">
          Пять биомов, пещеры, мобы и крафт — на карте 24×24 чанка
        </p>

        {/* кнопки */}
        <div className="mt-9 flex flex-col gap-3 w-[400px] max-w-[88vw] fade-up fade-up-2">
          <button className="mc-btn" onClick={onPlay}>
            Одиночная игра
          </button>
          <button className="mc-btn" onClick={onNet}>
            Сетевая игра
          </button>
          <button className="mc-btn" onClick={onHelp}>
            Управление
          </button>
        </div>

        <p className="mt-5 text-white/50 text-sm mc-shadow fade-up fade-up-3 text-center px-4">
          Каждый мир генерируется случайно — двух одинаковых не бывает
        </p>
      </div>

      {/* нижний колонтитул */}
      <div className="absolute bottom-2 inset-x-3 flex items-end justify-between text-white/60 text-[14px] md:text-[15px] mc-shadow">
        <span>Minecraft Classic 0.0.14a (web)</span>
        <span className="text-right">Фанатская реконструкция<br className="md:hidden" /> · не Mojang</span>
      </div>
    </div>
  );
}
