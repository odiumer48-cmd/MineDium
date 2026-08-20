import * as THREE from "three";
import type { World } from "./world";
import { WATER } from "./blocks";
import { FISH } from "./inventory";

export interface FishCtx {
  playerPos: THREE.Vector3;
  drop: (id: number, n: number, x: number, y: number, z: number) => void;
  sound: (k: "hurt" | "death") => void;
}

interface Fish {
  group: THREE.Group;
  tail: THREE.Object3D;
  vel: THREE.Vector3;
  hp: number;
  wanderT: number;
  yaw: number;
  outOfWater: number;
  phase: number;
  hurtT: number;
}

const FISH_COLORS = [0x5a86c8, 0xc8785a, 0x8a5ac8, 0x5ac89a, 0xc8b05a];

function buildFish(color: number): { group: THREE.Group; tail: THREE.Object3D } {
  const g = new THREE.Group();
  const mk = (w: number, h: number, d: number, c: number) =>
    new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color: c }));
  const body = mk(0.18, 0.24, 0.55, color);
  body.position.set(0, 0, 0);
  const head = mk(0.14, 0.18, 0.18, color);
  head.position.set(0, 0.02, 0.3);
  const tailGeo = new THREE.BoxGeometry(0.04, 0.2, 0.16);
  tailGeo.translate(0, 0, -0.08);
  const tail = new THREE.Mesh(tailGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(0.75) }));
  tail.position.set(0, 0, -0.27);
  const fin = mk(0.02, 0.12, 0.12, new THREE.Color(color).multiplyScalar(0.8).getHex());
  fin.position.set(0, 0.15, 0);
  g.add(body, head, tail, fin);
  return { group: g, tail };
}

export class FishManager {
  private scene: THREE.Scene;
  private fishes: Fish[] = [];
  private spawnT = 2;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
  }

  private waterAt(world: World, x: number, y: number, z: number) {
    return world.get(Math.floor(x), Math.floor(y), Math.floor(z)) === WATER;
  }

  /** Найти случайную воду рядом с игроком */
  private findWater(world: World, around: THREE.Vector3): THREE.Vector3 | null {
    for (let i = 0; i < 24; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 5 + Math.random() * 18;
      const x = Math.floor(around.x + Math.cos(a) * r);
      const z = Math.floor(around.z + Math.sin(a) * r);
      // ищем столбец воды
      for (let y = world.sy - 1; y >= 1; y--) {
        if (world.get(x, y, z) === WATER) {
          return new THREE.Vector3(x + 0.5, y + 0.4, z + 0.5);
        }
      }
    }
    return null;
  }

  hurt(f: Fish, dmg: number, from: THREE.Vector3) {
    f.hp -= dmg;
    const d = f.group.position.clone().sub(from);
    d.y = 0;
    if (d.lengthSq() > 0.001) d.normalize();
    f.vel.addScaledVector(d, 5);
    f.vel.y = 3;
    f.hurtT = 0.3;
  }

  hitTest(origin: THREE.Vector3, dir: THREE.Vector3, max: number): Fish | null {
    let best: Fish | null = null;
    let bestT = max;
    for (const f of this.fishes) {
      const p = f.group.position;
      const cx = p.x - origin.x, cy = p.y - origin.y, cz = p.z - origin.z;
      const tca = cx * dir.x + cy * dir.y + cz * dir.z;
      if (tca < 0 || tca > bestT) continue;
      const d2 = cx * cx + cy * cy + cz * cz - tca * tca;
      if (d2 < 0.45) {
        bestT = tca;
        best = f;
      }
    }
    return best;
  }

  update(dt: number, world: World, ctx: FishCtx) {
    this.spawnT -= dt;
    if (this.spawnT <= 0) {
      this.spawnT = 3;
      if (this.fishes.length < 12) {
        const spot = this.findWater(world, ctx.playerPos);
        if (spot) {
          const color = FISH_COLORS[Math.floor(Math.random() * FISH_COLORS.length)];
          const { group, tail } = buildFish(color);
          group.position.copy(spot);
          this.scene.add(group);
          this.fishes.push({
            group, tail,
            vel: new THREE.Vector3(),
            hp: 3,
            wanderT: 0,
            yaw: Math.random() * Math.PI * 2,
            outOfWater: 0,
            phase: Math.random() * Math.PI * 2,
            hurtT: 0,
          });
        }
      }
    }

    for (let i = this.fishes.length - 1; i >= 0; i--) {
      const f = this.fishes[i];
      const p = f.group.position;
      f.hurtT = Math.max(0, f.hurtT - dt);
      f.group.visible = f.hurtT <= 0 || Math.floor(f.hurtT * 20) % 2 === 0;

      const inWater = this.waterAt(world, p.x, p.y, p.z);

      // всплытие/погружение к воде
      if (!inWater) {
        f.outOfWater += dt;
        f.vel.y -= 18 * dt; // падает на суше
      } else {
        f.outOfWater = 0;
        // держимся в толще воды
        f.wanderT -= dt;
        if (f.wanderT <= 0) {
          f.wanderT = 1.5 + Math.random() * 3;
          f.yaw = Math.random() * Math.PI * 2;
        }
        const sp = 1.6;
        f.vel.x += (Math.sin(f.yaw) * sp - f.vel.x) * Math.min(1, 3 * dt);
        f.vel.z += (Math.cos(f.yaw) * sp - f.vel.z) * Math.min(1, 3 * dt);
        const top = world.topWater(Math.floor(p.x), Math.floor(p.z));
        const target = top >= 0 ? top + 0.5 : p.y;
        f.vel.y += ((target - 0.2 - p.y) * 2 - f.vel.y) * Math.min(1, 2.5 * dt);
      }

      f.vel.x *= 1 - Math.min(1, (inWater ? 1.2 : 0.2) * dt);
      f.vel.z *= 1 - Math.min(1, (inWater ? 1.2 : 0.2) * dt);

      p.x += f.vel.x * dt;
      p.y += f.vel.y * dt;
      p.z += f.vel.z * dt;
      if (p.y < 0.3) { p.y = 0.3; f.vel.y = 0; }

      // не заплываем в твёрдые блоки
      if (world.get(Math.floor(p.x), Math.floor(p.y), Math.floor(p.z)) !== WATER && inWater) {
        p.x -= f.vel.x * dt;
        p.z -= f.vel.z * dt;
        f.yaw += Math.PI / 2;
      }

      // поворот по направлению движения + виляние хвостом
      const horiz = Math.hypot(f.vel.x, f.vel.z);
      if (horiz > 0.1) f.yaw = Math.atan2(f.vel.x, f.vel.z);
      f.group.rotation.y = f.yaw;
      f.phase += dt * (4 + horiz * 4);
      f.tail.rotation.y = Math.sin(f.phase) * 0.6;
      f.group.rotation.z = Math.sin(f.phase * 0.7) * 0.08;

      // умирает на суше или от урона
      if (f.outOfWater > 4 || f.hp <= 0 || p.distanceTo(ctx.playerPos) > 60) {
        if (f.hp <= 0) {
          ctx.sound("death");
          ctx.drop(FISH, 1, p.x, p.y, p.z);
        }
        this.scene.remove(f.group);
        this.fishes.splice(i, 1);
      }
    }
  }

  dispose() {
    for (const f of this.fishes) this.scene.remove(f.group);
    this.fishes.length = 0;
  }
}
