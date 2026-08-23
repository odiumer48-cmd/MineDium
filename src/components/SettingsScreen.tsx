import type { Settings } from "../game/settings";
import { DEFAULT_SETTINGS, saveSettings } from "../game/settings";
import { RENDER_DIST_OPTIONS } from "../game/blocks";

interface Props {
  settings: Settings;
  onChange: (s: Settings) => void;
  onClose: () => void;
}

function distLabel(v: number): string {
  return RENDER_DIST_OPTIONS.find((o) => o.v === v)?.label ?? String(v);
}

export function SettingsScreen({ settings, onChange, onClose }: Props) {
  const set = <K extends keyof Settings>(key: K, value: Settings[K]) => {
    const next = { ...settings, [key]: value };
    saveSettings(next);
    onChange(next);
  };

  const slider = (
    key: "renderDist" | "fov" | "sensitivity" | "soundVol" | "musicVol",
    label: string,
    min: number,
    max: number,
    step: number,
    fmt: (v: number) => string,
  ) => (
    <div className="opt-row">
      <span className="opt-label">{label}</span>
      <input
        type="range"
        className="mc-range flex-1"
        min={min}
        max={max}
        step={step}
        value={settings[key]}
        onChange={(e) => set(key, Number(e.target.value) as Settings[typeof key])}
      />
      <span className="opt-val">{fmt(settings[key] as number)}</span>
    </div>
  );

  const toggle = (key: "music" | "showFps" | "viewBobbing", label: string, on: string, off: string) => (
    <div className="opt-row">
      <span className="opt-label">{label}</span>
      <button
        className="mc-btn !py-2 !px-4 !text-[9px] ml-auto"
        onClick={() => set(key, !settings[key])}
      >
        {settings[key] ? on : off}
      </button>
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
      <div className="mc-panel p-6 md:p-8 w-full max-w-[620px] fade-up max-h-[92vh] overflow-y-auto">
        <h2 className="font-display text-white text-sm md:text-base mb-2 mc-shadow">НАСТРОЙКИ</h2>
        <p className="font-body text-white/60 text-[14px] mb-4">
          Применяются сразу и сохраняются между запусками.
        </p>

        {slider("renderDist", "Дальность мира", 3, 16, 1, (v) => `${distLabel(v)} · ${v}`)}
        {slider("fov", "Угол обзора", 50, 110, 1, (v) => `${v}°`)}
        {slider("sensitivity", "Мышь", 0.2, 3, 0.1, (v) => `${Math.round(v * 100)}%`)}
        {slider("soundVol", "Звуки", 0, 1, 0.05, (v) => `${Math.round(v * 100)}%`)}
        {slider("musicVol", "Музыка", 0, 1, 0.05, (v) => `${Math.round(v * 100)}%`)}
        {toggle("music", "Музыка", "Вкл", "Выкл")}
        {toggle("viewBobbing", "Покачивание", "Вкл", "Выкл")}
        {toggle("showFps", "FPS и координаты", "Показ.", "Скрыть")}

        <div className="mt-6 flex justify-between gap-3 flex-wrap">
          <button
            className="mc-btn"
            onClick={() => {
              saveSettings(DEFAULT_SETTINGS);
              onChange(DEFAULT_SETTINGS);
            }}
          >
            По умолчанию
          </button>
          <button className="mc-btn" onClick={onClose}>
            Готово
          </button>
        </div>
      </div>
    </div>
  );
}
