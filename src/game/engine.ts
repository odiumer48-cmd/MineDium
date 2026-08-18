import * as THREE from "three";
import { CHUNK, World } from "./world";
import { AIR, BEDROCK, BLOCKS, HOTBAR, WATER } from "./blocks";
import { buildChunkMeshes } from "./mesher";
import { getAtlasCanvas, getTileCanvas, sampleTileColors } from "./textures";
import { GameAudio } from "./audio";

export interface HudData {
  fps: number;
  x: number;
  y: number;
  z: number;
  underwater: boolean;
}

export interface EngineCallbacks {
  onHud: (d: HudData) => void;
  onLock: (locked: boolean) => void;
  onSlot: (index: number) => void;
}

interface Particle {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  life: number; max: number;
  r: number; g: number; b: number;
}

const MAX_PARTICLES = 420;
const SKY = 0x9fc6e8;
const WATER_FOG = 0x173f8c;

export class GameEngine {
  private canvas: HTMLCanvasElement;
  private cb: EngineCallbacks;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private world: World;
  private chunkMeshes = new Map<string, THREE.Mesh[]>();
  private matSolid: THREE.MeshBasicMaterial;
  private matCutout: THREE.MeshBasicMaterial;
  private matTrans: THREE.MeshBasicMaterial;
  private atlasTex: THREE.Texture;
  private audio = new GameAudio();

  // игрок
  private pos = new THREE.Vector3();
  private vel = new THREE.Vector3();
  private yaw = Math.PI * 0.25;
  private pitch = -0.08;
  private onGround = false;
  private locked = false;
  private keys = new Set<string>();
  private slot = 0;

  // эффекты
  private highlight: THREE.LineSegments;
  private particles: Particle[] = [];
  private pGeo: THREE.BufferGeometry;
  private pPos: Float32Array;
  private pCol: Float32Array;
  private clouds!: THREE.Mesh;
  private cloudTex!: THREE.Texture;
  private handGroup = new THREE.Group();
  private handMesh!: THREE.Mesh;
  private handTextures = new Map<number, THREE.Texture>();
  private swingT = 0;
  private recoilT = 0;
  /** Обзор перетаскиванием ЛКМ — fallback, когда pointer lock недоступен */
  private drag = { active: false, moved: 0 };
  private bobPhase = 0;
  private lastBobSin = 0;

  // цикл
  private raf = 0;
  private lastT = performance.now();
  private elapsed = 0;
  private fpsFrames = 0;
  private fpsTime = 0;
  private fps = 0;
  private hudTimer = 0;
  private disposed = false;

  constructor(canvas: HTMLCanvasElement, cb: EngineCallbacks) {
    this.canvas = canvas;
    this.cb = cb;

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);

    this.camera = new THREE.PerspectiveCamera(74, window.innerWidth / window.innerHeight, 0.08, 400);
    this.camera.rotation.order = "YXZ";
    this.scene.add(this.camera);
    this.scene.background = new THREE.Color(SKY);
    this.scene.fog = new THREE.Fog(SKY, 40, 128);

    // текстуры и материалы
    this.atlasTex = new THREE.CanvasTexture(getAtlasCanvas());
    this.atlasTex.magFilter = THREE.NearestFilter;
    this.atlasTex.minFilter = THREE.NearestFilter;
    this.atlasTex.generateMipmaps = false;
    this.atlasTex.colorSpace = THREE.SRGBColorSpace;
    this.matSolid = new THREE.MeshBasicMaterial({ map: this.atlasTex, vertexColors: true });
    this.matCutout = new THREE.MeshBasicMaterial({ map: this.atlasTex, vertexColors: true, alphaTest: 0.5 });
    this.matTrans = new THREE.MeshBasicMaterial({ map: this.atlasTex, vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide });

    // мир
    this.world = new World(80, 48, 80);
    this.world.generate(Math.floor(Math.random() * 1e9));
    const ccx = this.world.sx / CHUNK;
    const ccz = this.world.sz / CHUNK;
    for (let cx = 0; cx < ccx; cx++) for (let cz = 0; cz < ccz; cz++) this.rebuildChunk(cx, cz);

    // спавн
    const sx = Math.floor(this.world.sx / 2);
    const sz = Math.floor(this.world.sz / 2);
    this.pos.set(sx + 0.5, this.world.topSolid(sx, sz) + 1.02, sz + 0.5);

