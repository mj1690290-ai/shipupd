import * as THREE from 'three';
import type { BridgeDef, OpenableContainer, PortCraneRig, PortDef } from './types';
import {
  BRIDGE_ZS,
  PORTS,
  activePortAt,
  cen,
  eastEdge,
  inPortOrRoadZone,
  ramp,
  roadX_E,
  roadX_W,
  smstep,
  terr,
  westEdge,
} from './worldMath';
import { makeContTex, type ProceduralTextures } from './textures';

export const PORT_CONT_COLORS = [
  0x1e6fd6, 0xd93829, 0x25a162, 0xeba016, 0x8c3cb8, 0x14a8a8, 0xd65384, 0xe05d26,
];

const M = (c: number, o: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: 0.58, metalness: 0.22 }, o));

export function createOpenableContainer(
  hex: number,
  cargoKind: number,
  tag: string,
  tex: ProceduralTextures,
  maxAniso: number
): {
  g: THREE.Group;
  leftHinge: THREE.Group;
  rightHinge: THREE.Group;
  lockMat: THREE.MeshBasicMaterial;
} {
  const g = new THREE.Group();
  const cTex = makeContTex(hex, tag, maxAniso);
  const cMat = new THREE.MeshStandardMaterial({ map: cTex, roughness: 0.36, metalness: 0.38 });
  const innerMat = M(0x3a434d, { roughness: 0.8 });
  const doorMat = new THREE.MeshStandardMaterial({ map: cTex, roughness: 0.34, metalness: 0.4 });
  const barMat = M(0xd2dce0, { metalness: 0.82, roughness: 0.28 });
  const woodCrateM = new THREE.MeshStandardMaterial({ map: tex.wood, roughness: 0.78 });

  const addBox = (
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    m: THREE.Material,
    par: THREE.Object3D = g
  ) => {
    const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    o.position.set(x, y, z);
    o.castShadow = o.receiveShadow = true;
    par.add(o);
    return o;
  };

  addBox(2.7, 0.1, 6.2, 0, 0.05, 0, innerMat);
  addBox(2.7, 0.12, 6.2, 0, 2.64, 0, cMat);
  addBox(0.1, 2.52, 6.2, -1.3, 1.35, 0, cMat);
  addBox(0.1, 2.52, 6.2, 1.3, 1.35, 0, cMat);
  addBox(2.7, 2.52, 0.1, 0, 1.35, -3.05, cMat);

  const lockMat = new THREE.MeshBasicMaterial({ color: 0x40ff80 });
  for (const lx of [-1.25, 1.25]) {
    for (const lz of [-2.95, 2.95]) {
      const lm2 = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.16), lockMat);
      lm2.position.set(lx, 0.08, lz);
      g.add(lm2);
    }
  }

  const cargo = new THREE.Group();
  g.add(cargo);
  if (cargoKind % 3 === 0) {
    for (const cz of [-2.0, -0.4, 1.1]) {
      addBox(1.05, 1.0, 1.25, -0.55, 0.6, cz, woodCrateM, cargo);
      addBox(1.0, 0.95, 1.2, 0.58, 0.57, cz, M(0x9a6d38), cargo);
    }
    addBox(1.1, 0.85, 1.2, -0.5, 1.52, -1.9, M(0xd6a15c), cargo);
  } else if (cargoKind % 3 === 1) {
    const dm1 = M(0x286cb0, { metalness: 0.42, roughness: 0.4 });
    const dm2 = M(0xd44528, { metalness: 0.42, roughness: 0.4 });
    for (const cz of [-2.1, -0.9, 0.3]) {
      for (const cx of [-0.65, 0, 0.65]) {
        const d = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.95, 12), cx + cz > 0 ? dm1 : dm2);
        d.position.set(cx, 0.58, cz);
        d.castShadow = d.receiveShadow = true;
        cargo.add(d);
      }
    }
    addBox(1.8, 0.75, 1.1, 0, 0.48, 1.55, M(0x3a8c5e), cargo);
  } else {
    addBox(2.1, 0.14, 1.8, 0, 0.17, -1.6, woodCrateM, cargo);
    addBox(1.9, 1.25, 1.6, 0, 0.86, -1.6, M(0xd8dfe6), cargo);
    addBox(2.1, 0.14, 1.8, 0, 0.17, 0.6, woodCrateM, cargo);
    addBox(1.85, 1.1, 1.55, 0, 0.78, 0.6, M(0x4b7cb5), cargo);
    addBox(1.3, 0.7, 1.1, 0, 1.68, 0.6, M(0xe6aa35), cargo);
  }

  const leftHinge = new THREE.Group();
  leftHinge.position.set(-1.3, 1.35, 3.05);
  g.add(leftHinge);
  addBox(1.28, 2.48, 0.09, 0.64, 0, 0, doorMat, leftHinge);
  addBox(0.06, 2.1, 0.06, 1.12, 0, 0.07, barMat, leftHinge);

  const rightHinge = new THREE.Group();
  rightHinge.position.set(1.3, 1.35, 3.05);
  g.add(rightHinge);
  addBox(1.28, 2.48, 0.09, -0.64, 0, 0, doorMat, rightHinge);
  addBox(0.06, 2.1, 0.06, -1.12, 0, 0.07, barMat, rightHinge);

  return { g, leftHinge, rightHinge, lockMat };
}

export function disposeContainerGroup(group: THREE.Object3D, sharedWoodTex?: THREE.Texture): void {
  const mats = new Set<THREE.Material>();
  group.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.geometry?.dispose();
      if (Array.isArray(child.material)) {
        for (const m of child.material) if (m) mats.add(m);
      } else if (child.material) {
        mats.add(child.material);
      }
    }
  });
  for (const m of mats) {
    const std = m as THREE.MeshStandardMaterial;
    if (std.map && std.map !== sharedWoodTex && !std.map.userData?.cachedContTex) {
      std.map.dispose();
    }
    m.dispose();
  }
}

export interface WorldEnvironment {
  portContMats: THREE.MeshStandardMaterial[];
  PORT_COL: [number, number, number, number, number, number][];
  portGroups: THREE.Group[];
  portCranes: Record<number, PortCraneRig>;
  portAuxCranes: Record<number, [PortCraneRig, PortCraneRig]>;
  portOpenContainers: OpenableContainer[];
  BRIDGES: BridgeDef[];
  buoys: { g: THREE.Group; topLight: THREE.Mesh; side: number; bz: number }[];
  seagulls: { g: THREE.Group; lWing: THREE.Mesh; rWing: THREE.Mesh; angle: number; radius: number; yBase: number; zOff: number }[];
  lampBulbM: THREE.MeshBasicMaterial;
  bridgeLampBulbM: THREE.MeshBasicMaterial;
  houseWinMat: THREE.MeshStandardMaterial;
  updateTerrain: (sx0: number, sz0: number) => void;
  updateFoliageAndCity: (sz: number) => void;
  updateDynamicEnv: (t: number, shipX: number, shipZ: number, nightV: number, sea: number, waveFn: (x: number, z: number) => number) => void;
}

function makeLeafCluster(
  r: number,
  sx: number,
  sy: number,
  sz: number,
  ox: number,
  oy: number,
  oz: number,
  seed: number
): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(r, 1);
  const P = g.attributes.position;
  for (let i = 0; i < P.count; i++) {
    const vx = P.getX(i);
    const vy = P.getY(i);
    const vz = P.getZ(i);
    const n = 1 + 0.22 * Math.sin(vx * 2.7 + seed) + 0.18 * Math.cos(vy * 3.1 - seed) + 0.15 * Math.sin(vz * 2.9 + seed * 2);
    P.setXYZ(i, vx * n * sx + ox, vy * n * sy + oy, vz * n * sz + oz);
  }
  g.computeVertexNormals();
  return g;
}

