import * as THREE from "three";
import { CHUNK, SEA_LEVEL, World } from "./world";
import { AIR, BLOCKS, HOTBAR, WATER, type GameMode, type WorldConfig } from "./blocks";
import { buildChunkMeshes } from "./mesher";
import { getAtlasCanvas, getTileCanvas, sampleTileColors } from "./textures";
import { GameAudio } from "./audio";

export interface HudData {
  fps: number;
  x: number;
  y: number;
  z: number;
  underwater: boolean;
  mode: GameMode;
  health: number;
  air: number; // 0..10
  hurtT: number; // 0..1 для красной виньетки
  dead: boolean;
  flying: boolean;
}

export interface EngineCallbacks {
  onHud: (d: HudData) => void;
  onLock: (locked: boolean) => void;
  onSlot: (index: number) => void;
  onDeath: (cause: string) => void;
  onPauseRequest: () => void;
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
const MAX_HEALTH = 20;
const MAX_AIR = 10;

const DEATH_CAUSES: Record<string, string> = {
  drown: "Вы утонули",
  fall: "Вы разбились при падении",
  void: "Вы выпали из мира",
};

export class GameEngine {
  private canvas: HTMLCanvasElement;
  private cb: EngineCallbacks;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private world: World;
  private config: WorldConfig;
  private chunkMeshes = new Map<string, THREE.Mesh[]>();
  private matSolid: THREE.MeshBasicMaterial;
  private matCutout: THREE.MeshBasicMaterial;
  private matTrans: THREE.MeshBasicMaterial;
  private atlasTex: THREE.Texture;
  private audio = new GameAudio();

  // игрок
  private pos = new THREE.Vector3();
  private vel = new THREE.Vector3();
  private spawnPos = new THREE.Vector3();
  private yaw = Math.PI * 0.25;
  private pitch = -0.08;
  private onGround = false;
  private locked = false;
  private paused = false;
  private keys = new Set<string>();
  private slot = 0;

  // режим выживания
  private health = MAX_HEALTH;
  private air = MAX_AIR;
  private drownTimer = 0;
  private regenT = 0;
  private dmgCd = 0;
  private hurtT = 0;
  private fallFrom: number | null = null;
  private dead = false;
  private flying = false;

  // вода
  private wasFeetInWater = false;
  private bubbleTimer = 0;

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

  constructor(canvas: HTMLCanvasElement, cb: EngineCallbacks, config: WorldConfig) {
    this.canvas = canvas;
    this.cb = cb;
    this.config = config;
    if (config.mode === "creative") this.flying = true;

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);

    this.camera = new THREE.PerspectiveCamera(74, window.innerWidth / window.innerHeight, 0.08, 400);
    this.camera.rotation.order = "YXZ";
    this.scene.add(this.camera);
    this.scene.background = new THREE.Color(SKY);
    this.scene.fog = new THREE.Fog(SKY, 40, 128);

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
    this.world.generate(config.type, config.seed);
    const ccx = this.world.sx / CHUNK;
    const ccz = this.world.sz / CHUNK;
    for (let cx = 0; cx < ccx; cx++) for (let cz = 0; cz < ccz; cz++) this.rebuildChunk(cx, cz);

    // спавн — ищем сухое место рядом с центром
    const c0 = Math.floor(this.world.sx / 2);
    let sx = c0, sz = c0;
    outer: for (let r = 0; r < 24; r++) {
      for (let dx = -r; dx <= r; dx++) {
        for (let dz = -r; dz <= r; dz++) {
          const x = c0 + dx, z = c0 + dz;
          const top = this.world.topSolid(x, z);
          if (top > SEA_LEVEL && this.world.get(x, top, z) !== WATER) { sx = x; sz = z; break outer; }
        }
      }
    }
    this.spawnPos.set(sx + 0.5, this.world.topSolid(sx, sz) + 1.02, sz + 0.5);
    this.pos.copy(this.spawnPos);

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
    window.addEventListener("blur", this.onBlur);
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

