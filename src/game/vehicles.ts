import * as THREE from 'three';
import type { BridgeDef, MovingVehicle, PortServiceTruck, VehicleKind, VehicleRig } from './types';
import { PORTS, roadX_E, roadX_W } from './worldMath';
import { PORT_CONT_COLORS, createOpenableContainer, disposeContainerGroup } from './environment';
import type { ProceduralTextures } from './textures';

const M = (c: number, o: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: 0.48, metalness: 0.3 }, o));

const CAB_COLORS = [0xf4a226, 0x2268b2, 0xc63228, 0x1f8256, 0x34495e, 0x8b3a8f];
const CAR_COLORS = [0xf8fafc, 0x2563eb, 0xdc2626, 0x16a34a, 0x64748b, 0xf59e0b];

export function createRealisticSemiTruck(
  colorIdx: number,
  hasContainer: boolean,
  tex: ProceduralTextures,
  maxAniso: number
): VehicleRig {
  const tg = new THREE.Group();
  const cabM = M(CAB_COLORS[colorIdx % CAB_COLORS.length], { roughness: 0.34, metalness: 0.45 });
  const chassisM = M(0x23282e, { roughness: 0.7, metalness: 0.5 });
  const chromeM = M(0xdde4ea, { metalness: 0.88, roughness: 0.18 });
  const rubberM = M(0x16191c, { roughness: 0.9 });
  const rimM = M(0xc4cdd4, { metalness: 0.75, roughness: 0.3 });
  const headLights = new THREE.MeshBasicMaterial({ color: 0xfff6c8 });
  const tailLights = new THREE.MeshBasicMaterial({ color: 0xff2820 });

  const box = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material) => {
    const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    o.position.set(x, y, z);
    o.castShadow = true;
    tg.add(o);
    return o;
  };

  box(2.35, 0.42, 9.8, 0, 0.88, -0.2, chassisM);
  box(2.58, 2.15, 2.65, 0, 2.08, -3.75, cabM);
  box(2.54, 2.45, 1.15, 0, 2.24, -2.45, cabM);
  box(2.62, 0.28, 1.5, 0, 3.26, -3.85, M(0x1b2229, { roughness: 0.4 }));
  box(2.38, 1.25, 1.45, 0, 1.62, -5.45, cabM);
  box(2.36, 0.92, 0.12, 0, 2.52, -5.06, M(0x9ce2ff, { roughness: 0.12, metalness: 0.25 })).rotation.x = -0.14;

  for (const s of [-1, 1]) {
    box(0.08, 0.78, 1.1, s * 1.3, 2.45, -3.85, M(0x9ce2ff, { roughness: 0.15 }));
    box(0.22, 0.46, 0.14, s * 1.46, 2.35, -4.65, chromeM);
    const exh = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.6, 8), chromeM);
    exh.position.set(s * 1.26, 2.85, -1.95);
    tg.add(exh);
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 1.65, 10), chromeM);
    tank.rotation.x = Math.PI / 2;
    tank.position.set(s * 1.12, 0.82, -1.1);
    tg.add(tank);
    box(0.36, 0.22, 0.1, s * 0.88, 1.26, -6.2, headLights);
    box(0.38, 0.2, 0.1, s * 0.92, 0.96, 4.72, tailLights);
  }
  box(1.45, 0.88, 0.12, 0, 1.58, -6.18, chromeM);
  box(2.62, 0.36, 0.26, 0, 0.88, -6.18, chromeM);
  box(2.68, 0.38, 6.8, 0, 1.16, 1.35, chassisM);
  box(2.66, 0.35, 0.14, 0, 0.72, 4.7, M(0x14171a));

  const wheels: THREE.Group[] = [];
  for (const wx of [-1.22, 1.22]) {
    for (const wz of [-5.1, -1.8, -0.5, 2.6, 3.9]) {
      const wg = new THREE.Group();
      wg.position.set(wx, 0.56, wz);
      const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.56, 0.42, 12), rubberM);
      tire.rotation.z = Math.PI / 2;
      wg.add(tire);
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.44, 8), rimM);
      rim.rotation.z = Math.PI / 2;
      wg.add(rim);
      tg.add(wg);
      wheels.push(wg);
    }
  }

  const cargoMount = new THREE.Group();
  cargoMount.position.set(0, 1.36, 1.35);
  tg.add(cargoMount);
  if (hasContainer) {
    cargoMount.add(
      createOpenableContainer(PORT_CONT_COLORS[colorIdx % PORT_CONT_COLORS.length], colorIdx, 'BD TRANSIT', tex, maxAniso).g
    );
  }
  return { tg, wheels, cargoMount, headLights };
}

