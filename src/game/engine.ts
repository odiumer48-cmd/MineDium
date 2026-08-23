import * as THREE from "three";
import { CHUNK, SEA_LEVEL, World } from "./world";
import {
  AIR, BLOCKS, CRAFTING_TABLE, DOOR_BOT, DOOR_BOT_O, DOOR_TOP, DOOR_TOP_O,
  FURNACE, isDoor, LEAVES, SAND, SANDSTONE, SNOW, SPRUCE_LEAVES, WATER, clampRenderDist,
  type GameMode, type WorldConfig,
} from "./blocks";
import { MobManager } from "./mobs";
import { FishManager } from "./fish";
import { buildChunkMeshes } from "./mesher";
import { getAtlasCanvas, getCrackCanvas, getTileCanvas, sampleTileColors, ATLAS_COLS, ATLAS_ROWS } from "./textures";
import { getSkinCanvas } from "./skin";
import { buildSkinnedPlayer, buildFirstPersonArm } from "./skinmodel";
import type { Settings } from "./settings";
import { GameAudio } from "./audio";
import {
  Inventory, matchRecipe, dropFor, CREATIVE_DEFAULT,
  breakTime, canHarvest, isTool, isFood, FOOD_VALUE, APPLE, itemIcon, isArmor, parseTool, ARMOR_POINTS, itemTitle,
  SMELT, SMELT_TIME, FUEL_TIME, isFuel, STACK_MAX, ENDER_PEARL, ELYTRA,
  type Slot, type Stack, type Tool,
} from "./inventory";
import type { InvSave, PlayerSave, RestoreData } from "./save";
import { NetSession, type NetMsg } from "./net";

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
  /** сытость 0..20 */
  hunger: number;
  /** 0 от первого · 1 спереди · 2 сзади */
  camMode: number;
}

export interface HotbarCell {
  id: number;
  count: number | null;
  /** прочность инструмента (если есть) */
  dur?: number;
  maxDur?: number;
}

export interface FurnaceState {
  x: number; y: number; z: number;
  input: Slot;
  fuel: Slot;
  out: Slot;
  /** оставшееся время горения топлива */
  burn: number;
  /** полное время горения текущей порции топлива */
  burnMax: number;
  /** прогресс плавки 0..SMELT_TIME */
  progress: number;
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
  /** открытая печь (если есть) */
  furnace?: {
    input: Slot; fuel: Slot; out: Slot;
    burn01: number; progress01: number;
    active: boolean;
  };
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
  /** игрок ткнул ПКМ по печи */
  onFurnace: () => void;
  /** сетевая игра */
  onChat?: (e: ChatEntryData) => void;
  /** собеседник печатает */
  onTyping?: (peerName: string) => void;
  onNetOpen?: (peerName: string) => void;
  onNetClose?: () => void;
}

export type ChatKind = "me" | "peer" | "system" | "alert";
export interface ChatEntryData {
  kind: ChatKind;
  who: string;
  text: string;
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
const MAX_HUNGER = 20;
const DAY_LEN = 240;

const DEATH_CAUSES: Record<string, string> = {
  drown: "Вы утонули",
  fall: "Вы разбились при падении",
  void: "Вы выпали из мира",
  mob: "Вас убил моб",
  starve: "Вы умерли от голода",
};

export const CAM_MODE_NAMES = ["От первого лица", "От третьего (спереди)", "От третьего (сзади)", "Зум"];

/** «Стив» со скином — вид от третьего лица и удалённые игроки */
function buildSteveModel(tex: THREE.Texture): { group: THREE.Group; legs: THREE.Object3D[]; arms: THREE.Object3D[] } {
  return buildSkinnedPlayer(tex);
}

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
  /** чанки, для которых уже построены меши */
  private builtChunks = new Set<string>();
  private chunkQueue: { key: string; cx: number; cz: number; d: number }[] = [];
  private queueT = 0;
  private lastStreamX = 1e9;
  private lastStreamZ = 1e9;
  /** дальность прорисовки/генерации в чанках */
  private renderDist = 8;
  private poiT = 0;
  private matSolid: THREE.MeshBasicMaterial;
  private matCutout: THREE.MeshBasicMaterial;
  private matTrans: THREE.MeshBasicMaterial;
  private waterMat!: THREE.ShaderMaterial;
  private atlasTex: THREE.Texture;
  private skinTex!: THREE.Texture;
  private audio = new GameAudio();
  // настройки
  private baseFov = 74;
  private sensitivity = 1;
  private viewBobbing = true;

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

  // печи: ключ "x,y,z"
  private furnaces = new Map<string, FurnaceState>();
  private openFurnaceKey: string | null = null;
  private furnaceSndT = 0;
  private furnaceGlowOn = false;
  private furnaceGlowDirty = false;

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
  /** тряска камеры после взрыва */
  private shakeT = 0;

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
  private meleeCd = 0;
  private typing = false;

  // сеть
  private net: NetSession | null = null;
  private netName = "Игрок";
  private netT = 0;
  private remoteApply = false;
  private peerName = "Гость";
  private lastTypingSent = -10;
  /** смещение игровых суток (команда /time) */
  private timeOffset = 0;
  private remote: {
    model: THREE.Group;
    legs: THREE.Object3D[];
    arms: THREE.Object3D[];
    x: number; y: number; z: number; yaw: number;
    phase: number; moving: boolean;
  } | null = null;

  // камера и зум
  private camMode = 0;
  private zoomHeld = false;
  private playerModel!: THREE.Group;
  private playerParts!: { legs: THREE.Object3D[]; arms: THREE.Object3D[] };
  private playerElytra: THREE.Object3D | null = null;
  private gliding = false;

  // эндер-жемчуг
  private pearls: { mesh: THREE.Mesh; vel: THREE.Vector3; life: number }[] = [];
  private pearlGeo = new THREE.BoxGeometry(0.28, 0.28, 0.28);
  private pearlMat = new THREE.MeshBasicMaterial({ color: 0x9a5fd6 });

  // скин игрока
  private skinCanvas: HTMLCanvasElement | null = null;

  // мобы
  private mobMgr!: MobManager;
  private fishMgr!: FishManager;

  // еда и голод
  private hunger = MAX_HUNGER;
  private saturation = MAX_HUNGER;
  private starveT = 0;
  private eatingT = 0;
  private eatTickT = 0;
  private rmbHeld = false;
  private handFood!: THREE.Mesh;
  private handFoodTexs = new Map<number, THREE.Texture>();

  // эффекты
  private highlight: THREE.LineSegments;
  private particles: Particle[] = [];
  private pGeo: THREE.BufferGeometry;
  private pPos: Float32Array;
  private pCol: Float32Array;
  private clouds!: THREE.Group;
  private cloudMat!: THREE.MeshBasicMaterial;
  private cloudPuffs: { mesh: THREE.Mesh; vx: number; vz: number }[] = [];
  private sun!: THREE.Mesh;
  private moon!: THREE.Mesh;
  private stars!: THREE.Points;
  private skyCol = new THREE.Color(SKY);
  private matTint = new THREE.Color(0xffffff);
  private duskCol = new THREE.Color(0.9, 0.55, 0.32);
  private daylight = 1;
  private handGroup = new THREE.Group();
  private armGroup = new THREE.Group();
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

  constructor(
    canvas: HTMLCanvasElement,
    cb: EngineCallbacks,
    config: WorldConfig,
    restore?: RestoreData,
    net?: NetSession | null,
    netName?: string,
  ) {
    this.canvas = canvas;
    this.cb = cb;
    this.config = config;
    this.net = net ?? null;
    if (netName) this.netName = netName;
    this.renderDist = clampRenderDist(config.renderDist);
    if (config.mode === "creative") this.flying = true;

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);

    const viewFar = this.renderDist * 16 + 120;
    this.camera = new THREE.PerspectiveCamera(74, window.innerWidth / window.innerHeight, 0.08, viewFar);
    this.camera.rotation.order = "YXZ";
    this.scene.add(this.camera);
    this.scene.background = new THREE.Color(SKY);
    this.scene.fog = new THREE.Fog(SKY, viewFar * 0.4, viewFar * 0.78);

    this.atlasTex = new THREE.CanvasTexture(getAtlasCanvas());
    this.atlasTex.magFilter = THREE.NearestFilter;
    this.atlasTex.minFilter = THREE.NearestFilter;
    this.atlasTex.generateMipmaps = false;
    this.atlasTex.colorSpace = THREE.SRGBColorSpace;
    this.matSolid = new THREE.MeshBasicMaterial({ map: this.atlasTex, vertexColors: true });
    this.matCutout = new THREE.MeshBasicMaterial({ map: this.atlasTex, vertexColors: true, alphaTest: 0.5 });
    this.matTrans = new THREE.MeshBasicMaterial({ map: this.atlasTex, vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide });

