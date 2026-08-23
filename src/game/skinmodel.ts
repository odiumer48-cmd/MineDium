import * as THREE from "three";
import { SKIN_W, SKIN_H } from "./skin";

/** Регион на скине */
type Region = { x: number; y: number; w: number; h: number };

/** Порядок материалов BoxGeometry: +x, -x, +y, -y, +z, -z */
type Faces = [Region, Region, Region, Region, Region, Region];

function remapUVs(geo: THREE.BoxGeometry, faces: Faces) {
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  for (let f = 0; f < 6; f++) {
    const r = faces[f];
    const u0 = r.x / SKIN_W;
    const u1 = (r.x + r.w) / SKIN_W;
    const vTop = 1 - r.y / SKIN_H;
    const vBot = 1 - (r.y + r.h) / SKIN_H;
    // порядок uv-вершин грани в BoxGeometry: (0,1),(1,1),(0,0),(1,0)
    const base = f * 4;
    uv.setXY(base + 0, u0, vTop);
    uv.setXY(base + 1, u1, vTop);
    uv.setXY(base + 2, u0, vBot);
    uv.setXY(base + 3, u1, vBot);
  }
  uv.needsUpdate = true;
}

function skinnedBox(
  w: number, h: number, d: number,
  faces: Faces,
  tex: THREE.Texture,
  opts?: { overlay?: boolean },
): THREE.Mesh {
  const geo = new THREE.BoxGeometry(w, h, d);
  remapUVs(geo, faces);
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: !!opts?.overlay,
    alphaTest: opts?.overlay ? 0.1 : 0,
  });
  return new THREE.Mesh(geo, mat);
}

function limbBox(
  w: number, h: number, d: number,
  faces: Faces,
  tex: THREE.Texture,
  opts?: { overlay?: boolean },
): THREE.Mesh {
  const geo = new THREE.BoxGeometry(w, h, d);
  geo.translate(0, -h / 2, 0);
  remapUVs(geo, faces);
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: !!opts?.overlay,
    alphaTest: opts?.overlay ? 0.1 : 0,
  });
  return new THREE.Mesh(geo, mat);
}

export interface SkinnedPlayer {
  group: THREE.Group;
  legs: THREE.Object3D[];
  arms: THREE.Object3D[];
}

/**
 * Стив с настоящим скином: голова, тело, руки, ноги +
 * оверлеи (шляпа, куртка, рукава, штаны) для HD-скинов.
 */