// Bright Red Passenger Coach Bus (matches Screenshot 2 left highway!)
export function createHighwayBus(colorIdx: number): VehicleRig {
  const bg = new THREE.Group();
  const busColor = [0xdc2626, 0x1d4ed8, 0x15803d][colorIdx % 3];
  const bodyM = M(busColor, { roughness: 0.3, metalness: 0.38 });
  const roofM = M(0xf8fafc, { roughness: 0.42, metalness: 0.18 });
  const winM = M(0x2a4d69, { roughness: 0.1, metalness: 0.45 });
  const bumperM = M(0x1e252b, { roughness: 0.55 });
  const rubberM = M(0x16191c, { roughness: 0.9 });
  const rimM = M(0xd1dae0, { metalness: 0.78, roughness: 0.24 });
  const headLights = new THREE.MeshBasicMaterial({ color: 0xfff6c8 });
  const tailLights = new THREE.MeshBasicMaterial({ color: 0xff2820 });

  const box = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material) => {
    const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    o.position.set(x, y, z);
    o.castShadow = true;
    bg.add(o);
    return o;
  };

  // Lower skirt & main coach body
  box(2.54, 0.85, 11.2, 0, 0.96, 0, bodyM);
  box(2.54, 1.55, 11.1, 0, 2.15, 0.05, bodyM);
  box(2.44, 0.22, 10.6, 0, 3.02, 0.1, roofM);
  // Roof AC pods
  box(1.5, 0.32, 2.4, 0, 3.24, -1.2, roofM);
  box(1.5, 0.32, 2.2, 0, 3.24, 2.2, roofM);

  // Side tinted window band + front panoramic windshield
  box(2.58, 1.02, 9.6, 0, 2.22, 0.3, winM);
  box(2.38, 1.18, 0.14, 0, 2.18, -5.52, winM);
  // Destination LED strip above windshield
  box(1.55, 0.24, 0.12, 0, 2.86, -5.54, new THREE.MeshBasicMaterial({ color: 0xffd166 }));
  // White racing accent stripe along sides
  box(2.57, 0.16, 10.8, 0, 1.48, 0, roofM);
  // Bumpers & lights
  box(2.56, 0.34, 0.26, 0, 0.65, -5.62, bumperM);
  box(2.56, 0.34, 0.26, 0, 0.65, 5.62, bumperM);
  for (const s of [-1, 1]) {
    box(0.42, 0.22, 0.1, s * 0.92, 0.98, -5.62, headLights);
    box(0.42, 0.28, 0.1, s * 0.92, 1.08, 5.62, tailLights);
  }

  const wheels: THREE.Group[] = [];
  for (const wx of [-1.2, 1.2]) {
    for (const wz of [-3.6, 2.6, 3.9]) {
      const wg = new THREE.Group();
      wg.position.set(wx, 0.54, wz);
      const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.54, 0.36, 12), rubberM);
      tire.rotation.z = Math.PI / 2;
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.38, 8), rimM);
      rim.rotation.z = Math.PI / 2;
      wg.add(tire, rim);
      bg.add(wg);
      wheels.push(wg);
    }
  }
  return { tg: bg, wheels, cargoMount: new THREE.Group(), headLights };
}

