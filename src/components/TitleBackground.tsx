import { useEffect, useRef } from "react";
import * as THREE from "three";
import { World } from "../game/world";
import { buildChunkMeshes } from "../game/mesher";
import { getAtlasCanvas } from "../game/textures";

/**
 * Живой мир на фоне главного меню — медленно вращающаяся панорама,
 * как на титульном экране оригинального Minecraft.
 */
export function TitleBackground() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    } catch {
      return; // без WebGL показываем просто градиент из родителя
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    renderer.setSize(window.innerWidth, window.innerHeight);

    const scene = new THREE.Scene();
    const sky = new THREE.Color(0x8fc7ec);
    scene.background = sky;
    scene.fog = new THREE.Fog(sky, 34, 128);

    const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.1, 300);

    // текстуры
    const atlas = new THREE.CanvasTexture(getAtlasCanvas());
    atlas.magFilter = THREE.NearestFilter;
    atlas.minFilter = THREE.NearestFilter;
    atlas.generateMipmaps = false;
    atlas.colorSpace = THREE.SRGBColorSpace;
    const matSolid = new THREE.MeshBasicMaterial({ map: atlas, vertexColors: true });
    const matCutout = new THREE.MeshBasicMaterial({ map: atlas, vertexColors: true, alphaTest: 0.5 });
    const matTrans = new THREE.MeshBasicMaterial({
      map: atlas, vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    });

    // генерируем участок мира
    const world = new World("classic", 20090517);
    const meshes: THREE.Mesh[] = [];
    const R = 3; // радиус в чанках
    const addGeo = (g: THREE.BufferGeometry | null, m: THREE.Material) => {
      if (!g) return;
      const mesh = new THREE.Mesh(g, m);
      scene.add(mesh);
      meshes.push(mesh);
    };
    for (let cx = -R; cx <= R; cx++) {
      for (let cz = -R; cz <= R; cz++) {
        const geos = buildChunkMeshes(world, cx, cz);
        addGeo(geos.solid, matSolid);
        addGeo(geos.cutout, matCutout);
        addGeo(geos.trans, matTrans);
        addGeo(geos.water, matTrans);
      }
    }

    // солнце
    const sun = new THREE.Mesh(
      new THREE.PlaneGeometry(22, 22),
      new THREE.MeshBasicMaterial({ color: 0xfff6c8, fog: false }),
    );
    sun.position.set(120, 90, 60);
    sun.lookAt(0, 18, 0);
    scene.add(sun);

    // облака
    const cloudTex = (() => {
      const c = document.createElement("canvas");
      c.width = c.height = 128;
      const ctx = c.getContext("2d")!;
      ctx.clearRect(0, 0, 128, 128);
      ctx.fillStyle = "#ffffff";
      let s = 7;
      const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
      for (let i = 0; i < 40; i++) {
        ctx.globalAlpha = 0.85 + rnd() * 0.15;
        ctx.fillRect(Math.floor(rnd() * 128), Math.floor(rnd() * 128), 10 + Math.floor(rnd() * 26), 6 + Math.floor(rnd() * 12));
      }
      const t = new THREE.CanvasTexture(c);
      t.magFilter = THREE.NearestFilter;
      t.minFilter = THREE.NearestFilter;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(5, 5);
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    })();
    const clouds = new THREE.Mesh(
      new THREE.PlaneGeometry(420, 420),
      new THREE.MeshBasicMaterial({
        map: cloudTex, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide, fog: false,
      }),
    );
    clouds.rotation.x = -Math.PI / 2;
    clouds.position.set(0, 46, 0);
    scene.add(clouds);

    // медленное вращение камеры вокруг мира + лёгкое покачивание
    let angle = Math.random() * Math.PI * 2;
    let t = 0;
    let raf = 0;
    const radius = 40;

    const onResize = () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
    };
    window.addEventListener("resize", onResize);

    const animate = () => {
      raf = requestAnimationFrame(animate);
      t += 0.0045;
      angle += 0.0016;
      camera.position.set(
        Math.cos(angle) * radius,
        27 + Math.sin(t) * 1.6,
        Math.sin(angle) * radius,
      );
      camera.lookAt(0, 18 + Math.sin(t * 0.7) * 0.8, 0);
      cloudTex.offset.x += 0.00035;
      cloudTex.offset.y += 0.00012;
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
      for (const m of meshes) { m.geometry.dispose(); scene.remove(m); }
      clouds.geometry.dispose();
      sun.geometry.dispose();
      atlas.dispose();
      cloudTex.dispose();
      matSolid.dispose();
      matCutout.dispose();
      matTrans.dispose();
      renderer.dispose();
    };
  }, []);

  return <canvas ref={canvasRef} className="fixed inset-0 w-full h-full" />;
}
