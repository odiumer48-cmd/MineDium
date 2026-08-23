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
  { keys: ["E"], desc: "Инвентарь и крафт 2×2 (в креативе — палитра всех блоков)" },
  { keys: ["ПКМ", "верстак"], desc: "Открыть верстак — сетка крафта 3×3, кирки, мечи, броня" },
  { keys: ["Ctrl"], desc: "Спринт (бег быстрее)" },
  { keys: ["Инструменты"], desc: "Топор — по дереву, лопата — по земле и песку, кирка — по камню и рудам" },
  { keys: ["Броня"], desc: "Надень в инвентаре (левые слоты) — поглощает урон, пока не износится" },
  { keys: ["T"], desc: "Камера: 1-е лицо → 3-е спереди → 3-е сзади → зум-прицел" },
  { keys: ["C"], desc: "Удерживать — плавный зум (в любом режиме камеры)" },
  { keys: ["ПКМ", "удерж."], desc: "Есть еду из руки (яблоки, свинина, говядина, курятина)" },
  { keys: ["Мобы"], desc: "Днём — свиньи, коровы, куры, овцы (с них мясо). Ночью и в пещерах — зомби и скелеты со стрелами, на солнце они горят" },
  { keys: ["Сеть"], desc: "Сетевая игра в меню: хост создаёт код приглашения, игрок отвечает кодом. Работает в одной сети Radmin VPN" },
  { keys: ["/", "Enter"], desc: "Чат: общение по сети и команды (↑/↓ — история)" },
  { keys: ["/help"], desc: "Команды: /time day|night — время, /seed — сид, /me — действие" },
  { keys: ["Q"], desc: "Выбросить предмет из руки" },
  { keys: ["Пробел"], desc: "Прыжок · в воде — всплыть и выпрыгнуть на берег" },
  { keys: ["Shift"], desc: "В воде — нырнуть на глубину (иначе всплытие не даст)" },
  { keys: ["F"], desc: "Креатив: включить / выключить полёт" },
  { keys: ["Space", "Shift"], desc: "В полёте: вверх / вниз" },
  { keys: ["Esc", "P"], desc: "Меню паузы (мир замирает)" },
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
          Коренную породу (низ мира) сломать нельзя. Под землёй темно — свет доходит только
          с поверхности: копайте шахты и пещеры осторожно. В выживании следите за сердечками
          и пузырьками воздуха: на дне можно утонуть, а с высоты — разбиться.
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