// Sleek Sedan / SUV Car (matches Screenshot 2 white & blue cars!)
export function createHighwayCar(colorIdx: number): VehicleRig {
  const cg = new THREE.Group();
  const bodyM = M(CAR_COLORS[colorIdx % CAR_COLORS.length], { roughness: 0.24, metalness: 0.52 });
  const winM = M(0x3a6a8c, { roughness: 0.08, metalness: 0.4 });
  const grilleM = M(0x1c2228, { roughness: 0.45, metalness: 0.6 });
  const rubberM = M(0x16191c, { roughness: 0.9 });
  const rimM = M(0xd2dae2, { metalness: 0.8, roughness: 0.22 });
  const headLights = new THREE.MeshBasicMaterial({ color: 0xfff6c8 });
  const tailLights = new THREE.MeshBasicMaterial({ color: 0xff2820 });

  const b1 = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.7, 4.65), bodyM);
  b1.position.set(0, 0.66, 0);
  b1.castShadow = true;
  cg.add(b1);

  const b2 = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.62, 2.35), bodyM);
  b2.position.set(0, 1.28, 0.2);
  b2.castShadow = true;
  cg.add(b2);

  const cWin = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.46, 2.05), winM);
  cWin.position.set(0, 1.28, 0.16);
  cg.add(cWin);

  const grille = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.3, 0.1), grilleM);
  grille.position.set(0, 0.62, -2.33);
  cg.add(grille);

  for (const s of [-1, 1]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.16, 0.1), headLights);
    hl.position.set(s * 0.72, 0.68, -2.33);
    cg.add(hl);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.16, 0.1), tailLights);
    tl.position.set(s * 0.72, 0.68, 2.33);
    cg.add(tl);
  }

  const wheels: THREE.Group[] = [];
  for (const wx of [-0.96, 0.96]) {
    for (const wz of [-1.42, 1.42]) {
      const wg = new THREE.Group();
      wg.position.set(wx, 0.38, wz);
      const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.28, 10), rubberM);
      tire.rotation.z = Math.PI / 2;
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.3, 8), rimM);
      rim.rotation.z = Math.PI / 2;
      wg.add(tire, rim);
      cg.add(wg);
      wheels.push(wg);
    }
  }
  return { tg: cg, wheels, cargoMount: new THREE.Group(), headLights };
}

export interface TrafficSystem {
  movingVehicles: MovingVehicle[];
  portServiceTrucks: Record<number, PortServiceTruck>;
  updateTraffic: (dt: number, shipZ: number, mapOpen: boolean, nightLights: boolean) => void;
}

const pickNextDest = (curId: number) => {
  const c = PORTS.filter((p) => p.id !== curId);
  return c[(curId * 3 + Math.floor(Math.random() * c.length)) % c.length].id;
};

const findBridgeBetween = (BRIDGES: BridgeDef[], zA: number, zB: number): BridgeDef => {
  let best = BRIDGES[0];
  let bd = 1e9;
  const tz = zA + (zB - zA) * 0.45;
  for (const b of BRIDGES) {
    const d = Math.abs(b.z - tz);
    if (d < bd) {
      bd = d;
      best = b;
    }
  }
  return best;
};

