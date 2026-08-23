import * as THREE from "three";
import type { World } from "./world";
import {
  BLOCKS, GRASS, DIRT, SAND, SNOW, SWAMP_GRASS, WATER, AIR, GLOWSTONE,
  PLANKS, FENCE, COBBLE, BOOKSHELF, CRAFTING_TABLE, FURNACE,
} from "./blocks";
import { APPLE, PORK, BEEF, CHICKEN, FEATHER, ENDER_PEARL } from "./inventory";

/** Дополнительный дроп (перья с кур) */
export const EXTRA_DROP: Partial<Record<string, { id: number; n: [number, number] }>> = {
  chicken: { id: FEATHER, n: [0, 2] },
};

/** Дроп ведьмы: жемчуг + светящийся камень */
export const WITCH_DROPS: { id: number; n: [number, number] }[] = [
  { id: ENDER_PEARL, n: [1, 1] },
  { id: GLOWSTONE, n: [1, 2] },
];

export type MobKind =
  | "pig" | "cow" | "chicken" | "sheep"
  | "zombie" | "skeleton" | "creeper" | "spider"
  | "villager" | "pillager" | "witch";

export const FOOD_DROP: Partial<Record<MobKind, { id: number; n: [number, number] }>> = {
  pig: { id: PORK, n: [1, 2] },
  cow: { id: BEEF, n: [1, 2] },
  chicken: { id: CHICKEN, n: [1, 1] },
};

interface MobDef {
  w: number;
  h: number;
  hp: number;
  speed: number;
  hostile: boolean;
  /** горит ли на солнце (по умолчанию да для враждебных) */
  burns?: boolean;
}

const DEFS: Record<MobKind, MobDef> = {
  pig: { w: 0.85, h: 0.85, hp: 10, speed: 1.15, hostile: false },
  cow: { w: 1.0, h: 1.15, hp: 10, speed: 1.0, hostile: false },
  chicken: { w: 0.5, h: 0.62, hp: 4, speed: 1.35, hostile: false },
  sheep: { w: 0.95, h: 1.05, hp: 8, speed: 1.05, hostile: false },
  villager: { w: 0.6, h: 1.8, hp: 20, speed: 0.9, hostile: false },
  zombie: { w: 0.6, h: 1.8, hp: 20, speed: 2.15, hostile: true },
  skeleton: { w: 0.6, h: 1.8, hp: 16, speed: 2.0, hostile: true },
  pillager: { w: 0.6, h: 1.8, hp: 22, speed: 2.1, hostile: true },
  creeper: { w: 0.55, h: 1.6, hp: 18, speed: 2.3, hostile: true },
  spider: { w: 1.2, h: 0.72, hp: 14, speed: 2.5, hostile: true },
  witch: { w: 0.6, h: 1.8, hp: 26, speed: 1.9, hostile: true, burns: false },
};

export interface MobCtx {
  playerPos: THREE.Vector3;
  daylight: number;
  damagePlayer: (n: number) => void;
  drop: (id: number, n: number, x: number, y: number, z: number) => void;
  flame: (x: number, y: number, z: number) => void;
  sound: (k: "hurt" | "death" | "bow" | "hiss" | "explode" | "hmm" | "spider") => void;
  /** взрыв крипера: центр + радиус */
  explode: (x: number, y: number, z: number, r: number) => void;
}

function mat(color: number, shade = 1) {
  return new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(shade) });
}
function box(w: number, h: number, d: number, color: number, shade = 1) {
  return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color, shade));
}
/** Конечность с опорой сверху (для махания) */
function limb(w: number, h: number, d: number, color: number) {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(0, -h / 2, 0);
  return new THREE.Mesh(g, mat(color));
}

interface Parts {
  legs: THREE.Object3D[];
  arms: THREE.Object3D[];
}