  /** Изменить блок + пересчитать свет колонки + перестроить меши */
  private setBlock(x: number, y: number, z: number, id: number) {
    this.world.set(x, y, z, id);
    this.world.recomputeColumn(x, z);
    this.rebuildAt(x, z);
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

  setPaused(p: boolean) {
    this.paused = p;
    this.keys.clear();
    this.drag.active = false;
    if (p) {
      if (document.pointerLockElement === this.canvas) document.exitPointerLock();
    } else {
      this.lastT = performance.now();
      this.lock();
    }
  }

  respawn() {
    this.pos.copy(this.spawnPos);
    this.vel.set(0, 0, 0);
    this.health = MAX_HEALTH;
    this.air = MAX_AIR;
    this.drownTimer = 0;
    this.hurtT = 0;
    this.fallFrom = null;
    this.dead = false;
    this.lock();
  }

  private onCanvasClick = () => {
    if (!this.locked && !this.paused) this.lock();
  };
  private onCtx = (e: Event) => e.preventDefault();
  private onBlur = () => this.keys.clear();

  private onLockChange = () => {
    this.locked = document.pointerLockElement === this.canvas;
    this.drag.active = false;
    if (this.locked) this.audio.ensure();
    this.cb.onLock(this.locked);
  };

  private onMouseMove = (e: MouseEvent) => {
    if (this.paused) return;
    if (this.locked) {
      this.yaw -= e.movementX * 0.0023;
      this.pitch = Math.max(-1.55, Math.min(1.55, this.pitch - e.movementY * 0.0023));
      return;
    }
    if (this.drag.active) {
      this.drag.moved += Math.abs(e.movementX) + Math.abs(e.movementY);
      this.yaw -= e.movementX * 0.0045;
      this.pitch = Math.max(-1.55, Math.min(1.55, this.pitch - e.movementY * 0.0045));
    }
  };

  private onMouseDown = (e: MouseEvent) => {
    if (this.paused || this.dead) return;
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
      if (this.drag.moved < 8 && !this.paused && !this.dead) this.breakBlock();
    }
  };

  private onWheel = (e: WheelEvent) => {
    if (this.paused) return;
    const d = e.deltaY > 0 ? 1 : -1;
    this.setSlot((this.slot + d + HOTBAR.length) % HOTBAR.length);
  };

  private onKeyDown = (e: KeyboardEvent) => {
    if (e.code === "Space") e.preventDefault();
    if (this.paused) return;
    this.keys.add(e.code);
    if (e.code.startsWith("Digit")) {
      const n = parseInt(e.code.slice(5), 10);
      if (n >= 1 && n <= HOTBAR.length) this.setSlot(n - 1);
    }
    if (e.code === "KeyF" && this.config.mode === "creative") {
      this.flying = !this.flying;
      this.vel.y = 0;
    }
    if (e.code === "KeyP") this.cb.onPauseRequest();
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
    if (this.dead) return;
    this.swingT = 1;
    this.recoilT = 1;
    const hit = this.raycast(6);
    if (!hit) return;
    const def = BLOCKS[hit.id];
    if (!def || !def.breakable) return;
    this.setBlock(hit.x, hit.y, hit.z, AIR);
    this.spawnBurst(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5, def.tiles[2]);
    this.audio.breakSound(def.sound);
  }