export function createTrafficSystem(
  scene: THREE.Scene,
  BRIDGES: BridgeDef[],
  tex: ProceduralTextures,
  maxAniso: number
): TrafficSystem {
  const movingVehicles: MovingVehicle[] = [];
  const portServiceTrucks: Record<number, PortServiceTruck> = {};

  for (const pt of PORTS) {
    for (let j = 0; j < 2; j++) {
      const dir = j === 0 ? -1 : 1;
      const laneOff = j === 0 ? -3.4 : 3.4;
      const tr = createRealisticSemiTruck(pt.id * 2 + j, true, tex, maxAniso);
      scene.add(tr.tg);
      movingVehicles.push({
        kind: 'portLoop',
        vKind: 'truck',
        pt,
        tr,
        dir,
        laneOff,
        z: pt.z + (j === 0 ? 90 : -90),
        zMin: pt.z - 132,
        zMax: pt.z + 132,
        speed: 9.0 + j * 1.8,
        baseSpeed: 9.0 + j * 1.8,
        bankSide: pt.side,
        fromPortId: pt.id,
        toPortId: pt.id,
        state: 'highway',
        bridge: null,
        bridgeT: 0,
        bridgeDir: 1,
        dwellT: 0,
        halfLen: 5.5,
      });
    }

    const st0 = createRealisticSemiTruck(pt.id + 4, true, tex, maxAniso);
    st0.tg.position.set(pt.side * 44, 3.82, pt.z - 24);
    scene.add(st0.tg);

    const st1 = createRealisticSemiTruck(pt.id + 1, false, tex, maxAniso);
    st1.tg.position.set(pt.side * 44, 3.82, pt.z + 32);
    scene.add(st1.tg);

    portServiceTrucks[pt.id] = {
      tr: st1,
      idleFull: st0,
      x: pt.side * 44,
      z: pt.z + 32,
      homeZ: pt.z + 32,
      craneZ: pt.z - 4.5,
      outZ: pt.z - 95,
      hasBox: false,
    };
  }

  // Inter-port colorful mix: Red/Blue Coach Buses, Yellow/Blue Cargo Trucks, and Sleek Cars
  for (let i = 0; i < 32; i++) {
    const sp2 = PORTS[i % PORTS.length];
    const destId = pickNextDest(sp2.id);
    const vKind: VehicleKind = i % 5 === 0 ? 'bus' : i % 2 === 1 ? 'car' : 'truck';
    const tr =
      vKind === 'bus'
        ? createHighwayBus(i)
        : vKind === 'car'
        ? createHighwayCar(i)
        : createRealisticSemiTruck(i, true, tex, maxAniso);
    scene.add(tr.tg);

    const startZ = Math.max(-4950, Math.min(1420, -4900 + i * 200 + (i % 2) * 35));
    const baseSpeed = vKind === 'car' ? 21.0 + (i % 3) * 1.8 : vKind === 'bus' ? 16.5 : 14.0 + (i % 3) * 1.4;

    movingVehicles.push({
      kind: 'interPort',
      vKind,
      tr,
      bankSide: sp2.side,
      z: startZ,
      fromPortId: sp2.id,
      toPortId: destId,
      speed: baseSpeed,
      baseSpeed,
      state: 'highway',
      bridge: null,
      bridgeT: 0,
      bridgeDir: 1,
      dwellT: 0,
      laneOff: sp2.side > 0 ? -3.4 : 3.4,
      halfLen: vKind === 'car' ? 2.5 : 5.8,
    });
  }

  const vPos = new THREE.Vector3();
  const vTan = new THREE.Vector3();
  const vRight = new THREE.Vector3();
  const vUp = new THREE.Vector3(0, 1, 0);

  const safeHighwaySpeed = (idx: number, bankSide: 1 | -1, z: number, laneOff: number, dir: number, halfLen: number, baseSpd: number) => {
    let limit = baseSpd;
    for (let j = 0; j < movingVehicles.length; j++) {
      if (idx === j) continue;
      const ot = movingVehicles[j];
      if (ot.state !== 'highway' || ot.bankSide !== bankSide) continue;
      if (Math.abs(ot.laneOff - laneOff) > 1.8) continue;
      const dz = (ot.z - z) * dir;
      const safeGap = halfLen + ot.halfLen + 7.5;
      if (dz > 0 && dz < safeGap + 16) {
        limit = Math.min(limit, dz < safeGap ? 0 : ot.speed * 0.9);
      }
    }
    return limit;
  };

  const updateTraffic = (dt: number, shipZ: number, mapOpen: boolean, nightLights: boolean) => {
    const hlHex = nightLights ? 0xffffdd : 0xdce8f0;

    for (let i = 0; i < movingVehicles.length; i++) {
      const tk = movingVehicles[i];
      tk.tr.headLights.color.setHex(hlHex);

      if (tk.kind === 'portLoop' && tk.pt && tk.dir !== undefined && tk.zMin !== undefined && tk.zMax !== undefined) {
        const targetSpd = safeHighwaySpeed(i, tk.bankSide, tk.z, tk.laneOff, tk.dir, tk.halfLen, tk.baseSpeed);
        tk.speed += (targetSpd - tk.speed) * Math.min(1, dt * 4.5);
        tk.z += tk.dir * tk.speed * dt;
        if (tk.dir > 0 && tk.z > tk.zMax) {
          tk.dir = -1;
          tk.laneOff = -3.4;
        } else if (tk.dir < 0 && tk.z < tk.zMin) {
          tk.dir = 1;
          tk.laneOff = 3.4;
        }
        const tx = tk.pt.side * 62 + tk.laneOff;
        tk.tr.tg.visible = !mapOpen && Math.abs(tk.z - shipZ) < 880;
        if (tk.tr.tg.visible) {
          tk.tr.tg.position.set(tx, 3.84, tk.z);
          tk.tr.tg.rotation.set(0, tk.dir < 0 ? 0 : Math.PI, 0);
          for (const w of tk.tr.wheels) w.rotation.x -= dt * tk.speed * 1.6;
        }
      } else if (tk.kind === 'interPort') {
        const toPt = PORTS[tk.toPortId];
        if (tk.state === 'highway') {
          let tgtZ = toPt.z;
          let crossingBridge: BridgeDef | null = null;
          if (toPt.side !== tk.bankSide) {
            crossingBridge = findBridgeBetween(BRIDGES, tk.z, toPt.z);
            tgtZ = tk.bankSide > 0 ? crossingBridge.zE : crossingBridge.zW;
          }

          const dir = tgtZ >= tk.z ? 1 : -1;
          tk.laneOff = dir < 0 ? -3.4 : 3.4;

          // Keep safe following distance behind any slower vehicle (both interPort & portLoop) in the same lane!
          let targetSpeed = safeHighwaySpeed(i, tk.bankSide, tk.z, tk.laneOff, dir, tk.halfLen, tk.baseSpeed);

          // Ease speed when nearing a bridge ramp mouth or port stop so turns never clip rails or snap abruptly
          const distToTargetZ = Math.abs(tk.z - tgtZ);
          if (crossingBridge && distToTargetZ < 28) {
            const rampSpd = Math.min(tk.baseSpeed, 10.5);
            targetSpeed = Math.min(targetSpeed, rampSpd);
          }

          tk.speed += (targetSpeed - tk.speed) * Math.min(1, dt * 4.5);
          tk.z += dir * tk.speed * dt;

          if (crossingBridge && ((dir > 0 && tk.z >= tgtZ) || (dir < 0 && tk.z <= tgtZ))) {
            const enterDir = tk.bankSide > 0 ? -1 : 1;
            const enterT = tk.bankSide > 0 ? 1 : 0;
            const brLen = crossingBridge.curveLen ?? 505;
            // Wait safely on the highway apron if another vehicle is still clearing the bridge ramp mouth
            let entryClear = true;
            for (let j = 0; j < movingVehicles.length; j++) {
              if (i === j) continue;
              const ot = movingVehicles[j];
              if (ot.state === 'bridge' && ot.bridge === crossingBridge && ot.bridgeDir === enterDir) {
                const distM = Math.abs(ot.bridgeT - enterT) * brLen;
                if (distM < tk.halfLen + ot.halfLen + 8.5) {
                  entryClear = false;
                  break;
                }
              }
            }
            if (entryClear) {
              tk.z = tgtZ;
              tk.state = 'bridge';
              tk.bridge = crossingBridge;
              tk.bridgeDir = enterDir;
              tk.bridgeT = enterT;
            } else {
              tk.z = tgtZ - dir * 0.5;
              tk.speed = 0;
            }
          } else if (!crossingBridge && Math.abs(tk.z - tgtZ) < 5.5) {
            tk.z = tgtZ;
            tk.state = 'dwell';
            tk.dwellT = 2.0;
          } else {
            const xFn = tk.bankSide > 0 ? roadX_E : roadX_W;
            const x0 = xFn(tk.z) + tk.laneOff;
            const x1 = xFn(tk.z + dir * 4) + tk.laneOff;
            tk.tr.tg.position.set(x0, 3.86, tk.z);
            tk.tr.tg.visible = !mapOpen && Math.abs(tk.z - shipZ) < 880;
            if (tk.tr.tg.visible) {
              tk.tr.tg.rotation.order = 'YXZ';
              tk.tr.tg.rotation.set(0, Math.atan2(-(x1 - x0), -(dir * 4)), 0);
              for (const w of tk.tr.wheels) w.rotation.x -= dt * tk.speed * 1.6;
            }
          }
        } else if (tk.state === 'bridge' && tk.bridge) {
          const br = tk.bridge;
          const bLen = br.curveLen ?? 505;

          // Maintain safe bumper-to-bumper clearance inside bridge lanes (never pass through trucks/buses on bridge)
          let brTargetSpd = tk.baseSpeed;
          for (let j = 0; j < movingVehicles.length; j++) {
            if (i === j) continue;
            const ot = movingVehicles[j];
            if (ot.state !== 'bridge' || ot.bridge !== br || ot.bridgeDir !== tk.bridgeDir) continue;
            const distAhead = (ot.bridgeT - tk.bridgeT) * tk.bridgeDir * bLen;
            const safeGap = tk.halfLen + ot.halfLen + 6.5;
            if (distAhead > 0 && distAhead < safeGap + 16) {
              brTargetSpd = Math.min(brTargetSpd, distAhead < safeGap ? 0 : ot.speed * 0.9);
            }
          }
          tk.speed += (brTargetSpd - tk.speed) * Math.min(1, dt * 4.5);
          tk.bridgeT += tk.bridgeDir * (tk.speed / bLen) * dt;

          if ((tk.bridgeDir > 0 && tk.bridgeT >= 1) || (tk.bridgeDir < 0 && tk.bridgeT <= 0)) {
            tk.bankSide = tk.bankSide > 0 ? -1 : 1;
            tk.z = tk.bankSide > 0 ? br.zE : br.zW;
            tk.state = 'highway';
            tk.bridge = null;
            tk.laneOff = tk.bankSide > 0 ? -3.4 : 3.4;
            tk.tr.tg.rotation.x = 0;
            tk.tr.tg.rotation.z = 0;
          } else {
            br.curve.getPointAt(tk.bridgeT, vPos);
            br.curve.getTangentAt(tk.bridgeT, vTan).multiplyScalar(tk.bridgeDir).normalize();
            vRight.crossVectors(vTan, vUp).normalize();
            tk.tr.tg.position.copy(vPos).addScaledVector(vRight, 2.65);
            tk.tr.tg.visible = !mapOpen && Math.abs(br.z - shipZ) < 940;
            if (tk.tr.tg.visible) {
              tk.tr.tg.rotation.order = 'YXZ';
              tk.tr.tg.rotation.y = Math.atan2(-vTan.x, -vTan.z);
              tk.tr.tg.rotation.x = Math.asin(Math.max(-0.5, Math.min(0.5, vTan.y)));
              tk.tr.tg.rotation.z = 0;
              for (const w of tk.tr.wheels) w.rotation.x -= dt * tk.speed * 1.6;
            }
          }
        } else if (tk.state === 'dwell') {
          tk.dwellT -= dt;
          const xFn = tk.bankSide > 0 ? roadX_E : roadX_W;
          tk.tr.tg.position.set(xFn(tk.z) + tk.laneOff, 3.86, tk.z);
          tk.tr.tg.rotation.x = 0;
          tk.tr.tg.rotation.z = 0;
          tk.tr.tg.visible = !mapOpen && Math.abs(tk.z - shipZ) < 880;
          if (tk.dwellT <= 0) {
            if (tk.vKind === 'truck') {
              while (tk.tr.cargoMount.children.length) {
                const oldCont = tk.tr.cargoMount.children[0];
                tk.tr.cargoMount.remove(oldCont);
                disposeContainerGroup(oldCont, tex.wood);
              }
              const nextId = pickNextDest(tk.toPortId);
              tk.tr.cargoMount.add(
                createOpenableContainer(
                  PORT_CONT_COLORS[(nextId + Math.floor(Math.random() * 5)) % PORT_CONT_COLORS.length],
                  Math.floor(Math.random() * 3),
                  PORTS[nextId].name.split(' ')[0],
                  tex,
                  maxAniso
                ).g
              );
              tk.toPortId = nextId;
            } else {
              tk.toPortId = pickNextDest(tk.toPortId);
            }
            tk.state = 'highway';
          }
        }
      }
    }
  };

  return { movingVehicles, portServiceTrucks, updateTraffic };
}