function buildModel(kind: MobKind): { group: THREE.Group; parts: Parts } {
  const g = new THREE.Group();
  const parts: Parts = { legs: [], arms: [] };

  if (kind === "pig") {
    const body = box(0.62, 0.5, 0.92, 0xe8a7a0);
    body.position.set(0, 0.52, 0);
    const head = box(0.5, 0.5, 0.45, 0xe8a7a0, 1.04);
    head.position.set(0, 0.66, 0.6);
    const snout = box(0.24, 0.18, 0.1, 0xd98d86);
    snout.position.set(0, 0.62, 0.84);
    g.add(body, head, snout);
    for (const [x, z] of [[-0.2, -0.32], [0.2, -0.32], [-0.2, 0.32], [0.2, 0.32]]) {
      const l = limb(0.22, 0.36, 0.22, 0xd99a94);
      l.position.set(x, 0.36, z);
      g.add(l);
      parts.legs.push(l);
    }
  } else if (kind === "cow") {
    const body = box(0.72, 0.62, 1.05, 0x6f4a2e);
    body.position.set(0, 0.66, 0);
    const spot = box(0.74, 0.3, 0.4, 0xe8e4dc);
    spot.position.set(0, 0.74, -0.15);
    const head = box(0.46, 0.5, 0.42, 0x8a6242);
    head.position.set(0, 1.02, 0.68);
    g.add(body, spot, head);
    for (const [x, z] of [[-0.24, -0.36], [0.24, -0.36], [-0.24, 0.36], [0.24, 0.36]]) {
      const l = limb(0.22, 0.42, 0.22, 0x4a3320);
      l.position.set(x, 0.42, z);
      g.add(l);
      parts.legs.push(l);
    }
  } else if (kind === "chicken") {
    const body = box(0.44, 0.4, 0.56, 0xe8e4d8);
    body.position.set(0, 0.42, 0);
    const head = box(0.28, 0.28, 0.26, 0xf0ecdf, 1.03);
    head.position.set(0, 0.78, 0.3);
    const beak = box(0.12, 0.08, 0.12, 0xd8a030);
    beak.position.set(0, 0.74, 0.46);
    const wattle = box(0.08, 0.12, 0.06, 0xc83828);
    wattle.position.set(0, 0.62, 0.44);
    g.add(body, head, beak, wattle);
    for (const x of [-0.1, 0.1]) {
      const l = limb(0.08, 0.26, 0.08, 0xd8a030);
      l.position.set(x, 0.26, 0);
      g.add(l);
      parts.legs.push(l);
    }
  } else if (kind === "sheep") {
    const body = box(0.78, 0.66, 1.02, 0xe6e2da);
    body.position.set(0, 0.66, 0);
    const head = box(0.4, 0.44, 0.4, 0xd8cfc0);
    head.position.set(0, 0.86, 0.64);
    g.add(body, head);
    for (const [x, z] of [[-0.26, -0.34], [0.26, -0.34], [-0.26, 0.34], [0.26, 0.34]]) {
      const l = limb(0.2, 0.42, 0.2, 0xc0b8a8);
      l.position.set(x, 0.42, z);
      g.add(l);
      parts.legs.push(l);
    }
  } else if (kind === "zombie") {
    const head = box(0.48, 0.48, 0.48, 0x5a8f4a);
    head.position.set(0, 1.56, 0);
    const body = box(0.48, 0.6, 0.24, 0x3a7090);
    body.position.set(0, 1.02, 0);
    g.add(head, body);
    for (const x of [-0.34, 0.34]) {
      const a = limb(0.2, 0.66, 0.2, 0x5a8f4a);
      a.position.set(x, 1.28, 0);
      a.rotation.x = -Math.PI / 2; // руки вперёд, как у зомби
      g.add(a);
      parts.arms.push(a);
    }
    for (const x of [-0.13, 0.13]) {
      const l = limb(0.22, 0.72, 0.22, 0x4a4a8a);
      l.position.set(x, 0.72, 0);
      g.add(l);
      parts.legs.push(l);
    }
  } else if (kind === "skeleton") {
    const head = box(0.44, 0.44, 0.44, 0xdcdcdc);
    head.position.set(0, 1.58, 0);
    const body = box(0.36, 0.6, 0.18, 0xc8c8c8);
    body.position.set(0, 1.02, 0);
    g.add(head, body);
    for (const x of [-0.27, 0.27]) {
      const a = limb(0.12, 0.66, 0.12, 0xd0d0d0);
      a.position.set(x, 1.28, 0);
      g.add(a);
      parts.arms.push(a);
    }
    for (const x of [-0.11, 0.11]) {
      const l = limb(0.14, 0.72, 0.14, 0xb8b8b8);
      l.position.set(x, 0.72, 0);
      g.add(l);
      parts.legs.push(l);
    }
  } else if (kind === "creeper") {
    // зелёное тело, 4 короткие ножки, лицо на голове
    const head = box(0.5, 0.5, 0.5, 0x48b53c);
    head.position.set(0, 1.35, 0);
    const face = box(0.34, 0.26, 0.02, 0x0c240c);
    face.position.set(0, 1.33, 0.26);
    const body = box(0.42, 0.66, 0.26, 0x3da330);
    body.position.set(0, 0.77, 0);
    g.add(head, face, body);
    for (const [x, z] of [[-0.14, -0.08], [0.14, -0.08], [-0.14, 0.08], [0.14, 0.08]]) {
      const l = limb(0.2, 0.44, 0.2, 0x35912a);
      l.position.set(x, 0.44, z);
      g.add(l);
      parts.legs.push(l);
    }
  } else if (kind === "spider") {
    // широкое тело, красные глаза, 8 ножек
    const abdomen = box(0.9, 0.36, 0.72, 0x3a3128);
    abdomen.position.set(0, 0.42, -0.22);
    const thorax = box(0.56, 0.34, 0.5, 0x4a4038);
    thorax.position.set(0, 0.42, 0.22);
    const head = box(0.5, 0.3, 0.4, 0x4a4038);
    head.position.set(0, 0.44, 0.56);
    const eyeL = box(0.1, 0.08, 0.02, 0xd82020);
    eyeL.position.set(-0.12, 0.5, 0.77);
    const eyeR = box(0.1, 0.08, 0.02, 0xd82020);
    eyeR.position.set(0.12, 0.5, 0.77);
    g.add(abdomen, thorax, head, eyeL, eyeR);
    for (let i = 0; i < 4; i++) {
      for (const side of [-1, 1]) {
        const l = limb(0.09, 0.42, 0.09, 0x2c2620);
        l.position.set(side * 0.5, 0.42, 0.42 - i * 0.28);
        l.rotation.z = side * 0.75;
        g.add(l);
        parts.legs.push(l);
      }
    }
  } else if (kind === "villager") {
    // коричневая роба, большой нос, руки в рукавах
    const head = box(0.48, 0.48, 0.48, 0xc99668);
    head.position.set(0, 1.56, 0);
    const nose = box(0.12, 0.24, 0.14, 0xb5825a);
    nose.position.set(0, 1.5, 0.3);
    const body = box(0.5, 0.72, 0.28, 0x7a5a3c);
    body.position.set(0, 0.98, 0);
    const arms = box(0.66, 0.18, 0.2, 0x7a5a3c);
    arms.position.set(0, 1.18, 0.1);
    g.add(head, nose, body, arms);
    for (const x of [-0.13, 0.13]) {
      const l = limb(0.2, 0.62, 0.2, 0x4a3c30);
      l.position.set(x, 0.62, 0);
      g.add(l);
      parts.legs.push(l);
    }
  } else if (kind === "witch") {
    // ведьма: фиолетовая мантия и остроконечная шляпа
    const skin = 0xc8a882;
    const robe = 0x4a2e6e;
    const head = box(0.46, 0.46, 0.46, skin);
    head.position.set(0, 1.56, 0);
    const nose = box(0.1, 0.16, 0.1, 0xb8987a);
    nose.position.set(0, 1.5, 0.26);
    const hat1 = box(0.58, 0.1, 0.58, robe);
    hat1.position.set(0, 1.84, 0);
    const hat2 = box(0.42, 0.14, 0.42, robe);
    hat2.position.set(0, 1.95, 0);
    const hat3 = box(0.28, 0.12, 0.28, robe);
    hat3.position.set(0.05, 2.06, 0.03);
    const body = box(0.48, 0.62, 0.26, robe);
    body.position.set(0, 1.02, 0);
    g.add(head, nose, hat1, hat2, hat3, body);
    for (const x of [-0.33, 0.33]) {
      const a = limb(0.16, 0.62, 0.16, robe);
      a.position.set(x, 1.28, 0);
      g.add(a);
      parts.arms.push(a);
    }
    for (const x of [-0.12, 0.12]) {
      const l = limb(0.2, 0.7, 0.2, 0x3a2456);
      l.position.set(x, 0.7, 0);
      g.add(l);
      parts.legs.push(l);
    }
  } else {
    // разбойник: серый, с арбалетом
    const head = box(0.46, 0.46, 0.46, 0x8f8f96);
    head.position.set(0, 1.57, 0);
    const hood = box(0.5, 0.2, 0.5, 0x3a3f46);
    hood.position.set(0, 1.72, 0);
    const body = box(0.46, 0.62, 0.26, 0x4a4f56);
    body.position.set(0, 1.01, 0);
    const belt = box(0.48, 0.12, 0.28, 0x6a5038);
    belt.position.set(0, 0.78, 0);
    g.add(head, hood, body, belt);
    for (const x of [-0.33, 0.33]) {
      const a = limb(0.16, 0.62, 0.16, 0x8f8f96);
      a.position.set(x, 1.26, 0);
      if (x > 0) a.rotation.x = -Math.PI / 2.6; // держит арбалет
      g.add(a);
      parts.arms.push(a);
    }
    // арбалет в руке
    const bow1 = box(0.06, 0.5, 0.06, 0x6a5038);
    bow1.position.set(0.33, 1.02, 0.42);
    bow1.rotation.x = Math.PI / 2.6;
    const bow2 = box(0.4, 0.06, 0.06, 0x6a5038);
    bow2.position.set(0.33, 1.1, 0.52);
    g.add(bow1, bow2);
    for (const x of [-0.12, 0.12]) {
      const l = limb(0.18, 0.7, 0.18, 0x3a3f46);
      l.position.set(x, 0.7, 0);
      g.add(l);
      parts.legs.push(l);
    }
  }
  return { group: g, parts };
}