export function buildWorldEnvironment(
  scene: THREE.Scene,
  tex: ProceduralTextures,
  maxAniso: number,
  isSoftwareGl: boolean
): WorldEnvironment {
  // 1. Dynamic Radially-Graded Terrain Mesh (±1300m horizon coverage, high precision near river & ports, Zero-GC analytical normals)
  const TSEG = 112;
  const bgeo = new THREE.PlaneGeometry(2, 2, TSEG, TSEG);
  bgeo.rotateX(-Math.PI / 2);
  const VCOUNT = bgeo.attributes.position.count;
  const LX = new Float32Array(VCOUNT);
  const LZ = new Float32Array(VCOUNT);
  const HGRID = new Float32Array(VCOUNT);
  const row = TSEG + 1;
  const AXIS_OFF = new Float32Array(row);
  for (let k = 0; k <= TSEG; k++) {
    const u = (2 * k) / TSEG - 1;
    const au = Math.abs(u);
    AXIS_OFF[k] = Math.sign(u) * (310 * au + 990 * au * au * au);
  }
  for (let iz = 0; iz <= TSEG; iz++) {
    const oz = AXIS_OFF[iz];
    for (let ix = 0; ix <= TSEG; ix++) {
      const i = iz * row + ix;
      const ox = AXIS_OFF[ix];
      LX[i] = ox;
      LZ[i] = oz;
      bgeo.attributes.position.setXYZ(i, ox, 0, oz);
    }
  }
  bgeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(VCOUNT * 3), 3));
  const bankM = new THREE.Mesh(bgeo, new THREE.MeshLambertMaterial({ vertexColors: true }));
  bankM.receiveShadow = true;
  bankM.frustumCulled = false;
  scene.add(bankM);

  const TRAMP_H = [-4.5, -0.4, 0.6, 2.3, 3.2, 10, 22];
  const TRAMP_R = [0.24, 0.62, 0.86, 0.82, 0.34, 0.22, 0.39];
  const TRAMP_G = [0.21, 0.54, 0.76, 0.73, 0.56, 0.46, 0.41];
  const TRAMP_B = [0.15, 0.36, 0.5, 0.48, 0.23, 0.16, 0.37];

  let bx0 = 1e9;
  let bz0 = 1e9;
  const updateTerrain = (sx0: number, sz0: number) => {
    const sx = Math.round(sx0 / 8) * 8;
    const sz = Math.round(sz0 / 8) * 8;
    if (sx === bx0 && sz === bz0) return;
    bx0 = sx;
    bz0 = sz;
    bankM.position.set(sx, 0, sz);
    const P = bgeo.attributes.position;
    const N = bgeo.attributes.normal;
    const C = bgeo.attributes.color;
    const pArr = P.array as Float32Array;
    const nArr = N.array as Float32Array;
    const cArr = C.array as Float32Array;

    for (let i = 0; i < VCOUNT; i++) {
      const wx = sx + LX[i];
      const wz = sz + LZ[i];
      const h = terr(wx, wz);
      HGRID[i] = h;
      const i3 = i * 3;
      pArr[i3 + 1] = h;

      const wl = westEdge(wz);
      const er = eastEdge(wz);
      const e = wx <= wl ? wl - wx : wx - er;
      if (h > 0.2 && h < 2.7 && e > 1 && e < 42) {
        const rip = 0.92 + 0.09 * Math.sin(wx * 0.45 + wz * 0.18) + 0.05 * Math.cos(wz * 0.6);
        cArr[i3] = 0.88 * rip;
        cArr[i3 + 1] = 0.77 * rip;
        cArr[i3 + 2] = 0.52 * rip;
      } else {
        let ri = 0;
        while (ri < 5 && h > TRAMP_H[ri + 1]) ri++;
        const t = Math.max(0, Math.min(1, (h - TRAMP_H[ri]) / (TRAMP_H[ri + 1] - TRAMP_H[ri])));
        let cr = TRAMP_R[ri] + (TRAMP_R[ri + 1] - TRAMP_R[ri]) * t;
        let cg = TRAMP_G[ri] + (TRAMP_G[ri + 1] - TRAMP_G[ri]) * t;
        const cb = TRAMP_B[ri] + (TRAMP_B[ri + 1] - TRAMP_B[ri]) * t;
        if (e >= 32) {
          cr *= 0.88 + 0.22 * Math.sin(wz * 0.07 + wx * 0.05);
          cg *= 0.9 + 0.18 * Math.sin(wz * 0.05);
        }
        cArr[i3] = cr;
        cArr[i3 + 1] = cg;
        cArr[i3 + 2] = cb;
      }
    }

    for (let iz = 0; iz <= TSEG; iz++) {
      const iz0 = iz > 0 ? iz - 1 : 0;
      const iz1 = iz < TSEG ? iz + 1 : TSEG;
      const dz = Math.max(1e-3, AXIS_OFF[iz1] - AXIS_OFF[iz0]);
      for (let ix = 0; ix <= TSEG; ix++) {
        const ix0 = ix > 0 ? ix - 1 : 0;
        const ix1 = ix < TSEG ? ix + 1 : TSEG;
        const dx = Math.max(1e-3, AXIS_OFF[ix1] - AXIS_OFF[ix0]);
        const idx = iz * row + ix;
        const dhx = HGRID[iz * row + ix1] - HGRID[iz * row + ix0];
        const dhz = HGRID[iz1 * row + ix] - HGRID[iz0 * row + ix];
        const nx = -(dhx / dx);
        const nz = -(dhz / dz);
        const ny = 1.0;
        const inv = 1 / Math.hypot(nx, ny, nz);
        const i3 = idx * 3;
        nArr[i3] = nx * inv;
        nArr[i3 + 1] = ny * inv;
        nArr[i3 + 2] = nz * inv;
      }
    }
    P.needsUpdate = N.needsUpdate = C.needsUpdate = true;
  };
  void ramp;

  // Materials
  const asphaltM = new THREE.MeshStandardMaterial({ map: tex.asphalt, roughness: 0.82, metalness: 0.06 });
  const highwayAsphaltM = new THREE.MeshStandardMaterial({
    map: tex.highwayAsphalt,
    roughness: 0.78,
    metalness: 0.08,
    side: THREE.DoubleSide,
  });
  const concreteM = new THREE.MeshStandardMaterial({ map: tex.concrete, roughness: 0.84, metalness: 0.06 });
  const quayWallM = new THREE.MeshStandardMaterial({ map: tex.quayWall, roughness: 0.88, metalness: 0.05, side: THREE.DoubleSide });
  const safetyCurbM = new THREE.MeshStandardMaterial({ map: tex.safetyCurb, roughness: 0.65, metalness: 0.08, side: THREE.DoubleSide });
  const curbM = M(0xc8d0d8, { roughness: 0.75, metalness: 0.08, side: THREE.DoubleSide });
  const bermM = M(0x6e7780, { roughness: 0.9, side: THREE.DoubleSide });
  const yellowLineM = M(0xf5bc2a, { roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide });
  const whiteLineM = M(0xf2f6fa, { roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide });
  const bridgeConcreteM = M(0xc2cad2, { roughness: 0.74, metalness: 0.12, side: THREE.DoubleSide });
  const bridgeTowerM = M(0xeff4f8, { roughness: 0.42, metalness: 0.28 });
  const bridgeCableM = M(0xd6e0e8, { roughness: 0.32, metalness: 0.68 });
  const guardRailM = M(0xd2dce4, { metalness: 0.72, roughness: 0.28 });
  const lampPoleM = M(0x96a2ad, { metalness: 0.72, roughness: 0.28 });
  const lampBulbM = new THREE.MeshBasicMaterial({ color: 0xffe6a3 });
  const bridgeLampBulbM = new THREE.MeshBasicMaterial({ color: 0xffea9f });

  // Instanced Streetlamps & Guardrail Posts across both highways for locked 60fps
  const lampTransforms: { x: number; y: number; z: number; rotY: number }[] = [];
  const railTransforms: { x: number; y: number; z: number; rotY: number; len: number }[] = [];

  function buildClearRiversideHighway(
    xFn: (z: number) => number,
    edgeFn: (z: number) => number,
    zStart: number,
    zEnd: number,
    riverSide: 1 | -1,
    step = 14
  ) {
    const rPos: number[] = [];
    const rUv: number[] = [];
    const rIdx: number[] = [];
    const promPos: number[] = [];
    const promUv: number[] = [];
    const promIdx: number[] = [];
    const curbPos: number[] = [];
    const curbUv: number[] = [];
    const curbIdx: number[] = [];
    const wallPos: number[] = [];
    const wallUv: number[] = [];
    const wallIdx: number[] = [];
    const outCurbPos: number[] = [];
    const outCurbIdx: number[] = [];
    const bermPos: number[] = [];
    const bermIdx: number[] = [];

    let rv = 0,
      pv = 0,
      cv = 0,
      wv = 0,
      ocv = 0,
      bv = 0;

    for (let z = zStart; z <= zEnd; z += step) {
      const rx = xFn(z);
      const uV = (z - zStart) / 32;
      const isPort = !!activePortAt(z);

      // 1. Crisp 14m-wide 4-lane asphalt highway (double yellow center + dashed white lanes + white shoulders)
      rPos.push(rx - 7.0, 3.84, z, rx + 7.0, 3.84, z);
      rUv.push(0, uV, 1, uV);
      if (z > zStart) rIdx.push(rv - 2, rv - 1, rv, rv - 1, rv + 1, rv);
      rv += 2;

      // Outer curb & grassy berm slope
      const outX = rx + riverSide * 7.0;
      const outCurbX = rx + riverSide * 7.6;
      const bermX = rx + riverSide * 10.2;
      if (riverSide > 0) {
        outCurbPos.push(outX, 3.92, z, outCurbX, 3.92, z);
        bermPos.push(outCurbX, 3.84, z, bermX, 2.85, z);
      } else {
        outCurbPos.push(outCurbX, 3.92, z, outX, 3.92, z);
        bermPos.push(bermX, 2.85, z, outCurbX, 3.84, z);
      }
      if (z > zStart) {
        outCurbIdx.push(ocv - 2, ocv - 1, ocv, ocv - 1, ocv + 1, ocv);
        bermIdx.push(bv - 2, bv - 1, bv, bv - 1, bv + 1, bv);
      }
      ocv += 2;
      bv += 2;

      // 2. River-side paved promenade + Yellow-Black striped embankment curb + Concrete Quay Wall (matches Screenshot 2!)
      const roadInnerEdge = rx - riverSide * 7.0;
      const curbInner = isPort ? roadInnerEdge - riverSide * 1.4 : edgeFn(z) + riverSide * 2.2;
      const quayTopEdge = isPort ? curbInner : edgeFn(z) + riverSide * 0.4;

      if (riverSide > 0) {
        promPos.push(curbInner, 3.83, z, roadInnerEdge, 3.83, z);
        curbPos.push(quayTopEdge, 3.94, z, curbInner, 3.94, z);
        wallPos.push(quayTopEdge, 3.94, z, quayTopEdge, -1.6, z);
      } else {
        promPos.push(roadInnerEdge, 3.83, z, curbInner, 3.83, z);
        curbPos.push(curbInner, 3.94, z, quayTopEdge, 3.94, z);
        wallPos.push(quayTopEdge, -1.6, z, quayTopEdge, 3.94, z);
      }
      promUv.push(0, uV * 1.4, 1, uV * 1.4);
      curbUv.push(0, uV, 1, uV);
      wallUv.push(uV * 0.4, 1, uV * 0.4, 0);

      if (z > zStart) {
        promIdx.push(pv - 2, pv - 1, pv, pv - 1, pv + 1, pv);
        curbIdx.push(cv - 2, cv - 1, cv, cv - 1, cv + 1, cv);
        wallIdx.push(wv - 2, wv - 1, wv, wv - 1, wv + 1, wv);
      }
      pv += 2;
      cv += 2;
      wv += 2;

      // 3. Guardrail & Streetlamp instance coordinates (leave slip-ramp openings completely clear of poles & rails!)
      if (z > zStart && !isPort) {
        const zMid = z - step / 2;
        const nearSlipMouth = BRIDGE_ZS.some((bz) => {
          const ad = Math.abs(zMid - bz);
          return ad > 142 && ad < 212;
        });
        if (!nearSlipMouth) {
          const xPrev = xFn(z - step);
          const gx0 = xPrev - riverSide * 7.35;
          const gx1 = rx - riverSide * 7.35;
          const dx = gx1 - gx0;
          const len = Math.hypot(dx, step);
          railTransforms.push({
            x: (gx0 + gx1) / 2,
            y: 4.46,
            z: zMid,
            rotY: Math.atan2(dx, step),
            len: len + 0.25,
          });
        }

        const lampClear = !BRIDGE_ZS.some((bz) => {
          const ad = Math.abs(z - bz);
          return ad > 136 && ad < 212;
        });
        if (lampClear && Math.round((z - zStart) / step) % 5 === 0) {
          lampTransforms.push({
            x: rx - riverSide * 7.55,
            y: 3.85,
            z,
            rotY: riverSide > 0 ? 0 : Math.PI,
          });
        }
      }
    }

    const addGeo = (pArr: number[], iArr: number[], mat: THREE.Material, uvArr?: number[]) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pArr, 3));
      if (uvArr) g.setAttribute('uv', new THREE.Float32BufferAttribute(uvArr, 2));
      g.setIndex(iArr);
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, mat);
      m.receiveShadow = true;
      scene.add(m);
    };

    addGeo(rPos, rIdx, highwayAsphaltM, rUv);
    addGeo(promPos, promIdx, concreteM, promUv);
    addGeo(curbPos, curbIdx, safetyCurbM, curbUv);
    addGeo(wallPos, wallIdx, quayWallM, wallUv);
    addGeo(outCurbPos, outCurbIdx, curbM);
    addGeo(bermPos, bermIdx, bermM);
  }

  buildClearRiversideHighway(roadX_E, eastEdge, -5050, 1520, 1, 14);
  buildClearRiversideHighway(roadX_W, westEdge, -5050, 1520, -1, 14);

  // Instanced guardrails & highway streetlamps (ultra fast 60fps!)
  {
    const dm = new THREE.Object3D();
    const rMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.16, 0.34, 1), guardRailM, railTransforms.length);
    const pMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.14, 0.85, 0.14), lampPoleM, railTransforms.length);
    railTransforms.forEach((rt, i) => {
      dm.position.set(rt.x, rt.y, rt.z);
      dm.rotation.set(0, rt.rotY, 0);
      dm.scale.set(1, 1, rt.len);
      dm.updateMatrix();
      rMesh.setMatrixAt(i, dm.matrix);

      dm.position.set(rt.x, rt.y - 0.3, rt.z);
      dm.scale.set(1, 1, 1);
      dm.updateMatrix();
      pMesh.setMatrixAt(i, dm.matrix);
    });
    rMesh.frustumCulled = pMesh.frustumCulled = false;
    scene.add(rMesh, pMesh);

    const lpPost = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.12, 0.18, 7.6, 8), lampPoleM, lampTransforms.length);
    const lpArm = new THREE.InstancedMesh(new THREE.BoxGeometry(1.8, 0.16, 0.2), lampPoleM, lampTransforms.length);
    const lpBulb = new THREE.InstancedMesh(new THREE.BoxGeometry(0.75, 0.2, 0.34), lampBulbM, lampTransforms.length);
    lampTransforms.forEach((lt, i) => {
      dm.rotation.set(0, lt.rotY, 0);
      dm.scale.set(1, 1, 1);
      dm.position.set(lt.x, lt.y + 3.8, lt.z);
      dm.updateMatrix();
      lpPost.setMatrixAt(i, dm.matrix);

      const dirSign = lt.rotY === 0 ? 1 : -1;
      dm.position.set(lt.x + dirSign * 0.85, lt.y + 7.5, lt.z);
      dm.updateMatrix();
      lpArm.setMatrixAt(i, dm.matrix);

      dm.position.set(lt.x + dirSign * 1.4, lt.y + 7.36, lt.z);
      dm.updateMatrix();
      lpBulb.setMatrixAt(i, dm.matrix);
    });
    lpPost.frustumCulled = lpArm.frustumCulled = lpBulb.frustumCulled = false;
    scene.add(lpPost, lpArm, lpBulb);
  }

  // 2. Five Grand Steel Arch & Box-Girder River Bridges (aligned seamlessly to riverside highways & river channel!)
  const BRIDGES: BridgeDef[] = [];
  const bridgeRailUnitGeo = new THREE.BoxGeometry(0.46, 1.12, 1);
  const bridgePoleUnitGeo = new THREE.CylinderGeometry(0.11, 0.15, 5.2, 6);
  const bridgeBulbUnitGeo = new THREE.SphereGeometry(0.26, 8, 6);
  const bridgeSuspUnitGeo = new THREE.CylinderGeometry(0.085, 0.085, 1, 6);
  const bInstObj = new THREE.Object3D();

  for (let idx = 0; idx < BRIDGE_ZS.length; idx++) {
    const bz = BRIDGE_ZS[idx];
    const bg = new THREE.Group();
    scene.add(bg);
    const wBank = westEdge(bz);
    const eBank = eastEdge(bz);
    const cX = (wBank + eBank) * 0.5;
    const xW_pyl = wBank - 6.0;
    const xE_pyl = eBank + 6.0;
    const zW = bz - 196;
    const zE = bz + 196;

    const pts = [
      new THREE.Vector3(roadX_W(zW), 3.86, zW),
      new THREE.Vector3(roadX_W(bz - 156) + 5.2, 4.95, bz - 156),
      new THREE.Vector3(westEdge(bz - 106) - 16.5, 10.6, bz - 106),
      new THREE.Vector3(xW_pyl - 18.0, 23.2, bz - 36),
      new THREE.Vector3(xW_pyl, 31.2, bz),
      new THREE.Vector3(wBank + (eBank - wBank) * 0.25, 32.15, bz),
      new THREE.Vector3(cX, 32.6, bz),
      new THREE.Vector3(wBank + (eBank - wBank) * 0.75, 32.15, bz),
      new THREE.Vector3(xE_pyl, 31.2, bz),
      new THREE.Vector3(xE_pyl + 18.0, 23.2, bz + 36),
      new THREE.Vector3(eastEdge(bz + 106) + 16.5, 10.6, bz + 106),
      new THREE.Vector3(roadX_E(bz + 156) - 5.2, 4.95, bz + 156),
      new THREE.Vector3(roadX_E(zE), 3.86, zE),
    ];
    const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.45);
    const curveLen = curve.getLength();
    const N = 120;
    const rPos: number[] = [];
    const rUv: number[] = [];
    const rIdx: number[] = [];
    const sPos: number[] = [];
    const sIdx: number[] = [];
    const fLPos: number[] = [];
    const fLIdx: number[] = [];
    const fRPos: number[] = [];
    const fRIdx: number[] = [];
    const bRailData: { x: number; y: number; z: number; lx: number; ly: number; lz: number; len: number }[] = [];
    const bLampData: { x: number; y: number; z: number }[] = [];
    let rv = 0,
      sv = 0,
      flv = 0,
      frv = 0;
    const up = new THREE.Vector3(0, 1, 0);
    const prevPt = new THREE.Vector3();
    let cumDist = 0;
    let tPylW = 0.35;
    let bestPylW = 1e9;
    let tPylE = 0.65;
    let bestPylE = 1e9;

    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const pt = curve.getPointAt(t);
      if (i > 0) cumDist += pt.distanceTo(prevPt);
      prevPt.copy(pt);

      const dW = Math.hypot(pt.x - xW_pyl, pt.z - bz);
      if (dW < bestPylW) {
        bestPylW = dW;
        tPylW = t;
      }
      const dE = Math.hypot(pt.x - xE_pyl, pt.z - bz);
      if (dE < bestPylE) {
        bestPylE = dE;
        tPylE = t;
      }

      const tan = curve.getTangentAt(t).normalize();
      const right = new THREE.Vector3().crossVectors(tan, up).normalize();

      const L = pt.clone().addScaledVector(right, -6.15);
      const R = pt.clone().addScaledVector(right, 6.15);
      const vCoord = cumDist / 32;
      rPos.push(L.x, L.y + 0.04, L.z, R.x, R.y + 0.04, R.z);
      rUv.push(0, vCoord, 1, vCoord);
      if (i > 0) rIdx.push(rv - 2, rv - 1, rv, rv - 1, rv + 1, rv);
      rv += 2;

      // Taper girder thickness down near highway ramp ends so underside never clips terrain/asphalt
      const girderThick = 0.14 + 1.05 * smstep(4.2, 13.5, pt.y);
      const sL = pt.clone().addScaledVector(right, -6.75);
      const sR = pt.clone().addScaledVector(right, 6.75);
      sPos.push(sL.x, sL.y - girderThick, sL.z, sR.x, sR.y - girderThick, sR.z);
      if (i > 0) sIdx.push(sv - 2, sv - 1, sv, sv - 1, sv + 1, sv);
      sv += 2;

      // Solid enclosed left & right concrete fascia beams
      fLPos.push(L.x, L.y + 0.06, L.z, sL.x, sL.y - girderThick, sL.z);
      if (i > 0) fLIdx.push(flv - 2, flv - 1, flv, flv - 1, flv + 1, flv);
      flv += 2;
      fRPos.push(R.x, R.y + 0.06, R.z, sR.x, sR.y - girderThick, sR.z);
      if (i > 0) fRIdx.push(frv - 2, frv - 1, frv, frv - 1, frv + 1, frv);
      frv += 2;

      if (i > 0) {
        const pPrev = curve.getPointAt((i - 1) / N);
        const tanP = curve.getTangentAt((i - 1) / N).normalize();
        const rPrev = new THREE.Vector3().crossVectors(tanP, up).normalize();
        for (const side of [-6.45, 6.45]) {
          const a = pPrev.clone().addScaledVector(rPrev, side);
          const b = pt.clone().addScaledVector(right, side);
          bRailData.push({
            x: (a.x + b.x) * 0.5,
            y: (a.y + b.y) * 0.5 + 0.56,
            z: (a.z + b.z) * 0.5,
            lx: b.x,
            ly: b.y + 0.56,
            lz: b.z,
            len: a.distanceTo(b) + 0.2,
          });
        }
      }

      // Twin-column grounded concrete approach piers with pier caps & base footings
      if (i % 10 === 5 && pt.y > 6.5 && (pt.x < westEdge(pt.z) - 5.0 || pt.x > eastEdge(pt.z) + 5.0)) {
        const gY = Math.min(pt.y - 2.0, terr(pt.x, pt.z) - 1.5);
        const pierH = pt.y - 0.85 - gY;
        if (pierH > 1.5) {
          const cap = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.95, 13.6), bridgeConcreteM);
          cap.position.set(pt.x, pt.y - 1.15, pt.z);
          cap.rotation.y = Math.atan2(right.x, right.z);
          bg.add(cap);

          for (const legOff of [-4.4, 4.4]) {
            const lx = pt.x + right.x * legOff;
            const lz = pt.z + right.z * legOff;
            const pier = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 1.18, pierH, 10), bridgeConcreteM);
            pier.position.set(lx, gY + pierH * 0.5, lz);
            pier.castShadow = pier.receiveShadow = true;
            bg.add(pier);

            const foot = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.6, 2.8), bridgeConcreteM);
            foot.position.set(lx, gY + 0.8, lz);
            bg.add(foot);
          }
        }
      }

      // Deck light poles cleanly mounted on outer parapet edges (clear of steel arch span)
      if (i % 12 === 6 && (t < tPylW - 0.015 || t > tPylE + 0.015)) {
        const lp = pt.clone().addScaledVector(right, 6.45);
        bLampData.push({ x: lp.x, y: lp.y + 0.4, z: lp.z });
      }
    }

    if (bRailData.length > 0) {
      const railsIM = new THREE.InstancedMesh(bridgeRailUnitGeo, bridgeConcreteM, bRailData.length);
      for (let k = 0; k < bRailData.length; k++) {
        const rd = bRailData[k];
        bInstObj.position.set(rd.x, rd.y, rd.z);
        bInstObj.scale.set(1, 1, rd.len);
        bInstObj.lookAt(rd.lx, rd.ly, rd.lz);
        bInstObj.updateMatrix();
        railsIM.setMatrixAt(k, bInstObj.matrix);
      }
      railsIM.frustumCulled = false;
      bg.add(railsIM);
    }

    if (bLampData.length > 0) {
      const poleIM = new THREE.InstancedMesh(bridgePoleUnitGeo, bridgeConcreteM, bLampData.length);
      const bulbIM = new THREE.InstancedMesh(bridgeBulbUnitGeo, bridgeLampBulbM, bLampData.length);
      bInstObj.rotation.set(0, 0, 0);
      bInstObj.scale.set(1, 1, 1);
      for (let k = 0; k < bLampData.length; k++) {
        const ld = bLampData[k];
        bInstObj.position.set(ld.x, ld.y + 2.6, ld.z);
        bInstObj.updateMatrix();
        poleIM.setMatrixAt(k, bInstObj.matrix);
        bInstObj.position.set(ld.x, ld.y + 5.3, ld.z);
        bInstObj.updateMatrix();
        bulbIM.setMatrixAt(k, bInstObj.matrix);
      }
      poleIM.frustumCulled = bulbIM.frustumCulled = false;
      bg.add(poleIM, bulbIM);
    }

    const addB = (pA: number[], iA: number[], mat: THREE.Material, uvA?: number[]) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pA, 3));
      if (uvA) g.setAttribute('uv', new THREE.Float32BufferAttribute(uvA, 2));
      g.setIndex(iA);
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, mat);
      m.receiveShadow = true;
      bg.add(m);
    };
    addB(rPos, rIdx, highwayAsphaltM, rUv);
    addB(sPos, sIdx, bridgeConcreteM);
    addB(fLPos, fLIdx, bridgeConcreteM);
    addB(fRPos, fRIdx, bridgeConcreteM);

    // Graceful Twin Steel Arch Ribs locked directly to the main river span curve + aligned vertical suspenders
    const archSteps = 28;
    const leftArchPts: THREE.Vector3[] = [];
    const rightArchPts: THREE.Vector3[] = [];
    const suspData: { x: number; y: number; z: number; len: number }[] = [];

    for (let s = 0; s <= archSteps; s++) {
      const u = s / archSteps;
      const t = tPylW + u * (tPylE - tPylW);
      const dPt = curve.getPointAt(t);
      const dTan = curve.getTangentAt(t).normalize();
      const dRight = new THREE.Vector3().crossVectors(dTan, up).normalize();
      const ay = dPt.y + 0.55 + Math.sin(u * Math.PI) * 30.0;

      const aL = dPt.clone().addScaledVector(dRight, -6.75);
      aL.y = ay;
      leftArchPts.push(aL);

      const aR = dPt.clone().addScaledVector(dRight, 6.75);
      aR.y = ay;
      rightArchPts.push(aR);

      if (s >= 2 && s <= archSteps - 2 && s % 2 === 0) {
        if (s % 4 === 0 && ay > dPt.y + 13.0) {
          const brace = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.68, 13.5), bridgeTowerM);
          brace.position.set(dPt.x, ay, dPt.z);
          brace.rotation.y = Math.atan2(dRight.x, dRight.z);
          bg.add(brace);
        }
        const suspLen = ay - (dPt.y + 0.45);
        suspData.push({ x: aL.x, y: dPt.y + 0.45 + suspLen * 0.5, z: aL.z, len: suspLen });
        suspData.push({ x: aR.x, y: dPt.y + 0.45 + suspLen * 0.5, z: aR.z, len: suspLen });
      }
    }

    for (const aPts of [leftArchPts, rightArchPts]) {
      const archCurve = new THREE.CatmullRomCurve3(aPts);
      const archGeo = new THREE.TubeGeometry(archCurve, 32, 0.78, 8, false);
      const archMesh = new THREE.Mesh(archGeo, bridgeTowerM);
      archMesh.castShadow = !isSoftwareGl;
      bg.add(archMesh);
    }

    if (suspData.length > 0) {
      const suspIM = new THREE.InstancedMesh(bridgeSuspUnitGeo, bridgeCableM, suspData.length);
      bInstObj.rotation.set(0, 0, 0);
      for (let k = 0; k < suspData.length; k++) {
        const sd = suspData[k];
        bInstObj.position.set(sd.x, sd.y, sd.z);
        bInstObj.scale.set(1, sd.len, 1);
        bInstObj.updateMatrix();
        suspIM.setMatrixAt(k, bInstObj.matrix);
      }
      suspIM.frustumCulled = false;
      bg.add(suspIM);
    }

    // Aligned Portal Pylons & Grounded Bank Caissons exactly perpendicular to deck at both riverbanks
    for (const tPyl of [tPylW, tPylE]) {
      const pPt = curve.getPointAt(tPyl);
      const pTan = curve.getTangentAt(tPyl).normalize();
      const pRight = new THREE.Vector3().crossVectors(pTan, up).normalize();
      const pylYaw = Math.atan2(pRight.x, pRight.z);
      const pyBase = -6.0;
      const pyTop = 58.0;
      const pylH = pyTop - pyBase;

      for (const sideOff of [-7.75, 7.75]) {
        const lx = pPt.x + pRight.x * sideOff;
        const lz = pPt.z + pRight.z * sideOff;
        const leg = new THREE.Mesh(new THREE.BoxGeometry(2.4, pylH, 2.4), bridgeTowerM);
        leg.position.set(lx, pyBase + pylH * 0.5, lz);
        leg.rotation.y = pylYaw;
        leg.castShadow = !isSoftwareGl;
        bg.add(leg);

        const caisson = new THREE.Mesh(new THREE.BoxGeometry(3.8, 12.0, 3.8), bridgeConcreteM);
        caisson.position.set(lx, 0, lz);
        caisson.rotation.y = pylYaw;
        bg.add(caisson);
      }

      const lowerBeam = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.0, 17.8), bridgeTowerM);
      lowerBeam.position.set(pPt.x, pPt.y - 1.5, pPt.z);
      lowerBeam.rotation.y = pylYaw;
      bg.add(lowerBeam);

      const upperBeam = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.4, 17.8), bridgeTowerM);
      upperBeam.position.set(pPt.x, pyTop - 2.2, pPt.z);
      upperBeam.rotation.y = pylYaw;
      bg.add(upperBeam);

      for (const sideOff of [-7.75, 7.75]) {
        const bc = new THREE.Mesh(new THREE.SphereGeometry(0.52, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff3535 }));
        bc.position.set(pPt.x + pRight.x * sideOff, pyTop + 0.6, pPt.z + pRight.z * sideOff);
        bg.add(bc);
      }
    }

    BRIDGES.push({ id: idx, z: bz, curve, curveLen, group: bg, zW, zE });
  }

  // 3. Trees, Coconut Palms, Bushes, Village Houses & City Skyline (Screenshot 1 & 2!)
  const LT = 1450;
  const tc = new THREE.Color();
  const dm = new THREE.Object3D();

  const NB = 360;
  const BD: { bz: number; s: number; o: number; k: number }[] = [];
  const bTrunkG = new THREE.CylinderGeometry(0.22, 0.44, 3.4, 8);
  bTrunkG.translate(0, 1.7, 0);
  const bTrunks = new THREE.InstancedMesh(bTrunkG, new THREE.MeshStandardMaterial({ color: 0x593a24, roughness: 0.95 }), NB);
  const bCan1 = new THREE.InstancedMesh(makeLeafCluster(2.3, 1.25, 0.88, 1.2, 0, 4.5, 0, 1.1), new THREE.MeshStandardMaterial({ roughness: 0.86 }), NB);
  const bCan2 = new THREE.InstancedMesh(makeLeafCluster(1.75, 1.15, 0.85, 1.1, 1.1, 3.9, 0.7, 2.4), new THREE.MeshStandardMaterial({ roughness: 0.86 }), NB);
  for (let i = 0; i < NB; i++) {
    BD.push({ bz: Math.random() * LT, s: i % 2 ? 1 : -1, o: 36 + Math.random() * 115, k: 0.85 + Math.random() * 1.25 });
    const hue = 0.24 + Math.random() * 0.11;
    bCan1.setColorAt(i, tc.setHSL(hue, 0.6, 0.26 + Math.random() * 0.08));
    bCan2.setColorAt(i, tc.setHSL(hue + 0.02, 0.64, 0.32 + Math.random() * 0.08));
  }
  for (const m of [bTrunks, bCan1, bCan2]) {
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    m.frustumCulled = false;
    m.receiveShadow = true;
    scene.add(m);
  }

  const NP = 220;
  const PD: { bz: number; s: number; o: number; k: number }[] = [];
  const pTrunkG = new THREE.CylinderGeometry(0.13, 0.26, 7.2, 8);
  pTrunkG.translate(0, 3.6, 0);
  {
    const P = pTrunkG.attributes.position;
    for (let i = 0; i < P.count; i++) {
      const y = P.getY(i);
      P.setX(i, P.getX(i) + Math.pow(y / 7.2, 2) * 0.85);
    }
    pTrunkG.computeVertexNormals();
  }
  const palmCrownGeo = (() => {
    const base = new THREE.BoxGeometry(0.42, 0.08, 3.6, 1, 1, 5);
    base.translate(0, 0, 1.8);
    const P = base.attributes.position;
    for (let i = 0; i < P.count; i++) {
      const z = P.getZ(i);
      const t = z / 3.6;
      P.setX(i, P.getX(i) * (1 - 0.65 * t * t));
      P.setY(i, P.getY(i) - t * t * 1.25 + 0.35 * t);
    }
    const pos: number[] = [];
    const norm: number[] = [];
    const idx: number[] = [];
    let vOff = 0;
    for (let f = 0; f < 7; f++) {
      const g = base.clone();
      g.rotateX(-0.18 + (f % 2) * 0.14);
      g.rotateY(f * ((Math.PI * 2) / 7));
      g.translate(0.85, 7.2, 0);
      g.computeVertexNormals();
      const gp = g.attributes.position;
      const gn = g.attributes.normal;
      const gi = g.index!;
      for (let i = 0; i < gp.count; i++) {
        pos.push(gp.getX(i), gp.getY(i), gp.getZ(i));
        norm.push(gn.getX(i), gn.getY(i), gn.getZ(i));
      }
      for (let i = 0; i < gi.count; i++) idx.push(gi.getX(i) + vOff);
      vOff += gp.count;
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
    out.setIndex(idx);
    return out;
  })();
  const pTrunks = new THREE.InstancedMesh(pTrunkG, new THREE.MeshStandardMaterial({ color: 0x6b4d35, roughness: 0.95 }), NP);
  const pCrowns = new THREE.InstancedMesh(palmCrownGeo, new THREE.MeshStandardMaterial({ roughness: 0.8 }), NP);
  for (let i = 0; i < NP; i++) {
    PD.push({ bz: Math.random() * LT, s: i % 2 ? 1 : -1, o: 32 + Math.random() * 55, k: 0.85 + Math.random() * 0.55 });
    pCrowns.setColorAt(i, tc.setHSL(0.27 + Math.random() * 0.06, 0.65, 0.31 + Math.random() * 0.08));
  }
  if (pCrowns.instanceColor) pCrowns.instanceColor.needsUpdate = true;
  pTrunks.frustumCulled = pCrowns.frustumCulled = false;
  scene.add(pTrunks, pCrowns);

  const NSH = 240;
  const SHD: { bz: number; s: number; o: number; k: number }[] = [];
  const bushes = new THREE.InstancedMesh(makeLeafCluster(1.2, 1.35, 0.75, 1.25, 0, 0.45, 0, 5.2), new THREE.MeshStandardMaterial({ roughness: 0.9 }), NSH);
  for (let i = 0; i < NSH; i++) {
    SHD.push({ bz: Math.random() * LT, s: i % 2 ? 1 : -1, o: 32 + Math.random() * 48, k: 0.65 + Math.random() * 1.0 });
    bushes.setColorAt(i, tc.setHSL(0.24 + Math.random() * 0.1, 0.58, 0.25 + Math.random() * 0.12));
  }
  if (bushes.instanceColor) bushes.instanceColor.needsUpdate = true;
  bushes.frustumCulled = false;
  scene.add(bushes);

  // Colorful Multi-Part Bangladeshi Riverside Houses (Mix of Do-Chala Tin-Roof Village Homes & Pakka Terrace Houses)
  const NH = 96;
  const HD: { bz: number; s: number; o: number; w: number; d: number; h: number; isPakka: boolean; roofH: number }[] = [];
  const HG = new THREE.BoxGeometry(1, 1, 1);
  HG.translate(0, 0.5, 0);

  // Authentic Bangladeshi Do-Chala Gable Tin Roof Prism Geometry (1 unit wide x 1 high x 1 deep)
  const gableShape = new THREE.Shape();
  gableShape.moveTo(-0.56, 0);
  gableShape.lineTo(0.56, 0);
  gableShape.lineTo(0, 1);
  gableShape.closePath();
  const RG = new THREE.ExtrudeGeometry(gableShape, { depth: 1.0, bevelEnabled: false });
  RG.translate(0, 0, -0.5);

  const HPlinth = new THREE.InstancedMesh(HG, new THREE.MeshStandardMaterial({ roughness: 0.88 }), NH);
  const HB = new THREE.InstancedMesh(HG, new THREE.MeshStandardMaterial({ map: tex.villageWall, roughness: 0.74, metalness: 0.04 }), NH);
  const HRoofTrim = new THREE.InstancedMesh(HG, new THREE.MeshStandardMaterial({ color: 0xf6f1e6, roughness: 0.62 }), NH);
  const HR = new THREE.InstancedMesh(RG, new THREE.MeshStandardMaterial({ map: tex.villageTinRoof, roughness: 0.42, metalness: 0.32 }), NH);
  const HRidge = new THREE.InstancedMesh(HG, new THREE.MeshStandardMaterial({ roughness: 0.46, metalness: 0.25 }), NH);
  const HParapet = new THREE.InstancedMesh(HG, new THREE.MeshStandardMaterial({ map: tex.villageWall, roughness: 0.68 }), NH);
  const HTank = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.42, 0.42, 1.05, 10),
    new THREE.MeshStandardMaterial({ color: 0x165a96, roughness: 0.42, metalness: 0.15 }),
    NH
  );
  const HVerRoof = new THREE.InstancedMesh(HG, new THREE.MeshStandardMaterial({ map: tex.villageTinRoof, roughness: 0.48, metalness: 0.28 }), NH);
  const HRail = new THREE.InstancedMesh(HG, new THREE.MeshStandardMaterial({ color: 0xf4efe4, roughness: 0.68 }), NH);
  const HPillar = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.1, 0.12, 1, 8), new THREE.MeshStandardMaterial({ color: 0xf4efe4, roughness: 0.68 }), NH * 2);
  const HCourtWall = new THREE.InstancedMesh(HG, new THREE.MeshStandardMaterial({ map: tex.villageWall, roughness: 0.8 }), NH);
  const houseWinMat = new THREE.MeshStandardMaterial({
    map: tex.villageWindow,
    color: 0xffffff,
    roughness: 0.34,
    metalness: 0.16,
    emissive: 0xffcf70,
    emissiveIntensity: 0.24,
  });
  const HWFrame = new THREE.InstancedMesh(new THREE.BoxGeometry(0.12, 1.18, 1.24), new THREE.MeshStandardMaterial({ color: 0xf6f3ec, roughness: 0.6 }), NH * 4);
  const HW = new THREE.InstancedMesh(new THREE.BoxGeometry(0.18, 1.02, 1.08), houseWinMat, NH * 4);
  const HDoor = new THREE.InstancedMesh(new THREE.BoxGeometry(0.18, 2.08, 1.1), new THREE.MeshStandardMaterial({ roughness: 0.62 }), NH);
  for (const m of [HPlinth, HB, HRoofTrim, HR, HRidge, HParapet, HTank, HVerRoof, HRail, HPillar, HCourtWall, HWFrame, HW, HDoor]) {
    m.frustumCulled = false;
    scene.add(m);
  }
  // Diverse Bangladeshi village & town house paint palettes
  const hcl = [
    0xf8ebd2, // Warm Cream Limewash
    0xe87d65, // Terracotta Coral
    0x7ec4f2, // Padma Sky Blue
    0x78d99c, // Parrot Mint Green
    0xf2c45a, // Mango Mustard
    0xf29b7e, // Peach Brick
    0xc7b8f0, // Soft Lavender
    0xb7e387, // Pistachio Lime
    0xf2f4f0, // Crisp Whitewash
    0xe3b982, // Ochre Sand
    0x5bb2b5, // Delta Teal
    0xf09ab8, // Rose Pink
  ];
  const rcl = [
    0xb83227, // Classic Red-Oxide Tin
    0x1b62b8, // Royal Blue Dheu-Tin
    0x1b7d48, // Forest Emerald Tin
    0xc95524, // Burnt Clay Tile / Tin
    0x7d96ad, // Silver Zinc Tin
    0x8f242c, // Deep Maroon Tin
    0xc98520, // Mustard Ochre Tin
    0x1f6e78, // Peacock Teal Tin
  ];
  const pakkaRoofCl = [0xd6dce2, 0xc4ccd4, 0xe8dfd1, 0xc8d8d2];
  const plinthCl = [0x9e5642, 0x877d73, 0xa8644c, 0x767c82];
  const dcl = [0x6e3a1e, 0x1e637a, 0x9c3228, 0x2b6e49, 0x5c3e78, 0x8c5424];
  for (let i = 0; i < NH; i++) {
    const isPakka = i % 3 === 0;
    HD.push({
      bz: Math.random() * LT,
      s: i % 2 ? 1 : -1,
      o: 44 + Math.random() * 68,
      w: (isPakka ? 7.0 : 6.0) + Math.random() * 4.4,
      d: (isPakka ? 8.2 : 7.4) + Math.random() * 4.6,
      h: (isPakka ? 4.2 : 3.5) + Math.random() * 2.1,
      isPakka,
      roofH: 1.85 + Math.random() * 0.95,
    });
    HPlinth.setColorAt(i, tc.setHex(plinthCl[i % plinthCl.length]));
    HB.setColorAt(i, tc.setHex(hcl[i % hcl.length]));
    const tinColor = rcl[(i * 3 + 1) % rcl.length];
    HR.setColorAt(i, tc.setHex(tinColor));
    HRidge.setColorAt(i, tc.setHex(tinColor).offsetHSL(0, -0.08, -0.14));
    HParapet.setColorAt(i, tc.setHex(isPakka ? pakkaRoofCl[i % pakkaRoofCl.length] : hcl[(i + 4) % hcl.length]));
    HVerRoof.setColorAt(i, tc.setHex(isPakka ? rcl[(i + 2) % rcl.length] : tinColor));
    HCourtWall.setColorAt(i, tc.setHex(hcl[i % hcl.length]).offsetHSL(0, -0.06, -0.08));
    HDoor.setColorAt(i, tc.setHex(dcl[i % dcl.length]));
  }
  for (const m of [HPlinth, HB, HR, HRidge, HParapet, HVerRoof, HCourtWall, HDoor]) {
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }

  // Colorful Multi-Tier City Skyline Skyscrapers & Stepped Residential Towers
  const NC_COMM = 48;
  const NC_RES = 44;
  const NC = NC_COMM + NC_RES;
  const CD: {
    bz: number;
    s: number;
    o: number;
    w: number;
    d: number;
    h: number;
    isRes: boolean;
    slotIdx: number;
    yawJitter: number;
  }[] = [];

  const cityCommMat = new THREE.MeshStandardMaterial({
    map: tex.buildingFacade,
    emissive: 0xffffff,
    emissiveMap: tex.buildingFacadeGlow,
    emissiveIntensity: 0.14,
    roughness: 0.34,
    metalness: 0.38,
  });
  const cityResMat = new THREE.MeshStandardMaterial({
    map: tex.buildingFacadeWarm,
    emissive: 0xffffff,
    emissiveMap: tex.buildingFacadeWarmGlow,
    emissiveIntensity: 0.16,
    roughness: 0.56,
    metalness: 0.14,
  });
  const cityPodiumMat = new THREE.MeshStandardMaterial({ roughness: 0.65, metalness: 0.18 });
  const cityAwningMat = new THREE.MeshStandardMaterial({ roughness: 0.42, metalness: 0.22 });
  const cityCorniceMat = new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0.28 });
  const cityPentMat = new THREE.MeshStandardMaterial({ map: tex.roofDetail, roughness: 0.54, metalness: 0.25 });
  const citySpireMat = new THREE.MeshStandardMaterial({ color: 0xe6edf5, roughness: 0.28, metalness: 0.8 });
  const cityBeaconMat = new THREE.MeshBasicMaterial({ color: 0xff3b3b });

  const CityPodium = new THREE.InstancedMesh(HG, cityPodiumMat, NC);
  const CityAwning = new THREE.InstancedMesh(HG, cityAwningMat, NC);
  const CityCommShaft = new THREE.InstancedMesh(HG, cityCommMat, NC_COMM);
  const CityCommUpper = new THREE.InstancedMesh(HG, cityCommMat, NC_COMM);
  const CityResShaft = new THREE.InstancedMesh(HG, cityResMat, NC_RES);
  const CityResUpper = new THREE.InstancedMesh(HG, cityResMat, NC_RES);
  const CityCornice = new THREE.InstancedMesh(HG, cityCorniceMat, NC * 2);
  const CityPenthouse = new THREE.InstancedMesh(HG, cityPentMat, NC);
  const spireGeo = new THREE.CylinderGeometry(0.08, 0.34, 1, 6);
  spireGeo.translate(0, 0.5, 0);
  const CitySpire = new THREE.InstancedMesh(spireGeo, citySpireMat, NC);
  const CityBeacon = new THREE.InstancedMesh(new THREE.SphereGeometry(0.48, 8, 6), cityBeaconMat, NC);

  const commColors = [
    0x3a9ce8, 0x26b59a, 0x4b6ee0, 0xe87352, 0x2cb06f, 0xeba932, 0x826be0, 0x23a8c7, 0xd85c7e, 0xf2ede4,
  ];
  const resColors = [
    0xf5e2c4, 0xf29f78, 0xf0c76e, 0x8bd1e8, 0x9ce0b5, 0xf0a6be, 0xdccdf5, 0xe88a68, 0xfff1d6, 0x7bc4ba,
  ];
  const podiumColors = [0x46525e, 0x5c4f45, 0x3b4d63, 0x525d56, 0x614b54];
  const awningColors = [0xe63946, 0x00a8e8, 0xf77f00, 0x2a9d8f, 0x9b5de5, 0xe9c46a, 0x1d70b8];
  const corniceColors = [0xf7f9fc, 0xfff3db, 0xe4edf5, 0xdbe5ef];

  let commCount = 0;
  let resCount = 0;
  for (let i = 0; i < NC; i++) {
    const isRes = i % 2 === 1 && resCount < NC_RES ? true : commCount >= NC_COMM;
    const slotIdx = isRes ? resCount++ : commCount++;
    const h = isRes ? 24 + Math.random() * 40 : 34 + Math.random() * 64;
    CD.push({
      bz: Math.random() * LT,
      s: i % 2 ? 1 : -1,
      o: 148 + Math.random() * 128,
      w: 14 + Math.random() * 16,
      d: 14 + Math.random() * 16,
      h,
      isRes,
      slotIdx,
      yawJitter: ((i % 5) - 2) * 0.04,
    });
    if (isRes) {
      const cHex = resColors[slotIdx % resColors.length];
      CityResShaft.setColorAt(slotIdx, tc.setHex(cHex));
      CityResUpper.setColorAt(slotIdx, tc.setHex(cHex).offsetHSL(0.015, 0.04, 0.04));
    } else {
      const cHex = commColors[slotIdx % commColors.length];
      CityCommShaft.setColorAt(slotIdx, tc.setHex(cHex));
      CityCommUpper.setColorAt(slotIdx, tc.setHex(cHex).offsetHSL(-0.01, 0.05, 0.05));
    }
    CityPodium.setColorAt(i, tc.setHex(podiumColors[i % podiumColors.length]));
    CityAwning.setColorAt(i, tc.setHex(awningColors[i % awningColors.length]));
    CityCornice.setColorAt(i * 2, tc.setHex(corniceColors[i % corniceColors.length]));
    CityCornice.setColorAt(i * 2 + 1, tc.setHex(awningColors[(i + 2) % awningColors.length]));
    CityPenthouse.setColorAt(i, tc.setHex(awningColors[(i + 3) % awningColors.length]));
  }
  for (const m of [
    CityPodium,
    CityAwning,
    CityCommShaft,
    CityCommUpper,
    CityResShaft,
    CityResUpper,
    CityCornice,
    CityPenthouse,
    CitySpire,
    CityBeacon,
  ]) {
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    m.frustumCulled = false;
    scene.add(m);
  }

  let lastFoliageZ = 1e9;
  const updateFoliageAndCity = (sz: number) => {
    if (Math.abs(sz - lastFoliageZ) < 4.5) return;
    lastFoliageZ = sz;

    for (let i = 0; i < NB; i++) {
      const t = BD[i];
      const z = sz + ((((t.bz - sz) % LT) + LT) % LT) - LT / 2;
      const edge = t.s > 0 ? eastEdge(z) : westEdge(z);
      const x = edge + t.s * t.o;
      const y = terr(x, z);
      const k = y < 1.8 || inPortOrRoadZone(x, z) ? 0.001 : t.k;
      dm.position.set(x, y - 0.25, z);
      dm.rotation.set(0, i * 1.3, 0);
      dm.scale.setScalar(k);
      dm.updateMatrix();
      bTrunks.setMatrixAt(i, dm.matrix);
      bCan1.setMatrixAt(i, dm.matrix);
      bCan2.setMatrixAt(i, dm.matrix);
    }
    bTrunks.instanceMatrix.needsUpdate = bCan1.instanceMatrix.needsUpdate = bCan2.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < NP; i++) {
      const t = PD[i];
      const z = sz + ((((t.bz - sz) % LT) + LT) % LT) - LT / 2;
      const edge = t.s > 0 ? eastEdge(z) : westEdge(z);
      const x = edge + t.s * t.o;
      const y = terr(x, z);
      const k = y < 0.8 || inPortOrRoadZone(x, z) ? 0.001 : t.k;
      dm.position.set(x, y - 0.25, z);
      dm.rotation.set(0, t.s < 0 ? 0.3 + i : -2.8 + i, 0);
      dm.scale.setScalar(k);
      dm.updateMatrix();
      pTrunks.setMatrixAt(i, dm.matrix);
      pCrowns.setMatrixAt(i, dm.matrix);
    }
    pTrunks.instanceMatrix.needsUpdate = pCrowns.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < NSH; i++) {
      const t = SHD[i];
      const z = sz + ((((t.bz - sz) % LT) + LT) % LT) - LT / 2;
      const edge = t.s > 0 ? eastEdge(z) : westEdge(z);
      const x = edge + t.s * t.o;
      const y = terr(x, z);
      const k = y < 0.5 || inPortOrRoadZone(x, z) ? 0.001 : t.k;
      dm.position.set(x, y - 0.2, z);
      dm.rotation.set(0, i * 0.9, 0);
      dm.scale.setScalar(k);
      dm.updateMatrix();
      bushes.setMatrixAt(i, dm.matrix);
    }
    bushes.instanceMatrix.needsUpdate = true;

    dm.rotation.set(0, 0, 0);
    for (let i = 0; i < NH; i++) {
      const t = HD[i];
      const z = sz + ((((t.bz - sz) % LT) + LT) % LT) - LT / 2;
      const edge = t.s > 0 ? eastEdge(z) : westEdge(z);
      const x = edge + t.s * t.o;
      const y = terr(x, z);
      const k = y < 2.1 || inPortOrRoadZone(x, z) ? 0.001 : 1;
      dm.position.set(x, y - 0.35, z);
      dm.scale.set((t.w + 2.2) * k, 0.65 * k, (t.d + 2.0) * k);
      dm.updateMatrix();
      HPlinth.setMatrixAt(i, dm.matrix);

      const baseY = y + 0.3;
      dm.position.set(x, baseY, z);
      dm.scale.set(t.w * k, t.h * k, t.d * k);
      dm.updateMatrix();
      HB.setMatrixAt(i, dm.matrix);

      // Overhanging white concrete/wooden cornice eave trim right beneath the roof
      dm.position.set(x, baseY + (t.h - 0.14) * k, z);
      dm.scale.set((t.w + 1.1) * k, 0.26 * k, (t.d + 1.0) * k);
      dm.updateMatrix();
      HRoofTrim.setMatrixAt(i, dm.matrix);

      if (t.isPakka) {
        // Pakka concrete terrace house: rooftop parapet enclosure + water tank
        dm.scale.set(0.001, 0.001, 0.001);
        dm.updateMatrix();
        HR.setMatrixAt(i, dm.matrix);
        HRidge.setMatrixAt(i, dm.matrix);

        dm.position.set(x, baseY + (t.h + 0.1) * k, z);
        dm.scale.set((t.w + 0.45) * k, 0.68 * k, (t.d + 0.45) * k);
        dm.updateMatrix();
        HParapet.setMatrixAt(i, dm.matrix);

        dm.position.set(x - t.s * t.w * 0.24 * k, baseY + (t.h + 1.15) * k, z - t.d * 0.25 * k);
        dm.scale.setScalar(k);
        dm.updateMatrix();
        HTank.setMatrixAt(i, dm.matrix);
      } else {
        // Authentic Bangladeshi Do-Chala corrugated tin gable roof + top ridge cap
        dm.position.set(x, baseY + (t.h + 0.04) * k, z);
        dm.scale.set((t.w + 1.4) * k, t.roofH * k, (t.d + 1.35) * k);
        dm.updateMatrix();
        HR.setMatrixAt(i, dm.matrix);

        dm.position.set(x, baseY + (t.h + t.roofH - 0.06) * k, z);
        dm.scale.set(0.32 * k, 0.22 * k, (t.d + 1.45) * k);
        dm.updateMatrix();
        HRidge.setMatrixAt(i, dm.matrix);

        dm.scale.set(0.001, 0.001, 0.001);
        dm.updateMatrix();
        HParapet.setMatrixAt(i, dm.matrix);
        HTank.setMatrixAt(i, dm.matrix);
      }

      const faceDir = -t.s;
      dm.position.set(x + faceDir * (t.w * 0.5 + 0.92) * k, baseY + t.h * 0.72 * k, z);
      dm.rotation.set(0, 0, faceDir * -0.14);
      dm.scale.set(1.9 * k, 0.18 * k, t.d * 0.92 * k);
      dm.updateMatrix();
      HVerRoof.setMatrixAt(i, dm.matrix);
      dm.rotation.set(0, 0, 0);

      dm.position.set(x + faceDir * (t.w * 0.5 + 1.58) * k, baseY + 0.48 * k, z);
      dm.scale.set(0.16 * k, 0.62 * k, t.d * 0.84 * k);
      dm.updateMatrix();
      HRail.setMatrixAt(i, dm.matrix);

      // Low Bangladeshi courtyard front-side boundary wall
      dm.position.set(x + faceDir * (t.w * 0.5 + 3.25) * k, baseY - 0.18 * k, z + (i % 2 ? -t.d * 0.22 : t.d * 0.22) * k);
      dm.scale.set(0.24 * k, 0.92 * k, (t.d * 0.75) * k);
      dm.updateMatrix();
      HCourtWall.setMatrixAt(i, dm.matrix);

      for (let p2 = 0; p2 < 2; p2++) {
        dm.position.set(x + faceDir * (t.w * 0.5 + 1.56) * k, baseY + t.h * 0.36 * k, z + (p2 ? 1 : -1) * t.d * 0.38 * k);
        dm.scale.set(k, t.h * 0.72 * k, k);
        dm.updateMatrix();
        HPillar.setMatrixAt(i * 2 + p2, dm.matrix);
      }

      // Front windows + side windows with carved wooden shutters & security grills
      const faceX = x + faceDir * (t.w * 0.5 + 0.04) * k;
      for (let q = 0; q < 2; q++) {
        dm.rotation.set(0, 0, 0);
        dm.position.set(faceX, baseY + t.h * 0.54 * k, z + (q ? 1 : -1) * t.d * 0.28 * k);
        dm.scale.setScalar(k);
        dm.updateMatrix();
        HW.setMatrixAt(i * 4 + q, dm.matrix);
        HWFrame.setMatrixAt(i * 4 + q, dm.matrix);

        dm.rotation.set(0, Math.PI / 2, 0);
        dm.position.set(x, baseY + t.h * 0.54 * k, z + (q ? 1 : -1) * (t.d * 0.5 + 0.04) * k);
        dm.scale.setScalar(k);
        dm.updateMatrix();
        HW.setMatrixAt(i * 4 + 2 + q, dm.matrix);
        HWFrame.setMatrixAt(i * 4 + 2 + q, dm.matrix);
      }
      dm.rotation.set(0, 0, 0);
      dm.position.set(faceX, baseY + 1.04 * k, z);
      dm.scale.setScalar(k);
      dm.updateMatrix();
      HDoor.setMatrixAt(i, dm.matrix);
    }
    for (const m of [HPlinth, HB, HRoofTrim, HR, HRidge, HParapet, HTank, HVerRoof, HRail, HPillar, HCourtWall, HWFrame, HW, HDoor]) {
      m.instanceMatrix.needsUpdate = true;
    }

    for (let i = 0; i < NC; i++) {
      const t = CD[i];
      const z = sz + ((((t.bz - sz) % LT) + LT) % LT) - LT / 2;
      const edge = t.s > 0 ? eastEdge(z) : westEdge(z);
      const x = edge + t.s * t.o;
      const y = Math.max(2.5, terr(x, z) - 1.2);
      const active = activePortAt(z) ? t.o > 176 : true;
      const k = active ? 1 : 0.001;
      const rotY = (t.s > 0 ? -Math.PI / 2 : Math.PI / 2) + t.yawJitter;

      const podiumH = Math.max(4.4, t.h * 0.14) * k;
      const mainH = t.h * 0.6 * k;
      const upperH = t.h * 0.26 * k;
      const mainTop = y + podiumH + mainH;
      const upperTop = mainTop + upperH;

      dm.rotation.set(0, rotY, 0);

      // 1. Podium Lobby Base
      dm.position.set(x, y, z);
      dm.scale.set(t.w * 1.12 * k, podiumH, t.d * 1.12 * k);
      dm.updateMatrix();
      CityPodium.setMatrixAt(i, dm.matrix);

      // 2. Colorful Street-Level Awning Canopy
      dm.position.set(x, y + Math.max(2.8, podiumH * 0.78), z);
      dm.scale.set(t.w * 1.2 * k, 0.65 * k, t.d * 1.2 * k);
      dm.updateMatrix();
      CityAwning.setMatrixAt(i, dm.matrix);

      // 3. Main Shaft + Stepped Upper Tier
      dm.position.set(x, y + podiumH, z);
      dm.scale.set(t.w * k, mainH, t.d * k);
      dm.updateMatrix();
      if (t.isRes) CityResShaft.setMatrixAt(t.slotIdx, dm.matrix);
      else CityCommShaft.setMatrixAt(t.slotIdx, dm.matrix);

      dm.position.set(x, mainTop, z);
      dm.scale.set(t.w * 0.74 * k, upperH, t.d * 0.74 * k);
      dm.updateMatrix();
      if (t.isRes) CityResUpper.setMatrixAt(t.slotIdx, dm.matrix);
      else CityCommUpper.setMatrixAt(t.slotIdx, dm.matrix);

      // 4. Mid-Tier & Crown Architectural Cornices
      dm.position.set(x, mainTop - 0.35 * k, z);
      dm.scale.set(t.w * 1.06 * k, 0.72 * k, t.d * 1.06 * k);
      dm.updateMatrix();
      CityCornice.setMatrixAt(i * 2, dm.matrix);

      dm.position.set(x, upperTop - 0.3 * k, z);
      dm.scale.set(t.w * 0.8 * k, 0.82 * k, t.d * 0.8 * k);
      dm.updateMatrix();
      CityCornice.setMatrixAt(i * 2 + 1, dm.matrix);

      // 5. Mechanical Penthouse & Spire + Aviation Beacon
      const pentH = (2.4 + (i % 3) * 0.8) * k;
      dm.position.set(x, upperTop, z);
      dm.scale.set(t.w * 0.42 * k, pentH, t.d * 0.42 * k);
      dm.updateMatrix();
      CityPenthouse.setMatrixAt(i, dm.matrix);

      const hasSpire = !t.isRes && t.h > 46;
      const spireH = hasSpire ? (8.5 + (i % 4) * 2.5) * k : 0.001;
      dm.position.set(x, upperTop + pentH, z);
      dm.scale.set(k, spireH, k);
      dm.updateMatrix();
      CitySpire.setMatrixAt(i, dm.matrix);

      dm.position.set(x, upperTop + pentH + (hasSpire ? spireH : 0.4 * k), z);
      dm.scale.setScalar(hasSpire && active ? 1 : 0.001);
      dm.updateMatrix();
      CityBeacon.setMatrixAt(i, dm.matrix);
    }
    for (const m of [
      CityPodium,
      CityAwning,
      CityCommShaft,
      CityCommUpper,
      CityResShaft,
      CityResUpper,
      CityCornice,
      CityPenthouse,
      CitySpire,
      CityBeacon,
    ]) {
      m.instanceMatrix.needsUpdate = true;
    }
  };

  // 4. Channel Buoys & Gliding Seagulls
  const buoys: WorldEnvironment['buoys'] = [];
  for (let i = 0; i < 18; i++) {
    const side = i % 2 ? 1 : -1;
    const g = new THREE.Group();
    const cHex = side > 0 ? 0x18b848 : 0xe83030;
    g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.1, 0.9, 14), new THREE.MeshStandardMaterial({ color: cHex, roughness: 0.4 })));
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.22, 2.0, 10), new THREE.MeshStandardMaterial({ color: cHex, roughness: 0.4 }));
    mast.position.y = 1.2;
    const topLight = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), new THREE.MeshBasicMaterial({ color: side > 0 ? 0x40ff80 : 0xff5050 }));
    topLight.position.y = 2.3;
    g.add(mast, topLight);
    scene.add(g);
    buoys.push({ g, topLight, side, bz: i * 85 });
  }

  const seagulls: WorldEnvironment['seagulls'] = [];
  const gullBodyM = new THREE.MeshStandardMaterial({ color: 0xfafcff, roughness: 0.5 });
  const gullWingG = new THREE.BoxGeometry(1.15, 0.06, 0.36);
  for (let i = 0; i < 8; i++) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.18, 0.72), gullBodyM);
    const lWing = new THREE.Mesh(gullWingG, gullBodyM);
    lWing.position.x = -0.62;
    const rWing = new THREE.Mesh(gullWingG, gullBodyM);
    rWing.position.x = 0.62;
    g.add(body, lWing, rWing);
    scene.add(g);
    seagulls.push({
      g,
      lWing,
      rWing,
      angle: i * 0.9,
      radius: 28 + (i % 4) * 16,
      yBase: 26 + (i % 3) * 8,
      zOff: (i - 4) * 55,
    });
  }

  // 5. Six Detailed River Ports
  const portContMats = PORT_CONT_COLORS.map(
    (h, i) =>
      new THREE.MeshStandardMaterial({
        map: makeContTex(
          h,
          ['BD CARGO', 'PADMA LINE', 'MEGHNA EXP', 'BENGAL SEA', 'CHITTAGONG', 'JAMUNA BOX', 'KARNAFULI', 'BAY TRANS'][i % 8],
          maxAniso
        ),
        roughness: 0.48,
        metalness: 0.32,
      })
  );

  const craneRed = M(0xd83228, { roughness: 0.4, metalness: 0.38 });
  const craneBlue = M(0x1f66a6, { roughness: 0.4, metalness: 0.38 });
  const craneWhite = M(0xf4f6f9, { roughness: 0.42, metalness: 0.28 });
  const rubberM = M(0x16191c, { roughness: 0.9 });
  const woodCrateM = new THREE.MeshStandardMaterial({ map: tex.wood, roughness: 0.78 });

  const PORT_COL: [number, number, number, number, number, number][] = [];
  const portGroups: THREE.Group[] = [];
  const portCranes: Record<number, PortCraneRig> = {};
  const portAuxCranes: Record<number, [PortCraneRig, PortCraneRig]> = {};
  const portOpenContainers: OpenableContainer[] = [];
  const portRadars: THREE.Object3D[] = [];

  const whColors = [0x2675bd, 0x259462, 0xd96230];
  const whTrimColors = [0xf2b035, 0xe8f0f6, 0x1e4470];
  const whWallMats = whColors.map(
    (c) => new THREE.MeshStandardMaterial({ color: c, map: tex.warehouseCladding, roughness: 0.48, metalness: 0.24 })
  );
  const whRoofMats = whTrimColors.map(
    (c) => new THREE.MeshStandardMaterial({ color: c, map: tex.roofDetail, roughness: 0.44, metalness: 0.34 })
  );
  const whSkylightM = new THREE.MeshStandardMaterial({
    color: 0xaee6ff,
    emissive: 0x5cc4f5,
    emissiveIntensity: 0.25,
    roughness: 0.22,
    metalness: 0.2,
  });
  const portGlassM = new THREE.MeshStandardMaterial({
    color: 0x7fd8ff,
    roughness: 0.14,
    metalness: 0.45,
    transparent: true,
    opacity: 0.62,
  });
  const towerBeaconM = new THREE.MeshBasicMaterial({ color: 0xff3b3b });

  function buildPort(pt: PortDef) {
    const pg = new THREE.Group();
    pg.position.set(0, 0, pt.z);
    scene.add(pg);
    portGroups[pt.id] = pg;
    const s = pt.side;

    const pMk = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, par: THREE.Object3D = pg) => {
      const o = new THREE.Mesh(g, m);
      o.position.set(x, y, z);
      o.castShadow = !isSoftwareGl;
      o.receiveShadow = true;
      par.add(o);
      return o;
    };
    const pBx = (
      w: number,
      h: number,
      d: number,
      x: number,
      y: number,
      z: number,
      m: THREE.Material,
      solid = true,
      par: THREE.Object3D = pg
    ) => {
      const o = pMk(new THREE.BoxGeometry(w, h, d), m, x, y, z, par);
      if (solid) PORT_COL.push([x - w / 2, x + w / 2, pt.z + z - d / 2, pt.z + z + d / 2, y - h / 2, y + h / 2]);
      return o;
    };

    pBx(128.4, 7.5, 300, s * 100.8, -0.02, 0, quayWallM, false);
    pBx(128.4, 0.14, 300, s * 100.8, 3.69, 0, concreteM, false);
    // Yellow-black safety strip along port quay edge
    pBx(1.6, 0.18, 300, s * 37.3, 3.84, 0, safetyCurbM, false);

    const gwLocalZ = s > 0 ? 8.4 : -8.4;
    for (let z = -135; z <= 135; z += 15) pBx(0.5, 2.2, 1.6, s * 36.4, 2.4, z, rubberM, false);
    for (let z = -120; z <= 120; z += 24) {
      if (Math.abs(z - gwLocalZ) < 5) continue;
      pMk(new THREE.CylinderGeometry(0.32, 0.42, 0.9, 12), yellowLineM, s * 37.8, 4.22, z);
      pMk(new THREE.CylinderGeometry(0.46, 0.46, 0.18, 12), M(0x22262b), s * 37.8, 4.69, z);
      PORT_COL.push([s * 37.8 - 0.5, s * 37.8 + 0.5, pt.z + z - 0.5, pt.z + z + 0.5, 3.8, 5.0]);
    }

    pBx(13.6, 0.06, 296, s * 62, 3.8, 0, asphaltM, false);
    for (let z = -140; z <= 140; z += 14) pBx(0.28, 0.04, 5.5, s * 62, 3.835, z, yellowLineM, false);
    pBx(0.18, 0.04, 296, s * 55.4, 3.835, 0, whiteLineM, false);
    pBx(0.18, 0.04, 296, s * 68.6, 3.835, 0, whiteLineM, false);
    pBx(7, 0.06, 260, s * 44, 3.8, 0, asphaltM, false);
    pBx(0.18, 0.04, 260, s * 40.6, 3.835, 0, yellowLineM, false);
    pBx(0.18, 0.04, 260, s * 47.4, 3.835, 0, yellowLineM, false);
    for (const cz of [-85, -6, 78]) {
      pBx(102, 0.06, 10, s * 113, 3.8, cz, asphaltM, false);
      for (let x = 72; x <= 158; x += 14) pBx(5.5, 0.04, 0.26, s * x, 3.835, cz, yellowLineM, false);
    }
    pBx(24, 0.06, 8, s * 48, 3.8, gwLocalZ, asphaltM, false);

    for (let z = -120; z <= 120; z += 40) {
      for (const lx of [54.0, 70.0]) {
        const wx = s * lx;
        const lp1 = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 8.2, 8), lampPoleM);
        lp1.position.set(wx, 7.9, z);
        pg.add(lp1);
        const lp2 = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.18, 0.22), lampPoleM);
        lp2.position.set(wx + (lx < 62 ? s * 0.7 : -s * 0.7), 11.95, z);
        pg.add(lp2);
        const lp4 = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.24, 0.34), lampBulbM);
        lp4.position.set(wx + (lx < 62 ? s * 1.2 : -s * 1.2), 11.76, z);
        pg.add(lp4);
        PORT_COL.push([wx - 0.3, wx + 0.3, pt.z + z - 0.3, pt.z + z + 0.3, 3.8, 12.0]);
      }
    }

    // Port Gateway Arch Signboard placed cleanly on median strip between crane yard (s*44) and coastal highway (s*62)
    {
      const ax = s * 51.8;
      pBx(0.9, 10.5, 0.9, ax, 9.0, gwLocalZ - 5.2, s > 0 ? craneRed : craneBlue, true);
      pBx(0.9, 10.5, 0.9, ax, 9.0, gwLocalZ + 5.2, s > 0 ? craneRed : craneBlue, true);
      pBx(1.2, 2.4, 12.2, ax, 14.5, gwLocalZ, M(0x102f4d), false);
      const sc = document.createElement('canvas');
      sc.width = 1536;
      sc.height = 300;
      const g = sc.getContext('2d')!;
      g.fillStyle = '#0d2b45';
      g.fillRect(0, 0, 1536, 300);
      g.strokeStyle = pt.color;
      g.lineWidth = 10;
      g.strokeRect(10, 10, 1516, 280);
      g.fillStyle = pt.color;
      g.font = 'bold 88px system-ui,"Noto Sans Bengali",sans-serif';
      g.textAlign = 'center';
      g.fillText(pt.name, 768, 124);
      g.fillStyle = '#ffffff';
      g.font = 'bold 52px sans-serif';
      g.fillText(pt.en, 768, 225);
      const st = new THREE.CanvasTexture(sc);
      st.colorSpace = THREE.SRGBColorSpace;
      st.generateMipmaps = false;
      st.minFilter = THREE.LinearFilter;
      st.magFilter = THREE.LinearFilter;
      st.anisotropy = maxAniso;
      const signMat = new THREE.MeshBasicMaterial({ map: st, toneMapped: false });
      for (const fs of [-1, 1]) {
        const sign = pMk(new THREE.PlaneGeometry(11.6, 2.1), signMat, ax + fs * 0.62, 14.5, gwLocalZ);
        sign.rotation.y = (fs * Math.PI) / 2;
        sign.castShadow = false;
      }
    }

    // Gantry Cranes (idx 1 = center berth for player, idx 0/2 = north/south auxiliary berths for AI fleet)
    const craneColor = s > 0 ? craneRed : craneBlue;
    const auxPair: PortCraneRig[] = [];
    for (const [idx, cz] of [
      [0, -98],
      [1, -4.5],
      [2, 88],
    ] as [number, number][]) {
      const cg = new THREE.Group();
      cg.position.set(s * 44, 3.8, cz);
      if (s < 0) cg.rotation.y = Math.PI;
      pg.add(cg);
      for (const lx of [-4.2, 4.2]) {
        for (const lz of [-4.8, 4.8]) {
          pBx(0.95, 19, 0.95, lx, 9.5, lz, craneColor, false, cg);
          PORT_COL.push([s * 44 + lx * s - 0.55, s * 44 + lx * s + 0.55, pt.z + cz + lz * s - 0.55, pt.z + cz + lz * s + 0.55, 3.8, 22]);
        }
      }
      pBx(10, 1.4, 11.0, 0, 19.2, 0, craneWhite, false, cg);
      pBx(38, 1.6, 2.2, -7.5, 21.5, 0, craneColor, false, cg);
      pBx(0.9, 9, 1.2, 0, 26.5, 0, craneWhite, false, cg);
      const trolley = new THREE.Group();
      trolley.position.set(-4, 20.5, 0);
      cg.add(trolley);
      pBx(3.0, 0.8, 2.6, 0, 0, 0, M(0x28323c), false, trolley);
      pBx(2.0, 1.8, 2.2, 0, -1.2, 1.6, craneWhite, false, trolley);
      const cableG = new THREE.Group();
      cableG.position.set(0, -0.4, 0);
      trolley.add(cableG);
      const cables: THREE.Mesh[] = [];
      for (const cx of [-1.1, 1.1]) {
        for (const czz of [-2.2, 2.2]) {
          const cab = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1, 6), M(0x1f2429));
          cab.position.set(cx, -0.5, czz);
          cableG.add(cab);
          cables.push(cab);
        }
      }
      const spreader = new THREE.Group();
      spreader.position.set(0, -4.5, 0);
      trolley.add(spreader);
      pBx(2.9, 0.35, 6.4, 0, 0, 0, yellowLineM, false, spreader);
      const carrySlot = new THREE.Group();
      carrySlot.position.set(0, -1.55, 0);
      spreader.add(carrySlot);

      const rig: PortCraneRig = { port: pt, cg, trolley, cables, spreader, carrySlot, trolleyX: -4, spreaderY: -4.5, busy: false };
      if (idx === 1) {
        portCranes[pt.id] = rig;
      } else {
        // Quay staging transfer pad + parked staging container next to auxiliary crane
        pBx(3.6, 0.12, 8.2, 0, 0.08, 0, yellowLineM, false, cg);
        const stageMat = portContMats[(pt.id + idx) % portContMats.length];
        pBx(2.7, 2.5, 6.2, 4.6, 1.35, 0, stageMat, false, cg);
        // Pre-attached toggleable container inside aux crane spreader for zero-GC load/unload animation
        const carryBox = new THREE.Mesh(new THREE.BoxGeometry(2.7, 2.5, 6.2), stageMat.clone());
        carryBox.castShadow = !isSoftwareGl;
        carryBox.visible = false;
        carrySlot.add(carryBox);
        auxPair.push(rig);
      }
    }
    if (auxPair.length === 2) {
      portAuxCranes[pt.id] = [auxPair[0], auxPair[1]];
    }

    // Colorful Port Container Stacks
    for (const [z0, z1, x0, x1] of [
      [-130, -100, 76, 120],
      [-70, -20, 76, 120],
      [8, 64, 76, 120],
      [92, 135, 76, 120],
    ]) {
      for (let z = z0; z < z1; z += 11) {
        for (let x = x0; x < x1; x += 12) {
          if (((x + z + pt.id * 3) * 13) % 7 === 0) continue;
          const tiers = 1 + Math.abs(Math.floor(Math.sin(x * 0.3 + z * 0.2 + pt.id) * 2.6));
          const m = portContMats[Math.abs(Math.floor(x * 3 + z + pt.id)) % portContMats.length];
          for (let t = 0; t < tiers; t++) pBx(3.0, 2.8, 7.2, s * x, 3.8 + 1.4 + t * 2.8, z, m, false);
          PORT_COL.push([s * x - 1.5, s * x + 1.5, pt.z + z - 3.6, pt.z + z + 3.6, 3.8, 3.8 + tiers * 2.8]);
        }
      }
    }

    // Realistic Multi-Part Port Cargo Warehouses (Gable Steel Roofs, Skylights, Loading Bays, Steel Columns)
    const whRoofSlopeGeo = new THREE.BoxGeometry(9.6, 0.35, 29.2);
    const whSkylightGeo = new THREE.BoxGeometry(2.4, 0.42, 28.6);
    const whBayDoorGeo = new THREE.BoxGeometry(0.24, 4.4, 5.2);
    const whCanopyGeo = new THREE.BoxGeometry(2.4, 0.28, 5.8);
    [ -42, 36, 105 ].forEach((wz, wi) => {
      const wIdx = (wi + pt.id) % 3;
      const wallM = whWallMats[wIdx];
      const roofM = whRoofMats[wIdx];
      const wx = s * 144;
      // Concrete foundation + main ribbed steel hall
      pBx(16.8, 0.7, 28.8, wx, 4.15, wz, concreteM, false);
      pBx(16, 8.2, 28, wx, 8.6, wz, wallM, true);

      // Exterior structural steel pilasters along both long sides
      const colM = M(0x2d3b4a, { roughness: 0.45, metalness: 0.5 });
      for (let bz = -13.5; bz <= 13.5; bz += 6.75) {
        pBx(0.45, 8.3, 0.55, wx - 8.05, 8.6, wz + bz, colM, false);
        pBx(0.45, 8.3, 0.55, wx + 8.05, 8.6, wz + bz, colM, false);
      }

      // Pitched gable steel roof + white eave fascia + skylight monitor + rooftop ventilators
      const leftSlope = pMk(whRoofSlopeGeo, roofM, wx - 4.35, 13.65, wz);
      leftSlope.rotation.z = 0.24;
      const rightSlope = pMk(whRoofSlopeGeo, roofM, wx + 4.35, 13.65, wz);
      rightSlope.rotation.z = -0.24;
      pMk(whSkylightGeo, whSkylightM, wx, 14.9, wz);
      pBx(17.8, 0.32, 29.2, wx, 12.65, wz, craneWhite, false);
      for (const vz of [-9, 0, 9]) {
        pMk(new THREE.CylinderGeometry(0.55, 0.65, 0.75, 10), craneWhite, wx, 15.45, wz + vz);
      }

      // 3 Cargo loading bay doors facing port road with colorful canopy hoods & safety bollards
      const doorX = s * 135.9;
      const hoodX = s * 134.8;
      for (const dz of [-8.2, 0, 8.2]) {
        pMk(whBayDoorGeo, M(0x3a4754, { roughness: 0.52, metalness: 0.45 }), doorX, 6.0, wz + dz);
        pMk(whCanopyGeo, roofM, hoodX, 8.55, wz + dz);
        pMk(new THREE.BoxGeometry(0.4, 0.24, 3.2), yellowLineM, hoodX - s * 0.4, 8.35, wz + dz);
        pMk(new THREE.CylinderGeometry(0.16, 0.18, 0.95, 8), yellowLineM, s * 134.9, 4.28, wz + dz - 2.8);
        pMk(new THREE.CylinderGeometry(0.16, 0.18, 0.95, 8), yellowLineM, s * 134.9, 4.28, wz + dz + 2.8);
      }
    });

    // Port Customs & Terminal Operations Building
    {
      const tx = s * 144;
      const tz = -76;
      const termAccent = M(s > 0 ? 0x1678b5 : 0x1e8a64, { roughness: 0.44, metalness: 0.26 });
      pBx(13.2, 0.8, 19.2, tx, 4.2, tz, concreteM, false);
      pBx(12, 3.6, 18, tx, 6.4, tz, M(0xf0ece2, { roughness: 0.66 }), true);
      pBx(12.2, 3.6, 18.2, tx, 10.0, tz, cityCommMat, false);
      pBx(13.4, 0.65, 19.4, tx, 12.1, tz, termAccent, false);
      // Glazed cantilevered entrance canopy facing the quay road
      pBx(3.2, 0.32, 7.2, s * 136.6, 7.6, tz, termAccent, false);
      pBx(2.6, 0.18, 6.4, s * 136.6, 7.38, tz, portGlassM, false);
      // Rooftop HVAC units
      pBx(2.4, 1.1, 3.2, tx - 1.8, 12.95, tz - 3.5, craneWhite, false);
      pBx(2.4, 1.1, 3.2, tx + 1.8, 12.95, tz + 3.5, craneWhite, false);
    }

    // Iconic Multi-Tier Harbor Control Tower with Octagonal Glass Cab & Spinning Radar
    {
      const cx = s * 146;
      const cz = -112;
      const towerAccent = M(s > 0 ? 0x1b5e96 : 0x18735b, { roughness: 0.42, metalness: 0.3 });
      // Concrete & Accent Base Podium
      pBx(11.4, 4.4, 11.4, cx, 6.0, cz, M(0xe6ecf2, { roughness: 0.6 }), true);
      pBx(11.8, 0.55, 11.8, cx, 8.4, cz, towerAccent, false);
      // Tapered Architectural Shaft + Glazed Elevator Ribbons
      pBx(7.2, 20.5, 7.2, cx, 18.8, cz, M(0xedf2f7, { roughness: 0.54 }), true);
      pBx(2.4, 19.2, 7.45, cx, 18.8, cz, portGlassM, false);
      pBx(7.45, 19.2, 2.4, cx, 18.8, cz, portGlassM, false);
      for (const ry of [14.5, 20.5, 26.5]) {
        pBx(8.2, 0.55, 8.2, cx, ry, cz, towerAccent, false);
      }
      // Mid-level Observation Catwalk Deck
      pBx(10.6, 0.65, 10.6, cx, 28.8, cz, M(0x283e54), false);
      // Flared Octagonal Glass Control Cab + Glowing Interior Console
      const cabShell = pMk(new THREE.CylinderGeometry(8.4, 6.2, 3.8, 8), portGlassM, cx, 31.6, cz);
      cabShell.rotation.y = Math.PI / 8;
      cabShell.castShadow = false;
      pMk(new THREE.CylinderGeometry(6.2, 5.2, 0.7, 8), towerAccent, cx, 29.4, cz).rotation.y = Math.PI / 8;
      pMk(new THREE.CylinderGeometry(4.2, 4.2, 1.1, 8), M(0x0c344d, { emissive: 0x35e8ff, emissiveIntensity: 0.6 }), cx, 30.8, cz);
      // 8 Exterior Steel Mullion Struts around Control Cab
      for (let mIdx = 0; mIdx < 8; mIdx++) {
        const ang = (mIdx * Math.PI) / 4 + Math.PI / 8;
        const strut = pMk(new THREE.BoxGeometry(0.28, 3.9, 0.28), M(0x1f2d3a), cx + Math.cos(ang) * 7.1, 31.6, cz + Math.sin(ang) * 7.1);
        strut.rotation.y = -ang;
      }
      // Overhanging Sloped Octagonal Roof + Mast + Spinning Radar Scanner + Aviation Beacon
      pMk(new THREE.CylinderGeometry(7.2, 9.2, 1.35, 8), towerAccent, cx, 34.1, cz).rotation.y = Math.PI / 8;
      pMk(new THREE.CylinderGeometry(0.24, 0.36, 4.6, 8), lampPoleM, cx, 37.0, cz);
      const radarSpinner = new THREE.Group();
      radarSpinner.position.set(cx, 37.8, cz);
      pg.add(radarSpinner);
      pMk(new THREE.BoxGeometry(4.6, 0.42, 0.55), craneWhite, 0, 0, 0, radarSpinner);
      pMk(new THREE.BoxGeometry(1.1, 0.58, 0.72), towerAccent, 0, 0, 0, radarSpinner);
      portRadars.push(radarSpinner);
      pMk(new THREE.SphereGeometry(0.45, 10, 8), towerBeaconM, cx, 39.5, cz);
    }

    for (const [px, pz] of [
      [50, -22],
      [50, 26],
      [71, 18],
      [71, -28],
    ]) {
      pBx(2.2, 1.4, 2.2, s * px, 4.5, pz, woodCrateM, true);
    }

    for (const fz of [gwLocalZ - 8, gwLocalZ + 10]) {
      pMk(new THREE.CylinderGeometry(0.12, 0.16, 13, 8), lampPoleM, s * 53, 3.8 + 6.5, fz);
      const fl = pMk(
        new THREE.PlaneGeometry(3.2, 2.0),
        new THREE.MeshStandardMaterial({ map: tex.bdFlag, side: THREE.DoubleSide }),
        s * (53 + 1.6),
        15.5,
        fz
      );
      fl.castShadow = false;
    }
  }

  for (const pt of PORTS) buildPort(pt);

  // Two openable containers at Port 0
  for (let i = 0; i < 2; i++) {
    const cz = i === 0 ? 16 : -18;
    const cx = 50.5;
    const cont = createOpenableContainer(PORT_CONT_COLORS[(i + 2) % PORT_CONT_COLORS.length], i + 1, 'PORT CARGO', tex, maxAniso);
    cont.g.position.set(cx, 3.8, cz);
    scene.add(cont.g);
    portOpenContainers.push({
      x: cx,
      y: 3.8,
      z: cz,
      open: false,
      angle: 0,
      mesh: cont.g,
      leftHinge: cont.leftHinge,
      rightHinge: cont.rightHinge,
    });
  }

  const updateDynamicEnv = (
    t: number,
    shipX: number,
    shipZ: number,
    nightV: number,
    _sea: number,
    waveFn: (x: number, z: number) => number
  ) => {
    for (let i = 0; i < buoys.length; i++) {
      const b = buoys[i];
      const z = shipZ + ((((b.bz - shipZ) % 1530) + 1530) % 1530) - 765;
      const x = b.side > 0 ? eastEdge(z) - 9 : westEdge(z) + 9;
      b.g.position.set(x, waveFn(x, z) - 0.1, z);
      b.g.rotation.z = Math.sin(t * 2.2 + i) * 0.12;
      b.g.rotation.x = Math.cos(t * 1.8 + i) * 0.1;
      b.topLight.visible = Math.sin(t * 4 + i) > 0 || nightV > 0.3;
    }

    for (let i = 0; i < seagulls.length; i++) {
      const sg = seagulls[i];
      sg.angle += 0.008;
      const cx = cen(shipZ + sg.zOff);
      sg.g.position.set(
        cx + Math.cos(sg.angle) * sg.radius,
        sg.yBase + Math.sin(t * 1.4 + i) * 2.2,
        shipZ + sg.zOff + Math.sin(sg.angle) * sg.radius
      );
      sg.g.rotation.y = -sg.angle;
      const flap = Math.sin(t * 6.5 + i * 1.3) * 0.42;
      sg.lWing.rotation.z = flap;
      sg.rWing.rotation.z = -flap;
      sg.g.visible = nightV < 0.6;
    }
    // Rotate Harbor Control Tower Radar Scanners & brighten city windows at dusk/night
    for (let i = 0; i < portRadars.length; i++) {
      portRadars[i].rotation.y = t * 1.45 + i * 0.8;
    }
    cityCommMat.emissiveIntensity = 0.14 + nightV * 1.9;
    cityResMat.emissiveIntensity = 0.16 + nightV * 2.05;
    void shipX;
  };

  return {
    portContMats,
    PORT_COL,
    portGroups,
    portCranes,
    portAuxCranes,
    portOpenContainers,
    BRIDGES,
    buoys,
    seagulls,
    lampBulbM,
    bridgeLampBulbM,
    houseWinMat,
    updateTerrain,
    updateFoliageAndCity,
    updateDynamicEnv,
  };
}
