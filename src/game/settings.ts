export interface Settings {
  /** дальность прорисовки в чанках */
  renderDist: number;
  /** угол обзора */
  fov: number;
  /** чувствительность мыши (множитель) */
  sensitivity: number;
  /** музыка вкл/выкл */
  music: boolean;
  /** громкость звуков 0..1 */
  soundVol: number;
  /** громкость музыки 0..1 */
  musicVol: number;
  /** показывать FPS и координаты */
  showFps: boolean;
  /** покачивание камеры при ходьбе */
  viewBobbing: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  renderDist: 8,
  fov: 74,
  sensitivity: 1,
  music: true,
  soundVol: 0.8,
  musicVol: 0.55,
  showFps: true,
  viewBobbing: true,
};

const KEY = "minedium_settings_v1";

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw);
    return { ...DEFAULT_SETTINGS, ...parsed };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(s: Settings) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* приватный режим — игнорируем */
  }
}