export class Mob {
  kind: MobKind;
  def: MobDef;
  group: THREE.Group;
  parts: Parts;
  vel = new THREE.Vector3();
  hp: number;
  yaw = Math.random() * Math.PI * 2;
  onGround = false;
  burning = false;
  private wanderT = 0;
  private wandering = false;
  private phase = 0;
  private attackCd = 0;
  private arrowCd = 1 + Math.random();
  private hurtT = 0;
  /** крипер: таймер фитиля (-1 — не запалён) */
  fuse = -1;
  private hissPlayed = false;
  private jumpCd = 0;
  private ambT = Math.random() * 6;

  constructor(kind: MobKind, x: number, y: number, z: number) {
    this.kind = kind;
    this.def = DEFS[kind];
    const built = buildModel(kind);
    this.group = built.group;
    this.parts = built.parts;
    this.group.position.set(x, y, z);
    this.hp = this.def.hp;
  }

  private solid(world: World, x: number, y: number, z: number) {
    return !!BLOCKS[world.get(Math.floor(x), Math.floor(y), Math.floor(z))]?.solid;
  }

  private bodyBlocked(world: World): boolean {
    const p = this.group.position;
    const hw = this.def.w / 2 - 0.02;
    for (const [cx, cz] of [[-hw, -hw], [hw, -hw], [-hw, hw], [hw, hw]]) {
      for (const yy of [0.15, this.def.h * 0.5, this.def.h - 0.15]) {
        if (this.solid(world, p.x + cx, p.y + yy, p.z + cz)) return true;
      }
    }
    return false;
  }