  private placeBlock() {
    if (this.dead) return;
    this.swingT = 1;
    const hit = this.raycast(6);
    if (!hit) return;
    const { px, py, pz } = hit;
    if (!this.world.inBounds(px, py, pz)) return;
    const cur = this.world.get(px, py, pz);
    if (cur !== AIR && cur !== WATER) return;
    // не ставим твёрдый блок внутрь игрока
    const minX = this.pos.x - 0.3, maxX = this.pos.x + 0.3;
    const minY = this.pos.y, maxY = this.pos.y + 1.8;
    const minZ = this.pos.z - 0.3, maxZ = this.pos.z + 0.3;
    if (px + 1 > minX && px < maxX && py + 1 > minY && py < maxY && pz + 1 > minZ && pz < maxZ) {
      if (BLOCKS[HOTBAR[this.slot].id].solid) return;
    }
    this.setBlock(px, py, pz, HOTBAR[this.slot].id);
    this.audio.place();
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

  private spawnSplash(x: number, y: number, z: number) {
    for (let i = 0; i < 14; i++) {
      if (this.particles.length >= MAX_PARTICLES) this.particles.shift();
      const a = Math.random() * Math.PI * 2;
      const sp = 1 + Math.random() * 2.2;
      this.particles.push({
        x: x + Math.cos(a) * 0.3,
        y,
        z: z + Math.sin(a) * 0.3,
        vx: Math.cos(a) * sp,
        vy: 2.4 + Math.random() * 3.2,
        vz: Math.sin(a) * sp,
        life: 0,
        max: 0.5 + Math.random() * 0.3,
        r: 0.45, g: 0.62, b: 0.95,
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

  // ---------- урон / смерть ----------
  private damage(n: number, cause: keyof typeof DEATH_CAUSES) {
    if (this.config.mode === "creative" || this.dead) return;
    if (this.dmgCd > 0 && cause !== "drown") return;
    this.dmgCd = 0.45;
    this.health = Math.max(0, this.health - n);
    this.hurtT = 1;
    this.regenT = 0;
    if (this.health <= 0) {
      this.dead = true;
      this.audio.death();
      this.cb.onDeath(DEATH_CAUSES[cause]);
      if (document.pointerLockElement === this.canvas) document.exitPointerLock();
    } else {
      this.audio.hurt();
    }
  }

  // ---------- физика ----------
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
    if (this.dead) return;
    const k = this.keys;
    let f = 0, r = 0;
    if (k.has("KeyW")) f += 1;
    if (k.has("KeyS")) f -= 1;
    if (k.has("KeyD")) r += 1;
    if (k.has("KeyA")) r -= 1;

    const fx = Math.floor(this.pos.x), fz = Math.floor(this.pos.z);
    const feetId = this.world.get(fx, Math.floor(this.pos.y + 0.25), fz);
    const bodyId = this.world.get(fx, Math.floor(this.pos.y + 1.0), fz);
    const inWater = feetId === WATER || bodyId === WATER;
    const space = k.has("Space");

    const creativeFly = this.config.mode === "creative" && this.flying;
    const baseSpeed = creativeFly ? 9.5 : 4.35;
    const speed = baseSpeed * (inWater ? (creativeFly ? 0.8 : 0.5) : 1);

    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    let mx = (-sin * f + cos * r) * speed;
    let mz = (-cos * f - sin * r) * speed;
    const len = Math.hypot(mx, mz);
    if (len > speed && speed > 0) { mx = (mx / len) * speed; mz = (mz / len) * speed; }
    this.vel.x = mx;
    this.vel.z = mz;

    if (creativeFly) {
      let vy = 0;
      if (space) vy += speed;
      if (k.has("ShiftLeft") || k.has("ShiftRight")) vy -= speed;
      this.vel.y = vy;
    } else if (inWater) {
      // вода: мягкое погружение, уверенное всплытие, прыжок у поверхности выбрасывает на берег
      const headId = this.world.get(fx, Math.floor(this.pos.y + 1.5), fz);
      const atSurface = headId !== WATER;
      this.vel.y -= 7 * dt;
      if (space) {
        if (atSurface && this.vel.y > -0.5) {
          this.vel.y = 6.2; // выпрыгнуть на берег
        } else {
          this.vel.y = Math.min(this.vel.y + 30 * dt, 4.3);
        }
      }
      this.vel.y = Math.max(this.vel.y, -3.2);
    } else {
      this.vel.y -= 27 * dt;
      this.vel.y = Math.max(this.vel.y, -42);
      if (space && this.onGround) this.vel.y = 8.5;
    }

    const wasGround = this.onGround;
    this.onGround = false;
    this.collideAxis("x", this.vel.x * dt);
    this.collideAxis("z", this.vel.z * dt);
    this.collideAxis("y", this.vel.y * dt);

    // границы мира
    this.pos.x = Math.max(0.31, Math.min(this.world.sx - 0.31, this.pos.x));
    this.pos.z = Math.max(0.31, Math.min(this.world.sz - 0.31, this.pos.z));

    // урон от падения (только выживание, не в воде)
    if (this.config.mode === "survival") {
      if (this.onGround && !wasGround && this.fallFrom !== null) {
        const d = this.fallFrom - this.pos.y;
        if (d > 3.5 && !inWater) this.damage(Math.ceil((d - 3) * 0.9), "fall");
        this.fallFrom = null;
      } else if (!this.onGround && this.vel.y < 0 && this.fallFrom === null && !inWater) {
        this.fallFrom = this.pos.y;
      }
      if (this.vel.y > 0) this.fallFrom = null;
    }

    // выпал из мира
    if (this.pos.y < -20) {
      if (this.config.mode === "creative") {
        this.pos.copy(this.spawnPos);
        this.vel.set(0, 0, 0);
      } else {
        this.damage(20, "void");
        if (!this.dead) {
          this.pos.copy(this.spawnPos);
          this.vel.set(0, 0, 0);
        }
      }
    }

    // вода: всплеск при выныривании
    const feetInWaterNow = feetId === WATER;
    if (this.wasFeetInWater && !feetInWaterNow && this.vel.y > 2.5) {
      this.spawnSplash(this.pos.x, this.pos.y + 0.3, this.pos.z);
      this.audio.splash();
    }
    this.wasFeetInWater = feetInWaterNow;

    // дыхание под водой
    const headIdNow = this.world.get(fx, Math.floor(this.pos.y + 1.5), fz);
    const headInWater = headIdNow === WATER;
    if (headInWater) {
      this.air -= dt * 1.7;
      this.bubbleTimer -= dt;
      if (this.bubbleTimer <= 0) {
        this.bubbleTimer = 0.35 + Math.random() * 0.3;
        this.spawnBubble(this.camera.position.x, this.camera.position.y, this.camera.position.z);
        this.audio.bubble();
      }
      if (this.air <= 0) {
        this.air = 0;
        this.drownTimer += dt;
        if (this.drownTimer >= 1) {
          this.drownTimer = 0;
          this.damage(2, "drown");
        }
      }
    } else {
      this.air = Math.min(MAX_AIR, this.air + dt * 6);
      this.drownTimer = 0;
    }

    // регенерация при полном здоровье
    if (this.config.mode === "survival" && this.health > 0 && this.health < MAX_HEALTH) {
      this.regenT += dt;
      if (this.regenT > 5) {
        this.regenT = 0;
        this.health = Math.min(MAX_HEALTH, this.health + 1);
      }
    }
    this.dmgCd = Math.max(0, this.dmgCd - dt);

    // шаги и покачивание
    const moving = len > 0.1;
    if (moving && (this.onGround || inWater)) {
      this.bobPhase += dt * (inWater ? 6 : 9.5);
      const s = Math.sin(this.bobPhase);
      if (this.lastBobSin <= 0 && s > 0 && this.onGround) this.audio.step();
      this.lastBobSin = s;
    } else {
      this.bobPhase *= 0.9;
      this.lastBobSin = 0;
    }
  }

  private spawnBubble(x: number, y: number, z: number) {
    if (this.particles.length >= MAX_PARTICLES) this.particles.shift();
    this.particles.push({
      x: x + (Math.random() - 0.5) * 0.4,
      y: y + (Math.random() - 0.5) * 0.3,
      z: z + (Math.random() - 0.5) * 0.4,
      vx: (Math.random() - 0.5) * 0.5,
      vy: 1.6 + Math.random() * 1.2,
      vz: (Math.random() - 0.5) * 0.5,
      life: 0,
      max: 0.7 + Math.random() * 0.5,
      r: 0.55, g: 0.72, b: 1.0,
    });
  }

  // ---------- главный цикл ----------
  private loop = () => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);
    const now = performance.now();
    const dt = Math.min(0.05, (now - this.lastT) / 1000);
    this.lastT = now;

    if (this.paused) {
      this.emitHud(false);
      return;
    }

    this.elapsed += dt;
    this.hurtT = Math.max(0, this.hurtT - dt * 2.2);

    this.updatePlayer(dt);
    this.updateParticles(dt);
    this.audio.update(this.elapsed);

    // камера
    this.recoilT = Math.max(0, this.recoilT - dt * 5);
    const bobY = this.onGround ? Math.sin(this.bobPhase * 2) * 0.045 : 0;
    this.camera.position.set(this.pos.x, this.pos.y + 1.62 + bobY, this.pos.z);
    this.camera.rotation.set(this.pitch + Math.sin(this.recoilT * Math.PI) * 0.045, this.yaw, 0);

    // рука
    this.swingT = Math.max(0, this.swingT - dt * 4.2);
    this.handMesh.rotation.x = 0.12 - Math.sin(this.swingT * Math.PI) * 1.05;
    this.handMesh.position.y = -0.52 + Math.sin(this.bobPhase * 2) * 0.014;
    this.handMesh.position.x = 0.55 + Math.cos(this.bobPhase) * 0.01;

    // облака дрейфуют
    this.cloudTex.offset.x += dt * 0.0035;
    this.cloudTex.offset.y += dt * 0.0012;

    // подсветка цели
    const hit = this.raycast(6);
    if (hit && !this.dead) {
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

    // fps
    this.fpsFrames++;
    this.fpsTime += dt;
    if (this.fpsTime >= 0.5) {
      this.fps = Math.round(this.fpsFrames / this.fpsTime);
      this.fpsFrames = 0;
      this.fpsTime = 0;
    }
    this.hudTimer += dt;
    if (this.hudTimer >= 0.12) {
      this.hudTimer = 0;
      this.emitHud(underwater);
    }
  };

  private emitHud(underwater: boolean) {
    this.cb.onHud({
      fps: this.fps,
      x: Math.floor(this.pos.x),
      y: Math.floor(this.pos.y),
      z: Math.floor(this.pos.z),
      underwater,
      mode: this.config.mode,
      health: this.health,
      air: this.air,
      hurtT: this.hurtT,
      dead: this.dead,
      flying: this.flying && this.config.mode === "creative",
    });
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    window.removeEventListener("resize", this.onResize);
    window.removeEventListener("blur", this.onBlur);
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
