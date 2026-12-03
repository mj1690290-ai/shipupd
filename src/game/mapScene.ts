import * as THREE from 'three';
import type { AIVessel, BridgeDef, MovingVehicle } from './types';
import { PORTS, cen, eastEdge, roadX_E, roadX_W, terr, westEdge } from './worldMath';

export interface EarthMapRig {
  mapScene: THREE.Scene;
  mapCamera: THREE.PerspectiveCamera;
  mapPortPickers: THREE.Mesh[];
  updateMapView: (
    time: number,
    shipPos: THREE.Vector3,
    psi: number,
    targetPortId: number,
    shipTrail: [number, number][],
    fleet: AIVessel[],
    vehicles: MovingVehicle[]
  ) => void;
  setCenter: (x: number, z: number) => void;
  getCenter: () => { x: number; z: number };
  zoomBy: (factor: number) => void;
  setDist: (d: number) => void;
  getDist: () => number;
  toggleTilt: () => void;
  orbitBy: (dx: number, dy: number) => void;
  panBy: (dx: number, dy: number) => void;
}

export function createEarthMapScene(BRIDGES: BridgeDef[], maxAniso: number): EarthMapRig {
  const mapScene = new THREE.Scene();
  mapScene.background = new THREE.Color(0x04121e);
  mapScene.fog = new THREE.FogExp2(0x082032, 0.00014);

  const mapCamera = new THREE.PerspectiveCamera(46, window.innerWidth / window.innerHeight, 4, 14000);
  mapScene.add(new THREE.HemisphereLight(0xdff4ff, 0x1d3b28, 1.35));
  const mapSun = new THREE.DirectionalLight(0xfff5e0, 1.55);
  mapSun.position.set(1200, 2600, -1200);
  mapScene.add(mapSun);

  const mGeo = new THREE.PlaneGeometry(3200, 7400, 72, 160);
  mGeo.rotateX(-Math.PI / 2);
  const mPos = mGeo.attributes.position;
  const mCol = new Float32Array(mPos.count * 3);
  const col = new THREE.Color();
  for (let i = 0; i < mPos.count; i++) {
    const wx = mPos.getX(i);
    const wz = mPos.getZ(i) - 1750;
    mPos.setZ(i, wz);
    const h = terr(wx, wz);
    const wl = westEdge(wz);
    const er = eastEdge(wz);
    const isWater = wx > wl && wx < er;
    mPos.setY(i, isWater ? -3.5 : h * 2.2);
    if (isWater) col.setRGB(0.05, 0.24, 0.36);
    else if (h < 2.1) col.setRGB(0.66, 0.59, 0.4);
    else {
      const patch = 0.86 + 0.24 * Math.sin(wx * 0.018) * Math.cos(wz * 0.015);
      col.setRGB(0.12 * patch, 0.34 * patch, 0.16 * patch);
    }
    mCol[i * 3] = col.r;
    mCol[i * 3 + 1] = col.g;
    mCol[i * 3 + 2] = col.b;
  }
  mGeo.setAttribute('color', new THREE.BufferAttribute(mCol, 3));
  mGeo.computeVertexNormals();
  mapScene.add(new THREE.Mesh(mGeo, new THREE.MeshLambertMaterial({ vertexColors: true })));

  const mwMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(3000, 7400, 1, 1).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0x0a5e88, roughness: 0.22, metalness: 0.35, transparent: true, opacity: 0.88 })
  );
  mwMesh.position.set(0, 0.4, -1750);
  mapScene.add(mwMesh);

  const addMapRibbon = (pts: THREE.Vector3[], cHex: number, width: number, yOff: number) => {
    const pos: number[] = [];
    const idx: number[] = [];
    let v = 0;
    for (let i = 0; i < pts.length; i++) {
      const pt = pts[i];
      const nx = i < pts.length - 1 ? pts[i + 1] : pts[i];
      const pv = i > 0 ? pts[i - 1] : pts[i];
      const tx = nx.x - pv.x;
      const tz = nx.z - pv.z;
      const ln = Math.hypot(tx, tz) || 1;
      const rx = (-tz / ln) * width;
      const rz = (tx / ln) * width;
      pos.push(pt.x - rx, pt.y + yOff, pt.z - rz, pt.x + rx, pt.y + yOff, pt.z + rz);
      if (i > 0) idx.push(v - 2, v - 1, v, v - 1, v + 1, v);
      v += 2;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    mapScene.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: cHex, side: THREE.DoubleSide })));
  };

  {
    const ePts: THREE.Vector3[] = [];
    const wPts: THREE.Vector3[] = [];
    for (let z = -5050; z <= 1520; z += 35) {
      ePts.push(new THREE.Vector3(roadX_E(z), 3.8, z));
      wPts.push(new THREE.Vector3(roadX_W(z), 3.8, z));
    }
    addMapRibbon(ePts, 0xa8b4be, 7.5, 2.5);
    addMapRibbon(wPts, 0xa8b4be, 7.5, 2.5);
    for (const b of BRIDGES) {
      const bp: THREE.Vector3[] = [];
      for (let i = 0; i <= 24; i++) bp.push(b.curve.getPointAt(i / 24));
      addMapRibbon(bp, 0xffd166, 7.0, 4.5);
    }
  }

  const mapPortPickers: THREE.Mesh[] = [];
  const mapTargetRing = new THREE.Mesh(
    new THREE.RingGeometry(42, 56, 32),
    new THREE.MeshBasicMaterial({ color: 0xffd166, side: THREE.DoubleSide })
  );
  mapTargetRing.rotation.x = -Math.PI / 2;
  mapTargetRing.position.y = 14;
  mapScene.add(mapTargetRing);

  const mapCityBox = new THREE.BoxGeometry(1, 1, 1);
  mapCityBox.translate(0, 0.5, 0);
  const mapCityCount = 260;
  const mapCityMesh = new THREE.InstancedMesh(
    mapCityBox,
    new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.2 }),
    mapCityCount
  );
  const mapCityRoof = new THREE.InstancedMesh(
    mapCityBox,
    new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0.25 }),
    mapCityCount
  );
  const mapPalette = [0x3a9ce8, 0xe87352, 0x26b59a, 0xeba932, 0xf5e2c4, 0x4b6ee0, 0xd85c7e, 0x2cb06f];
  const mapRoofPalette = [0xf8fafc, 0xc93b2b, 0x1e6bb8, 0xf59f00, 0x228b54];
  const mcObj = new THREE.Object3D();
  const mcCol = new THREE.Color();
  for (let i = 0; i < mapCityCount; i++) {
    const s = i % 2 === 0 ? 1 : -1;
    const bz = -4900 + (i / mapCityCount) * 6200;
    const edge = s > 0 ? eastEdge(bz) : westEdge(bz);
    const offset = 135 + ((i * 53) % 210);
    const x = edge + s * offset;
    const y = Math.max(4, terr(x, bz) * 2.2 - 1);
    const w = 16 + ((i * 19) % 18);
    const d = 16 + ((i * 29) % 18);
    const h = 18 + ((i * 37) % 58);

    mcObj.position.set(x, y, bz);
    mcObj.rotation.set(0, ((i % 5) - 2) * 0.08, 0);
    mcObj.scale.set(w, h, d);
    mcObj.updateMatrix();
    mapCityMesh.setMatrixAt(i, mcObj.matrix);
    mapCityMesh.setColorAt(i, mcCol.setHex(mapPalette[i % mapPalette.length]));

    mcObj.position.set(x, y + h, bz);
    mcObj.scale.set(w * 0.72, 4.5, d * 0.72);
    mcObj.updateMatrix();
    mapCityRoof.setMatrixAt(i, mcObj.matrix);
    mapCityRoof.setColorAt(i, mcCol.setHex(mapRoofPalette[i % mapRoofPalette.length]));
  }
  if (mapCityMesh.instanceColor) mapCityMesh.instanceColor.needsUpdate = true;
  if (mapCityRoof.instanceColor) mapCityRoof.instanceColor.needsUpdate = true;
  mapCityMesh.instanceMatrix.needsUpdate = mapCityRoof.instanceMatrix.needsUpdate = true;
  mapScene.add(mapCityMesh, mapCityRoof);

  const mapWhColors = [0x2675bd, 0x259462, 0xd96230];
  for (const pt of PORTS) {
    const pg = new THREE.Group();
    pg.position.set(pt.side * 85, 6, pt.z);
    mapScene.add(pg);
    // Concrete quay deck + bright port accent edge
    pg.add(new THREE.Mesh(new THREE.BoxGeometry(118, 12, 285), new THREE.MeshStandardMaterial({ color: 0x7b858e, roughness: 0.78 })));
    const edgeStrip = new THREE.Mesh(
      new THREE.BoxGeometry(4, 12.6, 285),
      new THREE.MeshBasicMaterial({ color: pt.color })
    );
    edgeStrip.position.x = -pt.side * 57;
    pg.add(edgeStrip);

    // Colorful miniature cargo warehouses + gantry cranes + harbor tower
    [-42, 36, 105].forEach((wz, wi) => {
      const wh = new THREE.Mesh(
        new THREE.BoxGeometry(22, 12, 34),
        new THREE.MeshStandardMaterial({ color: mapWhColors[(wi + pt.id) % 3], roughness: 0.55 })
      );
      wh.position.set(pt.side * 34, 12, wz);
      pg.add(wh);
      const roof = new THREE.Mesh(
        new THREE.ConeGeometry(16, 7, 4),
        new THREE.MeshStandardMaterial({ color: 0xf4f6f9, roughness: 0.5 })
      );
      roof.rotation.y = Math.PI / 4;
      roof.scale.set(1.0, 1.0, 1.5);
      roof.position.set(pt.side * 34, 21.5, wz);
      pg.add(roof);
    });
    for (const cz of [-70, 0, 75]) {
      const crane = new THREE.Mesh(
        new THREE.BoxGeometry(28, 18, 8),
        new THREE.MeshStandardMaterial({ color: pt.side > 0 ? 0xd83228 : 0x1f66a6, roughness: 0.45 })
      );
      crane.position.set(-pt.side * 30, 15, cz);
      pg.add(crane);
    }
    const ctrlTower = new THREE.Mesh(
      new THREE.CylinderGeometry(7, 5, 34, 8),
      new THREE.MeshStandardMaterial({ color: 0xeaf2f8, emissive: 0x38bdf8, emissiveIntensity: 0.25 })
    );
    ctrlTower.position.set(pt.side * 34, 23, -112);
    pg.add(ctrlTower);

    const pin = new THREE.Mesh(
      new THREE.OctahedronGeometry(24, 0),
      new THREE.MeshStandardMaterial({ color: pt.color, emissive: pt.color, emissiveIntensity: 0.5 })
    );
    pin.position.set(0, 62, 0);
    pin.userData = { portId: pt.id };
    pg.add(pin);
    mapPortPickers.push(pin);

    const lc = document.createElement('canvas');
    lc.width = 512;
    lc.height = 128;
    const g = lc.getContext('2d')!;
    g.fillStyle = 'rgba(5,20,34,0.88)';
    g.fillRect(8, 8, 496, 112);
    g.strokeStyle = pt.color;
    g.lineWidth = 6;
    g.strokeRect(8, 8, 496, 112);
    g.fillStyle = '#ffffff';
    g.font = 'bold 42px system-ui,"Noto Sans Bengali",sans-serif';
    g.textAlign = 'center';
    g.fillText(pt.name, 256, 78);
    const tex = new THREE.CanvasTexture(lc);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = maxAniso;
    const sp2 = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false }));
    sp2.scale.set(250, 62, 1);
    sp2.position.set(0, 124, 0);
    pg.add(sp2);
  }

  const mapPlayerShip = new THREE.Group();
  {
    const body = new THREE.Mesh(new THREE.ConeGeometry(18, 58, 6), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    body.rotation.x = -Math.PI / 2;
    const ring = new THREE.Mesh(new THREE.RingGeometry(24, 32, 24), new THREE.MeshBasicMaterial({ color: 0x52f79c, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2;
    mapPlayerShip.add(body, ring);
    mapPlayerShip.position.y = 18;
    mapScene.add(mapPlayerShip);
  }

  const mapRouteGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
  const mapRouteLine = new THREE.Line(mapRouteGeo, new THREE.LineBasicMaterial({ color: 0xffd166 }));
  mapScene.add(mapRouteLine);

  const mapTrailGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(28, 16, 0), new THREE.Vector3(28, 16, 0)]);
  const mapTrailLine = new THREE.Line(mapTrailGeo, new THREE.LineBasicMaterial({ color: 0x52f79c }));
  mapScene.add(mapTrailLine);

  const mapAIShips: THREE.Mesh[] = [];
  const mapTruckDots: THREE.Mesh[] = [];

  let mapCenterX = 0;
  let mapCenterZ = -1600;
  let mapDist = 2600;
  let mapPitch = 0.82;
  let mapYaw = 0.0;

  const updateMapView = (
    time: number,
    shipPos: THREE.Vector3,
    psi: number,
    targetPortId: number,
    shipTrail: [number, number][],
    fleet: AIVessel[],
    vehicles: MovingVehicle[]
  ) => {
    while (mapAIShips.length < fleet.length) {
      const m = new THREE.Mesh(
        new THREE.ConeGeometry(11, 34, 5),
        new THREE.MeshBasicMaterial({ color: fleet[mapAIShips.length].isCargo ? 0x5ce1ff : 0xff9f43 })
      );
      m.rotation.x = -Math.PI / 2;
      m.position.y = 16;
      mapScene.add(m);
      mapAIShips.push(m);
    }

    const interPorts = vehicles.filter((v) => v.kind === 'interPort');
    while (mapTruckDots.length < interPorts.length) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(10, 10, 16), new THREE.MeshBasicMaterial({ color: 0xffd166 }));
      m.position.y = 14;
      mapScene.add(m);
      mapTruckDots.push(m);
    }

    const cosP = Math.cos(mapPitch);
    const sinP = Math.sin(mapPitch);
    mapCamera.position.set(
      mapCenterX + Math.sin(mapYaw) * cosP * mapDist,
      sinP * mapDist,
      mapCenterZ + Math.cos(mapYaw) * cosP * mapDist
    );
    mapCamera.lookAt(mapCenterX, 0, mapCenterZ);

    mapPlayerShip.position.set(shipPos.x, 18, shipPos.z);
    mapPlayerShip.rotation.y = psi;
    const tp = PORTS[targetPortId];
    mapTargetRing.position.set(tp.side * 85, 14, tp.z);
    mapTargetRing.scale.setScalar(1 + Math.sin(time * 4) * 0.15);
    const routePts: THREE.Vector3[] = [new THREE.Vector3(shipPos.x, 19, shipPos.z)];
    const segs = Math.max(4, Math.min(28, Math.ceil(Math.abs(tp.z - shipPos.z) / 140)));
    for (let k = 1; k < segs; k++) {
      const f = k / segs;
      const rz = shipPos.z + (tp.z - shipPos.z) * f;
      const rx = cen(rz) + (tp.z < shipPos.z ? 16 : -16);
      routePts.push(new THREE.Vector3(rx, 19, rz));
    }
    routePts.push(new THREE.Vector3(tp.side * 50, 19, tp.z));
    mapRouteGeo.setFromPoints(routePts);
    if (shipTrail.length > 1) mapTrailGeo.setFromPoints(shipTrail.map((pt) => new THREE.Vector3(pt[0], 16, pt[1])));

    for (let i = 0; i < fleet.length; i++) {
      mapAIShips[i].position.set(fleet[i].x, 16, fleet[i].z);
      mapAIShips[i].rotation.y = fleet[i].psi;
    }
    for (let i = 0; i < interPorts.length; i++) {
      mapTruckDots[i].position.set(interPorts[i].tr.tg.position.x, 14, interPorts[i].tr.tg.position.z);
      mapTruckDots[i].rotation.y = interPorts[i].tr.tg.rotation.y;
    }
  };

  return {
    mapScene,
    mapCamera,
    mapPortPickers,
    updateMapView,
    setCenter: (x, z) => {
      mapCenterX = x;
      mapCenterZ = z;
    },
    getCenter: () => ({ x: mapCenterX, z: mapCenterZ }),
    zoomBy: (factor) => {
      mapDist = Math.max(150, Math.min(5400, mapDist * factor));
    },
    setDist: (d) => {
      mapDist = Math.max(150, Math.min(5400, d));
    },
    getDist: () => mapDist,
    toggleTilt: () => {
      mapPitch = mapPitch > 1.25 ? 0.68 : 1.46;
    },
    orbitBy: (dx, dy) => {
      mapYaw -= dx * 0.006;
      mapPitch = Math.max(0.28, Math.min(1.48, mapPitch + dy * 0.005));
    },
    panBy: (dx, dy) => {
      const panScale = mapDist * 0.0014;
      const cy = Math.cos(mapYaw);
      const sy = Math.sin(mapYaw);
      mapCenterX = Math.max(-1400, Math.min(1400, mapCenterX - (dx * cy + dy * sy) * panScale));
      mapCenterZ = Math.max(-5300, Math.min(1700, mapCenterZ - (-dx * sy + dy * cy) * panScale));
    },
  };
}
