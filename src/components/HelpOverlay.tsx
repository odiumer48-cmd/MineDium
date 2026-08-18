interface Props {
  onClose: () => void;
}

const ROWS: { keys: string[]; desc: string }[] = [
  { keys: ["W", "A", "S", "D"], desc: "Движение" },
  { keys: ["Мышь"], desc: "Обзор (клик по миру захватывает курсор)" },
  { keys: ["ЛКМ"], desc: "Сломать блок (короткий клик)" },
  { keys: ["ЛКМ", "тянуть"], desc: "Обзор перетаскиванием, если захват мыши недоступен" },
  { keys: ["ПКМ"], desc: "Поставить блок" },
  { keys: ["1", "9"], desc: "Выбор слота (или колесо мыши)" },
  { keys: ["Пробел"], desc: "Прыжок, в воде — плыть вверх" },
  { keys: ["Esc"], desc: "Отпустить мышь (мир продолжает жить)" },
];

export function HelpOverlay({ onClose }: Props) {
  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
      <div className="mc-panel p-6 md:p-8 w-full max-w-[600px] fade-up">
        <h2 className="font-display text-white text-sm md:text-base mb-2 mc-shadow">УПРАВЛЕНИЕ</h2>
        <p className="font-body text-white/60 text-[14px] mb-5">
          Классика проста: ломай и строй. Всё остальное приложится.
        </p>

        <div>
          {ROWS.map((r) => (
            <div
              key={r.desc}
              className="flex items-center gap-4 py-[9px] border-b border-white/10 last:border-b-0"
            >
              <div className="flex gap-1.5 min-w-[168px] flex-wrap">
                {r.keys.map((k) => (
                  <span key={k} className="mc-key">
                    {k}
                  </span>
                ))}
              </div>
              <span className="font-body text-white/85 text-[15px]">{r.desc}</span>
            </div>
          ))}
        </div>

        <p className="font-body text-white/55 text-[13px] mt-5 leading-relaxed">
          Коренную породу (тёмный низ мира) сломать нельзя. В воде экран синеет, а движения
          замедляются — всплывайте пробелом. Листва прозрачная, стекло — тоже.
        </p>

        <div className="mt-6 flex justify-end">
          <button className="mc-btn" onClick={onClose}>
            Назад
          </button>
        </div>
      </div>
    </div>
  );
}