    // текстура скина игрока
    this.skinTex = new THREE.CanvasTexture(getSkinCanvas());
    this.skinTex.magFilter = THREE.NearestFilter;
    this.skinTex.minFilter = THREE.NearestFilter;
    this.skinTex.generateMipmaps = false;
    this.skinTex.colorSpace = THREE.SRGBColorSpace;

    // вода: отдельный шейдер — анимированная рябь на поверхности и дрейф текстуры
    this.waterMat = new THREE.ShaderMaterial({
      uniforms: {
        map: { value: this.atlasTex },
        uTime: { value: 0 },
        uTint: { value: new THREE.Color(0.42, 0.55, 0.95) },
        uOpacity: { value: 0.62 },
        uAtlas: { value: new THREE.Vector2(ATLAS_COLS, ATLAS_ROWS) },
      },
      vertexShader: `
        attribute float aTop;
        uniform float uTime;
        varying vec2 vUv;
        varying vec3 vColor;
        void main() {
          vUv = uv;
          vColor = color;
          vec3 p = position;
          p.y += aTop * (sin(position.x * 1.3 + uTime * 1.8) * 0.03 + cos(position.z * 1.1 + uTime * 1.4) * 0.03);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }
      `,
      fragmentShader: `
        uniform sampler2D map;
        uniform vec3 uTint;
        uniform float uOpacity;
        uniform float uTime;
        uniform vec2 uAtlas;
        varying vec2 vUv;
        varying vec3 vColor;
        void main() {
          vec2 grid = vUv * uAtlas;
          vec2 cell = floor(grid);
          vec2 f = fract(grid + uTime * vec2(0.3, 0.18));
          vec2 suv = (cell + f) / uAtlas;
          vec4 tex = texture2D(map, suv);
          gl_FragColor = vec4(tex.rgb * vColor * uTint, uOpacity);
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      vertexColors: true,
    });

    // мир: бесконечный, чанки догружаются по мере исследования
    this.world = new World(config.type, config.seed);
    if (restore) {
      this.world.applyEdits(restore.edits ?? []);
      if (restore.water) this.world.loadWater(restore.water);
      const p = restore.player;
      this.pos.set(p.x, p.y, p.z);
      this.spawnPos.copy(this.pos);
      this.yaw = p.yaw;
      this.pitch = p.pitch;
      this.health = p.health;
      this.air = p.air;
      this.hunger = typeof p.hunger === "number" ? p.hunger : MAX_HUNGER;
      this.saturation = this.hunger;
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
      // спавн — сухое место рядом с началом координат
      let sx = 8, sz = 8;
      outer: for (let r = 0; r < 48; r++) {
        for (let dx = -r; dx <= r; dx++) {
          for (let dz = -r; dz <= r; dz++) {
            const x = 8 + dx, z = 8 + dz;
            const top = this.world.topSolid(x, z);
            if (top > SEA_LEVEL + 1) { sx = x; sz = z; break outer; }
          }
        }
      }
      this.spawnPos.set(sx + 0.5, this.world.topSolid(sx, sz) + 1.02, sz + 0.5);
      this.pos.copy(this.spawnPos);
    }
    // стартовые чанки вокруг игрока — синхронно, остальное дотянется стримингом
    const pcx0 = Math.floor(this.pos.x / CHUNK);
    const pcz0 = Math.floor(this.pos.z / CHUNK);
    for (let dx = -3; dx <= 3; dx++)
      for (let dz = -3; dz <= 3; dz++) {
        this.rebuildChunk(pcx0 + dx, pcz0 + dz);
        this.builtChunks.add((pcx0 + dx) + "," + (pcz0 + dz));
      }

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
    this.buildPlayerModel();
    this.setHandBlock();

    // мобы
    this.mobMgr = new MobManager(this.scene);
    this.mobMgr.seed(this.world, this.pos);
    this.fishMgr = new FishManager(this.scene);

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

    // сетевая игра
    if (this.net) {
      const n = this.net;
      n.onOpen = () => {
        n.send({ t: "hello", name: this.netName });
        if (n.isHost) {
          n.send({
            t: "world",
            type: this.config.type,
            seed: this.config.seed,
            mode: this.config.mode,
            edits: this.world.serializeEdits(),
            spawn: [this.spawnPos.x, this.spawnPos.y, this.spawnPos.z],
          });
        }
      };
      n.onMsg = (m) => this.onNetMsg(m);
      n.onClose = () => this.cb.onNetClose?.();
      if (n.open) n.onOpen();
    }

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
      new THREE.PlaneGeometry(56, 56),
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
      new THREE.PlaneGeometry(40, 40),
      new THREE.MeshBasicMaterial({ map: moonTex, fog: false, transparent: true }),
    );
    this.scene.add(this.moon);

    // звёзды — сфера вокруг начала координат, каждый кадр вешается над камерой
    const starCount = 340;
    const sp = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const e = Math.random() * Math.PI * 0.47 + 0.06;
      const R = 468;
      sp[i * 3] = Math.cos(a) * Math.cos(e) * R;
      sp[i * 3 + 1] = Math.sin(e) * R;
      sp[i * 3 + 2] = Math.sin(a) * Math.cos(e) * R;
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute("position", new THREE.BufferAttribute(sp, 3));
    this.stars = new THREE.Points(
      sg,
      new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0, fog: false }),
    );
    this.stars.frustumCulled = false;
    this.scene.add(this.stars);

    // облака — объёмные «подушки» из коробок, высоко над миром (как в оригинале)
    this.clouds = new THREE.Group();
    const cloudMat = new THREE.MeshBasicMaterial({
      color: 0xffffff, transparent: true, opacity: 0.82, depthWrite: false, fog: false,
    });
    this.cloudMat = cloudMat;
    const rnd = (() => { let s = 7; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; })();
    for (let i = 0; i < 36; i++) {
      const w = 10 + rnd() * 22;
      const d = 8 + rnd() * 18;
      const h = 2.5 + rnd() * 2.5;
      const puff = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), cloudMat);
      const a = rnd() * Math.PI * 2;
      const r = 30 + rnd() * 230;
      puff.position.set(Math.cos(a) * r, 58 + rnd() * 10, Math.sin(a) * r);
      puff.rotation.y = rnd() * Math.PI;
      this.clouds.add(puff);
      this.cloudPuffs.push({ mesh: puff, vx: 1.1 + rnd() * 1.3, vz: 0.2 + rnd() * 0.5 });
    }
    this.scene.add(this.clouds);
  }

  // ---------- блок в руке ----------
  private buildHand() {
    // рука со скином — всегда видна, предмет держится в ней
    const arm = buildFirstPersonArm(this.skinTex);
    arm.position.set(0.58, -0.72, -0.62);
    arm.rotation.set(0.28, -0.5, 0.12);
    this.handGroup.add(arm);

    this.handMesh = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.34, 0.34));
    this.handMesh.position.set(0.55, -0.52, -0.85);
    this.handMesh.rotation.set(0.12, -0.55, 0);
    this.handGroup.add(this.handMesh);
    // еда в руке — плоская иконка
    this.handFood = new THREE.Mesh(
      new THREE.PlaneGeometry(0.42, 0.42),
      new THREE.MeshBasicMaterial({ transparent: true, alphaTest: 0.3, side: THREE.DoubleSide }),
    );
    this.handFood.position.set(0.5, -0.46, -0.8);
    this.handFood.rotation.set(0.1, -0.4, 0);
    this.handFood.visible = false;
    this.handGroup.add(this.handFood);
    this.camera.add(this.handGroup);
  }

  /** «Стив» со скином для вида от третьего лица */
  private buildPlayerModel() {
    const built = buildSkinnedPlayer(this.skinTex);
    const g = built.group;
    g.visible = false;
    this.scene.add(g);
    this.playerModel = g;
    this.playerParts = { legs: built.legs, arms: built.arms };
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
      // еда в руке (выживание)
      const s = this.inv.hotbar[this.slot];
      if (this.config.mode === "survival" && s && isFood(s.id)) {
        let tex = this.handFoodTexs.get(s.id);
        if (!tex) {
          const img = new Image();
          img.src = itemIcon(s.id);
          tex = new THREE.Texture(img);
          img.onload = () => { tex!.needsUpdate = true; };
          tex.magFilter = THREE.NearestFilter;
          tex.minFilter = THREE.NearestFilter;
          tex.colorSpace = THREE.SRGBColorSpace;
          this.handFoodTexs.set(s.id, tex);
        }
        (this.handFood.material as THREE.MeshBasicMaterial).map = tex;
        (this.handFood.material as THREE.MeshBasicMaterial).needsUpdate = true;
        this.handFood.visible = true;
      } else {
        this.handFood.visible = false;
      }
      return;
    }
    this.handFood.visible = false;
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
    add(geos.water, this.waterMat, 3);
    this.chunkMeshes.set(key, meshes);
  }

  /** свет расходится на B блоков за границу чанка — перестраиваем 3×3 */
  private rebuildAt(x: number, z: number) {
    const cx = x >> 4;
    const cz = z >> 4;
    for (let dx = -1; dx <= 1; dx++)
      for (let dz = -1; dz <= 1; dz++) {
        this.rebuildChunk(cx + dx, cz + dz);
      }
  }

  /** догрузка/выгрузка чанков вокруг игрока */
  private updateStreaming(dt: number) {
    const R = this.renderDist; // радиус прорисовки в чанках
    const pcx = Math.floor(this.pos.x / CHUNK);
    const pcz = Math.floor(this.pos.z / CHUNK);

    // пересобираем очередь, когда игрок сместился на чанк или по таймеру
    this.queueT -= dt;
    if (pcx !== this.lastStreamX || pcz !== this.lastStreamZ || this.queueT <= 0) {
      this.queueT = 0.5;
      this.lastStreamX = pcx;
      this.lastStreamZ = pcz;
      const q: { key: string; cx: number; cz: number; d: number }[] = [];
      for (let dx = -R; dx <= R; dx++)
        for (let dz = -R; dz <= R; dz++) {
          const cx = pcx + dx, cz = pcz + dz;
          const key = cx + "," + cz;
          if (this.builtChunks.has(key)) continue;
          q.push({ key, cx, cz, d: dx * dx + dz * dz });
        }
      q.sort((a, b) => a.d - b.d);
      this.chunkQueue = q;
    }

    // строим не больше 2 чанков за кадр, ближайшие первыми
    let budget = 2;
    while (budget > 0 && this.chunkQueue.length) {
      const c = this.chunkQueue.shift()!;
      if (this.builtChunks.has(c.key)) continue;
      this.rebuildChunk(c.cx, c.cz);
      this.builtChunks.add(c.key);
      budget--;
    }

    // выгружаем дальнее
    const unload = (R + 2) * (R + 2);
    for (const key of this.builtChunks) {
      const [cx, cz] = key.split(",").map(Number);
      const dx = cx - pcx, dz = cz - pcz;
      if (dx * dx + dz * dz > unload) {
        const meshes = this.chunkMeshes.get(key);
        if (meshes) {
          for (const m of meshes) { this.scene.remove(m); m.geometry.dispose(); }
          this.chunkMeshes.delete(key);
        }
        this.builtChunks.delete(key);
      }
    }
  }

  private setBlock(x: number, y: number, z: number, id: number) {
    if (this.net?.open && !this.remoteApply) this.net.send({ t: "blk", x, y, z, id });
    this.world.set(x, y, z, id);
    // блок заменил воду — забываем её уровень, чтобы не осталось «призрачной» высоты
    if (id !== WATER) this.world.removeWaterLevel(x, y, z);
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
      furnace: this.furnaceSnap(),
    });
  }

  private furnaceSnap(): InvSnapshot["furnace"] {
    if (!this.openFurnaceKey) return undefined;
    const f = this.furnaces.get(this.openFurnaceKey);
    if (!f) return undefined;
    return {
      input: f.input ? { ...f.input } : null,
      fuel: f.fuel ? { ...f.fuel } : null,
      out: f.out ? { ...f.out } : null,
      burn01: f.burnMax > 0 ? f.burn / f.burnMax : 0,
      progress01: f.progress / SMELT_TIME,
      active: f.burn > 0,
    };
  }

  private furnaceAt(x: number, y: number, z: number): FurnaceState {
    const key = `${x},${y},${z}`;
    let f = this.furnaces.get(key);
    if (!f) {
      f = { x, y, z, input: null, fuel: null, out: null, burn: 0, burnMax: 0, progress: 0 };
      this.furnaces.set(key, f);
    }
    return f;
  }

  /** Клик по слоту печи: 300 вход · 301 топливо · 302 выход */
  furnaceClick(slotIdx: number, right: boolean) {
    if (!this.openFurnaceKey) return;
    const f = this.furnaces.get(this.openFurnaceKey);
    if (!f) return;
    const fields = { 300: "input", 301: "fuel", 302: "out" } as const;
    const key = fields[slotIdx as 300 | 301 | 302];
    if (!key) return;
    if (key === "out") {
      // из выхода только забирать
      if (f.out) {
        const left = this.inv.give(f.out.id, f.out.n);
        if (left === 0) {
          f.out = null;
          this.audio.pickup();
        }
      }
      this.emitInv();
      this.setHandBlock();
      return;
    }
    // обмен с курсором
    const cur = this.inv.cursor;
    const cell = f[key];
    if (!cur) {
      // забрать из печи (ПКМ — половину)
      if (cell) {
        const take = right ? Math.ceil(cell.n / 2) : cell.n;
        this.inv.cursor = { id: cell.id, n: take };
        cell.n -= take;
        if (cell.n <= 0) f[key] = null;
      }
    } else {
      if (key === "fuel" && !isFuel(cur.id)) {
        this.audio.deny();
        return;
      }
      if (key === "input" && !SMELT[cur.id] && !(cur.id in SMELT)) {
        // кладём только то, что можно переплавить
        this.audio.deny();
        return;
      }
      if (cell && cell.id === cur.id) {
        const space = STACK_MAX - cell.n;
        const mv = Math.min(space, right ? 1 : cur.n);
        cell.n += mv;
        cur.n -= mv;
        if (cur.n <= 0) this.inv.cursor = null;
      } else if (!cell) {
        f[key] = { ...cur };
        this.inv.cursor = null;
      } else {
        // поменять местами
        f[key] = { ...cur };
        this.inv.cursor = { ...cell };
      }
    }
    this.emitInv();
    this.setHandBlock();
  }

  openFurnace(x: number, y: number, z: number) {
    this.furnaceAt(x, y, z);
    this.openFurnaceKey = `${x},${y},${z}`;
    this.emitInv();
    this.audio.chestOpen();
  }

  closeFurnace() {
    this.openFurnaceKey = null;
    this.emitInv();
  }

  /** Плавка во всех печах мира */
  private updateFurnaces(dt: number) {
    let anyBurning = false;
    for (const f of this.furnaces.values()) {
      const smeltable = f.input && SMELT[f.input.id];
      // поджигаем топливо, если есть что плавить
      if (f.burn <= 0 && smeltable && f.fuel && isFuel(f.fuel.id)) {
        f.burnMax = FUEL_TIME[f.fuel.id];
        f.burn = f.burnMax;
        f.fuel.n -= 1;
        if (f.fuel.n <= 0) f.fuel = null;
        this.emitInv();
      }
      if (f.burn > 0) {
        anyBurning = true;
        f.burn -= dt;
        if (smeltable) {
          f.progress += dt;
          if (f.progress >= SMELT_TIME) {
            f.progress = 0;
            const outId = SMELT[f.input!.id];
            f.input!.n -= 1;
            if (f.input!.n <= 0) f.input = null;
            if (f.out && f.out.id === outId) f.out.n += 1;
            else if (!f.out) f.out = { id: outId, n: 1 };
            this.audio.craft();
            this.emitInv();
          }
        } else {
          f.progress = 0;
        }
        // дым и треск у горящей печи (только рядом с игроком)
        const dx = f.x + 0.5 - this.pos.x, dy = f.y - this.pos.y, dz = f.z + 0.5 - this.pos.z;
        if (dx * dx + dy * dy + dz * dz < 24 * 24) {
          if (Math.random() < dt * 6) this.spawnSmoke(f.x + 0.5, f.y + 1.05, f.z + 0.5);
          this.furnaceSndT -= dt;
          if (this.furnaceSndT <= 0) {
            this.furnaceSndT = 0.5 + Math.random() * 0.6;
            this.audio.furnaceCrackle();
          }
        }
      }
    }
    // горящая печь светится ярче (пересобираем чанк при смене состояния)
    this.furnaceGlowDirty = anyBurning !== this.furnaceGlowOn;
    if (this.furnaceGlowDirty) {
      this.furnaceGlowOn = anyBurning;
      for (const f of this.furnaces.values()) this.rebuildAt(f.x, f.z);
    }
  }

  private spawnSmoke(x: number, y: number, z: number) {
    if (this.particles.length >= MAX_PARTICLES) this.particles.shift();
    this.particles.push({
      x: x + (Math.random() - 0.5) * 0.2,
      y,
      z: z + (Math.random() - 0.5) * 0.2,
      vx: (Math.random() - 0.5) * 0.3,
      vy: 0.8 + Math.random() * 0.5,
      vz: (Math.random() - 0.5) * 0.3,
      life: 0, max: 1.4,
      r: 0.55, g: 0.55, b: 0.58,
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
    this.rmbHeld = false;
    this.eatingT = 0;
    this.zoomHeld = false;
    if (this.mining) this.setMining(null);
    if (p) {
      try {
        document.exitPointerLock();
      } catch { /* игнорируем */ }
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
    this.hunger = MAX_HUNGER;
    this.saturation = MAX_HUNGER;
    this.starveT = 0;
    this.eatingT = 0;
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
    this.rmbHeld = false;
    this.eatingT = 0;
    if (this.mining) this.setMining(null);
    if (this.locked) this.audio.ensure();
    this.cb.onLock(this.locked);
  };

  private onMouseMove = (e: MouseEvent) => {
    if (this.paused || this.dead) return;
    // обзор — просто движением мыши: работает и с захватом курсора, и без него
    const sens = (this.locked ? 0.0023 : 0.003) * this.sensitivity;
    this.yaw -= e.movementX * sens;
    this.pitch = Math.max(-1.55, Math.min(1.55, this.pitch - e.movementY * sens));
  };

  private onMouseDown = (e: MouseEvent) => {
    if (this.paused || this.dead) return;
    if (e.button === 0) {
      if (this.config.mode === "creative") this.breakInstant();
      else this.lmbHeld = true; // выживание: копать удержанием
      return;
    }
    if (e.button === 2) {
      this.rmbHeld = true;
      this.placeBlock();
    }
  };

  private onMouseUp = (e: MouseEvent) => {
    if (e.button === 2) {
      this.rmbHeld = false;
      this.eatingT = 0;
      return;
    }
    if (e.button !== 0) return;
    this.lmbHeld = false;
    this.setMining(null);
  };

  private onWheel = (e: WheelEvent) => {
    if (this.paused) return;
    const d = e.deltaY > 0 ? 1 : -1;
    this.setSlot((this.slot + d + 9) % 9);
  };

  private onKeyDown = (e: KeyboardEvent) => {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA") return; // печатаем в чате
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
    if (e.code === "KeyT" && !e.repeat) {
      this.camMode = (this.camMode + 1) % CAM_MODE_NAMES.length;
      this.cb.onToast?.(`Камера: ${CAM_MODE_NAMES[this.camMode]}`);
    }
    if (e.code === "KeyC") this.zoomHeld = true;
    if (e.code === "KeyQ" && !e.repeat) this.dropHeld();
    if (e.code === "KeyM") {
      const on = this.audio.toggleMusic();
      this.cb.onToast?.(on ? "Музыка: вкл" : "Музыка: выкл");
    }
    if (e.code === "KeyP") this.cb.onPauseRequest();
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
    if (e.code === "KeyC") this.zoomHeld = false;
  };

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
    this.floodWater(hit.x, hit.y, hit.z);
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
    this.floodWater(hit.x, hit.y, hit.z);
    this.spawnBurst(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5, def.tiles[2]);
    this.audio.breakSound(def.sound);
    this.swingT = 1;
    this.recoilT = 1;
    if (this.config.mode === "survival") {
      const tool = this.heldTool();
      if (canHarvest(def.minPick, tool)) {
        const drop = dropFor(hit.id);
        if (drop != null) this.spawnItem(hit.x + 0.5, hit.y + 0.4, hit.z + 0.5, drop);
        else if ((hit.id === LEAVES || hit.id === SPRUCE_LEAVES) && Math.random() < 0.09) {
          this.spawnItem(hit.x + 0.5, hit.y + 0.4, hit.z + 0.5, APPLE); // яблоко с листвы
        }
        if (tool) this.wearTool();
      } else if (def.minPick > 0) {
        this.cb.onToast?.("Нужна кирка — блок рассыпался");
      }
    }
  }

  /**
   * Физика воды как в оригинале: если сломать блок рядом с водой,
   * она затекает в освободившийся карман (BFS по связанному воздуху).
   */
  private floodWater(sx: number, sy: number, sz: number) {
    if (this.world.get(sx, sy, sz) !== AIR) return;
    this.spreadWater(sx, sy, sz);
  }

  /** Растекание воды: BFS с уровнями (исток 0, поток 1..7, водопад 8) */
  private spreadWater(sx: number, sy: number, sz: number) {
    const SIDE = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]] as const;
    const key = (x: number, y: number, z: number) => x + "," + y + "," + z;
    let found = false;
    let seedLv = 0;
    for (const [dx, dy, dz] of [[...SIDE[0]], [...SIDE[1]], [...SIDE[2]], [...SIDE[3]], [0, 1, 0]] as [number, number, number][]) {
      const nx = sx + dx, ny = sy + dy, nz = sz + dz;
      if (this.world.get(nx, ny, nz) === WATER) {
        found = true;
        seedLv = Math.max(seedLv, this.world.waterLevel(nx, ny, nz));
      }
    }
    if (!found) return;

    const MAX_FILL = 320;
    const levels = new Map<string, number>();
    const queue: [number, number, number, number][] = [];
    const dirty = new Set<string>();
    const place = (x: number, y: number, z: number, lv: number) => {
      this.world.set(x, y, z, WATER);
      this.world.setWaterLevel(x, y, z, lv);
      levels.set(key(x, y, z), lv);
      dirty.add((x >> 4) + "," + (z >> 4));
      if (this.net?.open && !this.remoteApply) this.net.send({ t: "blk", x, y, z, id: WATER });
    };

    const lv0 = Math.min(7, seedLv + 1);
    place(sx, sy, sz, lv0);
    queue.push([sx, sy, sz, lv0]);

    let qi = 0;
    while (qi < queue.length && levels.size < MAX_FILL) {
      const [x, y, z, lv] = queue[qi++];
      // вниз — водопад (полная высота, уровень не растёт)
      const dy = y - 1;
      if (dy >= 1 && this.world.get(x, dy, z) === AIR && !levels.has(key(x, dy, z))) {
        place(x, dy, z, 8);
        queue.push([x, dy, z, lv]);
      }
      if (lv >= 7) continue;
      for (const [dx, , dz] of SIDE) {
        const nx = x + dx, nz = z + dz;
        if (this.world.get(nx, y, nz) !== AIR || levels.has(key(nx, y, nz))) continue;
        place(nx, y, nz, lv + 1);
        queue.push([nx, y, nz, lv + 1]);
      }
    }

    for (const k of dirty) {
      const [cx, cz] = k.split(",").map(Number);
      this.rebuildAt(cx << 4, cz << 4);
    }
    this.audio.waterIn();
  }



  /** Копание удержанием ЛКМ (только выживание) */
  private updateMining(dt: number) {
    // ближний бой по мобам
    this.meleeCd = Math.max(0, this.meleeCd - dt);
    if (this.lmbHeld && !this.paused && !this.dead) {
      const dir = this.camera.getWorldDirection(new THREE.Vector3());
      const mob = this.mobMgr.hitTest(this.camera.position, dir, 3.8);
      if (mob) {
        this.setMining(null);
        this.swingT = Math.max(this.swingT, 1);
        this.recoilT = 1;
        if (this.meleeCd <= 0) {
          this.meleeCd = 0.4;
          const tool = this.heldTool();
          const dmg = tool && tool.kind === "sword" ? 3 + tool.tier * 2 : 1;
          this.mobMgr.hurt(mob, dmg, this.pos);
          this.audio.mobHurt();
          this.spawnBlood(
            mob.group.position.x,
            mob.group.position.y + mob.def.h * 0.6,
            mob.group.position.z,
          );
        }
        return;
      }
      // рыбки
      const fish = this.fishMgr.hitTest(this.camera.position, dir, 3.8);
      if (fish) {
        this.setMining(null);
        this.swingT = Math.max(this.swingT, 1);
        this.recoilT = 1;
        if (this.meleeCd <= 0) {
          this.meleeCd = 0.35;
          const tool = this.heldTool();
          const dmg = tool && tool.kind === "sword" ? 3 : 1;
          this.fishMgr.hurt(fish, dmg, this.pos);
          this.audio.mobHurt();
          this.spawnBlood(fish.group.position.x, fish.group.position.y, fish.group.position.z);
        }
        return;
      }
    }

    const active = this.lmbHeld && !this.paused && !this.dead;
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
      this.audio.chestOpen();
      this.cb.onBench();
      return;
    }
    // взаимодействие с печью
    if (hit.id === FURNACE) {
      this.swingT = 1;
      this.openFurnace(hit.x, hit.y, hit.z);
      this.cb.onFurnace();
      return;
    }
    // клик по двери — открыть/закрыть
    if (isDoor(hit.id)) {
      this.swingT = 1;
      this.toggleDoor(hit.x, hit.y, hit.z, hit.id);
      return;
    }
    // еда в руке — блок не ставим (поедание идёт удержанием ПКМ)
    if (this.config.mode === "survival") {
      const s = this.inv.hotbar[this.slot];
      if (s && isFood(s.id)) return;
    }
    const id = this.currentBlockId();
    if (id == null) {
      this.audio.deny();
      return;
    }
    // эндер-жемчуг в руке — бросок вместо установки блока
    if (id === ENDER_PEARL) {
      this.throwPearl();
      return;
    }
    this.swingT = 1;
    const { px, py, pz } = hit;
    if (py < 1 || py >= this.world.sy) return;
    const cur = this.world.get(px, py, pz);
    if (cur !== AIR && cur !== WATER) return;

    // дверь занимает две клетки по вертикали
    if (id === DOOR_BOT) {
      if (py + 1 >= this.world.sy) return;
      const above = this.world.get(px, py + 1, pz);
      if (above !== AIR && above !== WATER) { this.audio.deny(); return; }
      this.setBlock(px, py, pz, DOOR_BOT);
      this.setBlock(px, py + 1, pz, DOOR_TOP);
      this.audio.place();
      if (this.config.mode === "survival") { this.inv.consumeHotbar(this.slot); this.emitInv(); this.setHandBlock(); }
      return;
    }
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

  // ---------- двери ----------
  private toggleDoor(x: number, y: number, z: number, id: number) {
    let by = y;
    if (id === DOOR_TOP || id === DOOR_TOP_O) by = y - 1;
    const bot = this.world.get(x, by, z);
    const closed = bot === DOOR_BOT;
    this.setBlock(x, by, z, closed ? DOOR_BOT_O : DOOR_BOT);
    this.setBlock(x, by + 1, z, closed ? DOOR_TOP_O : DOOR_TOP);
    this.audio.door();
  }

  // ---------- элитры ----------
  private wearingElytra(): boolean {
    if (this.config.mode === "creative") return false;
    const chest = this.inv.armor[1];
    return !!chest && chest.id === ELYTRA && (chest.dur ?? 1) > 0;
  }

  // ---------- эндер-жемчуг ----------
  private throwPearl() {
    if (this.dead || this.paused) return;
    const dir = this.camera.getWorldDirection(new THREE.Vector3());
    const mesh = new THREE.Mesh(this.pearlGeo, this.pearlMat);
    mesh.position.copy(this.camera.position).addScaledVector(dir, 0.6);
    this.scene.add(mesh);
    const vel = dir.clone().multiplyScalar(22);
    vel.y += 3.5;
    this.pearls.push({ mesh, vel, life: 4 });
    this.audio.bow();
    this.swingT = 1;
    if (this.config.mode === "survival") {
      const s = this.inv.hotbar[this.slot];
      if (s && s.id === ENDER_PEARL) {
        s.n -= 1;
        if (s.n <= 0) this.inv.hotbar[this.slot] = null;
        this.emitInv();
        this.setHandBlock();
      }
    }
  }

  /** Верхняя поверхность под точкой (для телепорта жемчугом) */
  private surfaceY(x: number, z: number, fromY: number): number {
    const fxx = Math.floor(x), fzz = Math.floor(z);
    for (let y = Math.min(this.world.sy - 1, Math.floor(fromY) + 1); y >= 0; y--) {
      const h = this.bh(fxx, y, fzz);
      if (h > 0) return y + h;
    }
    return Math.max(1, fromY);
  }

  private updatePearls(dt: number) {
    for (let i = this.pearls.length - 1; i >= 0; i--) {
      const p = this.pearls[i];
      p.vel.y -= 16 * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.rotation.y += dt * 9;
      p.mesh.rotation.x += dt * 7;
      p.life -= dt;
      const mp = p.mesh.position;
      const hitSolid = this.solidAtPoint(mp.x, mp.y, mp.z);
      if (hitSolid || p.life <= 0 || mp.y < -10) {
        // телепорт
        const sy = this.surfaceY(mp.x, mp.z, mp.y);
        this.pos.set(Math.floor(mp.x) + 0.5, sy + 0.03, Math.floor(mp.z) + 0.5);
        this.vel.set(0, 0, 0);
        this.spawnBurst(mp.x, sy + 0.5, mp.z, 43);
        this.audio.eatDone();
        if (this.config.mode === "survival") {
          // небольшой урон, но не смертельный
          this.health = Math.max(1, this.health - 2);
          this.hurtT = 1;
        }
        this.scene.remove(p.mesh);
        this.pearls.splice(i, 1);
      }
    }
  }

  // ---------- еда ----------
  /** Поедание удержанием ПКМ, когда в руке еда */
  private updateEating(dt: number) {
    if (this.config.mode !== "survival" || this.dead || this.paused) {
      this.eatingT = 0;
      return;
    }
    const s = this.inv.hotbar[this.slot];
    const canEat = s && isFood(s.id) && this.rmbHeld && this.hunger < 19.5;
    if (!canEat) {
      this.eatingT = 0;
      this.eatTickT = 0;
      return;
    }
    this.eatingT += dt;
    this.eatTickT -= dt;
    if (this.eatTickT <= 0) {
      this.eatTickT = 0.22;
      this.audio.eat();
      this.swingT = Math.max(this.swingT, 0.55);
      this.spawnCrumbs();
    }
    if (this.eatingT >= 1.1) {
      this.eatingT = 0;
      const val = FOOD_VALUE[s.id] ?? 4;
      this.hunger = Math.min(MAX_HUNGER, this.hunger + val);
      this.saturation = Math.min(MAX_HUNGER, this.saturation + val);
      this.inv.consumeHotbar(this.slot);
      this.audio.eatDone();
      this.cb.onToast?.("Сытость +" + val);
      this.emitInv();
      this.setHandBlock();
    }
  }

  // ---------- дроп предметов ----------
  private itemTexFor(id: number): THREE.Texture {
    let tex = this.itemTexs.get(id);
    if (tex) return tex;
    if (BLOCKS[id]) {
      tex = new THREE.CanvasTexture(getTileCanvas(BLOCKS[id].tiles[2]));
    } else {
      // еда и прочие неблочные предметы — иконка через Image
      const img = new Image();
      img.src = itemIcon(id);
      tex = new THREE.Texture(img);
      img.onload = () => { tex!.needsUpdate = true; };
    }
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.colorSpace = THREE.SRGBColorSpace;
    this.itemTexs.set(id, tex);
    return tex;
  }

  private itemMat(id: number): THREE.MeshBasicMaterial {
    let m = this.itemMats.get(id);
    if (!m) {
      m = new THREE.MeshBasicMaterial({ map: this.itemTexFor(id), alphaTest: 0.4 });
      this.itemMats.set(id, m);
    }
    return m;
  }

  /** Применить настройки (живьём) */
  setSettings(s: Settings) {
    this.baseFov = Math.max(50, Math.min(110, s.fov));
    this.sensitivity = Math.max(0.2, Math.min(3, s.sensitivity));
    this.viewBobbing = s.viewBobbing;
    const rd = clampRenderDist(s.renderDist);
    if (rd !== this.renderDist) {
      this.renderDist = rd;
      this.lastStreamX = 1e9; // форсировать пересборку очереди чанков
    }
    this.audio.setVolumes(s.soundVol, s.musicVol);
    this.audio.setMusicEnabled(s.music);
  }

  /** Выбросить предмет из руки (Q) */
  private dropHeld() {
    if (this.paused || this.dead) return;
    let id: number;
    if (this.config.mode === "creative") {
      id = this.hotbarIds[this.slot];
      if (!BLOCKS[id]) return;
    } else {
      const s = this.inv.hotbar[this.slot];
      if (!s) return;
      id = s.id;
      // из стака берём один предмет, одиночный предмет выбрасываем целиком
      if (s.n > 1) s.n--;
      else this.inv.hotbar[this.slot] = null;
      this.emitInv();
      this.setHandBlock();
    }
    this.swingT = 1;
    this.audio.throwItem();
    const dir = this.camera.getWorldDirection(new THREE.Vector3());
    const px = this.pos.x + dir.x * 0.7;
    const py = this.pos.y + 1.45 + dir.y * 0.7;
    const pz = this.pos.z + dir.z * 0.7;
    this.spawnItem(px, py, pz, id);
    const it = this.items[this.items.length - 1];
    it.vx = dir.x * 6 + (Math.random() - 0.5) * 0.8;
    it.vy = dir.y * 6 + 2.4;
    it.vz = dir.z * 6 + (Math.random() - 0.5) * 0.8;
    it.age = -0.9; // не подбирать сразу обратно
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

  private spawnBlood(x: number, y: number, z: number) {
    for (let i = 0; i < 10; i++) {
      if (this.particles.length >= MAX_PARTICLES) this.particles.shift();
      this.particles.push({
        x: x + (Math.random() - 0.5) * 0.5,
        y: y + (Math.random() - 0.5) * 0.5,
        z: z + (Math.random() - 0.5) * 0.5,
        vx: (Math.random() - 0.5) * 3.4,
        vy: 1.2 + Math.random() * 2.6,
        vz: (Math.random() - 0.5) * 3.4,
        life: 0, max: 0.4 + Math.random() * 0.3,
        r: 0.72 + Math.random() * 0.2, g: 0.05, b: 0.05,
      });
    }
  }

  private spawnFlame(x: number, y: number, z: number) {
    for (let i = 0; i < 5; i++) {
      if (this.particles.length >= MAX_PARTICLES) this.particles.shift();
      const hot = Math.random() < 0.4;
      this.particles.push({
        x: x + (Math.random() - 0.5) * 0.6,
        y: y + (Math.random() - 0.5) * 0.5,
        z: z + (Math.random() - 0.5) * 0.6,
        vx: (Math.random() - 0.5) * 0.7,
        vy: 1.4 + Math.random() * 1.6,
        vz: (Math.random() - 0.5) * 0.7,
        life: 0, max: 0.35 + Math.random() * 0.3,
        r: hot ? 1.0 : 0.95, g: hot ? 0.75 : 0.42, b: hot ? 0.2 : 0.08,
      });
    }
  }

  private spawnCrumbs() {
    const d = this.camera.getWorldDirection(new THREE.Vector3());
    const bx = this.camera.position.x + d.x * 0.55;
    const by = this.camera.position.y + d.y * 0.55 - 0.12;
    const bz = this.camera.position.z + d.z * 0.55;
    for (let i = 0; i < 3; i++) {
      if (this.particles.length >= MAX_PARTICLES) this.particles.shift();
      this.particles.push({
        x: bx + (Math.random() - 0.5) * 0.12,
        y: by + (Math.random() - 0.5) * 0.12,
        z: bz + (Math.random() - 0.5) * 0.12,
        vx: (Math.random() - 0.5) * 1.4 + d.x,
        vy: -0.6 - Math.random() * 0.8,
        vz: (Math.random() - 0.5) * 1.4 + d.z,
        life: 0, max: 0.45 + Math.random() * 0.25,
        r: 0.62, g: 0.4, b: 0.22,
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
      this.cb.onChat?.({ kind: "alert", who: "", text: DEATH_CAUSES[cause] });
      this.net?.send({ t: "msg", text: `* ${this.netName} ${DEATH_CAUSES[cause].toLowerCase()}` });
      if (document.pointerLockElement === this.canvas) document.exitPointerLock();
    } else {
      this.audio.hurt();
    }
  }

  /** Взрыв крипера: воронка, урон с затуханием, тряска камеры */
  private explode(cx: number, cy: number, cz: number, r: number) {
    const ri = Math.ceil(r);
    for (let dx = -ri; dx <= ri; dx++)
      for (let dy = -ri; dy <= ri; dy++)
        for (let dz = -ri; dz <= ri; dz++) {
          const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
          if (d > r) continue;
          const x = Math.floor(cx + dx), y = Math.floor(cy + dy), z = Math.floor(cz + dz);
          const id = this.world.get(x, y, z);
          if (id === AIR) continue;
          const def = BLOCKS[id];
          if (def && def.breakable) this.world.set(x, y, z, AIR);
        }
    // пересобрать затронутые чанки
    const ccx0 = Math.floor((cx - r) / CHUNK), ccx1 = Math.floor((cx + r) / CHUNK);
    const ccz0 = Math.floor((cz - r) / CHUNK), ccz1 = Math.floor((cz + r) / CHUNK);
    for (let a = ccx0; a <= ccx1; a++)
      for (let b = ccz0; b <= ccz1; b++) this.rebuildChunk(a, b);

    // серо-оранжевые клубы дыма
    for (let i = 0; i < 42; i++) {
      if (this.particles.length >= MAX_PARTICLES) this.particles.shift();
      const a = Math.random() * Math.PI * 2;
      const e = (Math.random() - 0.5) * Math.PI;
      const sp = 2 + Math.random() * 5;
      const grey = Math.random() < 0.55;
      this.particles.push({
        x: cx + (Math.random() - 0.5) * 0.8,
        y: cy + (Math.random() - 0.5) * 0.8,
        z: cz + (Math.random() - 0.5) * 0.8,
        vx: Math.cos(a) * Math.cos(e) * sp,
        vy: Math.sin(e) * sp + 2,
        vz: Math.sin(a) * Math.cos(e) * sp,
        life: 0, max: 0.6 + Math.random() * 0.7,
        r: grey ? 0.5 : 1.0, g: grey ? 0.5 : 0.55, b: grey ? 0.5 : 0.2,
      });
    }

    // урон игроку с затуханием и отбрасыванием
    const dx = this.pos.x - cx, dy = this.pos.y + 0.9 - cy, dz = this.pos.z - cz;
    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (dist < r + 4.5) {
      const k = 1 - Math.min(1, dist / (r + 4.5));
      this.damage(Math.ceil(2 + 16 * k), "mob");
      const push = 9 * k + 2;
      const dl = dist || 1;
      this.vel.x += (dx / dl) * push;
      this.vel.z += (dz / dl) * push;
      this.vel.y = Math.max(this.vel.y, 5.5 * k + 1);
    }
    this.shakeT = 1;
  }

  // ---------- физика ----------
  /** Высота твёрдого блока (для плит 0.5), 0 если не твёрдый */
  private bh(x: number, y: number, z: number): number {
    const d = BLOCKS[this.world.get(x, y, z)];
    return d?.solid ? d.height ?? 1 : 0;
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

    if (axis === "y") {
      let best: number | null = null;
      for (let x = x0; x <= x1; x++)
        for (let y = y0; y <= y1; y++)
          for (let z = z0; z <= z1; z++) {
            const h = this.bh(x, y, z);
            if (h <= 0) continue;
            if (delta < 0) {
              const top = y + h;
              if (best === null || top > best) best = top;
            } else {
              if (best === null || y < best) best = y;
            }
          }
      if (best !== null) {
        if (delta < 0) { p.y = best + EPS; this.onGround = true; }
        else p.y = best - 1.8 - EPS;
        this.vel.y = 0;
      }
      return;
    }

    // горизонталь: блок мешает, только если его верх выше ступней (плиты можно перешагивать)
    for (let x = x0; x <= x1; x++)
      for (let y = y0; y <= y1; y++)
        for (let z = z0; z <= z1; z++) {
          const h = this.bh(x, y, z);
          if (h <= 0) continue;
          if (y + h <= p.y + 0.001) continue;
          if (axis === "x") {
            p.x = delta > 0 ? x - 0.3 - EPS : x + 1 + 0.3 + EPS;
            this.vel.x = 0;
          } else {
            p.z = delta > 0 ? z - 0.3 - EPS : z + 1 + 0.3 + EPS;
            this.vel.z = 0;
          }
          return;
        }
  }

  /** Материал блока под ногами — для звука шагов */
  private stepMaterial(): "soft" | "hard" | "wood" | "plant" | "glass" | "sand" | "snow" {
    const id = this.world.get(
      Math.floor(this.pos.x),
      Math.floor(this.pos.y - 0.08),
      Math.floor(this.pos.z),
    );
    const def = BLOCKS[id];
    if (!def) return "soft";
    if (id === SNOW) return "snow";
    if (id === SAND || id === SANDSTONE) return "sand";
    switch (def.sound) {
      case "hard": return "hard";
      case "wood": return "wood";
      case "plant": return "plant";
      case "glass": return "glass";
      case "sand": return "sand";
      default: return "soft";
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
      const shift = k.has("ShiftLeft") || k.has("ShiftRight");
      let targetY: number;
      if (shift) targetY = -4.6; // Shift — нырнуть
      else if (space) targetY = headId2 === WATER ? 3.6 : 6.4;
      else if (depth > 1.4) targetY = -1.2;
      else targetY = 1.6;
      this.vel.y += (targetY - this.vel.y) * Math.min(1, (shift ? 10 : space && headId2 !== WATER ? 14 : 5.5) * dt);
      this.vel.y = Math.max(-4.2, Math.min(this.vel.y, 6.6));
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

    // элитры: планирование в падении с зажатым пробелом
    this.gliding = false;
    if (this.wearingElytra() && !this.onGround && !inWater && !creativeFly && this.vel.y < 1) {
      if (space) {
        this.gliding = true;
        const cp = Math.cos(this.pitch);
        const dx = -Math.sin(this.yaw) * cp, dz = -Math.cos(this.yaw) * cp;
        const dy = Math.sin(this.pitch);
        const spd = sprint ? 18 : 13;
        this.vel.x += (dx * spd - this.vel.x) * Math.min(1, 3.5 * dt);
        this.vel.z += (dz * spd - this.vel.z) * Math.min(1, 3.5 * dt);
        // взгляд вниз — пикируем, вверх — пологое снижение
        const targetVy = Math.max(-9, Math.min(1.5, dy * spd - 1.2));
        this.vel.y += (targetVy - this.vel.y) * Math.min(1, 3.5 * dt);
        this.fallFrom = null; // без урона от падения в полёте
      }
    }

    const impactV = this.vel.y;
    const wasGround = this.onGround;
    this.onGround = false;
    this.collideAxis("x", this.vel.x * dt);
    this.collideAxis("z", this.vel.z * dt);
    this.collideAxis("y", this.vel.y * dt);

    if (this.onGround && !wasGround && impactV < -8) {
      this.landDip = Math.min(1, -impactV / 26);
    }
    // глухой удар при приземлении
    if (this.onGround && !wasGround && impactV < -5.5 && !inWater) {
      this.audio.land(-impactV);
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

    // голод и регенерация
    if (this.config.mode === "survival") {
      const movingH = wlen > 0.01;
      let drain = movingH ? 0.055 : 0.014;
      if (sprint && movingH) drain *= 2.2;
      if (this.saturation > 0) {
        this.saturation = Math.max(0, this.saturation - drain * dt * 2);
      } else {
        this.hunger = Math.max(0, this.hunger - drain * dt);
      }
      if (this.hunger <= 0) {
        this.starveT += dt;
        if (this.starveT >= 4) {
          this.starveT = 0;
          this.damage(1, "starve");
        }
      } else {
        this.starveT = 0;
      }
      if (this.health > 0 && this.health < MAX_HEALTH && this.hunger >= 18) {
        this.regenT += dt;
        if (this.regenT >= 3) {
          this.regenT = 0;
          this.health = Math.min(MAX_HEALTH, this.health + 1);
          this.saturation = Math.max(0, this.saturation - 1);
        }
      } else if (this.hunger < 18) {
        this.regenT = 0;
      }
    }
    this.dmgCd = Math.max(0, this.dmgCd - dt);

    // шаги и покачивание
    const moving = wlen > 0.01;
    if (moving && (this.onGround || inWater)) {
      this.bobPhase += dt * (inWater ? 6 : 9.5);
      const s = Math.sin(this.bobPhase);
      if (this.lastBobSin <= 0 && s > 0 && this.onGround) {
        this.audio.step(this.stepMaterial());
      } else if (inWater && this.lastBobSin <= 0 && s > 0) {
        this.audio.step("swim");
      }
      this.lastBobSin = s;
    } else {
      this.bobPhase *= 0.9;
      this.lastBobSin = 0;
    }
  }

  // ---------- день и ночь ----------
  private updateSky(dt: number) {
    const t = (((this.elapsed + this.timeOffset) / DAY_LEN) % 1 + 1) % 1;
    const ang = (t - 0.25) * Math.PI * 2;
    const elev = Math.cos(ang);
    let dl = clamp01((elev + 0.06) / 0.42);
    dl = dl * dl * (3 - 2 * dl);
    this.daylight = dl;

    // солнце, луна и звёзды — «небесная сфера» на фиксированной дистанции от камеры:
    // они всегда за рельефом и не могут оказаться «внутри» стен или гор
    const sdx = Math.sin(ang), sdy = elev, sdz = 0.32;
    const sl = Math.hypot(sdx, sdy, sdz) || 1;
    const cp = this.camera.position;
    const SKY_R = 470;
    this.sun.position.set(cp.x + (sdx / sl) * SKY_R, cp.y + (sdy / sl) * SKY_R, cp.z + (sdz / sl) * SKY_R);
    this.sun.quaternion.copy(this.camera.quaternion);
    (this.sun.material as THREE.MeshBasicMaterial).opacity = clamp01((elev + 0.12) * 2.2);
    this.moon.position.set(cp.x - (sdx / sl) * SKY_R, cp.y - (sdy / sl) * SKY_R, cp.z - (sdz / sl) * SKY_R);
    this.moon.quaternion.copy(this.camera.quaternion);
    (this.moon.material as THREE.MeshBasicMaterial).opacity = clamp01((-elev + 0.12) * 2.2);
    this.stars.position.copy(cp);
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
    this.cloudMat.opacity = 0.35 + 0.43 * dl;

    // дрейф облаков (позиции локальные относительно группы, которая следует за игроком)
    for (const p of this.cloudPuffs) {
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.z += p.vz * dt;
      const r = Math.hypot(p.mesh.position.x, p.mesh.position.z);
      if (r > 262) {
        const a = Math.atan2(p.mesh.position.z, p.mesh.position.x) + Math.PI + (Math.random() - 0.5) * 0.6;
        p.mesh.position.x = Math.cos(a) * 250;
        p.mesh.position.z = Math.sin(a) * 250;
      }
    }
    // облака следуют за игроком в бесконечном мире
    this.clouds.position.set(
      Math.floor(this.camera.position.x / 64) * 64,
      44,
      Math.floor(this.camera.position.z / 64) * 64,
    );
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

    this.updateStreaming(dt);
    this.updatePlayer(dt);
    this.updateEating(dt);
    this.updateMining(dt);
    this.updateFurnaces(dt);
    this.updateRemote(dt);

    // вода: время для ряби + дневной/ночной оттенок
    this.waterMat.uniforms.uTime.value = this.elapsed;
    const dl2 = this.daylight;
    (this.waterMat.uniforms.uTint.value as THREE.Color).setRGB(
      0.3 + 0.45 * dl2, 0.4 + 0.4 * dl2, 0.6 + 0.35 * dl2,
    );
    this.updateItems(dt);
    this.updateParticles(dt);
    this.updateSky(dt);
    this.audio.update();

    // мобы
    this.mobMgr.update(dt, this.world, {
      playerPos: this.pos,
      daylight: this.daylight,
      damagePlayer: (n) => this.damage(n, "mob"),
      drop: (id, n, x, y, z) => {
        for (let i = 0; i < n; i++) {
          this.spawnItem(x + (Math.random() - 0.5) * 0.5, y, z + (Math.random() - 0.5) * 0.5, id);
        }
      },
      flame: (x, y, z) => this.spawnFlame(x, y, z),
      sound: (k) => {
        if (k === "hurt") this.audio.mobHurt();
        else if (k === "death") this.audio.mobDeath();
        else if (k === "bow") this.audio.bow();
        else if (k === "hiss") this.audio.creeperHiss();
        else if (k === "explode") this.audio.explode();
        else if (k === "hmm") this.audio.villagerHmm();
        else this.audio.spiderHiss();
      },
      explode: (x, y, z, r) => this.explode(x, y, z, r),
    });

    // рыбки
    this.fishMgr.update(dt, this.world, {
      playerPos: this.pos,
      drop: (id, n, x, y, z) => {
        for (let i = 0; i < n; i++) this.spawnItem(x, y, z, id);
      },
      sound: (k) => {
        if (k === "hurt") this.audio.mobHurt();
        else this.audio.mobDeath();
      },
    });

    // камера (режимы + плавный зум)
    this.recoilT = Math.max(0, this.recoilT - dt * 5);
    this.landDip = Math.max(0, this.landDip - dt * 3.2);
    const targetFov = this.zoomHeld || this.camMode === 3 ? Math.max(18, this.baseFov * 0.35) : this.baseFov;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, 11 * dt);
      this.camera.updateProjectionMatrix();
    }
    this.shakeT = Math.max(0, this.shakeT - dt * 1.8);
    const bobY = this.viewBobbing && this.onGround ? Math.sin(this.bobPhase * 2) * 0.045 : 0;
    const sh = this.shakeT * this.shakeT;
    const eyeX = this.pos.x + (Math.random() - 0.5) * 0.28 * sh;
    const eyeY = this.pos.y + 1.62 + bobY - this.landDip * 0.1 + (Math.random() - 0.5) * 0.22 * sh;
    const eyeZ = this.pos.z + (Math.random() - 0.5) * 0.28 * sh;
    const pitchR = this.pitch + Math.sin(this.recoilT * Math.PI) * 0.045 - this.landDip * 0.08
      + (Math.random() - 0.5) * 0.05 * sh;
    const cp = Math.cos(pitchR);
    const dx = -Math.sin(this.yaw) * cp;
    const dy = Math.sin(pitchR);
    const dz = -Math.cos(this.yaw) * cp;

    if (this.camMode === 0 || this.camMode === 3) {
      // от первого лица (3 — то же, но с зумом)
      this.camera.position.set(eyeX, eyeY, eyeZ);
      this.camera.rotation.set(pitchR, this.yaw, 0);
      this.playerModel.visible = false;
      this.handGroup.visible = true;
    } else {
      const sign = this.camMode === 2 ? -1 : 1;
      const maxD = this.camMode === 2 ? 4.3 : 3.4;
      let d = maxD;
      for (let t = 0.4; t <= maxD; t += 0.2) {
        if (this.solidAtPoint(eyeX + dx * sign * t, eyeY + dy * sign * t, eyeZ + dz * sign * t)) {
          d = Math.max(0.4, t - 0.2);
          break;
        }
      }
      this.camera.position.set(eyeX + dx * sign * d, eyeY + dy * sign * d, eyeZ + dz * sign * d);
      if (this.camMode === 2) {
        this.camera.rotation.set(pitchR, this.yaw, 0);
      } else {
        this.camera.lookAt(eyeX, eyeY - 0.15, eyeZ);
      }
      this.playerModel.visible = !this.dead;
      this.handGroup.visible = false;
    }

    // модель игрока (позиция и анимация)
    this.playerModel.position.set(this.pos.x, this.pos.y, this.pos.z);
    this.playerModel.rotation.y = this.yaw + Math.PI;
    const limbSw = Math.sin(this.bobPhase) * 0.75;
    if (this.playerParts.legs[0]) {
      this.playerParts.legs[0].rotation.x = limbSw;
      this.playerParts.legs[1].rotation.x = -limbSw;
      this.playerParts.arms[0].rotation.x = -limbSw * 0.7;
      this.playerParts.arms[1].rotation.x = limbSw * 0.7;
    }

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
    // под землёй: камера ниже «потолка неба» колонки → включается пещерный эмбиент
    const underground =
      this.camera.position.y < this.world.skyAt(Math.floor(this.camera.position.x), Math.floor(this.camera.position.z)) - 1.5;
    this.audio.setAmbient(underwater, underground, this.daylight);
    const fog = this.scene.fog as THREE.Fog;
    if (underwater) {
      fog.color.setHex(WATER_FOG); fog.near = 2; fog.far = 26;
      (this.scene.background as THREE.Color).setHex(WATER_FOG);
    } else {
      fog.color.copy(this.skyCol); fog.near = 60; fog.far = 200;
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
  collectSave(): { edits: [number, number, number, number][]; water: [number, number, number, number][]; player: PlayerSave; inv: InvSave } {
    return {
      edits: this.world.serializeEdits(),
      water: this.world.serializeWater(),
      player: {
        x: this.pos.x, y: this.pos.y, z: this.pos.z,
        yaw: this.yaw, pitch: this.pitch,
        health: this.health, air: this.air,
        flying: this.flying, slot: this.slot,
        hunger: this.hunger,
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
      hunger: this.hunger,
      camMode: this.camMode,
    });
  }

  // ---------- сетевая игра ----------
  setTyping(b: boolean) {
    this.typing = b;
    if (b) this.keys.clear();
  }

  chat(text: string) {
    const t = text.trim();
    if (!t) return;
    if (t.startsWith("/")) {
      this.execCommand(t);
      return;
    }
    this.net?.send({ t: "msg", text: t });
    this.cb.onChat?.({ kind: "me", who: this.netName, text: t });
  }

  private cmdSay(text: string) {
    this.cb.onChat?.({ kind: "system", who: "", text });
  }

  private execCommand(raw: string) {
    const [cmd, ...args] = raw.slice(1).split(/\s+/);
    const arg = args.join(" ").toLowerCase();
    switch (cmd) {
      case "help":
        this.cmdSay("Команды: /help — список · /time day|dusk|night|dawn — время суток");
        this.cmdSay("/seed — сид мира · /me <действие> — от третьего лица");
        break;
      case "time": {
        const phases: Record<string, number> = { dawn: 0.0, day: 0.25, noon: 0.25, dusk: 0.5, night: 0.75, midnight: 0.75 };
        const p = phases[arg];
        if (p === undefined) {
          this.cmdSay("Использование: /time day · dusk · night · dawn");
          break;
        }
        this.setTimePhase(p);
        this.net?.send({ t: "cmd", c: "time", a: String(p) });
        this.cmdSay(`Время установлено: ${arg}`);
        break;
      }
      case "seed":
        this.cmdSay(`Сид мира: ${String(this.config.seed)}`);
        break;
      case "me":
        if (args.length) this.cmdSay(`* ${this.netName} ${args.join(" ")}`);
        break;
      default:
        this.cmdSay(`Неизвестная команда «/${cmd}». Наберите /help`);
    }
  }

  /** Установить фазу суток: 0 рассвет · 0.25 полдень · 0.5 закат · 0.75 полночь */
  setTimePhase(phase: number) {
    this.timeOffset = phase * DAY_LEN - this.elapsed;
  }

  /** Сообщить собеседнику, что мы печатаем (не чаще раза в 1.2 с) */
  sendTyping() {
    if (!this.net?.open) return;
    if (this.elapsed - this.lastTypingSent < 1.2) return;
    this.lastTypingSent = this.elapsed;
    this.net.send({ t: "typing" });
  }

  private onNetMsg(m: NetMsg) {
    switch (m.t) {
      case "hello":
        this.peerName = m.name || "Игрок";
        this.cb.onNetOpen?.(this.peerName);
        break;
      case "pos":
        this.ensureRemote();
        if (this.remote) {
          const r = this.remote;
          if (r.x === 0 && r.y === -999) { r.x = m.x; r.y = m.y; r.z = m.z; } // первый тик — без интерполяции
          r.moving = Math.hypot(m.x - r.x, m.z - r.z) > 0.06;
          r.x = m.x; r.y = m.y; r.z = m.z; r.yaw = m.yaw;
        }
        break;
      case "blk": {
        this.remoteApply = true;
        this.setBlock(m.x, m.y, m.z, m.id);
        this.remoteApply = false;
        break;
      }
      case "msg":
        this.cb.onChat?.({ kind: "peer", who: this.peerName, text: m.text });
        this.audio.chatMsg();
        break;
      case "typing":
        this.cb.onTyping?.(this.peerName);
        break;
      case "cmd":
        if (m.c === "time" && m.a) {
          this.setTimePhase(parseFloat(m.a));
          this.cmdSay(`${this.peerName} изменил(а) время суток`);
        }
        break;
      case "bye":
        this.cb.onNetClose?.();
        break;
    }
  }

  private ensureRemote() {
    if (this.remote) return;
    const b = buildSteveModel(this.skinTex);
    b.group.position.set(0, -999, 0);
    this.scene.add(b.group);
    // тег с именем
    const c = document.createElement("canvas");
    c.width = 256; c.height = 64;
    const ctx = c.getContext("2d")!;
    ctx.font = "bold 30px 'IBM Plex Mono', monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "rgba(10,10,12,0.6)";
    ctx.fillRect(16, 8, 224, 48);
    ctx.fillStyle = "#ffffff";
    ctx.fillText(this.peerName.slice(0, 14), 128, 34);
    const tex = new THREE.CanvasTexture(c);
    tex.magFilter = THREE.NearestFilter;
    const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
    tag.scale.set(1.7, 0.42, 1);
    tag.position.y = 2.18;
    b.group.add(tag);
    this.remote = { model: b.group, legs: b.legs, arms: b.arms, x: 0, y: -999, z: 0, yaw: 0, phase: 0, moving: false };
  }

  private updateRemote(dt: number) {
    if (!this.net?.open || !this.remote) {
      if (this.remote) { this.scene.remove(this.remote.model); this.remote = null; }
      return;
    }
    // отправка своей позиции ~12 раз/с
    this.netT += dt;
    if (this.netT >= 0.08) {
      this.netT = 0;
      this.net.send({
        t: "pos",
        x: +this.pos.x.toFixed(3), y: +this.pos.y.toFixed(3), z: +this.pos.z.toFixed(3),
        yaw: +this.yaw.toFixed(3), pitch: +this.pitch.toFixed(3),
      });
    }
    // интерполяция удалённого игрока
    const r = this.remote;
    const k = Math.min(1, 14 * dt);
    r.model.position.x += (r.x - r.model.position.x) * k;
    r.model.position.y += (r.y - r.model.position.y) * k;
    r.model.position.z += (r.z - r.model.position.z) * k;
    r.model.rotation.y = r.yaw + Math.PI;
    if (r.moving) {
      r.phase += dt * 9;
      const s = Math.sin(r.phase) * 0.7;
      r.legs[0].rotation.x = s; r.legs[1].rotation.x = -s;
      r.arms[0].rotation.x = -s * 0.7; r.arms[1].rotation.x = s * 0.7;
    } else {
      r.legs[0].rotation.x *= 0.8; r.legs[1].rotation.x *= 0.8;
      r.arms[0].rotation.x *= 0.8; r.arms[1].rotation.x *= 0.8;
    }
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.net?.close();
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
    for (const t of this.handFoodTexs.values()) t.dispose();
    this.mobMgr.dispose();
    this.fishMgr.dispose();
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