  /** Есть ли стена в полуметре впереди по курсу */
  private bodyBlockedAhead(world: World): boolean {
    const p = this.group.position;
    const fx = -Math.sin(this.yaw) * 0.6;
    const fz = -Math.cos(this.yaw) * 0.6;
    for (const yy of [0.2, this.def.h * 0.6]) {
      if (this.solid(world, p.x + fx, p.y + yy, p.z + fz)) return true;
    }
    return false;
  }

  update(
    dt: number,
    world: World,
    ctx: MobCtx,
    shootArrow: (from: THREE.Vector3, to: THREE.Vector3) => void,
    shootPotion: (from: THREE.Vector3, to: THREE.Vector3) => void,
  ) {
    const p = this.group.position;
    const def = this.def;

    this.vel.y = Math.max(this.vel.y - 24 * dt, -26);
    this.attackCd = Math.max(0, this.attackCd - dt);
    this.arrowCd -= dt;
    this.hurtT = Math.max(0, this.hurtT - dt);
    this.group.visible = this.hurtT <= 0 || Math.floor(this.hurtT * 18) % 2 === 0;

    const dxp = ctx.playerPos.x - p.x;
    const dzp = ctx.playerPos.z - p.z;
    const distP = Math.hypot(dxp, dzp);
    let wantMove = false;
    let speed = def.speed;

    this.jumpCd = Math.max(0, this.jumpCd - dt);

    // крипер: фитиль
    if (this.kind === "creeper") {
      if (this.fuse >= 0) {
        this.fuse += dt;
        const b = 1 + Math.sin(this.fuse * 34) * 0.08;
        this.group.scale.set(b, 1 + (this.fuse / 1.4) * 0.22, b);
        if (this.fuse >= 1.4) {
          ctx.explode(p.x, p.y + 0.7, p.z, 2.8);
          ctx.sound("explode");
          this.hp = 0;
        }
        this.vel.x = 0;
        this.vel.z = 0;
      } else {
        this.group.scale.set(1, 1, 1);
      }
    }

    if (def.hostile && distP < 22) {
      const faceYaw = Math.atan2(-dxp, -dzp);
      if (this.kind === "zombie") {
        this.yaw = faceYaw;
        wantMove = distP > 1.15;
        if (distP < 1.55 && this.attackCd <= 0 && Math.abs(ctx.playerPos.y - p.y) < 1.7) {
          this.attackCd = 1.1;
          this.vel.y = Math.max(this.vel.y, 3);
          ctx.damagePlayer(3);
        }
      } else if (this.kind === "creeper") {
        if (this.fuse < 0) {
          this.yaw = faceYaw;
          wantMove = distP > 1.9;
          speed = def.speed * (distP < 7 ? 1.25 : 1);
          if (distP < 2.3 && Math.abs(ctx.playerPos.y - p.y) < 2) {
            this.fuse = 0;
            this.hissPlayed = false;
            ctx.sound("hiss");
            this.hissPlayed = true;
          }
        } else if (distP > 5.5) {
          // игрок сбежал — фитиль гаснет
          this.fuse = -1;
          this.group.scale.set(1, 1, 1);
        }
      } else if (this.kind === "spider") {
        this.yaw = faceYaw;
        wantMove = distP > 1.0;
        // высокий прыжок через препятствия и на игрока
        if (this.onGround && this.jumpCd <= 0 && (distP < 4 || this.bodyBlockedAhead(world))) {
          this.vel.y = 8.6;
          this.jumpCd = 0.9;
          ctx.sound("spider");
        }
        if (distP < 1.4 && this.attackCd <= 0 && Math.abs(ctx.playerPos.y - p.y) < 1.6) {
          this.attackCd = 0.85;
          ctx.damagePlayer(2);
        }
      } else if (this.kind === "witch") {
        // ведьма: держит дистанцию и кидает зелья
        if (distP > 10) { this.yaw = faceYaw; wantMove = true; }
        else if (distP < 4) { this.yaw = faceYaw + Math.PI; wantMove = true; }
        else this.yaw = faceYaw;
        if (distP < 16 && this.arrowCd <= 0) {
          this.arrowCd = 2.0 + Math.random() * 0.6;
          const from = new THREE.Vector3(p.x, p.y + 1.4, p.z);
          const to = new THREE.Vector3(
            ctx.playerPos.x + (Math.random() - 0.5) * 0.5,
            ctx.playerPos.y + 1.2,
            ctx.playerPos.z + (Math.random() - 0.5) * 0.5,
          );
          shootPotion(from, to);
          ctx.sound("hiss");
        }
      } else {
        // скелет и разбойник держат дистанцию и стреляют
        if (distP > 11) { this.yaw = faceYaw; wantMove = true; }
        else if (distP < 4.5) { this.yaw = faceYaw + Math.PI; wantMove = true; }
        else this.yaw = faceYaw;
        const range = this.kind === "pillager" ? 19 : 17;
        const reload = this.kind === "pillager" ? 1.7 : 2.3;
        if (distP < range && this.arrowCd <= 0) {
          this.arrowCd = reload + Math.random() * 0.5;
          const from = new THREE.Vector3(p.x, p.y + 1.5, p.z);
          const spread = this.kind === "pillager" ? 0.35 : 0.6;
          const to = new THREE.Vector3(
            ctx.playerPos.x + (Math.random() - 0.5) * spread,
            ctx.playerPos.y + 1.3,
            ctx.playerPos.z + (Math.random() - 0.5) * spread,
          );
          shootArrow(from, to);
          ctx.sound("bow");
        }
      }
    } else if (!def.hostile && this.kind === "villager") {
      // житель: медленные прогулки, иногда «хмм», днём активнее
      this.ambT -= dt;
      if (this.ambT <= 0) {
        this.ambT = 6 + Math.random() * 8;
        ctx.sound("hmm");
      }
      this.wanderT -= dt;
      if (this.wanderT <= 0) {
        this.wanderT = 2.5 + Math.random() * 4;
        this.wandering = Math.random() < 0.5;
        this.yaw = Math.random() * Math.PI * 2;
      }
      wantMove = this.wandering;
      speed = def.speed * 0.45;
    } else {
      this.wanderT -= dt;
      if (this.wanderT <= 0) {
        this.wanderT = 2 + Math.random() * 3.5;
        this.wandering = Math.random() < 0.62;
        this.yaw = Math.random() * Math.PI * 2;
      }
      wantMove = this.wandering;
      speed = def.speed * 0.5;
    }

    const fx = -Math.sin(this.yaw);
    const fz = -Math.cos(this.yaw);
    if (wantMove) {
      this.vel.x = fx * speed;
      this.vel.z = fz * speed;
      this.phase += dt * speed * 7;
    } else {
      const fr = Math.min(1, 10 * dt);
      this.vel.x -= this.vel.x * fr;
      this.vel.z -= this.vel.z * fr;
      this.phase *= 0.85;
    }

    // горение на солнце
    this.burning =
      def.hostile && ctx.daylight > 0.6 &&
      world.skyAt(Math.floor(p.x), Math.floor(p.z)) <= p.y + 0.4;
    if (this.burning) this.hp -= 3 * dt;

    // перемещение с коллизиями
    p.x += this.vel.x * dt;
    if (this.bodyBlocked(world)) {
      p.x -= this.vel.x * dt;
      if (this.onGround && Math.hypot(this.vel.x, this.vel.z) > 0.4) this.vel.y = 7.2;
      this.vel.x = 0;
    }
    p.z += this.vel.z * dt;
    if (this.bodyBlocked(world)) {
      p.z -= this.vel.z * dt;
      if (this.onGround && Math.hypot(this.vel.x, this.vel.z) > 0.4) this.vel.y = 7.2;
      this.vel.z = 0;
    }
    p.y += this.vel.y * dt;
    const wasGround = this.onGround;
    this.onGround = false;
    const hw = def.w / 2 - 0.04;
    if (this.vel.y <= 0) {
      for (const [cx, cz] of [[-hw, -hw], [hw, -hw], [-hw, hw], [hw, hw]]) {
        if (this.solid(world, p.x + cx, p.y - 0.06, p.z + cz)) {
          p.y = Math.floor(p.y - 0.06) + 1.001;
          this.vel.y = 0;
          this.onGround = true;
          break;
        }
      }
    } else {
      for (const [cx, cz] of [[-hw, -hw], [hw, -hw], [-hw, hw], [hw, hw]]) {
        if (this.solid(world, p.x + cx, p.y + def.h + 0.05, p.z + cz)) {
          p.y = Math.floor(p.y + def.h + 0.05) - def.h - 0.01;
          this.vel.y = 0;
          break;
        }
      }
    }
    if (this.onGround && !wasGround) this.vel.x *= 0.6;

    // анимация
    const sw = Math.sin(this.phase) * 0.72;
    for (let i = 0; i < this.parts.legs.length; i++) {
      this.parts.legs[i].rotation.x = i % 2 === 0 ? sw : -sw;
    }
    if (this.kind !== "zombie") {
      for (let i = 0; i < this.parts.arms.length; i++) {
        this.parts.arms[i].rotation.x = i % 2 === 0 ? -sw * 0.6 : sw * 0.6;
      }
    }
    this.group.rotation.y = this.yaw + Math.PI;
  }
}