    // подсветка блока
    this.highlight = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(1.004, 1.004, 1.004)),
      new THREE.LineBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.55 }),
    );
    this.highlight.visible = false;
    this.scene.add(this.highlight);

    // частицы
    this.pPos = new Float32Array(MAX_PARTICLES * 3);
    this.pCol = new Float32Array(MAX_PARTICLES * 3);
    this.pGeo = new THREE.BufferGeometry();
    this.pGeo.setAttribute("position", new THREE.BufferAttribute(this.pPos, 3));
    this.pGeo.setAttribute("color", new THREE.BufferAttribute(this.pCol, 3));
    this.pGeo.setDrawRange(0, 0);
    const pMat = new THREE.PointsMaterial({ size: 0.16, vertexColors: true, sizeAttenuation: true });
    const points = new THREE.Points(this.pGeo, pMat);
    points.frustumCulled = false;
    this.scene.add(points);

    this.buildSkyDecor();
    this.buildHand();
    this.setHandBlock();

    // события
    window.addEventListener("resize", this.onResize);
    document.addEventListener("pointerlockchange", this.onLockChange);
    document.addEventListener("mousemove", this.onMouseMove);
    document.addEventListener("mousedown", this.onMouseDown);
    document.addEventListener("mouseup", this.onMouseUp);
    document.addEventListener("wheel", this.onWheel);
    document.addEventListener("keydown", this.onKeyDown);
    document.addEventListener("keyup", this.onKeyUp);
    canvas.addEventListener("click", this.onCanvasClick);
    canvas.addEventListener("contextmenu", this.onCtx);

    this.lastT = performance.now();
    this.raf = requestAnimationFrame(this.loop);
  }

  // ---------- сцена: солнце и облака ----------
  private buildSkyDecor() {
    // солнце — квадратное, как в 2009-м
    const sc = document.createElement("canvas");
    sc.width = sc.height = 32;
    const sctx = sc.getContext("2d")!;
    sctx.fillStyle = "#fffbe0";
    sctx.fillRect(0, 0, 32, 32);
    sctx.fillStyle = "#fff3a8";
    sctx.fillRect(4, 4, 24, 24);
    sctx.fillStyle = "#ffffff";
    sctx.fillRect(8, 8, 16, 16);
    const sunTex = new THREE.CanvasTexture(sc);
    sunTex.magFilter = THREE.NearestFilter;
    sunTex.minFilter = THREE.NearestFilter;
    sunTex.colorSpace = THREE.SRGBColorSpace;
    const sun = new THREE.Mesh(
      new THREE.PlaneGeometry(18, 18),
      new THREE.MeshBasicMaterial({ map: sunTex, fog: false }),
    );
    sun.position.set(150, 105, 55);
    sun.lookAt(this.world.sx / 2, 20, this.world.sz / 2);
    this.scene.add(sun);

    // плоские коробчатые облака
    const cc = document.createElement("canvas");
    cc.width = cc.height = 128;
    const cctx = cc.getContext("2d")!;
    cctx.clearRect(0, 0, 128, 128);
    const rnd = (() => { let s = 7; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; })();
    cctx.fillStyle = "#ffffff";
    for (let i = 0; i < 42; i++) {
      const w = 10 + Math.floor(rnd() * 26);
      const h = 6 + Math.floor(rnd() * 12);
      cctx.globalAlpha = 0.85 + rnd() * 0.15;
      cctx.fillRect(Math.floor(rnd() * 128), Math.floor(rnd() * 128), w, h);
    }
    this.cloudTex = new THREE.CanvasTexture(cc);
    this.cloudTex.magFilter = THREE.NearestFilter;
    this.cloudTex.minFilter = THREE.NearestFilter;
    this.cloudTex.wrapS = this.cloudTex.wrapT = THREE.RepeatWrapping;
    this.cloudTex.repeat.set(6, 6);
    this.cloudTex.colorSpace = THREE.SRGBColorSpace;
    this.clouds = new THREE.Mesh(
      new THREE.PlaneGeometry(380, 380),
      new THREE.MeshBasicMaterial({ map: this.cloudTex, transparent: true, opacity: 0.78, depthWrite: false, side: THREE.DoubleSide, fog: false }),
    );
    this.clouds.rotation.x = -Math.PI / 2;
    this.clouds.position.set(this.world.sx / 2, 44, this.world.sz / 2);
    this.scene.add(this.clouds);
  }

  // ---------- блок в руке ----------
  private buildHand() {
    this.handMesh = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.34, 0.34));
    this.handMesh.position.set(0.55, -0.52, -0.85);
    this.handMesh.rotation.set(0.12, -0.55, 0);
    this.handGroup.add(this.handMesh);
    this.camera.add(this.handGroup);
  }

  private setHandBlock() {
    const def = HOTBAR[this.slot];
    let tex = this.handTextures.get(def.id);
    if (!tex) {
      tex = new THREE.CanvasTexture(getTileCanvas(def.tiles[2]));
      tex.magFilter = THREE.NearestFilter;
      tex.minFilter = THREE.NearestFilter;
      tex.generateMipmaps = false;
      tex.colorSpace = THREE.SRGBColorSpace;
      this.handTextures.set(def.id, tex);
    }
    const prev = this.handMesh.material;
    if (prev) {
      if (Array.isArray(prev)) prev.forEach((m) => m.dispose());
      else prev.dispose();
    }
    this.handMesh.material = new THREE.MeshBasicMaterial({ map: tex, alphaTest: 0.4, transparent: !!def.transparent });
  }

  // ---------- чанки ----------
  private rebuildChunk(cx: number, cz: number) {
    const key = `${cx},${cz}`;
    const old = this.chunkMeshes.get(key);
    if (old) {
      for (const m of old) {
        this.scene.remove(m);
        m.geometry.dispose();
      }
    }
    const geos = buildChunkMeshes(this.world, cx, cz);
    const meshes: THREE.Mesh[] = [];
    const add = (g: THREE.BufferGeometry | null, mat: THREE.Material, order: number) => {
      if (!g) return;
      const m = new THREE.Mesh(g, mat);
      m.renderOrder = order;
      this.scene.add(m);
      meshes.push(m);
    };
    add(geos.solid, this.matSolid, 0);
    add(geos.cutout, this.matCutout, 0);
    add(geos.trans, this.matTrans, 2);
    this.chunkMeshes.set(key, meshes);
  }

  private rebuildAt(x: number, z: number) {
    const cx = x >> 4;
    const cz = z >> 4;
    const lx = x & 15;
    const lz = z & 15;
    this.rebuildChunk(cx, cz);
    if (lx === 0 && cx > 0) this.rebuildChunk(cx - 1, cz);
    if (lx === 15 && cx < this.world.sx / CHUNK - 1) this.rebuildChunk(cx + 1, cz);
    if (lz === 0 && cz > 0) this.rebuildChunk(cx, cz - 1);
    if (lz === 15 && cz < this.world.sz / CHUNK - 1) this.rebuildChunk(cx, cz + 1);
  }

  // ---------- ввод ----------
  lock() {
    this.audio.ensure();
    if (document.pointerLockElement === this.canvas) return;
    try {
      const p = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined;
      if (p && typeof p.catch === "function") p.catch(() => {});
    } catch { /* браузер может отказать сразу после Esc — позовут ещё раз */ }
  }

  private onCanvasClick = () => {
    if (!this.locked) this.lock();
  };
  private onCtx = (e: Event) => e.preventDefault();

  private onLockChange = () => {
    this.locked = document.pointerLockElement === this.canvas;
    this.drag.active = false;
    if (this.locked) this.audio.ensure();
    this.cb.onLock(this.locked);
  };

  private onMouseMove = (e: MouseEvent) => {
    if (this.locked) {
      this.yaw -= e.movementX * 0.0023;
      this.pitch = Math.max(-1.55, Math.min(1.55, this.pitch - e.movementY * 0.0023));
      return;
    }
    // fallback-обзор: зажатая ЛКМ + движение
    if (this.drag.active) {
      this.drag.moved += Math.abs(e.movementX) + Math.abs(e.movementY);
      this.yaw -= e.movementX * 0.0045;
      this.pitch = Math.max(-1.55, Math.min(1.55, this.pitch - e.movementY * 0.0045));
    }
  };

  private onMouseDown = (e: MouseEvent) => {
    if (this.locked) {
      if (e.button === 0) this.breakBlock();
      else if (e.button === 2) this.placeBlock();
      return;
    }
    if (e.button === 0) {
      this.drag.active = true;
      this.drag.moved = 0;
    } else if (e.button === 2) {
      this.placeBlock();
    }
  };

  private onMouseUp = (e: MouseEvent) => {
    if (!this.locked && this.drag.active && e.button === 0) {
      this.drag.active = false;
      // короткий клик без движения — сломать блок (как в ваниле: клик и ломает, и захватывает мышь)
      if (this.drag.moved < 8) this.breakBlock();
    }
  };

  private onWheel = (e: WheelEvent) => {
    const d = e.deltaY > 0 ? 1 : -1;
    this.setSlot((this.slot + d + HOTBAR.length) % HOTBAR.length);
  };

  private onKeyDown = (e: KeyboardEvent) => {
    if (e.code === "Space") e.preventDefault();
    this.keys.add(e.code);
    if (e.code.startsWith("Digit")) {
      const n = parseInt(e.code.slice(5), 10);
      if (n >= 1 && n <= HOTBAR.length) this.setSlot(n - 1);
    }
  };

  private onKeyUp = (e: KeyboardEvent) => this.keys.delete(e.code);

  private onResize = () => {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  };

  private setSlot(i: number) {
    if (i === this.slot) return;
    this.slot = i;
    this.setHandBlock();
    this.cb.onSlot(i);
  }

  // ---------- действия ----------
  private raycast(maxDist: number) {
    const o = this.camera.position;
    const d = this.camera.getWorldDirection(new THREE.Vector3());
    let x = Math.floor(o.x), y = Math.floor(o.y), z = Math.floor(o.z);
    const stepX = d.x > 0 ? 1 : -1;
    const stepY = d.y > 0 ? 1 : -1;
    const stepZ = d.z > 0 ? 1 : -1;
    const tDX = d.x !== 0 ? Math.abs(1 / d.x) : Infinity;
    const tDY = d.y !== 0 ? Math.abs(1 / d.y) : Infinity;
    const tDZ = d.z !== 0 ? Math.abs(1 / d.z) : Infinity;
    let tMX = d.x !== 0 ? (d.x > 0 ? (x + 1 - o.x) / d.x : (x - o.x) / d.x) : Infinity;
    let tMY = d.y !== 0 ? (d.y > 0 ? (y + 1 - o.y) / d.y : (y - o.y) / d.y) : Infinity;
    let tMZ = d.z !== 0 ? (d.z > 0 ? (z + 1 - o.z) / d.z : (z - o.z) / d.z) : Infinity;
    let px = x, py = y, pz = z;
    let t = 0;
    for (let i = 0; i < 128; i++) {
      if (i > 0) {
        const id = this.world.get(x, y, z);
        if (id !== AIR && id !== WATER) return { x, y, z, px, py, pz, id };
      }
      px = x; py = y; pz = z;
      if (tMX < tMY && tMX < tMZ) { x += stepX; t = tMX; tMX += tDX; }
      else if (tMY < tMZ) { y += stepY; t = tMY; tMY += tDY; }
      else { z += stepZ; t = tMZ; tMZ += tDZ; }
      if (t > maxDist) break;
    }
    return null;
  }

  private breakBlock() {
    this.swingT = 1;
    this.recoilT = 1;
    const hit = this.raycast(5.5);
    if (!hit) return;
    const def = BLOCKS[hit.id];
    if (!def || !def.breakable) return;
    this.world.set(hit.x, hit.y, hit.z, AIR);
    this.spawnBurst(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5, def.tiles[2]);
    this.audio.breakSound(def.sound);
    this.rebuildAt(hit.x, hit.z);
  }

  private placeBlock() {
    this.swingT = 1;
    const hit = this.raycast(5.5);
    if (!hit) return;
    const { px, py, pz } = hit;
    if (!this.world.inBounds(px, py, pz)) return;
    const cur = this.world.get(px, py, pz);
    if (cur !== AIR && cur !== WATER) return;
    // не ставим блок внутрь игрока
    const minX = this.pos.x - 0.3, maxX = this.pos.x + 0.3;
    const minY = this.pos.y, maxY = this.pos.y + 1.8;
    const minZ = this.pos.z - 0.3, maxZ = this.pos.z + 0.3;
    if (px + 1 > minX && px < maxX && py + 1 > minY && py < maxY && pz + 1 > minZ && pz < maxZ) {
      const id = HOTBAR[this.slot].id;
      if (BLOCKS[id].solid) return;
    }
    this.world.set(px, py, pz, HOTBAR[this.slot].id);
    this.audio.place();
    this.rebuildAt(px, pz);
  }

  private spawnBurst(cx: number, cy: number, cz: number, tile: number) {
    const colors = sampleTileColors(tile, 8);
    for (let i = 0; i < 16; i++) {
      if (this.particles.length >= MAX_PARTICLES) this.particles.shift();
      const c = colors[Math.floor(Math.random() * colors.length)];
      this.particles.push({
        x: cx + (Math.random() - 0.5) * 0.7,
        y: cy + (Math.random() - 0.5) * 0.7,
        z: cz + (Math.random() - 0.5) * 0.7,
        vx: (Math.random() - 0.5) * 4.4,
        vy: 1.5 + Math.random() * 3.4,
        vz: (Math.random() - 0.5) * 4.4,
        life: 0,
        max: 0.45 + Math.random() * 0.4,
        r: c[0], g: c[1], b: c[2],
      });
    }
  }

  private updateParticles(dt: number) {
    let n = 0;
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.max) { this.particles.splice(i, 1); continue; }
      p.vy -= 17 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (n < MAX_PARTICLES) {
        this.pPos[n * 3] = p.x; this.pPos[n * 3 + 1] = p.y; this.pPos[n * 3 + 2] = p.z;
        const fade = 1 - p.life / p.max;
        this.pCol[n * 3] = p.r * fade; this.pCol[n * 3 + 1] = p.g * fade; this.pCol[n * 3 + 2] = p.b * fade;
        n++;
      }
    }
    this.pGeo.setDrawRange(0, n);
    (this.pGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.pGeo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
  }

  // ---------- физика ----------
  private isSolidAt(x: number, y: number, z: number) {
    const id = this.world.get(Math.floor(x), Math.floor(y), Math.floor(z));
    return !!BLOCKS[id]?.solid;
  }

  private collideAxis(axis: "x" | "y" | "z", delta: number) {
    if (delta === 0) return;
    const p = this.pos;
    p[axis] += delta;
    const minX = p.x - 0.3, maxX = p.x + 0.3;
    const minY = p.y, maxY = p.y + 1.8;
    const minZ = p.z - 0.3, maxZ = p.z + 0.3;
    const x0 = Math.floor(minX), x1 = Math.floor(maxX);
    const y0 = Math.floor(minY), y1 = Math.floor(maxY);
    const z0 = Math.floor(minZ), z1 = Math.floor(maxZ);
    const EPS = 0.001;
    for (let x = x0; x <= x1; x++)
      for (let y = y0; y <= y1; y++)
        for (let z = z0; z <= z1; z++) {
          if (!BLOCKS[this.world.get(x, y, z)]?.solid) continue;
          if (axis === "x") {
            p.x = delta > 0 ? x - 0.3 - EPS : x + 1 + 0.3 + EPS;
            this.vel.x = 0;
          } else if (axis === "y") {
            if (delta > 0) { p.y = y - 1.8 - EPS; }
            else { p.y = y + 1 + EPS; this.onGround = true; }
            this.vel.y = 0;
          } else {
            p.z = delta > 0 ? z - 0.3 - EPS : z + 1 + 0.3 + EPS;
            this.vel.z = 0;
          }
          return;
        }
  }

  private updatePlayer(dt: number) {
    const k = this.keys;
    let f = 0, r = 0;
    if (k.has("KeyW")) f += 1;
    if (k.has("KeyS")) f -= 1;
    if (k.has("KeyD")) r += 1;
    if (k.has("KeyA")) r -= 1;

    const feetId = this.world.get(Math.floor(this.pos.x), Math.floor(this.pos.y + 0.25), Math.floor(this.pos.z));
    const inWater = feetId === WATER;
    const speed = 4.35 * (inWater ? 0.55 : 1);

    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    let mx = (-sin * f + cos * r) * speed;
    let mz = (-cos * f - sin * r) * speed;
    const len = Math.hypot(mx, mz);
    if (len > speed && speed > 0) { mx = (mx / len) * speed; mz = (mz / len) * speed; }
    this.vel.x = mx;
    this.vel.z = mz;

    const space = k.has("Space");
    if (inWater) {
      this.vel.y -= 7.5 * dt;
      if (space) this.vel.y = Math.min(this.vel.y + 26 * dt, 3.6);
      this.vel.y = Math.max(this.vel.y, -3.4);
    } else {
      this.vel.y -= 27 * dt;
      this.vel.y = Math.max(this.vel.y, -42);
      if (space && this.onGround) { this.vel.y = 8.5; }
    }

    this.onGround = false;
    this.collideAxis("x", this.vel.x * dt);
    this.collideAxis("z", this.vel.z * dt);
    this.collideAxis("y", this.vel.y * dt);

    // границы мира
    this.pos.x = Math.max(0.31, Math.min(this.world.sx - 0.31, this.pos.x));
    this.pos.z = Math.max(0.31, Math.min(this.world.sz - 0.31, this.pos.z));
    if (this.pos.y < -16) {
      const sx = Math.floor(this.world.sx / 2), sz = Math.floor(this.world.sz / 2);
      this.pos.set(sx + 0.5, this.world.topSolid(sx, sz) + 1.02, sz + 0.5);
      this.vel.set(0, 0, 0);
    }

    // шаги и покачивание
    const moving = len > 0.1;
    if (moving && this.onGround) {
      this.bobPhase += dt * 9.5;
      const s = Math.sin(this.bobPhase);
      if (this.lastBobSin <= 0 && s > 0) this.audio.step();
      this.lastBobSin = s;
    } else {
      this.bobPhase *= 0.9;
      this.lastBobSin = 0;
    }
  }

  // ---------- главный цикл ----------
  private loop = () => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);
    const now = performance.now();
    const dt = Math.min(0.05, (now - this.lastT) / 1000);
    this.lastT = now;
    this.elapsed += dt;

    this.updatePlayer(dt);
    this.updateParticles(dt);
    this.audio.update(this.elapsed);

    // камера
    this.recoilT = Math.max(0, this.recoilT - dt * 5);
    const bobY = this.onGround ? Math.sin(this.bobPhase * 2) * 0.045 : 0;
    this.camera.position.set(this.pos.x, this.pos.y + 1.62 + bobY, this.pos.z);
    this.camera.rotation.set(this.pitch + Math.sin(this.recoilT * Math.PI) * 0.045, this.yaw, 0);

    // рука: взмах и покачивание
    this.swingT = Math.max(0, this.swingT - dt * 4.2);
    this.handMesh.rotation.x = 0.12 - Math.sin(this.swingT * Math.PI) * 1.05;
    this.handMesh.position.y = -0.52 + Math.sin(this.bobPhase * 2) * 0.014;
    this.handMesh.position.x = 0.55 + Math.cos(this.bobPhase) * 0.01;

    // облака дрейфуют
    this.cloudTex.offset.x += dt * 0.0035;
    this.cloudTex.offset.y += dt * 0.0012;

    // подсветка цели (всегда — чтобы было целиться и без захвата мыши)
    const hit = this.raycast(5.5);
    if (hit) {
      this.highlight.visible = true;
      this.highlight.position.set(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);
    } else {
      this.highlight.visible = false;
    }

    // подводный туман
    const eyeId = this.world.get(
      Math.floor(this.camera.position.x),
      Math.floor(this.camera.position.y),
      Math.floor(this.camera.position.z),
    );
    const underwater = eyeId === WATER;
    const fog = this.scene.fog as THREE.Fog;
    if (underwater) {
      fog.color.setHex(WATER_FOG); fog.near = 2; fog.far = 26;
      (this.scene.background as THREE.Color).setHex(WATER_FOG);
    } else {
      fog.color.setHex(SKY); fog.near = 40; fog.far = 128;
      (this.scene.background as THREE.Color).setHex(SKY);
    }

    this.renderer.render(this.scene, this.camera);

    // fps + hud
    this.fpsFrames++;
    this.fpsTime += dt;
    if (this.fpsTime >= 0.5) {
      this.fps = Math.round(this.fpsFrames / this.fpsTime);
      this.fpsFrames = 0;
      this.fpsTime = 0;
    }
    this.hudTimer += dt;
    if (this.hudTimer >= 0.2) {
      this.hudTimer = 0;
      this.cb.onHud({
        fps: this.fps,
        x: Math.floor(this.pos.x),
        y: Math.floor(this.pos.y),
        z: Math.floor(this.pos.z),
        underwater,
      });
    }
  };

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    window.removeEventListener("resize", this.onResize);
    document.removeEventListener("pointerlockchange", this.onLockChange);
    document.removeEventListener("mousemove", this.onMouseMove);
    document.removeEventListener("mousedown", this.onMouseDown);
    document.removeEventListener("mouseup", this.onMouseUp);
    document.removeEventListener("wheel", this.onWheel);
    document.removeEventListener("keydown", this.onKeyDown);
    document.removeEventListener("keyup", this.onKeyUp);
    this.canvas.removeEventListener("click", this.onCanvasClick);
    this.canvas.removeEventListener("contextmenu", this.onCtx);
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
    for (const meshes of this.chunkMeshes.values()) for (const m of meshes) m.geometry.dispose();
    this.chunkMeshes.clear();
    this.pGeo.dispose();
    this.atlasTex.dispose();
    for (const t of this.handTextures.values()) t.dispose();
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      const mat = m.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
      else mat?.dispose();
    });
    this.renderer.dispose();
  }
}
