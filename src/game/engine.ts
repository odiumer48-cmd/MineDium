import * as THREE from "three";
import { CHUNK, SEA_LEVEL, World } from "./world";
import { AIR, BLOCKS, CRAFTING_TABLE, FURNACE, WATER, type GameMode, type WorldConfig } from "./blocks";
import { buildChunkMeshes } from "./mesher";
import { getAtlasCanvas, getCrackCanvas, getTileCanvas, sampleTileColors } from "./textures";
import { GameAudio } from "./audio";
import {
  Inventory, matchRecipe, dropFor, CREATIVE_DEFAULT,
  breakTime, canHarvest, isTool, isArmor, parseTool, ARMOR_POINTS, itemTitle,
  type Slot, type Stack, type Tool,
} from "./inventory";
import type { InvSave, PlayerSave, RestoreData } from "./save";

export interface HudData {
  fps: number;
  x: number;
  y: number;
  z: number;
  underwater: boolean;
  mode: GameMode;
  health: number;
  air: number;
  hurtT: number;
  dead: boolean;
  flying: boolean;
  /** 1 — полдень, 0 — полночь */
  daylight: number;
  /** очки надетой брони (для HUD) */
  armorPoints: number;
}

export interface HotbarCell {
  id: number;
  count: number | null;
  /** прочность инструмента (если есть) */
  dur?: number;
  maxDur?: number;
}

export interface InvSnapshot {
  mode: GameMode;
  hotbar: Slot[];
  main: Slot[];
  grid: Slot[];
  gridSize: 2 | 3;
  result: Stack | null;
  cursor: Slot;
  hotbarIds: number[];
  selected: number;
  /** 0 шлем · 1 нагрудник · 2 поножи · 3 ботинки */
  armor: Slot[];
  armorPoints: number;
}

export interface EngineCallbacks {
  onHud: (d: HudData) => void;
  onLock: (locked: boolean) => void;
  onSlot: (index: number) => void;
  onDeath: (cause: string) => void;
  onPauseRequest: () => void;
  onInventory: (s: InvSnapshot) => void;
  /** игрок ткнул ПКМ по верстаку */
  onBench: () => void;
  onToast?: (s: string) => void;
}

interface Particle {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  life: number; max: number;
  r: number; g: number; b: number;
}

interface ItemEnt {
  mesh: THREE.Mesh;
  id: number;
  vx: number; vy: number; vz: number;
  age: number;
  phase: number;
}

const MAX_PARTICLES = 420;
const MAX_ITEMS = 60;
const SKY = 0x9fc6e8;
const WATER_FOG = 0x173f8c;
const MAX_HEALTH = 20;
const MAX_AIR = 10;
const DAY_LEN = 240;

