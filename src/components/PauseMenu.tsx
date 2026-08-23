interface Props {
  worldLabel: string;
  onResume: () => void;
  onHelp: () => void;
  onSettings: () => void;
  onTitle: () => void;
}

export function PauseMenu({ worldLabel, onResume, onHelp, onSettings, onTitle }: Props) {
  return (
    <div className="fixed inset-0 z-40 bg-black/65 backdrop-blur-[2px] flex flex-col items-center justify-center p-4">
      <div className="text-center fade-up">
        <h2
          className="font-display text-white text-base md:text-xl mc-shadow"
          style={{ letterSpacing: "0.08em" }}
        >
          ИГРА ОСТАНОВЛЕНА
        </h2>
        <p className="font-body text-white/55 text-[14px] mt-2">{worldLabel}</p>
      </div>

      <div className="mt-8 flex flex-col gap-3 w-[380px] max-w-[88vw] fade-up fade-up-1">
        <button className="mc-btn" onClick={onResume} autoFocus>
          Вернуться в игру
        </button>
        <button className="mc-btn" onClick={onHelp}>
          Управление
        </button>
        <button className="mc-btn" onClick={onSettings}>
          Настройки
        </button>
        <button className="mc-btn" onClick={onTitle}>
          Выйти в главное меню
        </button>
      </div>

      <p className="mt-7 font-body text-white/45 text-[13px] text-center fade-up fade-up-2">
        Мир живёт, пока вы здесь. Esc или P — продолжить.
      </p>
    </div>
  );
}