interface ArrowEnt {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
}

const Z_AXIS = new THREE.Vector3(0, 0, 1);
const PASSIVE_KINDS: MobKind[] = ["pig", "cow", "chicken", "sheep"];
/** мирные, тяготеющие к деревням (спавним реже) */
const VILLAGER_KINDS: MobKind[] = ["villager"];
const HOSTILE_KINDS: MobKind[] = ["zombie", "skeleton"];
/** ночная «экзотика»: криперы, пауки, разбойники */
const NIGHT_KINDS: MobKind[] = ["creeper", "spider", "pillager"];

export class MobManager {
  private scene: THREE.Scene;
  private mobs: Mob[] = [];
  private arrows: ArrowEnt[] = [];
  private spawnT = 3;
  private arrowGeo = new THREE.BoxGeometry(0.06, 0.06, 0.5);
  private arrowMat = new THREE.MeshBasicMaterial({ color: 0xd8d0b8 });
  private potions: ArrowEnt[] = [];
  private potionGeo = new THREE.BoxGeometry(0.14, 0.14, 0.14);
  private potionMat = new THREE.MeshBasicMaterial({ color: 0x9a4ad8 });

  constructor(scene: THREE.Scene) {
    this.scene = scene;
  }

  /** Стартовая стайка мирных мобов рядом со спавном */
  seed(world: World, around: THREE.Vector3) {
    for (let i = 0; i < 8; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 8 + Math.random() * 18;
      const x = Math.floor(around.x + Math.cos(a) * r);
      const z = Math.floor(around.z + Math.sin(a) * r);
      this.trySpawnAt(world, x, z, PASSIVE_KINDS, false);
    }
  }