const DEATH_CAUSES: Record<string, string> = {
  drown: "Вы утонули",
  fall: "Вы разбились при падении",
  void: "Вы выпали из мира",
};

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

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

  // инвентарь
  private inv = new Inventory();
  private hotbarIds: number[] = [...CREATIVE_DEFAULT];
  private gridSize: 2 | 3 = 2;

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
  private jumpBufferT = 0;
  private coyoteT = 0;
  private landDip = 0;

  // вода
  private wasFeetInWater = false;
  private bubbleTimer = 0;

  // копание блоков (удержание ЛКМ)
  private lmbHeld = false;
  private mining: { x: number; y: number; z: number; id: number; t: number; need: number } | null = null;
  private crackMesh!: THREE.Mesh;
  private crackMat!: THREE.MeshBasicMaterial;
  private crackTexs: THREE.Texture[] = [];
  private digTickT = 0;

  // эффекты
  private highlight: THREE.LineSegments;
  private particles: Particle[] = [];
  private pGeo: THREE.BufferGeometry;
  private pPos: Float32Array;
  private pCol: Float32Array;
  private clouds!: THREE.Mesh;
  private cloudTex!: THREE.Texture;
  private sun!: THREE.Mesh;
  private moon!: THREE.Mesh;
  private stars!: THREE.Points;
  private skyCol = new THREE.Color(SKY);
  private matTint = new THREE.Color(0xffffff);
  private duskCol = new THREE.Color(0.9, 0.55, 0.32);
  private daylight = 1;
  private handGroup = new THREE.Group();
  private handMesh!: THREE.Mesh;
  private handTextures = new Map<number, THREE.Texture>();
  private swingT = 0;
  private recoilT = 0;
  private drag = { active: false, moved: 0 };
  private bobPhase = 0;
  private lastBobSin = 0;

  // дроп предметов
  private items: ItemEnt[] = [];
  private itemGeo = new THREE.BoxGeometry(0.32, 0.32, 0.32);
  private itemMats = new Map<number, THREE.MeshBasicMaterial>();
  private itemTexs = new Map<number, THREE.Texture>();

  // цикл
  private raf = 0;
  private lastT = performance.now();
  private elapsed = 0;
  private fpsFrames = 0;
  private fpsTime = 0;
  private fps = 0;
  private hudTimer = 0;
  private disposed = false;

  constructor(canvas: HTMLCanvasElement, cb: EngineCallbacks, config: WorldConfig, restore?: RestoreData) {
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

    // мир: загрузка сохранения или генерация
    this.world = new World(80, 48, 80);
    if (restore) {
      this.world.loadFrom(restore.blocks);
      const p = restore.player;
      this.pos.set(p.x, p.y, p.z);
      this.spawnPos.copy(this.pos);
      this.yaw = p.yaw;
      this.pitch = p.pitch;
      this.health = p.health;
      this.air = p.air;
      this.slot = Math.max(0, Math.min(8, p.slot));
      if (config.mode === "creative") this.flying = p.flying;
      const iv = restore.inv;
      this.inv.hotbar = iv.hotbar.slice(0, 9);
      this.inv.main = iv.main.slice(0, 27);
      this.gridSize = iv.gridSize === 3 ? 3 : 2;
      this.inv.grid = iv.grid.slice(0, this.gridSize * this.gridSize);
      this.inv.armor = (iv.armor ?? Array(4).fill(null)).slice(0, 4);
      while (this.inv.armor.length < 4) this.inv.armor.push(null);
      if (config.mode === "creative" && iv.hotbarIds?.length) this.hotbarIds = iv.hotbarIds.slice(0, 9);
    } else {
      this.world.generate(config.type, config.seed);
      // спавн — сухое место рядом с центром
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
    }
    const ccx = this.world.sx / CHUNK;
    const ccz = this.world.sz / CHUNK;
    for (let cx = 0; cx < ccx; cx++) for (let cz = 0; cz < ccz; cz++) this.rebuildChunk(cx, cz);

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

    // оверлей трещин при копании
    for (let s = 0; s < 5; s++) {
      const t = new THREE.CanvasTexture(getCrackCanvas(s));
      t.magFilter = THREE.NearestFilter;
      t.minFilter = THREE.NearestFilter;
      t.generateMipmaps = false;
      this.crackTexs.push(t);
    }
    this.crackMat = new THREE.MeshBasicMaterial({
      map: this.crackTexs[0], transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2,
    });
    this.crackMesh = new THREE.Mesh(new THREE.BoxGeometry(1.006, 1.006, 1.006), this.crackMat);
    this.crackMesh.visible = false;
    this.crackMesh.renderOrder = 3;
    this.scene.add(this.crackMesh);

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

    this.emitInv();
    this.lastT = performance.now();
    this.raf = requestAnimationFrame(this.loop);
  }

  // ---------- сцена: солнце, луна, звёзды, облака ----------
  private buildSkyDecor() {
    const mkTex = (paint: (ctx: CanvasRenderingContext2D) => void) => {
      const c = document.createElement("canvas");
      c.width = c.height = 32;
      paint(c.getContext("2d")!);
      const t = new THREE.CanvasTexture(c);
      t.magFilter = THREE.NearestFilter;
      t.minFilter = THREE.NearestFilter;
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    };

    const sunTex = mkTex((ctx) => {
      ctx.fillStyle = "#fffbe0"; ctx.fillRect(0, 0, 32, 32);
      ctx.fillStyle = "#fff3a8"; ctx.fillRect(4, 4, 24, 24);
      ctx.fillStyle = "#ffffff"; ctx.fillRect(8, 8, 16, 16);
    });
    this.sun = new THREE.Mesh(
      new THREE.PlaneGeometry(18, 18),
      new THREE.MeshBasicMaterial({ map: sunTex, fog: false, transparent: true }),
    );
    this.scene.add(this.sun);

    const moonTex = mkTex((ctx) => {
      ctx.fillStyle = "#dfe6ee"; ctx.fillRect(4, 4, 24, 24);
      ctx.fillStyle = "#b9c4d2";
      ctx.fillRect(8, 10, 5, 5); ctx.fillRect(18, 16, 4, 4); ctx.fillRect(12, 20, 3, 3);
      ctx.fillStyle = "#f2f6fa"; ctx.fillRect(20, 8, 4, 4);
    });
    this.moon = new THREE.Mesh(
      new THREE.PlaneGeometry(13, 13),
      new THREE.MeshBasicMaterial({ map: moonTex, fog: false, transparent: true }),
    );
    this.scene.add(this.moon);

    // звёзды
    const starCount = 320;
    const sp = new Float32Array(starCount * 3);
    const cx = this.world.sx / 2, cz = this.world.sz / 2;
    for (let i = 0; i < starCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const e = Math.random() * Math.PI * 0.48 + 0.06;
      const R = 175;
      sp[i * 3] = cx + Math.cos(a) * Math.cos(e) * R;
      sp[i * 3 + 1] = 10 + Math.sin(e) * R;
      sp[i * 3 + 2] = cz + Math.sin(a) * Math.cos(e) * R;
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute("position", new THREE.BufferAttribute(sp, 3));
    this.stars = new THREE.Points(
      sg,
      new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0, fog: false }),
    );
    this.stars.frustumCulled = false;
    this.scene.add(this.stars);

    // облака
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

  private currentBlockId(): number | null {
    if (this.config.mode === "creative") {
      const id = this.hotbarIds[this.slot];
      return BLOCKS[id] ? id : null;
    }
    const s = this.inv.hotbar[this.slot];
    // с инструментом или бронёй в руке блока нет
    if (!s || isTool(s.id) || isArmor(s.id) || !BLOCKS[s.id]) return null;
    return s.id;
  }

  private setHandBlock() {
    const id = this.currentBlockId();
    if (id == null) {
      this.handMesh.visible = false;
      return;
    }
    this.handMesh.visible = true;
    const def = BLOCKS[id];
    let tex = this.handTextures.get(id);
    if (!tex) {
      tex = new THREE.CanvasTexture(getTileCanvas(def.tiles[2]));
      tex.magFilter = THREE.NearestFilter;
      tex.minFilter = THREE.NearestFilter;
      tex.generateMipmaps = false;
      tex.colorSpace = THREE.SRGBColorSpace;
      this.handTextures.set(id, tex);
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

  /** свет расходится на B блоков за границу чанка — перестраиваем 3×3 */
  private rebuildAt(x: number, z: number) {
    const cx = x >> 4;
    const cz = z >> 4;
    const ccx = this.world.sx / CHUNK;
    const ccz = this.world.sz / CHUNK;
    for (let dx = -1; dx <= 1; dx++)
      for (let dz = -1; dz <= 1; dz++) {
        const nx = cx + dx;
        const nz = cz + dz;
        if (nx >= 0 && nz >= 0 && nx < ccx && nz < ccz) this.rebuildChunk(nx, nz);
      }
  }

  private setBlock(x: number, y: number, z: number, id: number) {
    this.world.set(x, y, z, id);
    this.world.recomputeColumn(x, z);
    this.rebuildAt(x, z);
  }

  // ---------- инвентарь (публичное API для UI) ----------
  private emitInv() {
    const recipe = this.inv.grid.some((s) => s) ? matchRecipe(this.inv.grid, this.gridSize) : null;
    this.cb.onInventory({
      mode: this.config.mode,
      hotbar: this.inv.hotbar.map((s) => (s ? { ...s } : null)),
      main: this.inv.main.map((s) => (s ? { ...s } : null)),
      grid: this.inv.grid.map((s) => (s ? { ...s } : null)),
      gridSize: this.gridSize,
      result: recipe ? { ...recipe.out } : null,
      cursor: this.inv.cursor ? { ...this.inv.cursor } : null,
      hotbarIds: [...this.hotbarIds],
      selected: this.slot,
      armor: this.inv.armor.map((s) => (s ? { ...s } : null)),
      armorPoints: this.armorPoints(),
    });
  }

  /** Очки надетой брони (только целой) */
  private armorPoints(): number {
    let p = 0;
    for (const s of this.inv.armor) if (s && (s.dur ?? 0) > 0) p += ARMOR_POINTS[s.id] ?? 0;
    return p;
  }

  /** Инструмент в руке (null — голые руки) */
  private heldTool(): Tool | null {
    if (this.config.mode === "creative") return null;
    const s = this.inv.hotbar[this.slot];
    if (!s) return null;
    return parseTool(s.id);
  }

  invClick(i: number, right: boolean) {
    this.inv.click(i, right);
    this.emitInv();
    this.setHandBlock();
  }

  invCraftTake() {
    const recipe = matchRecipe(this.inv.grid, this.gridSize);
    if (!recipe) return;
    if (this.inv.craftTake(recipe.out, this.gridSize, recipe)) {
      this.audio.craft();
      this.emitInv();
    } else {
      this.audio.deny();
    }
  }

  setCraftSize(n: 2 | 3) {
    this.gridSize = n;
    this.inv.setGridSize(n);
    this.emitInv();
  }

  /** креатив: выбрать блок в текущий слот хотбара */
  creativePick(id: number) {
    this.hotbarIds[this.slot] = id;
    this.setHandBlock();
    this.emitInv();
  }

  selectSlot(i: number) {
    this.setSlot(i);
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
    this.lmbHeld = false;
    if (this.mining) this.setMining(null);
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
    this.jumpBufferT = 0;
    this.coyoteT = 0;
    this.landDip = 0;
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
    this.lmbHeld = false;
    if (this.mining) this.setMining(null);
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
    if (e.button === 0) {
      if (!this.locked) {
        this.drag.active = true;
        this.drag.moved = 0;
      }
      if (this.config.mode === "creative") {
        // в креативе блок ломается мгновенно по клику
        if (this.locked || this.drag.moved < 8) this.breakInstant();
      } else {
        this.lmbHeld = true; // выживание: копать удержанием
      }
      return;
    }
    if (e.button === 2) this.placeBlock();
  };

  private onMouseUp = (e: MouseEvent) => {
    if (e.button !== 0) return;
    this.lmbHeld = false;
    this.setMining(null);
    if (!this.locked && this.drag.active) {
      this.drag.active = false;
      if (this.drag.moved < 8 && !this.paused && !this.dead && this.config.mode === "creative") {
        this.breakInstant();
      }
    }
  };

  private onWheel = (e: WheelEvent) => {
    if (this.paused) return;
    const d = e.deltaY > 0 ? 1 : -1;
    this.setSlot((this.slot + d + 9) % 9);
  };

  private onKeyDown = (e: KeyboardEvent) => {
    if (e.code === "Space") e.preventDefault();
    if (this.paused) return;
    this.keys.add(e.code);
    if (e.code === "Space" && !e.repeat) this.jumpBufferT = 0.14;
    if (e.code.startsWith("Digit")) {
      const n = parseInt(e.code.slice(5), 10);
      if (n >= 1 && n <= 9) this.setSlot(n - 1);
    }
    if (e.code === "KeyF" && this.config.mode === "creative") {
      this.flying = !this.flying;
      this.vel.y = 0;
    }
    if (e.code === "KeyM") {
      const on = this.audio.toggleMusic();
      this.cb.onToast?.(on ? "Музыка: вкл" : "Музыка: выкл");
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
    this.emitInv();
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

  /** Креатив: мгновенное разрушение по клику */
  private breakInstant() {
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

  private setMining(m: { x: number; y: number; z: number; id: number; t: number; need: number } | null) {
    this.mining = m;
    this.crackMesh.visible = false;
  }

  /** Износ инструмента в руке */
  private wearTool() {
    const tool = this.heldTool();
    const s = this.inv.hotbar[this.slot];
    if (!tool || !s) return;
    s.dur = (s.dur ?? 1) - 1;
    if (s.dur <= 0) {
      this.inv.hotbar[this.slot] = null;
      this.audio.toolBreak();
      this.cb.onToast?.(`${itemTitle(s.id)} — сломался!`);
      this.emitInv();
      this.setHandBlock();
    }
  }

  /** Блок доломан: дроп с учётом инструмента */
  private finishBreak(hit: { x: number; y: number; z: number; id: number }) {
    const def = BLOCKS[hit.id];
    this.setBlock(hit.x, hit.y, hit.z, AIR);
    this.spawnBurst(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5, def.tiles[2]);
    this.audio.breakSound(def.sound);
    this.swingT = 1;
    this.recoilT = 1;
    if (this.config.mode === "survival") {
      const tool = this.heldTool();
      if (canHarvest(def.minPick, tool)) {
        const drop = dropFor(hit.id);
        if (drop != null) this.spawnItem(hit.x + 0.5, hit.y + 0.4, hit.z + 0.5, drop);
        if (tool) this.wearTool();
      } else if (def.minPick > 0) {
        this.cb.onToast?.("Нужна кирка — блок рассыпался");
      }
    }
  }

  /** Копание удержанием ЛКМ (только выживание) */
  private updateMining(dt: number) {
    const active =
      this.lmbHeld && !this.paused && !this.dead &&
      !(this.drag.active && this.drag.moved > 8);
    if (!active || this.config.mode === "creative") {
      if (this.mining) this.setMining(null);
      return;
    }
    const hit = this.raycast(6);
    if (!hit) { this.setMining(null); return; }
    const def = BLOCKS[hit.id];
    if (!def || !def.breakable) { this.setMining(null); return; }

    const m = this.mining;
    if (!m || m.x !== hit.x || m.y !== hit.y || m.z !== hit.z || m.id !== hit.id) {
      const need = breakTime(def, this.heldTool());
      this.setMining({ x: hit.x, y: hit.y, z: hit.z, id: hit.id, t: 0, need: Math.max(0.08, need) });
    }
    const cur = this.mining!;
    cur.t += dt;

    // звук и взмах руки
    this.digTickT -= dt;
    if (this.digTickT <= 0) {
      this.digTickT = 0.15;
      this.audio.digTick(def.sound);
      this.swingT = Math.max(this.swingT, 0.6);
    }

    // трещины
    const frac = Math.min(1, cur.t / cur.need);
    this.crackMesh.visible = true;
    this.crackMesh.position.set(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);
    this.crackMat.map = this.crackTexs[Math.min(4, Math.floor(frac * 5))];

    if (frac >= 1) {
      this.finishBreak(hit);
      this.setMining(null);
    }
  }

  private placeBlock() {
    if (this.dead) return;
    const hit = this.raycast(6);
    if (!hit) return;
    // взаимодействие с верстаком
    if (hit.id === CRAFTING_TABLE) {
      this.swingT = 1;
      this.cb.onBench();
      return;
    }
    const id = this.currentBlockId();
    if (id == null) {
      this.audio.deny();
      return;
    }
    this.swingT = 1;
    const { px, py, pz } = hit;
    if (!this.world.inBounds(px, py, pz)) return;
    const cur = this.world.get(px, py, pz);
    if (cur !== AIR && cur !== WATER) return;
    // не ставим твёрдый блок внутрь игрока
    const minX = this.pos.x - 0.3, maxX = this.pos.x + 0.3;
    const minY = this.pos.y, maxY = this.pos.y + 1.8;
    const minZ = this.pos.z - 0.3, maxZ = this.pos.z + 0.3;
    if (px + 1 > minX && px < maxX && py + 1 > minY && py < maxY && pz + 1 > minZ && pz < maxZ) {
      if (BLOCKS[id].solid) return;
    }
    this.setBlock(px, py, pz, id);
    this.audio.place();
    if (this.config.mode === "survival") {
      this.inv.consumeHotbar(this.slot);
      this.emitInv();
      this.setHandBlock();
    }
  }

  // ---------- дроп предметов ----------
  private itemMat(id: number): THREE.MeshBasicMaterial {
    let m = this.itemMats.get(id);
    if (!m) {
      let tex = this.itemTexs.get(id);
      if (!tex) {
        tex = new THREE.CanvasTexture(getTileCanvas(BLOCKS[id].tiles[2]));
        tex.magFilter = THREE.NearestFilter;
        tex.minFilter = THREE.NearestFilter;
        tex.generateMipmaps = false;
        tex.colorSpace = THREE.SRGBColorSpace;
        this.itemTexs.set(id, tex);
      }
      m = new THREE.MeshBasicMaterial({ map: tex, alphaTest: 0.4 });
      this.itemMats.set(id, m);
    }
    return m;
  }

  private spawnItem(x: number, y: number, z: number, id: number) {
    if (this.items.length >= MAX_ITEMS) {
      const old = this.items.shift()!;
      this.scene.remove(old.mesh);
    }
    const mesh = new THREE.Mesh(this.itemGeo, this.itemMat(id));
    mesh.position.set(x, y, z);
    this.scene.add(mesh);
    this.items.push({
      mesh, id,
      vx: (Math.random() - 0.5) * 2.6,
      vy: 2.6 + Math.random() * 1.6,
      vz: (Math.random() - 0.5) * 2.6,
      age: 0,
      phase: Math.random() * Math.PI * 2,
    });
  }

  private solidAtPoint(x: number, y: number, z: number) {
    return !!BLOCKS[this.world.get(Math.floor(x), Math.floor(y), Math.floor(z))]?.solid;
  }

  private updateItems(dt: number) {
    const pcx = this.pos.x, pcy = this.pos.y + 0.9, pcz = this.pos.z;
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      it.age += dt;
      const m = it.mesh.position;
      const dx = pcx - m.x, dy = pcy - m.y, dz = pcz - m.z;
      const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);

      if (it.age > 0.35 && dist < 1.15 && !this.dead) {
        const left = this.inv.give(it.id, 1);
        if (left === 0) {
          this.scene.remove(it.mesh);
          this.items.splice(i, 1);
          this.audio.pickup();
          this.emitInv();
          this.setHandBlock();
          continue;
        }
      } else if (it.age > 0.35 && dist < 3.2 && !this.dead) {
        const pull = 34 * dt * (1 - dist / 3.2);
        it.vx += (dx / dist) * pull;
        it.vy += (dy / dist) * pull * 0.7;
        it.vz += (dz / dist) * pull;
      }

      it.vy -= 20 * dt;
      it.vy = Math.max(it.vy, -24);
      it.vx *= 1 - Math.min(1, 2.4 * dt);
      it.vz *= 1 - Math.min(1, 2.4 * dt);

      // простая коллизия
      let nx = m.x + it.vx * dt;
      if (!this.solidAtPoint(nx + Math.sign(it.vx) * 0.16, m.y, m.z)) m.x = nx;
      else it.vx = 0;
      let nz = m.z + it.vz * dt;
      if (!this.solidAtPoint(m.x, m.y, nz + Math.sign(it.vz) * 0.16)) m.z = nz;
      else it.vz = 0;
      const ny = m.y + it.vy * dt;
      if (it.vy < 0 && this.solidAtPoint(m.x, ny - 0.16, m.z)) {
        m.y = Math.floor(ny - 0.16) + 1 + 0.16;
        it.vy = 0;
      } else {
        m.y = ny;
      }
      if (m.y < -24) { this.scene.remove(it.mesh); this.items.splice(i, 1); continue; }

      m.y += Math.sin(it.age * 2.6 + it.phase) * 0.0012;
      it.mesh.rotation.y += dt * 2.4;
      if (it.age > 120) { this.scene.remove(it.mesh); this.items.splice(i, 1); }
    }
  }

  // ---------- частицы ----------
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
        x: x + Math.cos(a) * 0.3, y, z: z + Math.sin(a) * 0.3,
        vx: Math.cos(a) * sp, vy: 2.4 + Math.random() * 3.2, vz: Math.sin(a) * sp,
        life: 0, max: 0.5 + Math.random() * 0.3,
        r: 0.45, g: 0.62, b: 0.95,
      });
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
      life: 0, max: 0.7 + Math.random() * 0.5,
      r: 0.55, g: 0.72, b: 1.0,
    });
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

    // броня поглощает часть урона (1 очко = 4%) и изнашивается
    const pts = this.armorPoints();
    let dmg = n;
    if (pts > 0 && cause !== "drown") {
      dmg = Math.max(1, Math.round(n * (1 - Math.min(0.8, pts * 0.04))));
      let broke = false;
      for (let i = 0; i < this.inv.armor.length; i++) {
        const s = this.inv.armor[i];
        if (!s) continue;
        s.dur = (s.dur ?? 0) - n;
        if (s.dur <= 0) {
          this.inv.armor[i] = null;
          broke = true;
        }
      }
      if (broke) {
        this.audio.toolBreak();
        this.cb.onToast?.("Броня разрушилась!");
      }
      this.emitInv();
    }

    this.health = Math.max(0, this.health - dmg);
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
    this.jumpBufferT = Math.max(0, this.jumpBufferT - dt);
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

    const sprint = k.has("ControlLeft") || k.has("ControlRight");
    const creativeFly = this.config.mode === "creative" && this.flying;
    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    let wx = -sin * f + cos * r;
    let wz = -cos * f - sin * r;
    const wlen = Math.hypot(wx, wz);
    if (wlen > 1) { wx /= wlen; wz /= wlen; }

    if (creativeFly) {
      const speed = sprint ? 17 : 10;
      const cp = Math.cos(this.pitch);
      const spn = Math.sin(this.pitch);
      let vy = -spn * f;
      if (space) vy += 1;
      if (k.has("ShiftLeft") || k.has("ShiftRight")) vy -= 1;
      const tx = wx * cp, tz = wz * cp;
      const tl = Math.hypot(tx, vy, tz) || 1;
      const s2 = Math.min(tl, 1) * speed;
      const ap = Math.min(1, 9 * dt);
      this.vel.x += ((tx / tl) * s2 - this.vel.x) * ap;
      this.vel.z += ((tz / tl) * s2 - this.vel.z) * ap;
      this.vel.y += ((vy / tl) * s2 - this.vel.y) * ap;
    } else if (inWater) {
      const speed = sprint ? 4.8 : 3.4;
      const ap = Math.min(1, 6.5 * dt);
      this.vel.x += (wx * speed - this.vel.x) * ap;
      this.vel.z += (wz * speed - this.vel.z) * ap;
      const topW = this.world.topWater(fx, fz);
      const surface = topW >= 0 ? topW + 0.9 : -999;
      const depth = surface - this.pos.y;
      const headId2 = this.world.get(fx, Math.floor(this.pos.y + 1.5), fz);
      let targetY: number;
      if (space) targetY = headId2 === WATER ? 3.6 : 6.4;
      else if (depth > 1.15) targetY = -1.7;
      else targetY = 2.3;
      this.vel.y += (targetY - this.vel.y) * Math.min(1, (space && headId2 !== WATER ? 14 : 5.5) * dt);
      this.vel.y = Math.max(-3.4, Math.min(this.vel.y, 6.6));
    } else {
      const speed = sprint ? 6.3 : 4.35;
      if (wlen > 0.01) {
        const ap = Math.min(1, (this.onGround ? 16 : 4.2) * dt);
        this.vel.x += (wx * speed - this.vel.x) * ap;
        this.vel.z += (wz * speed - this.vel.z) * ap;
      } else {
        const fr = Math.min(1, (this.onGround ? 13 : 0.5) * dt);
        this.vel.x -= this.vel.x * fr;
        this.vel.z -= this.vel.z * fr;
      }
      this.vel.y -= 27 * dt;
      this.vel.y = Math.max(this.vel.y, -46);
      this.coyoteT = this.onGround ? 0.1 : Math.max(0, this.coyoteT - dt);
      if (this.jumpBufferT > 0 && this.coyoteT > 0) {
        this.vel.y = 8.7;
        this.jumpBufferT = 0;
        this.coyoteT = 0;
      }
    }

    const impactV = this.vel.y;
    const wasGround = this.onGround;
    this.onGround = false;
    this.collideAxis("x", this.vel.x * dt);
    this.collideAxis("z", this.vel.z * dt);
    this.collideAxis("y", this.vel.y * dt);

    // границы мира
    this.pos.x = Math.max(0.31, Math.min(this.world.sx - 0.31, this.pos.x));
    this.pos.z = Math.max(0.31, Math.min(this.world.sz - 0.31, this.pos.z));

    if (this.onGround && !wasGround && impactV < -8) {
      this.landDip = Math.min(1, -impactV / 26);
    }

    // урон от падения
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

    // всплески
    const feetInWaterNow = feetId === WATER;
    if (!this.wasFeetInWater && feetInWaterNow && this.vel.y < -5) {
      this.spawnSplash(this.pos.x, this.pos.y + 0.4, this.pos.z);
      this.audio.splash();
    }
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

    // регенерация
    if (this.config.mode === "survival" && this.health > 0 && this.health < MAX_HEALTH) {
      this.regenT += dt;
      if (this.regenT > 5) {
        this.regenT = 0;
        this.health = Math.min(MAX_HEALTH, this.health + 1);
      }
    }
    this.dmgCd = Math.max(0, this.dmgCd - dt);

    // шаги и покачивание
    const moving = wlen > 0.01;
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

  // ---------- день и ночь ----------
  private updateSky(dt: number) {
    const t = (this.elapsed / DAY_LEN) % 1;
    const ang = (t - 0.25) * Math.PI * 2;
    const elev = Math.cos(ang);
    let dl = clamp01((elev + 0.06) / 0.42);
    dl = dl * dl * (3 - 2 * dl);
    this.daylight = dl;

    const cx = this.world.sx / 2, cz = this.world.sz / 2;
    this.sun.position.set(cx + Math.sin(ang) * 130, 24 + elev * 105, cz + 45);
    this.sun.quaternion.copy(this.camera.quaternion);
    (this.sun.material as THREE.MeshBasicMaterial).opacity = clamp01((elev + 0.12) * 2.2);
    this.moon.position.set(cx - Math.sin(ang) * 130, 24 - elev * 105, cz + 45);
    this.moon.quaternion.copy(this.camera.quaternion);
    (this.moon.material as THREE.MeshBasicMaterial).opacity = clamp01((-elev + 0.12) * 2.2);
    (this.stars.material as THREE.PointsMaterial).opacity = (1 - dl) * 0.9;

    // небо: ночь → закат → день
    this.skyCol.setRGB(0.047 + 0.577 * dl, 0.071 + 0.705 * dl, 0.188 + 0.722 * dl);
    const dusk = Math.sin(clamp01(dl) * Math.PI);
    if (dusk > 0.02) this.skyCol.lerp(this.duskCol, dusk * 0.22);

    // общий тон материалов (ночью мир темнее и синее)
    this.matTint.setRGB(0.45 + 0.55 * dl, 0.48 + 0.52 * dl, 0.62 + 0.38 * dl);
    this.matSolid.color.copy(this.matTint);
    this.matCutout.color.copy(this.matTint);
    this.matTrans.color.copy(this.matTint);

    // облака ночью темнее
    (this.clouds.material as THREE.MeshBasicMaterial).opacity = 0.35 + 0.43 * dl;

    this.cloudTex.offset.x += dt * 0.0035;
    this.cloudTex.offset.y += dt * 0.0012;
  }

  // ---------- главный цикл ----------
  private loop = () => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);
    const now = performance.now();
    const dt = Math.min(0.05, (now - this.lastT) / 1000);
    this.lastT = now;

    if (this.paused) {
      return;
    }

    this.elapsed += dt;
    this.hurtT = Math.max(0, this.hurtT - dt * 2.2);

    this.updatePlayer(dt);
    this.updateMining(dt);
    this.updateItems(dt);
    this.updateParticles(dt);
    this.updateSky(dt);
    this.audio.update();

    // камера
    this.recoilT = Math.max(0, this.recoilT - dt * 5);
    this.landDip = Math.max(0, this.landDip - dt * 3.2);
    const bobY = this.onGround ? Math.sin(this.bobPhase * 2) * 0.045 : 0;
    this.camera.position.set(this.pos.x, this.pos.y + 1.62 + bobY - this.landDip * 0.1, this.pos.z);
    this.camera.rotation.set(
      this.pitch + Math.sin(this.recoilT * Math.PI) * 0.045 - this.landDip * 0.08,
      this.yaw,
      0,
    );

    // рука
    this.swingT = Math.max(0, this.swingT - dt * 4.2);
    this.handMesh.rotation.x = 0.12 - Math.sin(this.swingT * Math.PI) * 1.05;
    this.handMesh.position.y = -0.52 + Math.sin(this.bobPhase * 2) * 0.014;
    this.handMesh.position.x = 0.55 + Math.cos(this.bobPhase) * 0.01;

    // подсветка цели
    const hit = this.raycast(6);
    if (hit && !this.dead) {
      this.highlight.visible = true;
      this.highlight.position.set(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);
    } else {
      this.highlight.visible = false;
    }

    // туман и фон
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
      fog.color.copy(this.skyCol); fog.near = 40; fog.far = 128;
      (this.scene.background as THREE.Color).copy(this.skyCol);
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
    if (this.hudTimer >= 0.12) {
      this.hudTimer = 0;
      this.emitHud(underwater);
    }
  };

  /** Снимок мира и игрока для сохранения */
  collectSave(): { blocks: Uint8Array; player: PlayerSave; inv: InvSave } {
    return {
      blocks: this.world.data,
      player: {
        x: this.pos.x, y: this.pos.y, z: this.pos.z,
        yaw: this.yaw, pitch: this.pitch,
        health: this.health, air: this.air,
        flying: this.flying, slot: this.slot,
      },
      inv: {
        hotbar: this.inv.hotbar.map((s) => (s ? { ...s } : null)),
        main: this.inv.main.map((s) => (s ? { ...s } : null)),
        grid: this.inv.grid.map((s) => (s ? { ...s } : null)),
        gridSize: this.gridSize,
        hotbarIds: [...this.hotbarIds],
        armor: this.inv.armor.map((s) => (s ? { ...s } : null)),
      },
    };
  }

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
      daylight: this.daylight,
      armorPoints: this.armorPoints(),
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
    this.items.length = 0;
    this.itemGeo.dispose();
    for (const m of this.itemMats.values()) m.dispose();
    for (const t of this.itemTexs.values()) t.dispose();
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