export function buildSkinnedPlayer(tex: THREE.Texture): SkinnedPlayer {
  const g = new THREE.Group();

  // голова 8×8×8
  const head = skinnedBox(0.48, 0.48, 0.48, [
    { x: 16, y: 8, w: 8, h: 8 }, // +x — левый бок
    { x: 0, y: 8, w: 8, h: 8 }, // -x — правый бок
    { x: 8, y: 0, w: 8, h: 8 }, // верх
    { x: 16, y: 0, w: 8, h: 8 }, // низ
    { x: 8, y: 8, w: 8, h: 8 }, // лицо
    { x: 24, y: 8, w: 8, h: 8 }, // затылок
  ], tex);
  head.position.set(0, 1.56, 0);
  g.add(head);

  const hat = skinnedBox(0.52, 0.52, 0.52, [
    { x: 48, y: 8, w: 8, h: 8 },
    { x: 32, y: 8, w: 8, h: 8 },
    { x: 40, y: 0, w: 8, h: 8 },
    { x: 48, y: 0, w: 8, h: 8 },
    { x: 40, y: 8, w: 8, h: 8 },
    { x: 56, y: 8, w: 8, h: 8 },
  ], tex, { overlay: true });
  hat.position.set(0, 1.56, 0);
  g.add(hat);

  // тело 8×12×4
  const body = skinnedBox(0.48, 0.6, 0.24, [
    { x: 28, y: 20, w: 4, h: 12 },
    { x: 16, y: 20, w: 4, h: 12 },
    { x: 20, y: 16, w: 8, h: 4 },
    { x: 28, y: 16, w: 8, h: 4 },
    { x: 20, y: 20, w: 8, h: 12 },
    { x: 32, y: 20, w: 8, h: 12 },
  ], tex);
  body.position.set(0, 1.02, 0);
  g.add(body);

  const jacket = skinnedBox(0.52, 0.62, 0.28, [
    { x: 28, y: 36, w: 4, h: 12 },
    { x: 16, y: 36, w: 4, h: 12 },
    { x: 20, y: 32, w: 8, h: 4 },
    { x: 28, y: 32, w: 8, h: 4 },
    { x: 20, y: 36, w: 8, h: 12 },
    { x: 32, y: 36, w: 8, h: 12 },
  ], tex, { overlay: true });
  jacket.position.set(0, 1.02, 0);
  g.add(jacket);

  const arms: THREE.Object3D[] = [];
  const legs: THREE.Object3D[] = [];

  // правая рука (у модели справа = -x)
  const rArmFaces: Faces = [
    { x: 48, y: 20, w: 4, h: 12 },
    { x: 40, y: 20, w: 4, h: 12 },
    { x: 44, y: 16, w: 4, h: 4 },
    { x: 48, y: 16, w: 4, h: 4 },
    { x: 44, y: 20, w: 4, h: 12 },
    { x: 52, y: 20, w: 4, h: 12 },
  ];
  const rArm = limbBox(0.2, 0.66, 0.2, rArmFaces, tex);
  rArm.position.set(-0.34, 1.28, 0);
  g.add(rArm);
  arms.push(rArm);

  const rSleeve = limbBox(0.24, 0.68, 0.24, [
    { x: 48, y: 36, w: 4, h: 12 },
    { x: 40, y: 36, w: 4, h: 12 },
    { x: 44, y: 32, w: 4, h: 4 },
    { x: 48, y: 32, w: 4, h: 4 },
    { x: 44, y: 36, w: 4, h: 12 },
    { x: 52, y: 36, w: 4, h: 12 },
  ], tex, { overlay: true });
  rSleeve.position.set(-0.34, 1.28, 0);
  g.add(rSleeve);
  arms.push(rSleeve);

  // левая рука
  const lArm = limbBox(0.2, 0.66, 0.2, [
    { x: 40, y: 52, w: 4, h: 12 },
    { x: 32, y: 52, w: 4, h: 12 },
    { x: 36, y: 48, w: 4, h: 4 },
    { x: 40, y: 48, w: 4, h: 4 },
    { x: 36, y: 52, w: 4, h: 12 },
    { x: 44, y: 52, w: 4, h: 12 },
  ], tex);
  lArm.position.set(0.34, 1.28, 0);
  g.add(lArm);
  arms.push(lArm);

  const lSleeve = limbBox(0.24, 0.68, 0.24, [
    { x: 56, y: 52, w: 4, h: 12 },
    { x: 48, y: 52, w: 4, h: 12 },
    { x: 52, y: 48, w: 4, h: 4 },
    { x: 56, y: 48, w: 4, h: 4 },
    { x: 52, y: 52, w: 4, h: 12 },
    { x: 60, y: 52, w: 4, h: 12 },
  ], tex, { overlay: true });
  lSleeve.position.set(0.34, 1.28, 0);
  g.add(lSleeve);
  arms.push(lSleeve);

  // правая нога
  const rLeg = limbBox(0.22, 0.72, 0.22, [
    { x: 8, y: 20, w: 4, h: 12 },
    { x: 0, y: 20, w: 4, h: 12 },
    { x: 4, y: 16, w: 4, h: 4 },
    { x: 8, y: 16, w: 4, h: 4 },
    { x: 4, y: 20, w: 4, h: 12 },
    { x: 12, y: 20, w: 4, h: 12 },
  ], tex);
  rLeg.position.set(-0.13, 0.72, 0);
  g.add(rLeg);
  legs.push(rLeg);

  const rPants = limbBox(0.26, 0.74, 0.26, [
    { x: 8, y: 36, w: 4, h: 12 },
    { x: 0, y: 36, w: 4, h: 12 },
    { x: 4, y: 32, w: 4, h: 4 },
    { x: 8, y: 32, w: 4, h: 4 },
    { x: 4, y: 36, w: 4, h: 12 },
    { x: 12, y: 36, w: 4, h: 12 },
  ], tex, { overlay: true });
  rPants.position.set(-0.13, 0.72, 0);
  g.add(rPants);
  legs.push(rPants);

  // левая нога
  const lLeg = limbBox(0.22, 0.72, 0.22, [
    { x: 24, y: 52, w: 4, h: 12 },
    { x: 16, y: 52, w: 4, h: 12 },
    { x: 20, y: 48, w: 4, h: 4 },
    { x: 24, y: 48, w: 4, h: 4 },
    { x: 20, y: 52, w: 4, h: 12 },
    { x: 28, y: 52, w: 4, h: 12 },
  ], tex);
  lLeg.position.set(0.13, 0.72, 0);
  g.add(lLeg);
  legs.push(lLeg);

  const lPants = limbBox(0.26, 0.74, 0.26, [
    { x: 8, y: 52, w: 4, h: 12 },
    { x: 0, y: 52, w: 4, h: 12 },
    { x: 4, y: 48, w: 4, h: 4 },
    { x: 8, y: 48, w: 4, h: 4 },
    { x: 4, y: 52, w: 4, h: 12 },
    { x: 12, y: 52, w: 4, h: 12 },
  ], tex, { overlay: true });
  lPants.position.set(0.13, 0.72, 0);
  g.add(lPants);
  legs.push(lPants);

  return { group: g, legs: [rLeg, rPants, lLeg, lPants], arms: [rArm, rSleeve, lArm, lSleeve] };
}

/** Рука от первого лица (текстурированная кожа правой руки) */
export function buildFirstPersonArm(tex: THREE.Texture): THREE.Mesh {
  const geo = new THREE.BoxGeometry(0.26, 0.26, 0.62);
  remapUVs(geo, [
    { x: 48, y: 20, w: 4, h: 12 },
    { x: 40, y: 20, w: 4, h: 12 },
    { x: 44, y: 16, w: 4, h: 4 },
    { x: 48, y: 16, w: 4, h: 4 },
    { x: 44, y: 20, w: 4, h: 12 },
    { x: 52, y: 20, w: 4, h: 12 },
  ]);
  return new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex }));
}