  private canStand(world: World, x: number, z: number): number {
    const top = world.topSolid(x, z);
    const under = world.get(x, top, z);
    if (under !== GRASS && under !== DIRT && under !== SAND && under !== SNOW && under !== SWAMP_GRASS) return -1;
    if (world.get(x, top + 1, z) === WATER) return -1;
    if (world.get(x, top + 1, z) !== AIR || world.get(x, top + 2, z) !== AIR) return -1;
    return top + 1.02;
  }

  private trySpawnAt(world: World, x: number, z: number, kinds: MobKind[], hostile: boolean): boolean {
    const y = this.canStand(world, x, z);
    if (y < 0) return false;
    if (hostile) {
      // враждебные — только в темноте: ночь или под землёй
      const dark = world.skyAt(x, z) > y + 2;
      const ok = dark || this.lastDaylight < 0.35;
      if (!ok) return false;
    }
    const kind = kinds[Math.floor(Math.random() * kinds.length)];
    const mob = new Mob(kind, x + 0.5, y, z + 0.5);
    this.scene.add(mob.group);
    this.mobs.push(mob);
    return true;
  }

  private lastDaylight = 1;

  private trySpawn(world: World, ctx: MobCtx) {
    this.lastDaylight = ctx.daylight;
    let passive = 0, hostile = 0, villagers = 0, witches = 0;
    for (const m of this.mobs) {
      if (m.kind === "witch") witches++;
      else if (m.kind === "villager") villagers++;
      else if (m.def.hostile) hostile++;
      else passive++;
    }

    if (this.mobs.length > 30) return;
    const a = Math.random() * Math.PI * 2;
    const r = 16 + Math.random() * 18;
    const x = Math.floor(ctx.playerPos.x + Math.cos(a) * r);
    const z = Math.floor(ctx.playerPos.z + Math.sin(a) * r);
    const night = ctx.daylight < 0.35;
    if (night && hostile < 9) {
      // ночью 45% шанс «экзотики»: крипер / паук / разбойник
      const exotic = Math.random() < 0.45;
      if (this.trySpawnAt(world, x, z, exotic ? NIGHT_KINDS : HOSTILE_KINDS, true)) return;
    }
    // жители — только рядом с постройками: ищем доски/забор/булыжник в округе
    if (villagers < 3 && Math.random() < 0.3 && this.nearStructure(world, x, z)) {
      if (this.trySpawnAt(world, x, z, VILLAGER_KINDS, false)) return;
    }
    if (passive < 9) this.trySpawnAt(world, x, z, PASSIVE_KINDS, false);
  }

