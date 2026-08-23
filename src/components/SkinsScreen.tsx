import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { getSkinCanvas, hasCustomSkin, loadSkinFromFile, resetSkin, type SkinLoadResult } from "../game/skin";
import { buildSkinnedPlayer } from "../game/skinmodel";

interface Props {
  onClose: () => void;
}

/** Вращающаяся 3D-модель игрока в текущем скине */
function SkinPreview({ skinVersion }: { skinVersion: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    } catch {
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(240, 320);
    renderer.setClearColor(0x000000, 0);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(38, 240 / 320, 0.1, 50);
    camera.position.set(0, 1.35, 3.1);

    const tex = new THREE.CanvasTexture(getSkinCanvas());
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.colorSpace = THREE.SRGBColorSpace;
    const player = buildSkinnedPlayer(tex);
    player.group.position.y = -0.95;
    scene.add(player.group);

    let raf = 0;
    let t = 0;
    const animate = () => {
      raf = requestAnimationFrame(animate);
      t += 0.016;
      player.group.rotation.y = t * 0.9;
      // лёгкое размахивание руками и ногами — модель «живая»
      const sw = Math.sin(t * 3.2) * 0.45;
      player.arms.forEach((a, i) => (a.rotation.x = i < 2 ? sw : -sw));
      player.legs.forEach((l, i) => (l.rotation.x = i < 2 ? -sw * 0.8 : sw * 0.8));
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(raf);
      tex.dispose();
      player.group.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
        const mat = m.material as THREE.Material | undefined;
        mat?.dispose();
      });
      renderer.dispose();
    };
  }, [skinVersion]);

  return (
    <canvas
      ref={canvasRef}
      width={240}
      height={320}
      className="mx-auto border-[3px] border-black bg-[#1a1d24] shadow-[inset_0_0_0_2px_rgba(255,255,255,0.1),0_6px_0_rgba(0,0,0,0.35)]"
    />
  );
}

export function SkinsScreen({ onClose }: Props) {
  const [version, setVersion] = useState(0);
  const [custom, setCustom] = useState(() => hasCustomSkin());
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const refresh = () => {
    setCustom(hasCustomSkin());
    setVersion((v) => v + 1);
  };

  const handleFile = async (file: File | undefined | null) => {
    if (!file || busy) return;
    setBusy(true);
    setStatus(null);
    try {
      const res: SkinLoadResult = await loadSkinFromFile(file);
      setStatus({
        ok: true,
        text: `Скин применён: ${res.width}×${res.height}${res.legacy ? " (старый формат 64×32)" : ""}`,
      });
      refresh();
    } catch (e) {
      setStatus({ ok: false, text: e instanceof Error ? e.message : "Не удалось загрузить скин" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
      <div className="mc-panel p-6 md:p-8 w-full max-w-[640px] fade-up max-h-[92vh] overflow-y-auto">
        <div className="flex items-baseline justify-between gap-4 flex-wrap">
          <h2 className="font-display text-white text-sm md:text-base mc-shadow">СКИНЫ</h2>
          <span className="font-body text-white/50 text-[13px]">
            Применяются к вам, вашей руке и другим игрокам по сети
          </span>
        </div>

        <div className="mt-5 flex flex-col md:flex-row gap-6 items-center md:items-start">
          {/* превью */}
          <div className="shrink-0">
            <SkinPreview skinVersion={version} />
            <div className="font-display text-[8px] text-white/55 text-center mt-2">
              {custom ? "СВОЙ СКИН" : "СТАНДАРТНЫЙ СТИВ"}
            </div>
          </div>

          {/* действия */}
          <div className="flex-1 w-full min-w-0">
            {/* зона загрузки */}
            <div
              className={`border-[3px] border-dashed px-4 py-6 text-center cursor-pointer transition-colors ${
                dragOver ? "border-[#7cbd4a] bg-[#7cbd4a]/10" : "border-white/25 bg-black/25 hover:border-white/45"
              }`}
              onClick={() => fileRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                handleFile(e.dataTransfer.files?.[0]);
              }}
            >
              <svg width="30" height="30" viewBox="0 0 12 12" shapeRendering="crispEdges" className="mx-auto mb-2 opacity-70">
                <rect x="5" y="1" width="2" height="6" fill="#c8c8c8" />
                <rect x="3" y="3" width="2" height="2" fill="#c8c8c8" />
                <rect x="7" y="3" width="2" height="2" fill="#c8c8c8" />
                <rect x="2" y="8" width="8" height="2" fill="#c8c8c8" />
                <rect x="1" y="10" width="10" height="1" fill="#8a8a8a" />
              </svg>
              <p className="font-body text-white/85 text-[15px] leading-snug">
                {busy ? "Загружаем…" : "Перетащите файл скина сюда"}
                <br />
                <span className="text-white/50 text-[13px]">или кликните, чтобы выбрать</span>
              </p>
              <p className="font-body text-white/40 text-[12px] mt-2">
                .png · .jpg · .webp — любые разрешения: 64×64, 64×32, HD
              </p>
              <input
                ref={fileRef}
                type="file"
                accept=".png,.jpg,.jpeg,.webp,.bmp,image/*"
                className="hidden"
                onChange={(e) => handleFile(e.target.files?.[0])}
              />
            </div>

            {status && (
              <p className={`font-body text-[14px] mt-3 ${status.ok ? "text-[#8dff5a]" : "text-red-400"}`}>
                {status.text}
              </p>
            )}

            <div className="mt-4 flex flex-col gap-3">
              <button
                className="mc-btn"
                disabled={!custom}
                onClick={() => {
                  resetSkin();
                  setStatus({ ok: true, text: "Вернули стандартного Стива" });
                  refresh();
                }}
              >
                Стандартный скин
              </button>
              <button className="mc-btn" onClick={onClose}>
                Готово
              </button>
            </div>

            <p className="font-body text-white/45 text-[12px] mt-4 leading-relaxed">
              Скин сохраняется в браузере. Поддерживаются скины из Minecraft: классические 64×64
              со вторым слоем (шляпа, куртка, рукава), старые 64×32 и HD-версии — всё приводится
              к каноническому формату.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
