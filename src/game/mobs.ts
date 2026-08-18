import * as THREE from "three";
import type { World } from "./world";
import { BLOCKS, GRASS, DIRT, SAND, SNOW, WATER, AIR } from "./blocks";
import { APPLE, PORK, BEEF, CHICKEN } from "./inventory";

export type MobKind = "pig" | "cow" | "chicken" | "sheep" | "zombie" | "skeleton";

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
}

const DEFS: Record<MobKind, MobDef> = {
  pig: { w: 0.85, h: 0.85, hp: 10, speed: 1.15, hostile: false },
  cow: { w: 1.0, h: 1.15, hp: 10, speed: 1.0, hostile: false },
  chicken: { w: 0.5, h: 0.62, hp: 4, speed: 1.35, hostile: false },
  sheep: { w: 0.95, h: 1.05, hp: 8, speed: 1.05, hostile: false },
  zombie: { w: 0.6, h: 1.8, hp: 20, speed: 2.15, hostile: true },
  skeleton: { w: 0.6, h: 1.8, hp: 16, speed: 2.0, hostile: true },
};

export interface MobCtx {
  playerPos: THREE.Vector3;
  daylight: number;
  damagePlayer: (n: number) => void;
  drop: (id: number, n: number, x: number, y: number, z: number) => void;
  flame: (x: number, y: number, z: number) => void;
  sound: (k: "hurt" | "death" | "bow") => void;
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
  } else {
    // скелет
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

  update(
    dt: number,
    world: World,
    ctx: MobCtx,
    shootArrow: (from: THREE.Vector3, to: THREE.Vector3) => void,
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
      } else {
        // скелет держит дистанцию и стреляет
        if (distP > 11) { this.yaw = faceYaw; wantMove = true; }
        else if (distP < 4.5) { this.yaw = faceYaw + Math.PI; wantMove = true; }
        else this.yaw = faceYaw;
        if (distP < 17 && this.arrowCd <= 0) {
          this.arrowCd = 2.3 + Math.random() * 0.5;
          const from = new THREE.Vector3(p.x, p.y + 1.5, p.z);
          const to = new THREE.Vector3(
            ctx.playerPos.x + (Math.random() - 0.5) * 0.6,
            ctx.playerPos.y + 1.3,
            ctx.playerPos.z + (Math.random() - 0.5) * 0.6,
          );
          shootArrow(from, to);
          ctx.sound("bow");
        }
      }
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
const HOSTILE_KINDS: MobKind[] = ["zombie", "skeleton"];

export class MobManager {
  private scene: THREE.Scene;
  private mobs: Mob[] = [];
  private arrows: ArrowEnt[] = [];
  private spawnT = 3;
  private arrowGeo = new THREE.BoxGeometry(0.06, 0.06, 0.5);
  private arrowMat = new THREE.MeshBasicMaterial({ color: 0xd8d0b8 });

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
    if (x < 2 || z < 2 || x >= world.sx - 2 || z >= world.sz - 2) return -1;
    const top = world.topSolid(x, z);
    const under = world.get(x, top, z);
    if (under !== GRASS && under !== DIRT && under !== SAND && under !== SNOW) return -1;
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
    let passive = 0, hostile = 0;
    for (const m of this.mobs) (m.def.hostile ? hostile++ : passive++);

    if (this.mobs.length > 26) return;
    const a = Math.random() * Math.PI * 2;
    const r = 16 + Math.random() * 18;
    const x = Math.floor(ctx.playerPos.x + Math.cos(a) * r);
    const z = Math.floor(ctx.playerPos.z + Math.sin(a) * r);
    if (ctx.daylight < 0.35 && hostile < 7) {
      if (this.trySpawnAt(world, x, z, HOSTILE_KINDS, true)) return;
    }
    if (passive < 9) this.trySpawnAt(world, x, z, PASSIVE_KINDS, false);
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

  update(dt: number, world: World, ctx: MobCtx) {
    this.lastDaylight = ctx.daylight;
    this.spawnT -= dt;
    if (this.spawnT <= 0) {
      this.spawnT = 2.4;
      this.trySpawn(world, ctx);
    }

    for (let i = this.mobs.length - 1; i >= 0; i--) {
      const m = this.mobs[i];
      m.update(dt, world, ctx, (f, t) => this.shootArrow(f, t));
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
  }

  dispose() {
    for (const m of this.mobs) this.scene.remove(m.group);
    for (const a of this.arrows) this.scene.remove(a.mesh);
    this.mobs.length = 0;
    this.arrows.length = 0;
    this.arrowGeo.dispose();
    this.arrowMat.dispose();
  }
}