  /** Грубая проверка «похоже на деревню/аванпост»: искусственные блоки в радиусе */
  private nearStructure(world: World, cx: number, cz: number): boolean {
    for (let i = 0; i < 40; i++) {
      const x = cx + Math.floor(Math.random() * 21) - 10;
      const z = cz + Math.floor(Math.random() * 21) - 10;
      const top = world.topSolid(x, z);
      const id = world.get(x, top, z);
      // доски, забор, булыжник, книги, верстак, печь — следы построек
      if (id === PLANKS || id === FENCE || id === COBBLE || id === BOOKSHELF || id === CRAFTING_TABLE || id === FURNACE) return true;
    }
    return false;
  }

  /** Ближайший моб на луче (для удара) */
  hitTest(origin: THREE.Vector3, dir: THREE.Vector3, max: number): Mob | null {
    let best: Mob | null = null;
    let bestT = max;
    for (const m of this.mobs) {
      const p = m.group.position;
      const cx = p.x - origin.x;
      const cy = p.y + m.def.h / 2 - origin.y;
      const cz = p.z - origin.z;
      const tca = cx * dir.x + cy * dir.y + cz * dir.z;
      if (tca < 0 || tca > bestT) continue;
      const d2 = cx * cx + cy * cy + cz * cz - tca * tca;
      const rad = Math.max(m.def.w, m.def.h) * 0.5 + 0.3;
      if (d2 < rad * rad) {
        bestT = tca;
        best = m;
      }
    }
    return best;
  }

  hurt(mob: Mob, dmg: number, from: THREE.Vector3) {
    mob.hp -= dmg;
    const dx = mob.group.position.x - from.x;
    const dz = mob.group.position.z - from.z;
    const d = Math.hypot(dx, dz) || 1;
    mob.vel.x += (dx / d) * 6;
    mob.vel.z += (dz / d) * 6;
    mob.vel.y = Math.max(mob.vel.y, 4.5);
  }

  private shootArrow(from: THREE.Vector3, to: THREE.Vector3) {
    const dir = to.clone().sub(from);
    const dist = dir.length();
    dir.normalize();
    dir.x += (Math.random() - 0.5) * 0.05;
    dir.y += dist * 0.014 + (Math.random() - 0.5) * 0.03;
    dir.z += (Math.random() - 0.5) * 0.05;
    dir.normalize();
    const mesh = new THREE.Mesh(this.arrowGeo, this.arrowMat);
    mesh.position.copy(from);
    this.scene.add(mesh);
    this.arrows.push({ mesh, vel: dir.multiplyScalar(17), life: 4 });
  }

  private shootPotion(from: THREE.Vector3, to: THREE.Vector3) {
    const dir = to.clone().sub(from);
    const dist = dir.length();
    dir.normalize();
    dir.x += (Math.random() - 0.5) * 0.04;
    dir.y += dist * 0.018 + (Math.random() - 0.5) * 0.02;
    dir.z += (Math.random() - 0.5) * 0.04;
    dir.normalize();
    const mesh = new THREE.Mesh(this.potionGeo, this.potionMat);
    mesh.position.copy(from);
    this.scene.add(mesh);
    this.potions.push({ mesh, vel: dir.multiplyScalar(14), life: 4 });
  }

  update(dt: number, world: World, ctx: MobCtx) {
    this.lastDaylight = ctx.daylight;
    this.spawnT -= dt;
    if (this.spawnT <= 0) {
      this.spawnT = 2.4;
      this.trySpawn(world, ctx);
    }

    for (let i = this.mobs.length - 1; i >= 0; i--) {
      const m = this.mobs[i];
      m.update(dt, world, ctx, (f, t) => this.shootArrow(f, t), (f, t) => this.shootPotion(f, t));
      const p = m.group.position;
      if (p.distanceTo(ctx.playerPos) > 54 || p.y < -12) {
        this.scene.remove(m.group);
        this.mobs.splice(i, 1);
        continue;
      }
      if (m.burning && Math.random() < dt * 9) {
        ctx.flame(p.x, p.y + m.def.h * 0.7, p.z);
      }
      if (m.hp <= 0) {
        ctx.sound("death");
        const fd = FOOD_DROP[m.kind];
        if (fd) {
          const n = fd.n[0] + Math.floor(Math.random() * (fd.n[1] - fd.n[0] + 1));
          ctx.drop(fd.id, n, p.x, p.y + 0.4, p.z);
        }
        const ed = EXTRA_DROP[m.kind];
        if (ed) {
          const n = ed.n[0] + Math.floor(Math.random() * (ed.n[1] - ed.n[0] + 1));
          if (n > 0) ctx.drop(ed.id, n, p.x, p.y + 0.4, p.z);
        }
        this.scene.remove(m.group);
        this.mobs.splice(i, 1);
      }
    }

    // стрелы
    for (let i = this.arrows.length - 1; i >= 0; i--) {
      const ar = this.arrows[i];
      ar.vel.y -= 11 * dt;
      ar.mesh.position.addScaledVector(ar.vel, dt);
      ar.life -= dt;
      const q = ar.vel.clone().normalize();
      ar.mesh.quaternion.setFromUnitVectors(Z_AXIS, q);
      const mp = ar.mesh.position;
      const pp = ctx.playerPos;
      const hitPlayer =
        Math.abs(mp.x - pp.x) < 0.42 && mp.y > pp.y - 0.1 && mp.y < pp.y + 1.85 &&
        Math.abs(mp.z - pp.z) < 0.42;
      const solid =
        !!BLOCKS[world.get(Math.floor(mp.x), Math.floor(mp.y), Math.floor(mp.z))]?.solid;
      if (hitPlayer) {
        ctx.damagePlayer(2 + Math.floor(Math.random() * 2));
        this.scene.remove(ar.mesh);
        this.arrows.splice(i, 1);
        continue;
      }
      if (solid || ar.life <= 0 || mp.y < -20) {
        this.scene.remove(ar.mesh);
        this.arrows.splice(i, 1);
      }
    }

    // зелья ведьмы (фиолетовые, крутятся в полёте)
    for (let i = this.potions.length - 1; i >= 0; i--) {
      const po = this.potions[i];
      po.vel.y -= 13 * dt;
      po.mesh.position.addScaledVector(po.vel, dt);
      po.mesh.rotation.x += dt * 9;
      po.mesh.rotation.z += dt * 7;
      po.life -= dt;
      const mp = po.mesh.position;
      const pp = ctx.playerPos;
      const hitPlayer =
        Math.abs(mp.x - pp.x) < 0.45 && mp.y > pp.y - 0.1 && mp.y < pp.y + 1.85 &&
        Math.abs(mp.z - pp.z) < 0.45;
      const solid =
        !!BLOCKS[world.get(Math.floor(mp.x), Math.floor(mp.y), Math.floor(mp.z))]?.solid;
      if (hitPlayer) {
        ctx.damagePlayer(3 + Math.floor(Math.random() * 2));
        ctx.flame(mp.x, mp.y, mp.z);
        this.scene.remove(po.mesh);
        this.potions.splice(i, 1);
        continue;
      }
      if (solid || po.life <= 0 || mp.y < -20) {
        this.scene.remove(po.mesh);
        this.potions.splice(i, 1);
      }
    }
  }

  dispose() {
    for (const m of this.mobs) this.scene.remove(m.group);
    for (const a of this.arrows) this.scene.remove(a.mesh);
    for (const p of this.potions) this.scene.remove(p.mesh);
    this.mobs.length = 0;
    this.arrows.length = 0;
    this.potions.length = 0;
    this.arrowGeo.dispose();
    this.arrowMat.dispose();
    this.potionGeo.dispose();
    this.potionMat.dispose();
  }
}
