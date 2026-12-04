import * as THREE from 'three';
import type { AIVessel, CrewActor, CrewTask, DeckDirtSpot, DeckSlot, PortCraneRig, StackStair, WakeShaderUniforms } from './types';
import { PORTS, cen, eastEdge, rw, westEdge } from './worldMath';
import { createOpenableContainer, PORT_CONT_COLORS } from './environment';
import { makeContTex, type ProceduralTextures } from './textures';
import { updateCatenaryRopeSegments } from './physics';
import type { ShipCustomColors } from './progression';

const M = (c: number, o: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: 0.56, metalness: 0.24 }, o));

const AI_SHIP_NAMES = [
  'MV BENGAL PRIDE',
  'MV PADMA STAR',
  'MV MEGHNA QUEEN',
  'MV SUNDARBAN',
  'MV KARNAFULI',
  'MV JAMUNA WAVE',
  'MV BAY EXPLORER',
  'MV SONARGAON',
  'MV SURMA EXPRESS',
  'MV COX TITAN',
];

const AI_COMPANY_NAMES = [
  'BENGAL SHIPPING',
  'PADMA MARITIME',
  'MEGHNA CARGO LINE',
  'SUNDARBAN LOGISTICS',
  'KARNAFULI MARINE',
  'JAMUNA RIVER LINE',
  'BAY OCEANIC',
  'DELTA EXPRESS',
  'SURMA CARRIERS',
  'CHITTAGONG FREIGHT',
];

import type { CharacterPreset, ShipPreset } from './progression';

function createPropWakeShaderMaterial(timeU: { value: number }): {
  mat: THREE.ShaderMaterial;
  uniforms: WakeShaderUniforms;
} {
  const uniforms: WakeShaderUniforms = {
    uTime: timeU,
    uSpeed: { value: 0 },
    uRudder: { value: 0 },
    uRev: { value: 0 },
    uDusk: { value: 0 },
    uNight: { value: 0 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms: uniforms as unknown as Record<string, THREE.IUniform>,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide,
    vertexShader: `
      uniform float uTime, uRudder, uSpeed, uRev;
      varying vec2 vUv;
      void main() {
        vUv = vec2(uv.x, 1.0 - uv.y);
        vec3 p = position;
        float distFrac = clamp(uv.y, 0.0, 1.0);
        // Curve stern propeller wash smoothly opposite rudder during mid-river turns
        float curveOffset = uRudder * (1.0 - uRev * 0.5) * pow(distFrac, 1.65) * (8.5 + clamp(abs(uSpeed), 0.0, 1.0) * 6.5);
        p.x -= curveOffset;
        // Subtle water surface undulation along wake ribbon
        p.y += sin(distFrac * 18.0 - uTime * 4.2 + p.x * 0.35) * 0.045 * clamp(abs(uSpeed), 0.0, 1.0);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: `
      precision highp float;
      uniform float uTime, uSpeed, uRev, uDusk, uNight;
      varying vec2 vUv;

      float hash21(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
      }
      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
          mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }
      float fbm4(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 3; i++) {
          v += a * vnoise(p);
          p = p * 2.03 + vec2(13.1, 7.7);
          a *= 0.5;
        }
        return v;
      }

      void main() {
        float sp = clamp(abs(uSpeed), 0.0, 1.0);
        if (sp < 0.025) discard;

        float x = (vUv.x - 0.5) * 2.0;
        float y = clamp(vUv.y, 0.0, 1.0);
        float absX = abs(x);
        float flowDir = mix(1.0, -0.65, uRev);

        // Propeller hub churn: dense turbulent whitewater narrowing into wider braided stern wash
        float coreWidth = mix(0.14, 0.42, pow(y, 0.72));
        float coreEnv = exp(-pow(absX / max(0.05, coreWidth), 2.0));

        // Dual Kelvin V-wake divergent foam arms
        float armPos = mix(0.24, 0.86, y);
        float armWidth = mix(0.09, 0.22, y);
        float kelvinArms = exp(-pow((absX - armPos) / armWidth, 2.0)) * (1.0 - y * 0.45);

        // Dual trailing propeller blade vortices
        float vortexOffset = mix(0.055, 0.16, y);
        float vortices = exp(-pow((absX - vortexOffset) / (0.065 + y * 0.10), 2.0));

        // Smooth multi-octave organic seafoam turbulence (no pixel blocks, no glow)
        float advY = y * 9.5 - uTime * (1.6 + sp * 2.4) * flowDir;
        float swirl = sin(y * 12.0 - uTime * 3.8 * flowDir) * 0.18 * (1.0 - y * 0.5);
        float foamTex1 = fbm4(vec2((x + swirl) * 7.2, advY));
        float foamTex2 = fbm4(vec2(x * 14.5 - swirl, advY * 1.65 + 4.3));
        float bubblePattern = smoothstep(0.32, 0.78, foamTex1 * 0.68 + foamTex2 * 0.32);

        // Fine foamy lacing along Kelvin edges
        float edgeLace = smoothstep(0.38, 0.84, foamTex2);

        float headFade = smoothstep(0.0, 0.06, y);
        float tailFade = 1.0 - smoothstep(0.38, 1.0, y);
        float sideFade = 1.0 - smoothstep(0.76, 1.0, absX);

        float propSplash = exp(-y * 9.0) * exp(-pow(absX / 0.19, 2.0)) * (0.55 + 0.45 * foamTex2);
        float revChurn = uRev * exp(-y * 4.2) * exp(-pow(absX / 0.36, 2.0)) * (0.5 + 0.5 * foamTex1);

        float alpha = (
          coreEnv * (0.38 + 0.62 * bubblePattern) * 0.72 +
          vortices * (0.45 + 0.55 * foamTex2) * 0.34 +
          kelvinArms * edgeLace * 0.52 +
          propSplash * 0.75 +
          revChurn * 0.55
        ) * headFade * tailFade * sideFade * sp;

        alpha = clamp(alpha, 0.0, 0.86);
        if (alpha < 0.01) discard;

        vec3 dayFoam = mix(vec3(0.76, 0.92, 0.97), vec3(0.97, 0.99, 1.0), smoothstep(0.32, 0.82, bubblePattern + propSplash * 0.4));
        vec3 duskFoam = mix(vec3(0.72, 0.68, 0.69), vec3(0.95, 0.84, 0.79), smoothstep(0.35, 0.85, bubblePattern));
        vec3 nightFoam = mix(vec3(0.24, 0.34, 0.46), vec3(0.46, 0.58, 0.70), smoothstep(0.35, 0.85, bubblePattern));
        vec3 col = mix(mix(dayFoam, duskFoam, uDusk), nightFoam, uNight);

        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  return { mat, uniforms };
}

function makeNameCanvasTex(
  shipName: string,
  bgHex: string | null,
  accentHex: string,
  maxAniso: number
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 2048;
  c.height = 512;
  const g = c.getContext('2d')!;
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';

  if (bgHex) {
    const grad = g.createLinearGradient(0, 0, 2048, 512);
    grad.addColorStop(0, '#061a30');
    grad.addColorStop(0.5, bgHex);
    grad.addColorStop(1, '#061a30');
    g.fillStyle = grad;
    g.fillRect(0, 0, 2048, 512);
    g.strokeStyle = accentHex;
    g.lineWidth = 24;
    g.strokeRect(18, 18, 2012, 476);
    g.strokeStyle = 'rgba(255,255,255,0.62)';
    g.lineWidth = 6;
    g.strokeRect(48, 48, 1952, 416);
  } else {
    g.clearRect(0, 0, 2048, 512);
  }

  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const fontSize = shipName.length > 18 ? 168 : shipName.length > 14 ? 196 : 232;
  g.font = `900 ${fontSize}px "Noto Sans Bengali", system-ui, -apple-system, sans-serif`;
  g.lineJoin = 'round';
  g.fillStyle = 'rgba(0, 0, 0, 0.72)';
  g.fillText(shipName, 1030, 266);
  g.strokeStyle = '#071424';
  g.lineWidth = 16;
  g.strokeText(shipName, 1024, 256);
  g.fillStyle = accentHex;
  g.fillText(shipName, 1024, 256);

  const tx = new THREE.CanvasTexture(c);
  tx.colorSpace = THREE.SRGBColorSpace;
  tx.generateMipmaps = true;
  tx.minFilter = THREE.LinearMipmapLinearFilter;
  tx.magFilter = THREE.LinearFilter;
  tx.anisotropy = maxAniso;
  tx.needsUpdate = true;
  return tx;
}

function makeShipNameBillboard(
  shipName: string,
  width: number,
  height: number,
  bgHex: string,
  accentHex: string,
  maxAniso: number
): THREE.Group {
  const bg = new THREE.Group();
  const tx = makeNameCanvasTex(shipName, bgHex, accentHex, maxAniso);

  const frameMat = new THREE.MeshStandardMaterial({ color: 0x162230, roughness: 0.42, metalness: 0.55 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xe6b840, roughness: 0.28, metalness: 0.78 });
  const boardMesh = new THREE.Mesh(new THREE.BoxGeometry(width + 0.24, height + 0.22, 0.22), frameMat);
  bg.add(boardMesh);
  const topTrim = new THREE.Mesh(new THREE.BoxGeometry(width + 0.34, 0.08, 0.28), trimMat);
  topTrim.position.y = height * 0.5 + 0.12;
  bg.add(topTrim);
  const botTrim = new THREE.Mesh(new THREE.BoxGeometry(width + 0.34, 0.08, 0.28), trimMat);
  botTrim.position.y = -height * 0.5 - 0.12;
  bg.add(botTrim);

  const faceMat = new THREE.MeshBasicMaterial({ map: tx, toneMapped: false });
  const frontPlane = new THREE.Mesh(new THREE.PlaneGeometry(width, height), faceMat);
  frontPlane.position.z = -0.125;
  frontPlane.rotation.y = Math.PI;
  bg.add(frontPlane);

  const backPlane = new THREE.Mesh(new THREE.PlaneGeometry(width, height), faceMat);
  backPlane.position.z = 0.125;
  bg.add(backPlane);

  bg.userData.faceMat = faceMat;
  bg.userData.bgHex = bgHex;
  bg.userData.accentHex = accentHex;
  return bg;
}

export interface PlayerShipRig {
  ship: THREE.Group;
  COL: [number, number, number, number, number, number][];
  DECK_SLOTS: DeckSlot[];
  STACK_STAIRS: StackStair[];
  gangwayPivot: THREE.Group;
  windlassDrum: THREE.Mesh;
  anchorMeshes: THREE.Group[];
  anchorChains: THREE.Mesh[];
  anchorSplash: THREE.Mesh;
  anchorSplashMat: THREE.MeshBasicMaterial;
  thrusterFoamBow: THREE.Mesh;
  thrusterFoamStern: THREE.Mesh;
  thrusterFoamMat: THREE.MeshBasicMaterial;
  radarG: THREE.Group;
  flagGroup: THREE.Group;
  flagGeo: THREE.PlaneGeometry;
  flagBase: Float32Array;
  searchLight: THREE.SpotLight;
  wheel: THREE.Group;
  lever: THREE.Group;
  shaftG: THREE.Group;
  propeller: THREE.Group;
  propFoam: THREE.Points;
  foamPos: Float32Array;
  foamGeo: THREE.BufferGeometry;
  sternWakeMesh: THREE.Mesh;
  sternWakeUniforms: WakeShaderUniforms;
  smoke: THREE.Points;
  smokePos: Float32Array;
  smokeGeo: THREE.BufferGeometry;
  stM: THREE.MeshBasicMaterial;
  bowL: THREE.Mesh;
  BTN: THREE.Mesh[];
  rc: HTMLCanvasElement;
  rx: CanvasRenderingContext2D;
  rtex: THREE.CanvasTexture;
  dc: HTMLCanvasElement;
  dx: CanvasRenderingContext2D;
  dtex: THREE.CanvasTexture;
  gc: HTMLCanvasElement;
  gx: CanvasRenderingContext2D;
  gtex: THREE.CanvasTexture;
  tvMat: THREE.ShaderMaterial;
  rts: THREE.WebGLRenderTarget[];
  cams: THREE.PerspectiveCamera[];
  L1: THREE.PointLight;
  L2: THREE.PointLight;
  L_bed: THREE.PointLight;
  L_kit: THREE.PointLight;
  hw: (z: number) => number;
  syncStackStairs: () => void;
  setShipAppearance: (
    preset: ShipPreset,
    customShipName?: string,
    companyName?: string,
    customColors?: ShipCustomColors
  ) => void;
  SEAT_SPOTS: { x: number; y: number; z: number; faceYaw: number; label: string }[];
  crewActors: CrewActor[];
  helmOfficer: CrewActor;
  gearSwitchLever: THREE.Group;
  gearLedMats: THREE.MeshBasicMaterial[];
  telegraphLever: THREE.Group;
  updateMooringRopes: (
    active: boolean,
    quayPointsWorld: [number, number, number][],
    deckPointsLocal?: [number, number, number][]
  ) => void;
  disposeMooringRopes: () => void;
}

export function buildPlayerShip(
  scene: THREE.Scene,
  tex: ProceduralTextures,
  maxAniso: number,
  isSoftwareGl: boolean,
  timeU: { value: number }
): PlayerShipRig {
  const ship = new THREE.Group();
  ship.rotation.order = 'YXZ';
  scene.add(ship);

  const COL: [number, number, number, number, number, number][] = [];
  const white = M(0xf5f7f8, { roughness: 0.42 });
  const cabinMat = M(0xf5f7f8, { roughness: 0.4 });
  const grey = M(0x838d94);
  const dark = M(0x21272d);
  const steel = M(0xaeb9c2, { metalness: 0.78, roughness: 0.26 });
  const red = M(0xd4342a, { roughness: 0.42 });
  const yel = M(0xf4b926, { roughness: 0.42 });
  const blue = M(0x1d6299, { roughness: 0.42 });
  const floorM = new THREE.MeshStandardMaterial({ map: tex.floorTile, roughness: 0.7, metalness: 0.14 });
  const deckSteelM = new THREE.MeshStandardMaterial({ map: tex.deckSteel, color: 0x206856, roughness: 0.56, metalness: 0.28 });
  const orange = M(0xff6b1a, { roughness: 0.4 });
  const goldM = M(0xe6b840, { metalness: 0.78, roughness: 0.24 });
  const mahogany = new THREE.MeshStandardMaterial({ map: tex.wood, roughness: 0.36, metalness: 0.1 });
  const leather = M(0x1b232c, { roughness: 0.52 });
  const glass = new THREE.MeshPhongMaterial({ color: 0xa3e4ff, transparent: true, opacity: 0.22, shininess: 120, depthWrite: false });
  const bridgeGlass = new THREE.MeshPhongMaterial({ color: 0xbcecff, transparent: true, opacity: 0.1, shininess: 130, depthWrite: false });

  const mk = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, par: THREE.Object3D = ship) => {
    const o = new THREE.Mesh(g, m);
    o.position.set(x, y, z);
    o.castShadow = !isSoftwareGl;
    o.receiveShadow = true;
    par.add(o);
    return o;
  };
  const bx = (
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    m: THREE.Material,
    solid = true,
    par: THREE.Object3D = ship
  ) => {
    const o = mk(new THREE.BoxGeometry(w, h, d), m, x, y, z, par);
    if (solid) COL.push([x - w / 2, x + w / 2, z - d / 2, z + d / 2, y - h / 2, y + h / 2]);
    if (m === glass || m === bridgeGlass) o.castShadow = false;
    return o;
  };
  const cy = (
    r: number,
    h: number,
    x: number,
    y: number,
    z: number,
    m: THREE.Material,
    ax: 'x' | 'y' | 'z' = 'y',
    par: THREE.Object3D = ship
  ) => {
    const g = new THREE.CylinderGeometry(r, r, h, 16);
    if (ax === 'z') g.rotateX(Math.PI / 2);
    if (ax === 'x') g.rotateZ(Math.PI / 2);
    return mk(g, m, x, y, z, par);
  };

  // Sculpted Hull with multi-tone maritime paint & crisp white waterline boot-topping (matching Bangladesh-1 hero ship)
  const sh = new THREE.Shape();
  sh.moveTo(-8, -35);
  sh.lineTo(8, -35);
  sh.lineTo(8, 12);
  sh.quadraticCurveTo(7.0, 36, 0, 56);
  sh.quadraticCurveTo(-7.0, 36, -8, 12);
  sh.lineTo(-8, -35);
  const hg = new THREE.ExtrudeGeometry(sh, {
    depth: 8,
    steps: 36,
    bevelEnabled: true,
    bevelThickness: 0.14,
    bevelSize: 0.14,
    bevelSegments: 3,
    curveSegments: 32,
  });
  hg.rotateX(-Math.PI / 2);
  hg.translate(0, -0.14, 0);
  const hullPosAttr = hg.attributes.position;
  const hullNormAttr = hg.attributes.normal;
  const hullColors = new Float32Array(hullPosAttr.count * 3);
  hg.setAttribute('color', new THREE.BufferAttribute(hullColors, 3));

  const paintHull = (hullHex: number, stripeHex: number, bottomHex: number, deckHex: number) => {
    const c = new THREE.Color();
    for (let i = 0; i < hullPosAttr.count; i++) {
      const ny = hullNormAttr.getY(i);
      const y = hullPosAttr.getY(i);
      c.setHex(
        ny > 0.78
          ? deckHex
          : ny < -0.78 || y < 3.55
          ? bottomHex
          : y < 4.15 || y > 7.45
          ? stripeHex
          : hullHex
      );
      hullColors[i * 3] = c.r;
      hullColors[i * 3 + 1] = c.g;
      hullColors[i * 3 + 2] = c.b;
    }
    hg.attributes.color.needsUpdate = true;
  };
  paintHull(0x113c7a, 0xf8fafc, 0xd42b24, 0x206856);

  const hull = new THREE.Mesh(hg, M(0xffffff, { vertexColors: true, roughness: 0.34, metalness: 0.36 }));
  hull.position.y = -4;
  hull.castShadow = !isSoftwareGl;
  hull.receiveShadow = true;
  ship.add(hull);

  // Bulbous bow accent, curved white sheer rub rails hugging the hull, & hawse anchor pockets
  const bulbMat = M(0xd42b24, { roughness: 0.42 });
  const bulb = mk(new THREE.SphereGeometry(1.6, 14, 10), bulbMat, 0, -2.2, -55.2);
  bulb.scale.set(0.85, 0.9, 1.8);

  const hw = (z: number) =>
    z > -12
      ? 8
      : z > -56
      ? Math.max(0, 8 - 2 * (6 - Math.sqrt(Math.max(0, 36 + 0.25 * (z + 12)))) - 6 * Math.pow(6 - Math.sqrt(Math.max(0, 36 + 0.25 * (z + 12))), 2))
      : 0;

  for (const s of [-1, 1]) {
    // Straight midbody & stern sheer rails (z = -12 to +35)
    bx(0.24, 0.24, 47, s * 8.05, 3.55, 11.5, white, false);
    bx(0.18, 0.22, 47, s * 8.02, 0.32, 11.5, white, false);
    // Curved bow sheer rails following exact hull curvature (z = -12 to -55)
    for (let k = 0; k < 11; k++) {
      const z0 = -12 - k * 3.9;
      const z1 = z0 - 3.9;
      const x0 = s * Math.max(0.12, hw(z0) + 0.04);
      const x1 = s * Math.max(0.12, hw(z1) + 0.04);
      const segLen = Math.hypot(x1 - x0, z1 - z0) + 0.06;
      const segAng = Math.atan2(x1 - x0, z1 - z0);
      bx(0.22, 0.22, segLen, (x0 + x1) / 2, 3.55, (z0 + z1) / 2, white, false).rotation.y = segAng;
      bx(0.16, 0.2, segLen, (x0 + x1) / 2, 0.32, (z0 + z1) / 2, white, false).rotation.y = segAng;
    }
    // Bow anchor hawse eye pockets
    const hawse = mk(new THREE.TorusGeometry(0.45, 0.14, 8, 16), steel, s * 4.5, 2.25, -40.2);
    hawse.rotation.y = s * 0.45;
  }

  // Prominent Bow Hull Nameplates ("বাংলাদেশ-১" default, switches dynamically with ship livery)
  const bowNameTex = makeNameCanvasTex('বাংলাদেশ-১', null, '#ffffff', maxAniso);
  const bowNameMat = new THREE.MeshBasicMaterial({ map: bowNameTex, transparent: true, toneMapped: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 });
  for (const s of [-1, 1]) {
    const bowSign = new THREE.Mesh(new THREE.PlaneGeometry(10.0, 1.9), bowNameMat);
    bowSign.position.set(s * 6.55, 2.2, -29.0);
    bowSign.rotation.y = s * (Math.PI / 2 + 0.15);
    ship.add(bowSign);
  }

  // Sculpted Bow & Cargo Non-Slip Deck Plate matching exact hull curvature (never protrudes over water)
  const deckShape = new THREE.Shape();
  deckShape.moveTo(-7.78, -11.5);
  deckShape.lineTo(7.78, -11.5);
  deckShape.lineTo(7.78, 12);
  deckShape.quadraticCurveTo(6.8, 35.5, 0, 54.6);
  deckShape.quadraticCurveTo(-6.8, 35.5, -7.78, 12);
  deckShape.closePath();
  const deckGeo = new THREE.ShapeGeometry(deckShape, 20);
  deckGeo.rotateX(-Math.PI / 2);
  const dpPos = deckGeo.attributes.position;
  const dpUv = deckGeo.attributes.uv;
  for (let i = 0; i < dpPos.count; i++) {
    dpUv.setXY(i, (dpPos.getX(i) + 8) / 16, (dpPos.getZ(i) + 55) / 67);
  }
  dpUv.needsUpdate = true;
  const deckPlate = mk(deckGeo, deckSteelM, 0, 4.015, 0);
  deckPlate.castShadow = false;

  bx(0.18, 0.02, 46, -2.4, 4.02, -11, yel, false);
  bx(0.18, 0.02, 46, 2.4, 4.02, -11, yel, false);
  bx(3.2, 0.18, 18, 0, 4.08, -9, M(0x1e4d42), false);

  for (let k = 0; k < 11; k++) {
    const z0 = -12 - k * 4;
    const z1 = z0 - 4;
    for (const s of [-1, 1]) {
      const x0 = s * Math.max(0.15, hw(z0) - 0.18);
      const x1 = s * Math.max(0.15, hw(z1) - 0.18);
      const L = Math.hypot(x1 - x0, z1 - z0);
      bx(0.06, 0.06, L, (x0 + x1) / 2, 5.05, (z0 + z1) / 2, steel, false).rotation.y = Math.atan2(x1 - x0, z1 - z0);
      bx(0.05, 0.05, L, (x0 + x1) / 2, 4.55, (z0 + z1) / 2, white, false).rotation.y = Math.atan2(x1 - x0, z1 - z0);
    }
  }
  bx(0.06, 0.06, 47, -7.82, 4.55, 11.5, white, false);
  bx(0.06, 0.06, 47, -7.82, 5.08, 11.5, steel, false);
  bx(0.06, 0.06, 19.4, 7.82, 4.55, -2.3, white, false);
  bx(0.06, 0.06, 19.4, 7.82, 5.08, -2.3, steel, false);
  bx(0.06, 0.06, 25.6, 7.82, 4.55, 22.2, white, false);
  bx(0.06, 0.06, 25.6, 7.82, 5.08, 22.2, steel, false);
  bx(15.6, 0.06, 0.06, 0, 5.08, 34.85, steel, false);
  bx(15.6, 0.06, 0.06, 0, 4.55, 34.85, white, false);
  for (let z = -12; z <= 34; z += 4) {
    bx(0.06, 1.1, 0.06, -7.82, 4.55, z, steel, false);
    if (z < 7.2 || z > 9.6) bx(0.06, 1.1, 0.06, 7.82, 4.55, z, steel, false);
  }

  // Heavy Twin-Bit Deck Mooring Bollards & Railing Fairleads (Port, Starboard & Bow)
  const bollardRingGeo = new THREE.TorusGeometry(0.17, 0.045, 7, 14);
  const addDeckBollard = (bxPos: number, bzPos: number, railX: number) => {
    bx(0.95, 0.14, 0.56, bxPos, 4.07, bzPos, dark, false);
    for (const dz of [-0.17, 0.17]) {
      cy(0.115, 0.62, bxPos, 4.44, bzPos + dz, yel, 'y');
      cy(0.155, 0.1, bxPos, 4.76, bzPos + dz, dark, 'y');
    }
    bx(0.09, 0.09, 0.58, bxPos, 4.58, bzPos, steel, false);
    // Railing Panama chock / fairlead ring mounted directly on railing
    const chock = mk(bollardRingGeo, steel, railX, 4.62, bzPos);
    chock.rotation.y = Math.PI / 2;
  };
  for (const bz of [-10, 2, 28]) {
    addDeckBollard(7.38, bz, 7.82);
    addDeckBollard(-7.38, bz, -7.82);
  }
  addDeckBollard(-4.95, -32, -5.32);
  addDeckBollard(4.95, -32, 5.32);

  // Boarding Gangway
  const gangwayPivot = new THREE.Group();
  gangwayPivot.position.set(7.85, 4.05, 8.4);
  ship.add(gangwayPivot);
  bx(4.9, 0.14, 1.65, 2.45, 0, 0, M(0xd9a226, { roughness: 0.52, metalness: 0.32 }), false, gangwayPivot);
  for (let s = 0; s < 10; s++) bx(0.12, 0.06, 1.55, 0.45 + s * 0.45, 0.09, 0, dark, false, gangwayPivot);
  for (const sz of [-0.78, 0.78]) {
    bx(4.9, 0.06, 0.06, 2.45, 0.95, sz, steel, false, gangwayPivot);
    for (let p2 = 0; p2 <= 4; p2++) bx(0.06, 0.95, 0.06, 0.2 + p2 * 1.12, 0.48, sz, steel, false, gangwayPivot);
  }

  // 12 Interactive Containers + Auto Stack Stairs
  const DECK_SLOTS: DeckSlot[] = [];
  const STACK_STAIRS: StackStair[] = [];
  const STACK_COLS: [number, number][] = [
    [-4.9, -14.5],
    [-4.9, -5.5],
    [-4.9, 3.5],
    [4.9, -14.5],
    [4.9, -5.5],
    [4.9, 3.5],
  ];

  for (let tier = 0; tier < 2; tier++) {
    STACK_COLS.forEach(([sx, sz], col) => {
      const idx = tier * 6 + col;
      const cySlot = tier === 0 ? 4.08 : 6.8;
      if (tier === 0) bx(2.8, 0.08, 6.3, sx, 4.04, sz, M(0x28323c), false);
      const hasC = tier === 0 || col === 0 || col === 3;
      const hex = PORT_CONT_COLORS[(idx * 3 + 1) % PORT_CONT_COLORS.length];
      const cont = createOpenableContainer(hex, idx, 'TAMIM SHIP', tex, maxAniso);
      cont.g.position.set(sx, cySlot, sz);
      cont.g.visible = hasC;
      ship.add(cont.g);
      DECK_SLOTS.push({
        id: idx,
        col,
        tier,
        x: sx,
        y: cySlot,
        z: sz,
        hasContainer: hasC,
        locked: hasC,
        open: false,
        angle: 0,
        hex,
        cargoKind: idx,
        originPortId: 0,
        mesh: cont.g,
        leftHinge: cont.leftHinge,
        rightHinge: cont.rightHinge,
        lockMat: cont.lockMat,
        baseIdx: tier === 1 ? col : -1,
        topIdx: tier === 0 ? col + 6 : -1,
      });
    });
  }

  STACK_COLS.forEach(([cx, cz], col) => {
    const sg = new THREE.Group();
    const sx = cx > 0 ? cx - 1.92 : cx + 1.92;
    const bridgeX = cx > 0 ? cx - 1.45 : cx + 1.45;
    ship.add(sg);
    for (let i = 0; i <= 16; i++) {
      const u = i / 16;
      bx(0.82, 0.08, 0.38, sx, 4.0 + u * 5.52, cz + 2.7 - u * 5.4, yel, false, sg);
    }
    const L = Math.hypot(5.4, 5.52);
    const ang = Math.atan2(5.52, 5.4);
    for (const ox of [-0.41, 0.41]) {
      bx(0.06, 0.08, L, sx + ox, 6.76 + 0.9, cz, yel, false, sg).rotation.x = ang;
      bx(0.06, 0.18, L, sx + ox, 6.76, cz, dark, false, sg).rotation.x = ang;
      for (let p2 = 0; p2 <= 4; p2++) {
        const u = p2 / 4;
        bx(0.05, 0.9, 0.05, sx + ox, 4.0 + u * 5.52 + 0.45, cz + 2.7 - u * 5.4, steel, false, sg);
      }
    }
    bx(1.1, 0.1, 1.2, bridgeX, 6.78, cz, yel, false, sg);
    bx(1.1, 0.1, 1.2, bridgeX, 9.5, cz - 2.6, yel, false, sg);
    sg.visible = DECK_SLOTS[col].hasContainer && DECK_SLOTS[col + 6].hasContainer;
    STACK_STAIRS.push({ col, cx, cz, sx, bridgeX, group: sg });
  });

  const syncStackStairs = () => {
    for (const st of STACK_STAIRS) {
      st.group.visible = DECK_SLOTS[st.col].hasContainer && DECK_SLOTS[st.col + 6].hasContainer;
    }
  };

  // Observation Deck Benches (Bow & Bridge Wings) for standing/sitting & watching passing ships
  const SEAT_SPOTS: { x: number; y: number; z: number; faceYaw: number; label: string }[] = [
    { x: 0, y: 4.0, z: -34.2, faceYaw: 0, label: 'সামনের ডেক পর্যবেক্ষণ বেঞ্চ' },
    { x: -6.4, y: 11.0, z: 12.2, faceYaw: 0.45, label: 'বাম ব্রিজ উইং আসন' },
    { x: 6.4, y: 11.0, z: 12.2, faceYaw: -0.45, label: 'ডান ব্রিজ উইং আসন' },
  ];
  const makeObsBench = (bxPos: number, byPos: number, bzPos: number, rotY = 0) => {
    const bg = new THREE.Group();
    bg.position.set(bxPos, byPos, bzPos);
    bg.rotation.y = rotY;
    ship.add(bg);
    bx(1.9, 0.1, 0.52, 0, 0.46, 0, mahogany, false, bg);
    bx(1.9, 0.46, 0.08, 0, 0.72, 0.24, mahogany, false, bg);
    bx(0.08, 0.46, 0.46, -0.82, 0.23, 0, steel, false, bg);
    bx(0.08, 0.46, 0.46, 0.82, 0.23, 0, steel, false, bg);
  };
  makeObsBench(0, 4.0, -34.2, 0);
  makeObsBench(-6.4, 11.0, 12.2, 0.45);
  makeObsBench(6.4, 11.0, 12.2, -0.45);

  // Articulated Marine Pedestal Bow Crane (pinned boom, hydraulic ram, operator cab & hook block)
  {
    const bowCrane = new THREE.Group();
    bowCrane.position.set(0, 4.0, -20.0);
    ship.add(bowCrane);
    cy(0.96, 0.55, 0, 0.28, 0, yel, 'y', bowCrane);
    cy(0.62, 4.8, 0, 2.75, 0, orange, 'y', bowCrane);
    cy(0.74, 0.28, 0, 5.15, 0, dark, 'y', bowCrane);
    // Rotating crane house & side glass cab
    bx(1.45, 1.35, 1.85, 0, 5.9, 0.15, orange, false, bowCrane);
    bx(0.75, 1.15, 1.15, 0.92, 5.85, -0.22, dark, false, bowCrane);
    bx(0.78, 0.72, 0.68, 0.94, 5.98, -0.48, glass, false, bowCrane);
    // Pinned boom lifting forward (-Z) cleanly from turret bracket
    const boomPivot = new THREE.Group();
    boomPivot.position.set(0, 5.95, -0.42);
    boomPivot.rotation.x = 0.42;
    bowCrane.add(boomPivot);
    bx(0.46, 0.5, 8.2, 0, 0, -4.1, yel, false, boomPivot);
    bx(0.54, 0.58, 1.1, 0, 0, -0.4, orange, false, boomPivot);
    cy(0.22, 0.56, 0, 0, -8.15, dark, 'x', boomPivot);
    // Hydraulic luffing piston connecting turret to boom
    const piston = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 3.3, 12), steel);
    piston.position.set(0, 5.65, -2.0);
    piston.rotation.x = -0.82;
    bowCrane.add(piston);
    // Hoist cable & weighted crane hook hanging vertically from boom tip
    const tipZ = -0.42 - Math.cos(0.42) * 8.15;
    const tipY = 5.95 + Math.sin(0.42) * 8.15;
    cy(0.035, 2.6, 0, tipY - 1.3, tipZ, dark, 'y', bowCrane);
    bx(0.42, 0.44, 0.34, 0, tipY - 2.68, tipZ, yel, false, bowCrane);
    bx(0.12, 0.28, 0.12, 0, tipY - 3.0, tipZ, dark, false, bowCrane);
    COL.push([-0.95, 0.95, -20.95, -19.05, 4, 10.6]);
  }

  bx(2.8, 0.7, 1.6, 0, 4.35, -39, yel);
  const windlassDrum = cy(0.42, 1.9, 0, 4.85, -39, dark, 'x');
  const anchorMeshes: THREE.Group[] = [];
  const anchorChains: THREE.Mesh[] = [];
  for (const s of [-1, 1]) {
    const ax = s * 4.5;
    const az = -40.2;
    const ch = new THREE.Mesh(
      new THREE.CylinderGeometry(0.09, 0.09, 1, 8),
      M(0x4b535c, { metalness: 0.85, roughness: 0.35 })
    );
    ch.position.set(ax, 2.5, az);
    ship.add(ch);
    anchorChains.push(ch);
    const ag = new THREE.Group();
    ag.position.set(ax, 2.2, az);
    ship.add(ag);
    bx(0.26, 1.6, 0.26, 0, 0, 0, dark, false, ag);
    bx(1.3, 0.28, 0.32, 0, -0.65, 0, dark, false, ag);
    bx(0.28, 0.65, 0.28, -0.55, -0.4, 0, red, false, ag);
    bx(0.28, 0.65, 0.28, 0.55, -0.4, 0, red, false, ag);
    bx(0.9, 0.16, 0.16, 0, 0.62, 0, steel, false, ag);
    anchorMeshes.push(ag);
  }

  const anchorSplashMat = new THREE.MeshBasicMaterial({ color: 0xe8fbff, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false });
  const anchorSplash = new THREE.Mesh(new THREE.RingGeometry(1.0, 2.8, 24), anchorSplashMat);
  anchorSplash.rotation.x = -Math.PI / 2;
  anchorSplash.position.set(0, 0.15, -40.2);
  ship.add(anchorSplash);

  const thrusterFoamMat = new THREE.MeshBasicMaterial({ color: 0xe8fbff, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false });
  const thrusterFoamBow = new THREE.Mesh(new THREE.RingGeometry(0.6, 2.2, 20), thrusterFoamMat);
  thrusterFoamBow.rotation.x = -Math.PI / 2;
  thrusterFoamBow.position.set(0, 0.16, -30);
  ship.add(thrusterFoamBow);
  const thrusterFoamStern = new THREE.Mesh(new THREE.RingGeometry(0.6, 2.2, 20), thrusterFoamMat);
  thrusterFoamStern.rotation.x = -Math.PI / 2;
  thrusterFoamStern.position.set(0, 0.16, 28);
  ship.add(thrusterFoamStern);

  bx(2.4, 0.9, 1.6, 0, 4.45, 32.2, yel);
  for (const s of [-1, 1]) {
    cy(0.32, 0.95, s * 7.1, 4.45, -10, dark);
    cy(0.32, 0.95, s * 7.1, 4.45, 2, dark);
    cy(0.32, 0.95, s * 7.1, 4.45, 28, dark);
  }

  // Foremast & Waving Bangladesh Flag
  cy(0.16, 10.8, 0, 9.35, -36, steel);
  const bowL = mk(new THREE.SphereGeometry(0.26), new THREE.MeshBasicMaterial({ color: 0xffffff }), 0, 14.9, -36);
  const flagGeo = new THREE.PlaneGeometry(4.0, 2.5, 24, 12);
  const flagGroup = new THREE.Group();
  flagGroup.position.set(0, 13.15, -36);
  ship.add(flagGroup);
  mk(flagGeo, new THREE.MeshStandardMaterial({ map: tex.bdFlag, side: THREE.DoubleSide, roughness: 0.72 }), 2.0, 0, 0, flagGroup);
  const flagBase = new Float32Array(flagGeo.attributes.position.array);

  const searchLight = new THREE.SpotLight(0xfff6dd, 0, 210, 0.44, 0.5, 0.8);
  searchLight.position.set(0, 15.2, 12);
  const slTgt = new THREE.Object3D();
  slTgt.position.set(0, 1, -85);
  ship.add(slTgt);
  searchLight.target = slTgt;
  ship.add(searchLight);

  // Integrated Flush Foredeck Helipad Pad (anchored well inside curved bow hull with raised perimeter collar & deck lights)
  const hpdZ = -28.0;
  const hpdBase = mk(
    new THREE.CylinderGeometry(3.32, 3.38, 0.06, 44),
    M(0x164a3e, { roughness: 0.68, metalness: 0.22 }),
    0,
    4.02,
    hpdZ
  );
  hpdBase.castShadow = false;
  const hpd = mk(
    new THREE.CircleGeometry(3.22, 44),
    new THREE.MeshStandardMaterial({
      map: tex.helipad,
      transparent: true,
      roughness: 0.6,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
    0,
    4.055,
    hpdZ
  );
  hpd.rotation.x = -Math.PI / 2;
  hpd.castShadow = false;
  const hpdRim = mk(new THREE.TorusGeometry(3.32, 0.055, 8, 44), yel, 0, 4.06, hpdZ);
  hpdRim.rotation.x = Math.PI / 2;
  hpdRim.castShadow = false;
  const hpdLightMat = new THREE.MeshBasicMaterial({ color: 0x38ff8c });
  for (let i = 0; i < 8; i++) {
    const ang = (i * Math.PI * 2) / 8;
    const hl = mk(new THREE.SphereGeometry(0.085, 8, 6), hpdLightMat, Math.cos(ang) * 3.34, 4.1, hpdZ + Math.sin(ang) * 3.34);
    hl.castShadow = false;
  }

  // Dynamic Mid-Hull Side Nameplate (synced with selected ship livery)
  const sideNameTex = makeNameCanvasTex('বাংলাদেশ-১', null, '#ffd166', maxAniso);
  const sideNameMat = new THREE.MeshBasicMaterial({ map: sideNameTex, transparent: true, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2 });
  for (const s of [1, -1]) {
    const m = mk(new THREE.PlaneGeometry(15.5, 2.4), sideNameMat, s * 8.06, 2.35, 8);
    m.rotation.y = (s * Math.PI) / 2;
    m.castShadow = false;
  }

  // 3-Story Superstructure (1F Engine Room, 2F Cabin, 3F Panoramic Bridge, Flybridge Roof)
  const XW = 5.4;
  const Y0 = 4;
  const Y3 = 14.5;
  bx(10.8, 0.1, 16, 0, Y0 + 0.02, 19, floorM, false);
  bx(0.32, 3.5, 16, -XW, 5.75, 19, white);
  bx(0.32, 3.5, 16, XW, 5.75, 19, cabinMat);
  for (const z of [11, 27]) {
    bx(3.9, 3.5, 0.32, -3.45, 5.75, z, cabinMat);
    bx(3.9, 3.5, 0.32, 3.45, 5.75, z, cabinMat);
    bx(3.0, 1.0, 0.32, 0, 7.0, z, cabinMat);
    bx(0.14, 2.5, 0.38, -1.52, 5.25, z, blue, false);
    bx(0.14, 2.5, 0.38, 1.52, 5.25, z, blue, false);
  }
  bx(0.18, 0.36, 16.4, -5.48, 7.42, 19, blue, false);
  bx(0.18, 0.36, 16.4, 5.48, 7.42, 19, blue, false);
  bx(11.1, 0.36, 0.18, 0, 7.42, 10.92, blue, false);
  bx(11.1, 0.36, 0.18, 0, 7.42, 27.08, blue, false);
  bx(0.22, 3.5, 9.6, 3.05, 5.75, 20.0, cabinMat);
  for (let i = 0; i < 14; i++) {
    const h = ((i + 1) * 3.5) / 14;
    bx(2.15, h, 0.76, 4.22, 4 + h / 2, 24.85 - i * 0.7, grey, false);
  }
  {
    const L = Math.hypot(9.5, 3.5);
    const ang = Math.atan2(3.5, 9.5);
    bx(0.1, 0.98, L, 3.05, 6.25, 20.1, glass, false).rotation.x = ang;
    bx(0.1, 0.08, L, 3.05, 6.75, 20.1, steel, false).rotation.x = ang;
  }
  bx(8.45, 0.3, 16, -1.18, 7.35, 19, floorM, false);
  bx(2.35, 0.3, 4.5, 4.22, 7.35, 13.25, floorM, false);
  bx(2.35, 0.3, 1.8, 4.22, 7.35, 26.1, floorM, false);
  bx(0.12, 1.0, 10.0, 3.05, 8.0, 20.2, glass);
  bx(0.08, 0.08, 10.0, 3.05, 8.52, 20.2, steel, false);
  bx(2.35, 1.0, 0.12, 4.22, 8.0, 25.2, glass);
  bx(2.35, 0.08, 0.08, 4.22, 8.52, 25.2, steel, false);

  // 2F Cabin & Balcony
  bx(0.32, 3.5, 14.0, XW, 9.25, 20.0, cabinMat);
  bx(0.32, 3.5, 10.6, -XW, 9.25, 21.7, cabinMat);
  bx(0.32, 3.5, 1.4, -XW, 9.25, 13.7, cabinMat);
  bx(0.32, 1.0, 2.0, -XW, 10.5, 15.4, cabinMat, false);
  bx(10.8, 3.5, 0.32, 0, 9.25, 27.0, cabinMat);
  bx(4.3, 1.0, 0.32, -3.25, 8.0, 13.0, cabinMat);
  bx(4.3, 2.5, 0.28, -3.25, 9.75, 13.0, glass);
  bx(4.3, 1.0, 0.32, 3.25, 8.0, 13.0, cabinMat);
  bx(4.3, 2.5, 0.28, 3.25, 9.75, 13.0, glass);
  bx(2.2, 1.0, 0.32, 0, 10.5, 13.0, cabinMat, false);
  bx(14.4, 0.28, 3.4, 0, 7.36, 11.3, floorM, false);
  for (const s of [-1, 1]) bx(1.8, 0.28, 14.2, s * 6.3, 7.36, 20.1, floorM, false);
  bx(14.4, 1.0, 0.12, 0, 8.0, 9.65, glass);
  bx(14.4, 0.08, 0.12, 0, 8.52, 9.65, steel, false);
  for (const s of [-1, 1]) {
    bx(0.12, 1.0, 17.5, s * 7.15, 8.0, 18.4, glass);
    bx(0.12, 0.08, 17.5, s * 7.15, 8.52, 18.4, steel, false);
    bx(1.8, 1.0, 0.12, s * 6.3, 8.0, 27.1, glass);
    bx(1.8, 0.08, 0.12, s * 6.3, 8.52, 27.1, steel, false);
  }
  // Clear open 2F front balcony walkway (no obstructing cargo blocks)
  bx(3.2, 3.5, 0.22, -3.7, 9.25, 19.9, white);
  bx(2.1, 0.45, 2.7, -4.0, 7.73, 16.5, mahogany);
  bx(1.95, 0.24, 2.55, -4.0, 8.06, 16.5, white, false);
  bx(1.98, 0.26, 1.75, -4.0, 8.08, 16.9, M(0x286aa8), false);
  bx(0.75, 0.16, 0.48, -4.45, 8.25, 15.5, white, false);
  bx(0.75, 0.16, 0.48, -3.55, 8.25, 15.5, white, false);
  bx(0.75, 0.75, 0.75, -4.8, 7.88, 14.5, mahogany);
  cy(0.18, 0.35, -4.8, 8.42, 14.5, new THREE.MeshBasicMaterial({ color: 0xffe29a }));

  const L_bed = new THREE.PointLight(0xffdfb0, 2.2, 16, 0.6);
  L_bed.position.set(-2.8, 10.2, 16.8);
  ship.add(L_bed);

  bx(1.1, 0.95, 5.6, -4.65, 7.98, 23.8, M(0xe6eaee));
  bx(1.15, 0.08, 5.65, -4.65, 8.48, 23.8, dark, false);
  bx(0.7, 0.7, 1.1, -4.65, 8.85, 22.0, steel, false);
  cy(0.26, 0.25, -4.65, 8.65, 22.0, M(0xc0c8cf));
  bx(0.8, 0.12, 1.2, -4.65, 8.54, 24.2, M(0xa5b1bc), false);
  bx(1.0, 2.2, 1.1, -4.7, 8.6, 20.8, M(0xd2dde6));
  bx(1.3, 0.85, 1.8, -2.3, 7.93, 24.2, mahogany);
  bx(0.5, 0.48, 0.5, -1.5, 7.74, 23.7, M(0x4a6b82));
  bx(0.5, 0.48, 0.5, -1.5, 7.74, 24.7, M(0x4a6b82));

  const L_kit = new THREE.PointLight(0xfff0d6, 2.2, 16, 0.6);
  L_kit.position.set(-2.8, 10.2, 23.6);
  ship.add(L_kit);

  bx(0.2, 3.5, 9.8, 3.02, 9.25, 20.2, glass);
  // Full-height transparent glass partition on left side of 2F->3F control-room stairs so players never fall off or clip the 3F rail
  bx(0.16, 3.5, 9.8, 0.72, 9.25, 20.2, glass);
  for (let i = 0; i < 14; i++) {
    const h = ((i + 1) * 3.5) / 14;
    bx(2.12, h, 0.78, 1.86, 7.5 + h / 2, 15.55 + i * 0.72, grey, false);
  }
  {
    const L = Math.hypot(9.5, 3.5);
    const ang = Math.atan2(3.5, 9.5);
    bx(0.08, 0.08, L, 0.72, 10.25, 20.2, steel, false).rotation.x = -ang;
  }
  bx(6.1, 0.3, 16, -2.35, 10.85, 19, floorM, false);
  bx(2.4, 0.3, 16, 4.2, 10.85, 19, floorM, false);
  bx(2.3, 0.3, 4.3, 1.85, 10.85, 13.15, floorM, false);
  bx(2.3, 0.3, 1.9, 1.85, 10.85, 26.05, floorM, false);
  bx(0.12, 1.0, 10.0, 0.72, 11.5, 20.2, glass);
  bx(0.08, 0.08, 10.0, 0.72, 12.02, 20.2, steel, false);
  bx(0.12, 1.0, 10.0, 3.02, 11.5, 20.2, glass);
  bx(0.08, 0.08, 10.0, 3.02, 12.02, 20.2, steel, false);
  bx(2.3, 1.0, 0.12, 1.85, 11.5, 15.3, glass);
  bx(2.3, 0.08, 0.08, 1.85, 12.02, 15.3, steel, false);

  // 3F Panoramic Bridge & Roof
  bx(0.18, 0.36, 16.4, -5.48, 10.92, 19, blue, false);
  bx(0.18, 0.36, 16.4, 5.48, 10.92, 19, blue, false);
  bx(11.1, 0.36, 0.18, 0, 10.92, 10.92, blue, false);
  bx(11.1, 0.36, 0.18, 0, 10.92, 27.08, blue, false);
  bx(10.8, 0.85, 0.32, 0, 11.42, 11, cabinMat);
  bx(10.8, 2.65, 0.24, 0, 13.18, 11, bridgeGlass);
  for (const s of [-1, 1]) {
    bx(0.32, 1, 13.8, s * XW, 11.5, 20.1, cabinMat);
    bx(0.28, 2.5, 13.8, s * XW, 13.25, 20.1, bridgeGlass);
    bx(0.32, 3.5, 0.4, s * XW, 12.75, 11.2, cabinMat);
    bx(0.32, 1.1, 1.8, s * XW, 13.95, 12.3, cabinMat);
    // Framed open sliding glass 3F Bridge Wing Door (Port & Starboard at z = 11.4..13.2)
    bx(0.36, 0.05, 1.8, s * XW, 11.01, 12.3, steel, false);
    bx(0.34, 2.4, 0.08, s * XW, 12.2, 11.42, steel, false);
    bx(0.34, 2.4, 0.08, s * XW, 12.2, 13.18, steel, false);
    bx(0.34, 0.08, 1.8, s * XW, 13.36, 12.3, steel, false);
    // Open sliding glass leaf tucked flush aft with stainless grab bar
    const doorX = s * (XW - 0.19);
    bx(0.06, 2.28, 1.45, doorX, 12.18, 13.9, bridgeGlass, false);
    bx(0.08, 2.3, 0.07, doorX, 12.18, 13.2, steel, false);
    bx(0.08, 2.3, 0.07, doorX, 12.18, 14.6, steel, false);
    bx(0.08, 0.07, 1.45, doorX, 13.3, 13.9, steel, false);
    bx(0.08, 0.07, 1.45, doorX, 11.06, 13.9, steel, false);
    cy(0.022, 0.55, s * (XW - 0.25), 12.12, 13.34, steel, 'y');
  }
  bx(10.8, 3.5, 0.32, 0, 12.75, 27, cabinMat);
  for (const x of [-4.2, -2.1, 2.1, 4.2]) bx(0.14, 2.65, 0.26, x, 13.18, 11, cabinMat, false);
  for (const z of [14, 19, 24]) for (const s of [-1, 1]) bx(0.3, 2.5, 0.18, s * XW, 13.25, z, cabinMat, false);
  // Sleek bridge eyebrow sun-visor & roof slab
  bx(11.6, 0.3, 16.8, 0, Y3 + 0.15, 19, cabinMat, false);
  bx(11.2, 0.16, 1.15, 0, Y3 + 0.04, 10.28, cabinMat, false).rotation.x = 0.22;
  bx(11.2, 0.12, 0.22, 0, Y3 - 0.08, 9.78, blue, false);

  // Top-Front Crown Illuminated Ship Name Billboard ("বাংলাদেশ-১" default, switches dynamically with ship livery)
  const playerTopBillboard = makeShipNameBillboard('বাংলাদেশ-১', 8.2, 1.32, '#0d3b66', '#ffd166', maxAniso);
  playerTopBillboard.position.set(0, 17.95, 10.85);
  ship.add(playerTopBillboard);
  for (const px of [-3.4, 3.4]) {
    cy(0.085, 3.35, px, 16.25, 10.85, steel);
  }
  const playerBrowBoard = makeShipNameBillboard('বাংলাদেশ-১', 5.6, 0.66, '#0d3b66', '#ffffff', maxAniso);
  playerBrowBoard.position.set(0, 15.25, 10.56);
  ship.add(playerBrowBoard);
  for (const px of [-2.1, 2.1]) {
    cy(0.06, 0.48, px, 14.84, 10.56, steel);
  }

  // Exterior Roof Staircase placed FLUSH against the rear superstructure wall (z = 27.16..28.76 — ZERO gap!)
  for (let i = 0; i < 22; i++) {
    const h = ((i + 1) * 10.8) / 22;
    bx(0.42, 0.22, 1.62, -4.3 + i * 0.42, 4.0 + h - 0.11, 27.95, grey, false);
  }
  {
    const L = Math.hypot(9.2, 10.8);
    const a = Math.atan2(10.8, 9.2);
    bx(L, 0.38, 0.16, 0.1, 9.3, 28.76, white, false).rotation.z = a;
    bx(L, 1.05, 0.08, 0.1, 10.05, 28.76, glass, false).rotation.z = a;
    bx(L, 0.08, 0.1, 0.1, 10.58, 28.76, yel, false).rotation.z = a;
    for (const sx of [-1.5, 1.5, 4.4]) bx(0.22, sx > 3 ? 10.8 : sx > 0 ? 7.4 : 3.8, 1.6, sx, 4 + (sx > 3 ? 5.4 : sx > 0 ? 3.7 : 1.9), 27.95, white, false);
  }
  bx(2.35, 0.28, 1.92, 4.22, 14.66, 27.96, white, false);
  bx(0.12, 1.1, 1.92, 5.35, 15.35, 27.96, steel, true);
  bx(2.35, 1.1, 0.12, 4.22, 15.35, 28.86, glass, true);
  bx(2.35, 0.08, 0.12, 4.22, 15.9, 28.86, yel, false);
  for (const [x, z, w, d] of [
    [-5.75, 19, 0.14, 16.8],
    [5.75, 19, 0.14, 16.8],
    [0, 10.65, 11.6, 0.14],
    [-1.35, 27.35, 8.9, 0.14],
    [5.48, 27.35, 0.58, 0.14],
  ]) {
    bx(w, 1.1, d, x, 15.35, z, glass, false);
    bx(w, 0.08, d, x, 15.9, z, steel, false);
    COL.push([x - w / 2, x + w / 2, z - d / 2, z + d / 2, 14.8, 16.3]);
  }
  bx(2.4, 0.42, 0.8, -2.8, 15.01, 12.5, mahogany);
  bx(2.4, 0.42, 0.8, 2.8, 15.01, 12.5, mahogany);
  cy(0.08, 1.1, 0, 15.35, 11.2, steel);
  bx(0.38, 0.16, 0.24, 0, 15.95, 11.1, dark, false);

  // Sculpted Funnel Casing with Gold Emblem Band & Twin Exhaust Stacks
  const funnelMat = M(0xd42b24, { roughness: 0.42 });
  cy(1.72, 4.2, 0, 16.9, 23, funnelMat);
  cy(1.74, 0.9, 0, 19.3, 23, dark);
  cy(1.73, 0.52, 0, 18.3, 23, goldM);
  cy(0.34, 1.2, -0.55, 20.0, 23.0, steel);
  cy(0.34, 1.2, 0.55, 20.0, 23.0, steel);
  COL.push([-1.8, 1.8, 21.2, 24.8, 14.8, 19.5]);

  // Heavy Marine Tubular Steel Flybridge Roof Equipment Gantry / Stand
  for (const gx of [-2.4, 2.4]) {
    cy(0.11, 2.9, gx, 16.25, 14.0, steel);
    cy(0.08, 3.1, gx, 16.25, 14.45, steel).rotation.x = 0.22;
    bx(0.45, 0.12, 0.65, gx, 14.86, 14.1, dark, false);
    COL.push([gx - 0.35, gx + 0.35, 13.6, 14.7, 14.8, 17.8]);
  }
  // Upper equipment crossbar + central radar & nav-light truss
  bx(5.3, 0.16, 0.46, 0, 17.7, 14.0, steel, false);
  bx(2.6, 0.14, 0.9, 0, 18.7, 14.0, steel, false);
  cy(0.13, 6.5, 0, 18.0, 14.0, steel);
  bx(2.8, 0.08, 0.08, 0, 19.8, 14.0, steel, false);
  bx(1.8, 0.06, 0.06, 0, 18.7, 14.0, steel, false);
  // Twin Brass/Chrome Air Horns on Gantry Stand
  for (const hx of [-1.45, 1.45]) {
    cy(0.09, 0.72, hx, 17.95, 13.75, goldM, 'z');
    mk(new THREE.ConeGeometry(0.19, 0.44, 12, 1, true), goldM, hx, 17.95, 13.32).rotation.x = Math.PI / 2;
  }
  // Twin Roof Searchlight Pods on Outer Gantry Wings
  for (const sx of [-2.35, 2.35]) {
    bx(0.28, 0.28, 0.36, sx, 17.98, 13.7, dark, false);
    mk(new THREE.CylinderGeometry(0.15, 0.15, 0.06, 12), new THREE.MeshBasicMaterial({ color: 0xfff8d6 }), sx, 17.98, 13.5).rotation.x = Math.PI / 2;
  }
  // Twin VHF / AIS Whip Antennas + GPS Dome + Top Masthead White Nav Light
  for (const ax of [-2.6, 2.6]) {
    cy(0.025, 3.2, ax, 19.35, 14.0, white);
    mk(new THREE.SphereGeometry(0.06, 8, 8), new THREE.MeshBasicMaterial({ color: 0x5ce1ff }), ax, 20.98, 14.0);
  }
  cy(0.12, 0.25, -0.95, 18.9, 14.0, steel);
  mk(new THREE.SphereGeometry(0.24, 12, 10), white, -0.95, 19.1, 14.0).scale.set(1, 0.55, 1);
  mk(new THREE.SphereGeometry(0.14, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }), 0, 21.65, 14.0);

  const radarG = new THREE.Group();
  radarG.position.set(0, 21.3, 14.0);
  ship.add(radarG);
  bx(2.8, 0.16, 0.32, 0, 0, 0, white, false, radarG);
  bx(0.6, 0.3, 0.5, 0, -0.15, 0, dark, false, radarG);

  // Twin White Radar Domes on Roof (clear of gantry stand)
  for (const [dx, dz, rad] of [
    [-3.85, 14.0, 0.84],
    [3.85, 13.2, 0.76],
  ]) {
    cy(rad * 0.7, 0.35, dx, 14.85, dz, white);
    const domeSphere = mk(new THREE.SphereGeometry(rad, 16, 12), white, dx, 15.65, dz);
    domeSphere.scale.set(1.05, 0.82, 1.05);
  }
  cy(0.06, 3.5, 3.1, 16.45, 17, steel);
  bx(1.4, 0.06, 0.06, 3.1, 17.95, 17, steel, false);
  for (const lx of [-5.66, 5.66]) {
    const ring = mk(new THREE.TorusGeometry(0.42, 0.11, 10, 18), orange, lx, 11.4, 18);
    ring.rotation.y = Math.PI / 2;
    bx(0.24, 0.12, 0.12, lx > 0 ? 5.6 : -5.6, 11.4, 18, steel, false);
  }

  for (const s of [-1, 1]) {
    bx(2.0, 0.2, 3.0, s * 6.4, 10.9, 12.5, floorM, false);
    bx(0.14, 0.95, 3.0, s * 7.35, 11.5, 12.5, steel, true);
    bx(2.0, 0.95, 0.14, s * 6.4, 11.5, 11.05, steel, true);
    bx(2.0, 0.95, 0.14, s * 6.4, 11.5, 13.95, steel, true);
    mk(new THREE.SphereGeometry(0.2), new THREE.MeshBasicMaterial({ color: s < 0 ? 0xff2222 : 0x22ff55 }), s * 7.35, 12.14, 11.2);
    const t = mk(new THREE.TorusGeometry(0.45, 0.12, 10, 18), orange, s * (XW + 0.2), 6.3, 15);
    t.rotation.y = Math.PI / 2;
    bx(0.12, 0.95, 47, s * 7.9, 4.48, 11.5, white, false);
    for (const z of [19.2, 24.4]) {
      const b = mk(new THREE.SphereGeometry(1.02, 16, 10), orange, s * 6.45, 11.6, z);
      b.scale.set(0.86, 0.58, 2.15);
      bx(0.14, 1.3, 0.14, s * 6.45, 10.7, z - 1.15, steel, false);
      bx(0.14, 1.3, 0.14, s * 6.45, 10.7, z + 1.15, steel, false);
      bx(1.05, 0.14, 0.14, s * 5.95, 11.2, z - 1.15, steel, false);
      bx(1.05, 0.14, 0.14, s * 5.95, 11.2, z + 1.15, steel, false);
    }
  }

  // 1F Engine Room
  const engM = M(0x287a58, { metalness: 0.55, roughness: 0.36 });
  bx(3.2, 2.3, 8.2, -1.6, 5.15, 18.7, engM);
  for (let i = 0; i < 6; i++) bx(1.2, 0.75, 0.95, -1.6, 6.65, 15.6 + i * 1.25, steel, false);
  bx(1.1, 1.7, 3.2, -4.7, 4.85, 13.2, blue);
  bx(0.7, 2.1, 1.4, 4.8, 5.05, 12.8, yel);
  cy(0.15, 14, -4.8, 7.0, 19, red, 'z');
  cy(0.15, 14, -5.0, 6.7, 19, blue, 'z');
  cy(0.15, 14, 0.9, 7.0, 19, steel, 'z');
  for (let i = 0; i < 4; i++) {
    const px = -3.5 + i * 1.25;
    cy(0.12, 4, px, 6.9, 20.5, steel, 'z');
    cy(0.18, 0.48, px, 7.22, 18.4, yel);
    mk(new THREE.CylinderGeometry(0.24, 0.24, 0.09, 14), dark, px, 7.46, 18.4).rotation.x = Math.PI / 2;
    mk(new THREE.SphereGeometry(0.07), new THREE.MeshBasicMaterial({ color: 0x4fffc4 }), px, 7.48, 18.33);
  }
  for (let i = 0; i < 9; i++) bx(0.14, 0.05, 0.9, -4.9 + i * 0.44, 4.18, 23.2, yel, false).rotation.y = 0.35;
  bx(1.1, 0.9, 1.2, -1.6, 4.45, 25.2, dark, true);
  cy(0.55, 0.35, -1.6, 4.9, 25.2, engM, 'z');
  cy(0.58, 0.32, -1.6, 4.9, 26.82, steel, 'z');
  const shaftG = new THREE.Group();
  shaftG.position.set(-1.6, 4.9, 22.8);
  ship.add(shaftG);
  cy(0.24, 4.2, 0, 0, 2.1, steel, 'z', shaftG);
  mk(new THREE.TorusGeometry(0.72, 0.11, 10, 20), dark, 0, 0, 0.28, shaftG);
  for (let i = 0; i < 6; i++) bx(0.1, 1.36, 0.08, 0, 0, 0.28, yel, false, shaftG).rotation.z = (i * Math.PI) / 6;
  cy(0.34, 0.22, 0, 0, 0.28, steel, 'z', shaftG);
  cy(0.38, 0.18, 0, 0, 0.9, goldM, 'z', shaftG);
  mk(new THREE.TorusGeometry(0.88, 0.05, 8, 18, Math.PI), yel, -1.6, 4.9, 23.08).rotation.z = Math.PI;
  bx(0.18, 1.5, 1.4, -5.15, 5.3, 19, dark, false);
  const stM = new THREE.MeshBasicMaterial({ color: 0xff2020 });
  mk(new THREE.SphereGeometry(0.11), stM, -5.03, 5.8, 19);
  mk(new THREE.BoxGeometry(0.06, 0.14, 0.22), new THREE.MeshBasicMaterial({ color: 0x30ff60 }), -5.03, 5.4, 18.65);
  mk(new THREE.BoxGeometry(0.06, 0.14, 0.22), new THREE.MeshBasicMaterial({ color: 0xff4040 }), -5.03, 5.4, 19.35);

  const L1 = new THREE.PointLight(0xffdfb0, 2.5, 22, 0.6);
  L1.position.set(0, 7.1, 19);
  ship.add(L1);
  const L2 = new THREE.PointLight(0xd9eeff, 2.2, 22, 0.6);
  L2.position.set(0, 14.2, 18);
  ship.add(L2);

  // 1F Engine Room Gearbox Trigger Switch Pedestal + 5-Stage Gear Indicator LEDs
  bx(0.76, 1.18, 0.56, -3.78, 4.59, 17.35, dark, true);
  bx(0.84, 0.12, 0.64, -3.78, 5.2, 17.35, steel, false);
  const gearSwitchLever = new THREE.Group();
  gearSwitchLever.position.set(-3.78, 5.26, 17.35);
  ship.add(gearSwitchLever);
  bx(0.065, 0.44, 0.065, 0, 0.22, 0, goldM, false, gearSwitchLever);
  const gearHandleMesh = mk(new THREE.CylinderGeometry(0.075, 0.075, 0.22, 12), red, 0, 0.45, 0, gearSwitchLever);
  gearHandleMesh.rotation.z = Math.PI / 2;

  const gearLedMats: THREE.MeshBasicMaterial[] = [];
  const ledColors = [0x35d49a, 0x38bdf8, 0xfacc15, 0xf97316, 0xf43f5e];
  for (let gIdx = 0; gIdx < 5; gIdx++) {
    const lm = new THREE.MeshBasicMaterial({ color: ledColors[gIdx] });
    gearLedMats.push(lm);
    mk(new THREE.SphereGeometry(0.055, 10, 8), lm, -4.02 + gIdx * 0.12, 5.3, 17.56);
  }

  // Propeller, Smooth Shader Stern Wake Ribbon & Fine Normal-Blended Spray Bubbles (Zero Glow / Zero Pixel Blocks)
  const propeller = new THREE.Group();
  propeller.position.set(0, -1.3, 35.6);
  ship.add(propeller);
  cy(0.45, 0.9, 0, 0, 0, goldM, 'z', propeller);
  for (let i = 0; i < 4; i++) {
    const psh = new THREE.Shape();
    psh.moveTo(0, 0);
    psh.quadraticCurveTo(0.8, 0.3, 0.6, 1.55);
    psh.quadraticCurveTo(0.08, 1.25, 0, 0);
    mk(new THREE.ShapeGeometry(psh), M(0xe6b840, { metalness: 0.85, roughness: 0.25, side: THREE.DoubleSide }), 0, 0, 0, propeller).rotation.z =
      (i * Math.PI) / 2;
  }
  bx(0.3, 3.2, 1.6, 0, -1.5, 35.2, red, false);

  const sternWakeGeo = new THREE.PlaneGeometry(24, 96, 20, 44);
  sternWakeGeo.rotateX(-Math.PI / 2);
  // Shift ribbon so uv.y = 0 starts right behind propeller (z = 34.4) and trails aft to z = 130.4
  sternWakeGeo.translate(0, 0.14, 34.4 + 48.0);
  const { mat: sternWakeMat, uniforms: sternWakeUniforms } = createPropWakeShaderMaterial(timeU);
  const sternWakeMesh = new THREE.Mesh(sternWakeGeo, sternWakeMat);
  sternWakeMesh.renderOrder = 2;
  sternWakeMesh.frustumCulled = false;
  ship.add(sternWakeMesh);

  const PF = 180;
  const foamPos = new Float32Array(PF * 3);
  const foamGeo = new THREE.BufferGeometry();
  for (let i = 0; i < PF; i++) {
    foamPos[i * 3] = (Math.random() - 0.5) * 2.2;
    foamPos[i * 3 + 1] = 0.08 + Math.random() * 0.24;
    foamPos[i * 3 + 2] = 35.3 + Math.random() * 20;
  }
  foamGeo.setAttribute('position', new THREE.BufferAttribute(foamPos, 3));
  const propFoam = new THREE.Points(
    foamGeo,
    new THREE.PointsMaterial({
      map: tex.foamPuff,
      color: 0xf4fcff,
      size: 0.68,
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
      blending: THREE.NormalBlending,
      sizeAttenuation: true,
    })
  );
  propFoam.frustumCulled = false;
  ship.add(propFoam);

  // Helm Wheel, Throttle, Captain Chairs & Bridge Console
  bx(10.4, 0.96, 1.45, 0, 11.48, 11.9, dark);
  bx(0.65, 1.02, 0.65, 0, 11.51, 13.0, dark);
  const wheel = new THREE.Group();
  wheel.position.set(0, 12.6, 13.28);
  ship.add(wheel);
  mk(new THREE.TorusGeometry(0.4, 0.042, 12, 28), mahogany, 0, 0, 0, wheel);
  mk(new THREE.CylinderGeometry(0.09, 0.09, 0.08, 16), goldM, 0, 0, 0, wheel).rotation.x = Math.PI / 2;
  for (let i = 0; i < 4; i++) {
    mk(new THREE.BoxGeometry(0.9, 0.04, 0.04), goldM, 0, 0, 0, wheel).rotation.z = (i * Math.PI) / 4;
    mk(new THREE.CylinderGeometry(0.022, 0.028, 0.11, 8), mahogany, Math.cos((i * Math.PI) / 4) * 0.44, Math.sin((i * Math.PI) / 4) * 0.44, 0, wheel).rotation.z =
      (i * Math.PI) / 4 - Math.PI / 2;
    mk(new THREE.CylinderGeometry(0.022, 0.028, 0.11, 8), mahogany, -Math.cos((i * Math.PI) / 4) * 0.44, -Math.sin((i * Math.PI) / 4) * 0.44, 0, wheel).rotation.z =
      (i * Math.PI) / 4 + Math.PI / 2;
  }

  const lever = new THREE.Group();
  lever.position.set(-1.35, 11.985, 12.1);
  ship.add(lever);
  bx(0.06, 0.5, 0.06, 0, 0.25, 0, steel, false, lever);
  mk(new THREE.SphereGeometry(0.085), red, 0, 0.52, 0, lever);
  bx(0.38, 0.05, 0.88, -1.35, 11.985, 12.1, dark, false);

  const makeBridgeChair = (cx: number, cz: number, isMaster: boolean) => {
    const cg = new THREE.Group();
    cg.position.set(cx, 11.0, cz);
    ship.add(cg);
    cy(0.32, 0.07, 0, 0.04, 0, steel, 'y', cg);
    cy(0.07, 0.55, 0, 0.32, 0, steel, 'y', cg);
    mk(new THREE.TorusGeometry(0.22, 0.022, 8, 16), steel, 0, 0.24, 0, cg).rotation.x = Math.PI / 2;
    bx(0.64, 0.14, 0.62, 0, 0.64, 0, leather, false, cg);
    bx(0.62, isMaster ? 1.02 : 0.84, 0.13, 0, isMaster ? 1.16 : 1.06, 0.26, leather, false, cg);
    if (isMaster) bx(0.42, 0.24, 0.13, 0, 1.76, 0.26, M(0x283542), false, cg);
    for (const s of [-1, 1]) {
      bx(0.08, 0.07, 0.48, s * 0.34, 0.85, 0.02, dark, false, cg);
      bx(0.06, 0.24, 0.06, s * 0.34, 0.73, 0.16, steel, false, cg);
    }
    COL.push([cx - 0.38, cx + 0.38, cz - 0.36, cz + 0.36, 11.0, 12.8]);
  };
  makeBridgeChair(0, 14.85, true);
  makeBridgeChair(-2.8, 14.2, false);
  makeBridgeChair(3.8, 14.2, false);

  const BTN: THREE.Mesh[] = [];
  (
    [
      ['ENGINE', -4.65, 0x22cc55, 'eng'],
      ['STOP', -4.05, 0xdd2b2b, 'stop'],
      ['THR +', -3.45, 0x2e7df6, 'tu'],
      ['THR -', -2.85, 0x2e7df6, 'td'],
      ['HORN', -2.25, 0xf2b724, 'horn'],
      ['MAP', -1.65, 0x00c2ff, 'map'],
      ['VHF', -1.15, 0x06b6d4, 'vhf'],
      ['GANGWAY', -0.65, 0xff9f1c, 'gang'],
      ['ANCHOR', 0.35, 0x52f79c, 'dock'],
      ['RUD <', 1.15, 0xa8b5bf, 'rl'],
      ['CENTER', 1.75, 0xf2f4f7, 'rc'],
      ['RUD >', 2.35, 0xa8b5bf, 'rr'],
      ['AUTO', 2.95, 0x19c4c4, 'ap'],
      ['CCTV', 3.55, 0xa45ee5, 'cctv'],
      ['OUT CAM', 4.15, 0xf07d2b, 'cam'],
      ['DAY/NGT', 4.75, 0xffc83d, 'day'],
    ] as [string, number, number, string][]
  ).forEach(([n, x, c, a]) => {
    const b = mk(
      new THREE.BoxGeometry(0.36, 0.09, 0.24),
      new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.25, roughness: 0.32 }),
      x,
      12.04,
      12.35
    );
    b.userData = { a, n, y: 12.04, t: 0 };
    BTN.push(b);
    const lc = document.createElement('canvas');
    lc.width = 256;
    lc.height = 80;
    const g = lc.getContext('2d')!;
    g.fillStyle = '#fff';
    g.font = 'bold 38px sans-serif';
    g.textAlign = 'center';
    g.fillText(n, 128, 54);
    const lt = new THREE.CanvasTexture(lc);
    lt.colorSpace = THREE.SRGBColorSpace;
    lt.generateMipmaps = true;
    lt.minFilter = THREE.LinearMipmapLinearFilter;
    lt.magFilter = THREE.LinearFilter;
    lt.anisotropy = maxAniso;
    const l = mk(new THREE.PlaneGeometry(0.46, 0.14), new THREE.MeshBasicMaterial({ map: lt, transparent: true }), x, 12.02, 12.06);
    l.rotation.x = -1.15;
    l.castShadow = false;
  });

  // Wire clickable 1F Engine Room Gearbox Trigger Switch buttons ('GEAR +' / 'GEAR -' + handle trigger)
  gearHandleMesh.userData = { a: 'gearUp', n: 'GEAR TRIGGER' };
  BTN.push(gearHandleMesh);
  for (const [gxBtn, gLbl, gAct, gHex] of [
    [-3.56, 'GEAR +', 'gearUp', 0x22cc55],
    [-4.0, 'GEAR -', 'gearDown', 0xf59e0b],
  ] as [number, string, string, number][]) {
    const gb = mk(
      new THREE.BoxGeometry(0.24, 0.1, 0.2),
      new THREE.MeshStandardMaterial({ color: gHex, emissive: gHex, emissiveIntensity: 0.45, roughness: 0.28 }),
      gxBtn,
      5.27,
      17.16
    );
    gb.userData = { a: gAct, n: gLbl, y: 5.27, t: 0 };
    BTN.push(gb);
  }

  // 3F Bridge Brass Engine Order Telegraph (Chadburn) right beside the Helm
  const telGroup = new THREE.Group();
  telGroup.position.set(0.92, 11.0, 13.05);
  ship.add(telGroup);
  cy(0.18, 0.12, 0, 0.06, 0, dark, 'y', telGroup);
  cy(0.085, 1.15, 0, 0.65, 0, goldM, 'y', telGroup);
  cy(0.26, 0.16, 0, 1.32, 0, goldM, 'x', telGroup);
  cy(0.22, 0.19, 0, 1.32, 0, dark, 'x', telGroup);
  const telegraphLever = new THREE.Group();
  telegraphLever.position.set(0, 1.32, 0);
  telGroup.add(telegraphLever);
  bx(0.05, 0.38, 0.05, 0.11, 0.18, 0, goldM, false, telegraphLever);
  mk(new THREE.SphereGeometry(0.065), red, 0.11, 0.39, 0, telegraphLever);
  COL.push([0.74, 1.1, 12.85, 13.25, 11.0, 12.6]);

  for (const [tzOff, tAct, tHex] of [
    [-0.14, 'telUp', 0x22cc55],
    [0.14, 'telDown', 0xf59e0b],
  ] as [number, string, number][]) {
    const tb = mk(
      new THREE.BoxGeometry(0.16, 0.08, 0.16),
      new THREE.MeshStandardMaterial({ color: tHex, emissive: tHex, emissiveIntensity: 0.45, roughness: 0.3 }),
      0.92,
      12.62,
      13.05 + tzOff
    );
    tb.userData = { a: tAct, n: tAct === 'telUp' ? 'TELEGRAPH +' : 'TELEGRAPH -', y: 12.62, t: 0 };
    BTN.push(tb);
  }

  const mkCan = (w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D, THREE.CanvasTexture] => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const tx = new THREE.CanvasTexture(c);
    tx.colorSpace = THREE.SRGBColorSpace;
    tx.minFilter = THREE.LinearMipmapLinearFilter;
    tx.magFilter = THREE.LinearFilter;
    tx.generateMipmaps = true;
    tx.anisotropy = maxAniso;
    return [c, c.getContext('2d')!, tx];
  };
  const [rc, rx, rtex] = mkCan(320, 320);
  const [dc, dx, dtex] = mkCan(512, 256);
  const [gc, gx, gtex] = mkCan(400, 280);

  // Overhead Marine Instrument Pod: clean framed displays above front windshield so forward river view is 100% open & clear
  const overheadPod = new THREE.Group();
  overheadPod.position.set(0, 14.12, 11.58);
  overheadPod.rotation.x = 0.36;
  ship.add(overheadPod);

  // Ceiling mounting brackets connecting overhead console flush to ceiling slab (y = 14.5)
  for (const sx of [-2.3, 0, 2.3]) {
    bx(0.14, 0.46, 0.18, sx, 0.36, -0.1, dark, false, overheadPod);
  }
  bx(5.3, 0.98, 0.1, 0, 0, -0.06, dark, false, overheadPod);
  bx(5.34, 0.06, 0.14, 0, -0.49, -0.05, steel, false, overheadPod);

  // Left: Telemetry & Depth Display | Center: Live Radar | Right: Live 3D Navigation Map
  const rs2 = mk(new THREE.PlaneGeometry(1.48, 0.74), new THREE.MeshBasicMaterial({ map: dtex, toneMapped: false }), -1.78, 0, 0.005, overheadPod);
  rs2.castShadow = false;
  const rs1 = mk(new THREE.PlaneGeometry(0.84, 0.84), new THREE.MeshBasicMaterial({ map: rtex, toneMapped: false }), 0, 0, 0.005, overheadPod);
  rs1.castShadow = false;
  const rs3 = mk(new THREE.PlaneGeometry(1.38, 0.8), new THREE.MeshBasicMaterial({ map: gtex, toneMapped: false }), 1.78, 0, 0.005, overheadPod);
  rs3.castShadow = false;
  rs3.userData = { a: 'map', n: '3D EARTH MAP' };
  BTN.push(rs3);

  // Funnel Smoke
  const NS = 36;
  const smokePos = new Float32Array(NS * 3);
  const smokeGeo = new THREE.BufferGeometry();
  for (let i = 0; i < NS; i++) {
    smokePos[i * 3] = 0;
    smokePos[i * 3 + 1] = 19.5 + Math.random() * 10;
    smokePos[i * 3 + 2] = 23 + Math.random() * 8;
  }
  smokeGeo.setAttribute('position', new THREE.BufferAttribute(smokePos, 3));
  const smoke = new THREE.Points(
    smokeGeo,
    new THREE.PointsMaterial({ size: 5.6, map: tex.smokePuff, transparent: true, opacity: 0.4, depthWrite: false, color: 0x6e757d })
  );
  smoke.frustumCulled = false;
  ship.add(smoke);

  // CCTV 4-Way Render Targets & Bridge Wall Screen
  const cams: THREE.PerspectiveCamera[] = [];
  const rts: THREE.WebGLRenderTarget[] = [];
  for (let i = 0; i < 4; i++) {
    cams.push(new THREE.PerspectiveCamera(76, 16 / 9, 0.1, 420));
    rts.push(
      new THREE.WebGLRenderTarget(1024, 576, {
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
      })
    );
  }
  const tvMat = new THREE.ShaderMaterial({
    uniforms: { t0: { value: rts[0].texture }, t1: { value: rts[1].texture }, t2: { value: rts[2].texture }, t3: { value: rts[3].texture }, uTime: timeU },
    vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `uniform sampler2D t0,t1,t2,t3;uniform float uTime;varying vec2 vUv;
    void main(){vec2 f=fract(vUv*2.),q=floor(vUv*2.);
    vec3 c=q.x<.5?(q.y>.5?texture2D(t0,f).rgb:texture2D(t2,f).rgb):(q.y>.5?texture2D(t1,f).rgb:texture2D(t3,f).rgb);
    c=pow(clamp(c*1.18,0.0,1.0),vec3(.4545));
    float border=smoothstep(0.,.012,f.x)*smoothstep(0.,.012,1.-f.x)*smoothstep(0.,.018,f.y)*smoothstep(0.,.018,1.-f.y);
    gl_FragColor=vec4(mix(vec3(.08,.42,.62),c,border),1.);}`,
  });
  bx(4.26, 2.48, 0.08, -1.6, 13.0, 26.8, dark, false);
  const tv = new THREE.Mesh(new THREE.PlaneGeometry(4.0, 2.25), tvMat);
  tv.position.set(-1.6, 13.0, 26.745);
  tv.rotation.y = Math.PI;
  tv.userData = { a: 'cctv', n: 'CCTV MONITOR' };
  ship.add(tv);
  BTN.push(tv);
  {
    const lc = document.createElement('canvas');
    lc.width = 1024;
    lc.height = 576;
    const g = lc.getContext('2d')!;
    g.fillStyle = 'rgba(0,0,0,0.42)';
    g.fillRect(10, 12, 370, 38);
    g.fillRect(522, 12, 340, 38);
    g.fillRect(10, 296, 350, 38);
    g.fillRect(522, 296, 370, 38);
    g.fillStyle = '#9ff';
    g.font = 'bold 28px monospace';
    g.fillText('● ENGINE ROOM FHD', 18, 40);
    g.fillText('● 2F CABIN FHD', 532, 40);
    g.fillText('● 3F BRIDGE FHD', 18, 324);
    g.fillText('● CARGO DECK FHD', 532, 324);
    g.fillStyle = '#4f8';
    g.fillText('HD LIVE', 392, 40);
    const lt = new THREE.CanvasTexture(lc);
    lt.colorSpace = THREE.SRGBColorSpace;
    lt.anisotropy = maxAniso;
    const lm = new THREE.Mesh(new THREE.PlaneGeometry(4.0, 2.25), new THREE.MeshBasicMaterial({ map: lt, transparent: true, toneMapped: false }));
    lm.position.set(-1.6, 13.0, 26.735);
    lm.rotation.y = Math.PI;
    ship.add(lm);
  }

  // Full-Ship Role-Based Crew & Visible Deck Grime Spots (Cleaners clean entire ship; Master climbs all 3 floors!)
  const playerCrew: CrewActor[] = [];

  // Visible Deck & Cargo Grime/Spill Spots around the ship along unobstructed walkways
  const deckDirtSpots = makeDeckDirtSpots(ship, [
    [-1.6, 4.035, -31.8],
    [1.8, 4.035, -24.2],
    [6.95, 4.035, -9.0],
    [6.95, 4.035, 11.0],
    [-1.8, 4.035, 33.7],
    [-6.95, 4.035, 11.0],
    [-6.95, 4.035, -9.0],
  ]);

  const containerDirtSpots = makeDeckDirtSpots(ship, [
    [-6.95, 4.035, -14.5],
    [-6.95, 4.035, -5.5],
    [-6.95, 4.035, 3.5],
    [6.95, 4.035, 3.5],
    [6.95, 4.035, -5.5],
    [6.95, 4.035, -14.5],
    [0.0, 4.035, -18.4],
  ]);

  // 1. Full-Ship Deck Mopper (+ fore & aft wash buckets) — roams Bow -> Starboard -> Stern -> Port -> Foredeck strictly clear of props!
  const foreBucket = makeDeckWashBucket();
  foreBucket.position.set(-2.55, 4.01, -24.1);
  ship.add(foreBucket);
  const aftBucket = makeDeckWashBucket();
  aftBucket.position.set(5.4, 4.0, 31.2);
  ship.add(aftBucket);

  const foreMopper = buildCrewActor({
    task: 'mop',
    shirtHex: 0x2a6f97,
    pantHex: 0x1b2632,
    hatType: 'cap',
    safetyVest: true,
    waypoints: [
      [-1.8, 4.02, -31.8],
      [2.2, 4.02, -31.8],
      [2.1, 4.02, -24.0],
      [6.95, 4.02, -18.5],
      [6.95, 4.02, -9.0],
      [6.95, 4.02, 11.0],
      [6.95, 4.02, 29.6],
      [5.8, 4.02, 33.7],
      [-5.8, 4.02, 33.7],
      [-6.95, 4.02, 29.6],
      [-6.95, 4.02, 11.0],
      [-6.95, 4.02, -9.0],
      [-6.95, 4.02, -18.5],
      [-1.8, 4.02, -24.0],
    ],
    speed: 0.34,
    phase: 0.4,
    dirtSpots: deckDirtSpots,
    castShadow: !isSoftwareGl,
  });
  ship.add(foreMopper.root);
  playerCrew.push(foreMopper);

  // 2. Full-Ship Container & Superstructure Wiper — loops cleanly along outer 6.95m port/starboard aisles & clear transverse passages
  const portWiper = buildCrewActor({
    task: 'wipe',
    shirtHex: 0x2d6a4f,
    pantHex: 0x1e252e,
    hatType: 'hardhat',
    safetyVest: true,
    waypoints: [
      [-6.95, 4.02, -14.5],
      [-6.95, 4.02, -5.5],
      [-6.95, 4.02, 3.5],
      [-6.95, 4.02, 8.6],
      [6.95, 4.02, 8.6],
      [6.95, 4.02, 3.5],
      [6.95, 4.02, -5.5],
      [6.95, 4.02, -14.5],
      [6.95, 4.02, -18.4],
      [0.0, 4.02, -18.4],
      [-6.95, 4.02, -18.4],
    ],
    speed: 0.28,
    phase: 1.7,
    baseRotY: -Math.PI / 2,
    dirtSpots: containerDirtSpots,
    castShadow: !isSoftwareGl,
  });
  ship.add(portWiper.root);
  playerCrew.push(portWiper);

  // 3. Cargo Tally & Inspection Officer — loops across outer walkways + clear fore/aft cargo passages
  const tallyOfficer = buildCrewActor({
    task: 'tally',
    shirtHex: 0xf4f7fb,
    pantHex: 0x1a2433,
    hatType: 'cap',
    safetyVest: true,
    waypoints: [
      [7.0, 4.02, 8.4],
      [7.0, 4.02, -14.5],
      [2.6, 4.02, -18.4],
      [-2.6, 4.02, -18.4],
      [-7.0, 4.02, -14.5],
      [-7.0, 4.02, 8.4],
      [0.0, 4.02, 8.8],
    ],
    speed: 0.26,
    phase: 3.1,
    baseRotY: Math.PI / 2,
    castShadow: !isSoftwareGl,
  });
  ship.add(tallyOfficer.root);
  playerCrew.push(tallyOfficer);

  // 4. Master Ship Captain — climbs ALL 3 FLOORS + Flybridge Roof + Foredeck + Stern cleanly via doorways & stairs (zero wall clipping!)
  const shipMaster = buildCrewActor({
    task: 'captain',
    shirtHex: 0xf8fafd,
    pantHex: 0x151e2c,
    hatType: 'captain',
    waypoints: [
      // 3F Control Room inspection strictly behind chairs & stair glass
      [-3.8, 11.0, 16.0],
      [0.0, 11.0, 16.2],
      [1.86, 11.0, 25.2],
      // Walk DOWN 3F -> 2F interior stair ([1.86, 11.0, 25.2] -> [1.86, 7.5, 15.55])
      [1.86, 7.5, 15.55],
      [0.0, 7.5, 14.0],
      // Exit cleanly through 2F center doorway (x = -1.1..1.1 at z = 13.0) to Front Balcony!
      [0.0, 7.5, 11.3],
      [-4.0, 7.5, 11.3],
      [4.0, 7.5, 11.3],
      [0.0, 7.5, 11.3],
      [0.0, 7.5, 14.0],
      [4.22, 7.5, 14.9],
      // Walk DOWN 2F -> 1F interior stair ([4.22, 7.5, 14.9] -> [4.22, 4.0, 25.0])
      [4.22, 4.0, 25.0],
      [0.2, 4.0, 25.8],
      // Exit 1F rear doorway & walk strictly aft of rear exterior stairs (z = 29.6)
      [0.2, 4.0, 29.6],
      [7.0, 4.0, 29.6],
      [7.0, 4.0, 8.6],
      [7.0, 4.0, -18.5],
      // Inspect Bow Foredeck ahead of bench (-34.2) & aft of windlass (-39)
      [2.6, 4.0, -32.2],
      [-2.6, 4.0, -32.2],
      // Patrol back along Port Deck aft of exterior stairs
      [-7.0, 4.0, -18.5],
      [-7.0, 4.0, 8.6],
      [-7.0, 4.0, 29.6],
      [-4.9, 4.0, 27.95],
      // Climb EXTERIOR Rear Superstructure Staircase up to Flybridge Roof!
      [-4.3, 4.0, 27.95],
      [4.5, 14.8, 27.95],
      [4.22, 14.8, 26.2],
      // Inspect clear Flybridge Roof walkway (z = 18.0 avoids radar mast/domes at 13..14 & funnel at 23)
      [3.6, 14.8, 18.0],
      [-3.6, 14.8, 18.0],
      [4.22, 14.8, 26.2],
      [4.5, 14.8, 27.95],
      // Walk back down Exterior Staircase -> Rear Door -> 1F -> 2F -> 3F Bridge
      [-4.3, 4.0, 27.95],
      [-4.9, 4.0, 27.95],
      [-4.9, 4.0, 29.6],
      [0.2, 4.0, 29.6],
      [0.2, 4.0, 25.8],
      [4.22, 4.0, 25.0],
      [4.22, 7.5, 14.9],
      [1.86, 7.5, 15.55],
      [1.86, 11.0, 25.2],
    ],
    speed: 0.32,
    phase: 0.2,
    baseRotY: 0,
    castShadow: !isSoftwareGl,
  });
  ship.add(shipMaster.root);
  playerCrew.push(shipMaster);

  // 5. Full-Perimeter Security Guard — patrols Stern, Port Deck, Bow Lookout & Starboard Gangway with full prop clearance
  const sternGuard = buildCrewActor({
    task: 'guard',
    shirtHex: 0x1d3557,
    pantHex: 0x18202a,
    hatType: 'cap',
    safetyVest: true,
    waypoints: [
      [-5.8, 4.02, 33.8],
      [5.8, 4.02, 33.8],
      [7.05, 4.02, 26.0],
      [7.05, 4.02, 8.4],
      [7.05, 4.02, -18.5],
      [2.8, 4.02, -32.0],
      [2.8, 4.02, -36.8],
      [-2.8, 4.02, -36.8],
      [-2.8, 4.02, -32.0],
      [-7.05, 4.02, -18.5],
      [-7.05, 4.02, 26.0],
    ],
    speed: 0.3,
    phase: 2.3,
    castShadow: !isSoftwareGl,
  });
  ship.add(sternGuard.root);
  playerCrew.push(sternGuard);

  // 6. 1F Engine Room Chief Engineer — inspects Diesel Engine, Gearbox Switch & Shaft, rushes to lever on Telegraph orders!
  const engineEngineer = buildCrewActor({
    task: 'engineer',
    shirtHex: 0xf1f5f9,
    pantHex: 0x1e293b,
    hatType: 'hardhat',
    safetyVest: true,
    waypoints: [
      [-3.78, 4.02, 18.25],
      [-4.18, 4.02, 19.6],
      [-3.95, 4.02, 22.8],
      [-4.18, 4.02, 19.6],
    ],
    speed: 0.24,
    stationary: false,
    phase: 0.5,
    baseRotY: 0,
    castShadow: !isSoftwareGl,
  });
  engineEngineer.root.position.set(-3.78, 4.02, 18.25);
  ship.add(engineEngineer.root);
  playerCrew.push(engineEngineer);

  // 7. 3F Bridge Helmsman / Officer (hidden automatically when player takes Helm seat)
  // Grips the mahogany wheel with exact 2-bone arm IK while driving, and patrols Bridge Console & Wings when docked idle
  const helmOfficer = buildCrewActor({
    task: 'steer',
    shirtHex: 0xf6f9fc,
    pantHex: 0x182230,
    hatType: 'captain',
    waypoints: [
      [0, 11.0, 13.64],
      [-1.85, 11.0, 13.38],
      [-4.2, 11.0, 13.38],
      [-5.5, 11.0, 12.3],
      [-6.35, 11.0, 13.25],
      [-5.5, 11.0, 12.3],
      [-4.2, 11.0, 13.38],
      [-1.6, 11.0, 16.25],
      [2.35, 11.0, 13.38],
      [4.45, 11.0, 13.38],
      [5.5, 11.0, 12.3],
      [6.35, 11.0, 13.25],
      [5.5, 11.0, 12.3],
      [2.35, 11.0, 13.38],
    ],
    speed: 0.25,
    stationary: false,
    phase: 0.1,
    baseRotY: 0,
    castShadow: !isSoftwareGl,
    wheelPos: [0, 12.6, 13.28],
    wheelRadius: 0.4,
  });
  helmOfficer.root.position.set(0, 11.0, 13.64);
  ship.add(helmOfficer.root);
  playerCrew.push(helmOfficer);

  // Dynamic Catenary Mooring Ropes with Auto-Wrapping Rope Coils on Ship Railings/Bollards & Port Quay Bollards
  const mooringGroup = new THREE.Group();
  mooringGroup.visible = false;
  scene.add(mooringGroup);
  const ropeMat = M(0xc8a46b, { roughness: 0.85, metalness: 0.05 });
  const ropeSegGeo = new THREE.CylinderGeometry(0.06, 0.06, 1, 8);
  const deckCoilGeo = new THREE.TorusGeometry(0.17, 0.048, 8, 18);
  const railLoopGeo = new THREE.TorusGeometry(0.135, 0.042, 7, 16);
  const quayCoilGeo = new THREE.TorusGeometry(0.41, 0.056, 8, 22);
  const quayTailCoilGeo = new THREE.TorusGeometry(0.62, 0.048, 7, 22);

  const mooringRopeChains: THREE.Mesh[][] = [];
  const deckWrapGroups: THREE.Group[] = [];
  const deckCoilSpinners: THREE.Group[] = [];
  const quayWrapGroups: THREE.Group[] = [];
  const quayCoilSpinners: THREE.Group[] = [];

  for (let r = 0; r < 3; r++) {
    const segs: THREE.Mesh[] = [];
    for (let sIdx = 0; sIdx < 7; sIdx++) {
      const seg = new THREE.Mesh(ropeSegGeo, ropeMat);
      seg.castShadow = !isSoftwareGl;
      mooringGroup.add(seg);
      segs.push(seg);
    }
    mooringRopeChains.push(segs);

    // Ship-side wrap around deck railing & twin-bit bollard
    const dw = new THREE.Group();
    const dwSpin = new THREE.Group();
    dw.add(dwSpin);
    for (let t = 0; t < 4; t++) {
      const turn = new THREE.Mesh(deckCoilGeo, ropeMat);
      turn.rotation.x = Math.PI / 2 + (t % 2 === 0 ? 0.14 : -0.14);
      turn.position.set(0, -0.18 + t * 0.095, (t % 2 === 0 ? 1 : -1) * 0.04);
      dwSpin.add(turn);
    }
    // Cross-lashing hitch & loop hugging the horizontal railing bar
    const hitch = new THREE.Mesh(deckCoilGeo, ropeMat);
    hitch.rotation.set(0.42, 0.35, 0.28);
    hitch.position.set(0, 0.04, 0);
    dwSpin.add(hitch);
    const railWrap = new THREE.Mesh(railLoopGeo, ropeMat);
    railWrap.rotation.y = Math.PI / 2;
    railWrap.position.set(0, 0.08, 0);
    dwSpin.add(railWrap);
    mooringGroup.add(dw);
    deckWrapGroups.push(dw);
    deckCoilSpinners.push(dwSpin);

    // Quay-side wrap tightly coiled around yellow port mooring bollard
    const qw = new THREE.Group();
    const qwSpin = new THREE.Group();
    qw.add(qwSpin);
    for (let t = 0; t < 4; t++) {
      const qTurn = new THREE.Mesh(quayCoilGeo, ropeMat);
      qTurn.rotation.x = Math.PI / 2 + (t % 2 === 0 ? 0.09 : -0.09);
      qTurn.position.set(0, -0.26 + t * 0.105, 0);
      qwSpin.add(qTurn);
    }
    const qHitch = new THREE.Mesh(quayCoilGeo, ropeMat);
    qHitch.rotation.set(Math.PI / 2 + 0.32, 0.2, 0.24);
    qHitch.position.set(0, 0.08, 0);
    qwSpin.add(qHitch);
    const qTail = new THREE.Mesh(quayTailCoilGeo, ropeMat);
    qTail.rotation.x = Math.PI / 2;
    qTail.position.set(0, -0.44, 0);
    qwSpin.add(qTail);
    mooringGroup.add(qw);
    quayWrapGroups.push(qw);
    quayCoilSpinners.push(qwSpin);
  }

  const _mDeckW = new THREE.Vector3();
  const _mQuayW = new THREE.Vector3();
  const _mQuayAnim = new THREE.Vector3();
  const DEFAULT_DECK_BOLLARDS: [number, number, number][] = [
    [7.46, 4.56, -10],
    [7.46, 4.56, 2],
    [7.46, 4.56, 28],
  ];
  let wasMooringActive = false;
  let wrapStartSec = 0;

  const updateMooringRopes = (
    active: boolean,
    quayPointsWorld: [number, number, number][],
    deckPointsLocal: [number, number, number][] = DEFAULT_DECK_BOLLARDS
  ) => {
    const nowOn = active && quayPointsWorld.length > 0;
    if (nowOn && !wasMooringActive) {
      wrapStartSec = performance.now() * 0.001;
    }
    wasMooringActive = nowOn;
    mooringGroup.visible = nowOn;
    if (!nowOn) return;

    const rawT = Math.min(1, Math.max(0, (performance.now() * 0.001 - wrapStartSec) / 0.85));
    const ease = 1 - Math.pow(1 - rawT, 3);
    const coilTightScale = 1.36 - 0.36 * ease;
    const spinYaw = (1 - ease) * Math.PI * 3.0;

    ship.updateMatrixWorld(true);
    for (let r = 0; r < mooringRopeChains.length; r++) {
      const dPt = deckPointsLocal[r % deckPointsLocal.length];
      const qPt = quayPointsWorld[r % quayPointsWorld.length];
      _mDeckW.set(dPt[0], dPt[1], dPt[2]);
      ship.localToWorld(_mDeckW);
      _mQuayW.set(qPt[0], qPt[1], qPt[2]);
      _mQuayAnim.lerpVectors(_mDeckW, _mQuayW, ease);

      const dist = _mDeckW.distanceTo(_mQuayAnim);
      const sag = Math.min(1.55, Math.max(0.24, dist * 0.042));
      updateCatenaryRopeSegments(mooringRopeChains[r], _mDeckW, _mQuayAnim, sag);

      // Position & animate wrapped rope coils around BOTH ship railing/bollard and quay bollard
      deckWrapGroups[r].position.copy(_mDeckW);
      deckWrapGroups[r].quaternion.copy(ship.quaternion);
      deckCoilSpinners[r].rotation.y = spinYaw;
      deckCoilSpinners[r].scale.setScalar(coilTightScale);

      quayWrapGroups[r].position.set(_mQuayW.x, Math.max(4.28, _mQuayW.y - 0.16), _mQuayW.z);
      quayWrapGroups[r].visible = rawT > 0.25;
      quayCoilSpinners[r].rotation.y = -spinYaw;
      quayCoilSpinners[r].scale.setScalar(coilTightScale);
    }
  };

  const disposeMooringRopes = () => {
    scene.remove(mooringGroup);
    ropeSegGeo.dispose();
    deckCoilGeo.dispose();
    railLoopGeo.dispose();
    quayCoilGeo.dispose();
    quayTailCoilGeo.dispose();
    bollardRingGeo.dispose();
    ropeMat.dispose();
  };

  let lastBrandTag = '';
  const setShipAppearance = (
    preset: ShipPreset,
    customShipName?: string,
    companyName?: string,
    customColors?: ShipCustomColors
  ) => {
    const hullHex = customColors?.mainHull ?? preset.hullHex;
    const stripeHex = customColors?.stripe ?? preset.stripeHex;
    const bottomHex = customColors?.bottomHull ?? preset.bottomHex;
    const deckHex = customColors?.deck ?? preset.deckHex;
    const cabinHex = customColors?.cabin ?? 0xf5f7f8;
    const funnelHex = customColors?.funnel ?? preset.funnelHex;

    paintHull(hullHex, stripeHex, bottomHex, deckHex);
    bulbMat.color.setHex(bottomHex);
    deckSteelM.color.setHex(deckHex);
    cabinMat.color.setHex(cabinHex);
    funnelMat.color.setHex(funnelHex);
    yel.color.setHex(customColors?.trim ?? 0xf4b926);
    blue.color.setHex(customColors?.trim ?? 0x1d6299);

    const displayShipName = customShipName?.trim() || preset.hullTag;
    const displayCompany = companyName?.trim() || 'TAMIM SHIP';
    const boardBgHex = '#' + hullHex.toString(16).padStart(6, '0');

    const newBowTex = makeNameCanvasTex(displayShipName, null, '#ffffff', maxAniso);
    if (bowNameMat.map) bowNameMat.map.dispose();
    bowNameMat.map = newBowTex;
    bowNameMat.needsUpdate = true;

    const newSideTex = makeNameCanvasTex(displayShipName, null, '#ffd166', maxAniso);
    if (sideNameMat.map) sideNameMat.map.dispose();
    sideNameMat.map = newSideTex;
    sideNameMat.needsUpdate = true;

    const topLabel = companyName?.trim() ? `${displayShipName} · ${displayCompany}` : displayShipName;
    const topMat = playerTopBillboard.userData.faceMat as THREE.MeshBasicMaterial;
    const topTex = makeNameCanvasTex(topLabel, boardBgHex, '#ffd166', maxAniso);
    if (topMat.map) topMat.map.dispose();
    topMat.map = topTex;
    topMat.needsUpdate = true;

    const browMat = playerBrowBoard.userData.faceMat as THREE.MeshBasicMaterial;
    const browTex = makeNameCanvasTex(displayShipName, boardBgHex, '#ffffff', maxAniso);
    if (browMat.map) browMat.map.dispose();
    browMat.map = browTex;
    browMat.needsUpdate = true;

    if (displayCompany !== lastBrandTag) {
      lastBrandTag = displayCompany;
      for (const sl of DECK_SLOTS) {
        const brandedTex = makeContTex(sl.hex, displayCompany, maxAniso);
        const seenMats = new Set<THREE.Material>();
        sl.mesh.traverse((child) => {
          if (child instanceof THREE.Mesh) {
            const mat = child.material as THREE.MeshStandardMaterial;
            if (mat && mat.map && mat.map !== tex.wood && !seenMats.has(mat)) {
              seenMats.add(mat);
              if (mat.map !== brandedTex && !mat.map.userData?.cachedContTex) mat.map.dispose();
              mat.map = brandedTex;
              mat.needsUpdate = true;
            }
          }
        });
      }
    }
  };

  return {
    ship,
    COL,
    DECK_SLOTS,
    STACK_STAIRS,
    gangwayPivot,
    windlassDrum,
    anchorMeshes,
    anchorChains,
    anchorSplash,
    anchorSplashMat,
    thrusterFoamBow,
    thrusterFoamStern,
    thrusterFoamMat,
    radarG,
    flagGroup,
    flagGeo,
    flagBase,
    searchLight,
    wheel,
    lever,
    shaftG,
    propeller,
    propFoam,
    foamPos,
    foamGeo,
    sternWakeMesh,
    sternWakeUniforms,
    smoke,
    smokePos,
    smokeGeo,
    stM,
    bowL,
    BTN,
    rc,
    rx,
    rtex,
    dc,
    dx,
    dtex,
    gc,
    gx,
    gtex,
    tvMat,
    rts,
    cams,
    L1,
    L2,
    L_bed,
    L_kit,
    hw,
    syncStackStairs,
    setShipAppearance,
    SEAT_SPOTS,
    crewActors: playerCrew,
    helmOfficer,
    gearSwitchLever,
    gearLedMats,
    telegraphLever,
    updateMooringRopes,
    disposeMooringRopes,
  };
}

function makeCaptainSurfaceTextures(): {
  skinBump: THREE.CanvasTexture;
  clothWeave: THREE.CanvasTexture;
  irisTex: THREE.CanvasTexture;
} {
  // Subtle dermal pore & micro-variation bump texture
  const sc = document.createElement('canvas');
  sc.width = sc.height = 128;
  const sctx = sc.getContext('2d')!;
  sctx.fillStyle = '#808080';
  sctx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 1800; i++) {
    const x = (i * 53) % 128;
    const y = Math.floor((i * 97) % 128);
    const v = 118 + ((i * 29) % 22);
    sctx.fillStyle = `rgb(${v},${v},${v})`;
    sctx.fillRect(x, y, 2, 2);
  }
  const skinBump = new THREE.CanvasTexture(sc);
  skinBump.wrapS = skinBump.wrapT = THREE.RepeatWrapping;
  skinBump.repeat.set(3, 3);

  // Tailored cotton / navy twill diagonal weave bump texture
  const cc = document.createElement('canvas');
  cc.width = cc.height = 128;
  const cctx = cc.getContext('2d')!;
  cctx.fillStyle = '#7e7e7e';
  cctx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 2) {
    for (let x = 0; x < 128; x += 2) {
      const twill = ((x + y) & 3) === 0 ? 142 : 114;
      cctx.fillStyle = `rgb(${twill},${twill},${twill})`;
      cctx.fillRect(x, y, 2, 2);
    }
  }
  const clothWeave = new THREE.CanvasTexture(cc);
  clothWeave.wrapS = clothWeave.wrapT = THREE.RepeatWrapping;
  clothWeave.repeat.set(6, 6);

  // Realistic radial human eye texture (warm sclera, limbal ring, rich brown iris, deep pupil, catchlight)
  const ec = document.createElement('canvas');
  ec.width = ec.height = 128;
  const ectx = ec.getContext('2d')!;
  ectx.fillStyle = '#f6f2ee';
  ectx.fillRect(0, 0, 128, 128);
  const irisGrad = ectx.createRadialGradient(64, 64, 4, 64, 64, 30);
  irisGrad.addColorStop(0, '#070709');
  irisGrad.addColorStop(0.32, '#0b0a0c');
  irisGrad.addColorStop(0.36, '#5c361c');
  irisGrad.addColorStop(0.75, '#3b2110');
  irisGrad.addColorStop(0.95, '#1b0f08');
  irisGrad.addColorStop(1, '#d8ccc4');
  ectx.fillStyle = irisGrad;
  ectx.beginPath();
  ectx.arc(64, 64, 31, 0, Math.PI * 2);
  ectx.fill();
  // Specular corneal glint
  ectx.fillStyle = 'rgba(255,255,255,0.88)';
  ectx.beginPath();
  ectx.arc(54, 53, 5.2, 0, Math.PI * 2);
  ectx.fill();
  const irisTex = new THREE.CanvasTexture(ec);
  irisTex.colorSpace = THREE.SRGBColorSpace;

  return { skinBump, clothWeave, irisTex };
}

export function buildCaptainModel(scene: THREE.Scene) {
  const playerModel = new THREE.Group();
  playerModel.rotation.order = 'YXZ';

  const { skinBump, clothWeave, irisTex } = makeCaptainSurfaceTextures();

  // Dynamic PBR Physical materials for genuine skin softness, tailored cloth sheen & crisp leather/brass
  const shirtM = new THREE.MeshPhysicalMaterial({
    color: 0xf7f9fc,
    roughness: 0.62,
    metalness: 0.02,
    bumpMap: clothWeave,
    bumpScale: 0.004,
    sheen: 0.48,
    sheenRoughness: 0.72,
    sheenColor: new THREE.Color(0xffffff),
  });
  const jacketM = new THREE.MeshPhysicalMaterial({
    color: 0x143354,
    roughness: 0.58,
    metalness: 0.05,
    bumpMap: clothWeave,
    bumpScale: 0.006,
    sheen: 0.52,
    sheenRoughness: 0.68,
    sheenColor: new THREE.Color(0x6da6d9),
  });
  const pantM = new THREE.MeshPhysicalMaterial({
    color: 0x161c24,
    roughness: 0.66,
    metalness: 0.03,
    bumpMap: clothWeave,
    bumpScale: 0.005,
    sheen: 0.42,
    sheenRoughness: 0.75,
    sheenColor: new THREE.Color(0x4b5c73),
  });
  const skinM = new THREE.MeshPhysicalMaterial({
    color: 0xdba078,
    roughness: 0.45,
    metalness: 0.0,
    bumpMap: skinBump,
    bumpScale: 0.0025,
    sheen: 0.36,
    sheenRoughness: 0.62,
    sheenColor: new THREE.Color(0xffbfa0),
    clearcoat: 0.06,
    clearcoatRoughness: 0.58,
  });
  const lipM = new THREE.MeshPhysicalMaterial({
    color: 0xb8685c,
    roughness: 0.38,
    metalness: 0.0,
    sheen: 0.25,
    sheenColor: new THREE.Color(0xf2a69c),
    clearcoat: 0.18,
    clearcoatRoughness: 0.42,
  });
  const hairM = new THREE.MeshPhysicalMaterial({
    color: 0x181413,
    roughness: 0.56,
    metalness: 0.04,
    sheen: 0.42,
    sheenRoughness: 0.48,
    sheenColor: new THREE.Color(0x4a3b34),
  });
  const shoeM = new THREE.MeshPhysicalMaterial({
    color: 0x101318,
    roughness: 0.22,
    metalness: 0.22,
    clearcoat: 0.55,
    clearcoatRoughness: 0.22,
  });
  const hatM = M(0xf8fafd, { roughness: 0.38, bumpMap: clothWeave, bumpScale: 0.004 });
  const dark = M(0x181d24, { roughness: 0.44 });
  const goldM = M(0xebb938, { metalness: 0.9, roughness: 0.18 });
  const pearlM = new THREE.MeshPhysicalMaterial({ color: 0xf4f7fb, roughness: 0.16, clearcoat: 0.9 });
  const eyeM = new THREE.MeshPhysicalMaterial({
    map: irisTex,
    roughness: 0.08,
    metalness: 0.0,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
  });
  const lensM = new THREE.MeshPhysicalMaterial({
    color: 0x0b1018,
    roughness: 0.05,
    metalness: 0.45,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    transparent: true,
    opacity: 0.74,
  });
  const vestM = M(0xff7b1c, { roughness: 0.48, bumpMap: clothWeave, bumpScale: 0.005 });
  const reflM = M(0xecff7a, { roughness: 0.28, emissive: 0x455209, emissiveIntensity: 0.35 });

  // Grounded contact shadow disc beneath feet so character never looks floating
  const contactShadowGeo = new THREE.CircleGeometry(0.38, 24);
  const contactShadowMat = new THREE.MeshBasicMaterial({
    color: 0x040912,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const contactShadow = new THREE.Mesh(contactShadowGeo, contactShadowMat);
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.008;
  playerModel.add(contactShadow);

  // Reusable sculpted anatomical Oxford dress shoe (heel, sole welt, vamp, rounded toe cap)
  const buildOxfordShoe = () => {
    const shoeG = new THREE.Group();
    const lastPts = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.048, 0.002),
      new THREE.Vector2(0.05, 0.03),
      new THREE.Vector2(0.044, 0.068),
      new THREE.Vector2(0.036, 0.088),
      new THREE.Vector2(0.0, 0.092),
    ];
    const upperGeo = new THREE.LatheGeometry(lastPts, 18);
    upperGeo.scale(0.95, 1.0, 2.35);
    const upper = new THREE.Mesh(upperGeo, shoeM);
    upper.position.set(0, 0.014, -0.062);
    upper.castShadow = true;
    shoeG.add(upper);

    // Outsole + stacked heel
    const soleShape = new THREE.Shape();
    soleShape.moveTo(-0.044, 0.055);
    soleShape.quadraticCurveTo(-0.052, -0.06, -0.036, -0.155);
    soleShape.quadraticCurveTo(0, -0.195, 0.036, -0.155);
    soleShape.quadraticCurveTo(0.052, -0.06, 0.044, 0.055);
    soleShape.quadraticCurveTo(0, 0.072, -0.044, 0.055);
    const soleGeo = new THREE.ExtrudeGeometry(soleShape, { depth: 0.015, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.003, bevelSegments: 2 });
    soleGeo.rotateX(Math.PI / 2);
    const sole = new THREE.Mesh(soleGeo, dark);
    sole.position.set(0, 0.018, 0);
    sole.castShadow = true;
    shoeG.add(sole);

    const heel = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.042, 0.022, 14), dark);
    heel.scale.set(0.95, 1, 1.15);
    heel.position.set(0, 0.011, 0.022);
    shoeG.add(heel);

    // Ankle collar cuff & sock transition
    const sock = new THREE.Mesh(new THREE.CylinderGeometry(0.043, 0.041, 0.045, 14), dark);
    sock.position.set(0, 0.095, 0.004);
    shoeG.add(sock);
    return shoeG;
  };

  // Anatomically contoured legs with articulated knee joints (LatheGeometry quadriceps + gastrocnemius calf)
  const makeLeg = (sx: number) => {
    const hip = new THREE.Group();
    hip.position.set(sx, 0.90, 0);

    const thighProfile = [
      new THREE.Vector2(0.068, -0.41),
      new THREE.Vector2(0.075, -0.32),
      new THREE.Vector2(0.092, -0.16),
      new THREE.Vector2(0.104, -0.04),
      new THREE.Vector2(0.098, 0.03),
    ];
    const thighGeo = new THREE.LatheGeometry(thighProfile, 18);
    thighGeo.scale(0.96, 1, 1.05);
    const thigh = new THREE.Mesh(thighGeo, pantM);
    thigh.castShadow = true;
    hip.add(thigh);

    const kneeJoint = new THREE.Mesh(new THREE.SphereGeometry(0.069, 14, 12), pantM);
    kneeJoint.position.set(0, -0.41, 0);
    kneeJoint.scale.set(0.96, 1, 1.04);
    hip.add(kneeJoint);

    const knee = new THREE.Group();
    knee.position.set(0, -0.41, 0);
    hip.add(knee);

    const shinProfile = [
      new THREE.Vector2(0.056, -0.405),
      new THREE.Vector2(0.06, -0.36),
      new THREE.Vector2(0.054, -0.30),
      new THREE.Vector2(0.071, -0.16),
      new THREE.Vector2(0.073, -0.08),
      new THREE.Vector2(0.068, 0.0),
    ];
    const shinGeo = new THREE.LatheGeometry(shinProfile, 18);
    shinGeo.scale(0.96, 1, 1.04);
    const shin = new THREE.Mesh(shinGeo, pantM);
    shin.castShadow = true;
    knee.add(shin);

    // Crisp tailored trouser hem cuff at ankle
    const hem = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.064, 0.035, 16), pantM);
    hem.position.set(0, -0.39, 0.002);
    knee.add(hem);

    // Oxford shoe placed at -0.49 below knee so sole rests flush at world y = 0.00 (0.90 - 0.41 - 0.49 = 0)
    const shoe = buildOxfordShoe();
    shoe.position.set(0, -0.49, 0);
    knee.add(shoe);

    return { hip, knee };
  };
  const legLeftRig = makeLeg(-0.106);
  const legRightRig = makeLeg(0.106);
  const legL = legLeftRig.hip;
  const legR = legRightRig.hip;
  const kneeL = legLeftRig.knee;
  const kneeR = legRightRig.knee;

  // Articulated Torso Group (centered at hip height y = 0.90)
  const torso = new THREE.Group();
  torso.position.set(0, 0.90, 0);

  // Pelvis & tailored trouser waistband
  const pelvisGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.142, -0.04),
      new THREE.Vector2(0.168, 0.03),
      new THREE.Vector2(0.164, 0.11),
      new THREE.Vector2(0.156, 0.15),
    ],
    22
  );
  pelvisGeo.scale(1.14, 1, 0.74);
  const pelvis = new THREE.Mesh(pelvisGeo, pantM);
  pelvis.castShadow = true;
  torso.add(pelvis);

  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.166, 0.038, 22), dark);
  belt.position.set(0, 0.145, 0);
  belt.scale.set(1.14, 1, 0.75);
  torso.add(belt);
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.044, 0.022), goldM);
  buckle.position.set(0, 0.145, -0.126);
  torso.add(buckle);

  // Anatomically tapered ribcage, chest & shoulder slope via LatheGeometry
  const chestProfile = [
    new THREE.Vector2(0.154, 0.13),
    new THREE.Vector2(0.162, 0.22),
    new THREE.Vector2(0.194, 0.34),
    new THREE.Vector2(0.222, 0.47),
    new THREE.Vector2(0.214, 0.56),
    new THREE.Vector2(0.135, 0.615),
    new THREE.Vector2(0.072, 0.635),
  ];
  const chestGeo = new THREE.LatheGeometry(chestProfile, 24);
  chestGeo.scale(1.16, 1, 0.72);
  const chest = new THREE.Mesh(chestGeo, shirtM);
  chest.castShadow = true;
  torso.add(chest);

  // Sculpted pectoral contour + shirt front button placket & pearl buttons
  const pecGeo = new THREE.SphereGeometry(0.11, 14, 10);
  for (const s of [-1, 1]) {
    const pec = new THREE.Mesh(pecGeo, shirtM);
    pec.scale.set(1.05, 0.85, 0.52);
    pec.position.set(s * 0.095, 0.455, -0.118);
    torso.add(pec);
  }
  const placket = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.36, 0.012), shirtM);
  placket.position.set(0, 0.36, -0.148);
  torso.add(placket);
  for (let bi = 0; bi < 4; bi++) {
    const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.008, 10), pearlM);
    btn.rotation.x = Math.PI / 2;
    btn.position.set(0, 0.23 + bi * 0.085, -0.156);
    torso.add(btn);
  }

  // Open V-collar showing skin collarbone + crisp folded shirt collar flaps
  const collarBase = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.09, 0.055, 18), shirtM);
  collarBase.position.set(0, 0.625, 0.004);
  torso.add(collarBase);
  const neckV = new THREE.Mesh(new THREE.ConeGeometry(0.068, 0.14, 4), skinM);
  neckV.rotation.x = Math.PI;
  neckV.rotation.y = Math.PI / 4;
  neckV.position.set(0, 0.56, -0.108);
  torso.add(neckV);

  const collarLeafShape = new THREE.Shape();
  collarLeafShape.moveTo(0, 0);
  collarLeafShape.lineTo(0.072, -0.02);
  collarLeafShape.lineTo(0.048, -0.095);
  collarLeafShape.lineTo(-0.008, -0.045);
  collarLeafShape.closePath();
  const collarLeafGeo = new THREE.ExtrudeGeometry(collarLeafShape, { depth: 0.01, bevelEnabled: true, bevelSize: 0.003, bevelThickness: 0.003, bevelSegments: 2 });
  for (const s of [-1, 1]) {
    const flap = new THREE.Mesh(collarLeafGeo, shirtM);
    flap.position.set(s * 0.024, 0.625, -0.085);
    flap.rotation.y = s * -0.45;
    flap.rotation.z = s * 0.18;
    flap.scale.x = s;
    torso.add(flap);
  }

  // Officer Pockets, Gold Anchor Emblem, Nameplate & Shoulder Epaulettes
  for (const px of [-0.095, 0.095]) {
    const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.076, 0.085, 0.014), shirtM);
    pocket.position.set(px, 0.43, -0.15);
    pocket.rotation.y = px < 0 ? 0.18 : -0.18;
    const flap = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.024, 0.017), shirtM);
    flap.position.set(px, 0.465, -0.152);
    flap.rotation.y = px < 0 ? 0.18 : -0.18;
    torso.add(pocket, flap);
  }
  const anchorCrest = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.012, 14), goldM);
  anchorCrest.rotation.x = Math.PI / 2;
  anchorCrest.position.set(0.095, 0.495, -0.148);
  const nameTag = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.022, 0.01), dark);
  nameTag.position.set(-0.095, 0.495, -0.148);
  const nameTagTrim = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.011, 0.012), goldM);
  nameTagTrim.position.set(-0.095, 0.495, -0.15);
  torso.add(anchorCrest, nameTag, nameTagTrim);

  const epaulettes: THREE.Group[] = [];
  for (const ex of [-0.18, 0.18]) {
    const epG = new THREE.Group();
    epG.position.set(ex, 0.595, 0);
    epG.rotation.z = ex < 0 ? 0.24 : -0.24;
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.018, 0.054), dark);
    epG.add(strap);
    for (const bxOff of [-0.026, 0, 0.026]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.013, 0.022, 0.056), goldM);
      bar.position.x = bxOff;
      epG.add(bar);
    }
    torso.add(epG);
    epaulettes.push(epG);
  }

  // Optional Navy Commander Blazer + Silk Tie
  const blazerGroup = new THREE.Group();
  const tieMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.026, 0.26, 8), dark);
  tieMesh.scale.set(1.2, 1, 0.45);
  tieMesh.position.set(0, 0.44, -0.148);
  const tieKnot = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.034, 0.024), dark);
  tieKnot.position.set(0, 0.575, -0.135);
  const blazerShell = new THREE.Mesh(
    new THREE.LatheGeometry(chestProfile.slice(0, 6), 22, -Math.PI * 0.68, Math.PI * 1.36),
    jacketM
  );
  blazerShell.scale.set(1.2, 1.01, 0.75);
  blazerShell.castShadow = true;
  blazerGroup.add(tieMesh, tieKnot, blazerShell);
  for (const s of [-1, 1]) {
    const bLapel = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.28, 0.02), jacketM);
    bLapel.position.set(s * 0.068, 0.47, -0.145);
    bLapel.rotation.z = s * -0.24;
    bLapel.rotation.y = s * 0.22;
    blazerGroup.add(bLapel);
  }
  blazerGroup.visible = false;
  torso.add(blazerGroup);

  // Optional Chief Engineer High-Vis Vest
  const vestGroup = new THREE.Group();
  const vestShell = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.175, 0.36, 18), vestM);
  vestShell.position.set(0, 0.35, 0);
  vestShell.scale.set(1.18, 1, 0.74);
  const vestBand = new THREE.Mesh(new THREE.CylinderGeometry(0.234, 0.198, 0.056, 18), reflM);
  vestBand.position.set(0, 0.28, 0);
  vestBand.scale.set(1.18, 1, 0.75);
  vestGroup.add(vestShell, vestBand);
  vestGroup.visible = false;
  torso.add(vestGroup);

  // Sculpted 5-Finger Human Hand Builder (Palm + Thumb + Index/Middle/Ring/Pinky with articulated curl)
  const buildHumanHand = (sx: number) => {
    const handG = new THREE.Group();
    const palm = new THREE.Mesh(new THREE.SphereGeometry(0.036, 14, 12), skinM);
    palm.scale.set(0.7, 1.25, 0.96);
    palm.position.set(0, -0.042, -0.008);
    palm.castShadow = true;
    handG.add(palm);

    // 4 graduated fingers (index -> pinky from -Z toward +Z)
    const fingerSpecs = [
      { z: -0.028, len: 0.066, r: 0.0086, curl: 0.32 },
      { z: -0.01, len: 0.072, r: 0.0088, curl: 0.36 },
      { z: 0.008, len: 0.066, r: 0.0082, curl: 0.42 },
      { z: 0.024, len: 0.053, r: 0.0072, curl: 0.48 },
    ];
    for (const fs of fingerSpecs) {
      const fBase = new THREE.Group();
      fBase.position.set(0, -0.082, fs.z);
      fBase.rotation.z = sx < 0 ? 0.14 : -0.14;
      fBase.rotation.x = fs.curl * 0.4;
      const ph1 = new THREE.Mesh(new THREE.CapsuleGeometry(fs.r, fs.len * 0.46, 4, 8), skinM);
      ph1.position.y = -fs.len * 0.25;
      fBase.add(ph1);
      const ph2 = new THREE.Mesh(new THREE.CapsuleGeometry(fs.r * 0.85, fs.len * 0.36, 4, 8), skinM);
      ph2.position.set(sx < 0 ? 0.006 : -0.006, -fs.len * 0.66, 0);
      ph2.rotation.z = sx < 0 ? 0.24 : -0.24;
      fBase.add(ph2);
      handG.add(fBase);
    }

    // Opposable thumb on forward palm edge
    const thumbG = new THREE.Group();
    thumbG.position.set(sx < 0 ? 0.016 : -0.016, -0.036, -0.036);
    thumbG.rotation.set(0.42, 0, sx < 0 ? 0.28 : -0.28);
    const thMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.0098, 0.042, 4, 8), skinM);
    thMesh.position.y = -0.022;
    thumbG.add(thMesh);
    handG.add(thumbG);

    return handG;
  };

  // Articulated Realistic Arms (Deltoid -> Sleeve -> Elbow Joint -> Tapered Muscular Forearm -> Watch -> 5-Finger Hand)
  const sleeveMeshes: THREE.Mesh[] = [];
  const forearmMeshes: THREE.Mesh[] = [];
  const makeArm = (sx: number, isLeft: boolean) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(sx, 0.56, 0);

    const deltoid = new THREE.Mesh(new THREE.SphereGeometry(0.072, 16, 12), shirtM);
    deltoid.scale.set(0.95, 1.05, 0.92);
    deltoid.castShadow = true;
    shoulder.add(deltoid);
    sleeveMeshes.push(deltoid);

    const upperGeo = new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.058, -0.26),
        new THREE.Vector2(0.064, -0.15),
        new THREE.Vector2(0.068, -0.05),
        new THREE.Vector2(0.062, 0.0),
      ],
      16
    );
    const upperSleeve = new THREE.Mesh(upperGeo, shirtM);
    upperSleeve.castShadow = true;
    shoulder.add(upperSleeve);
    sleeveMeshes.push(upperSleeve);

    const sleeveCuff = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.064, 0.026, 16), shirtM);
    sleeveCuff.position.set(0, -0.215, 0);
    shoulder.add(sleeveCuff);
    sleeveMeshes.push(sleeveCuff);

    const elbowCap = new THREE.Mesh(new THREE.SphereGeometry(0.052, 12, 10), skinM);
    elbowCap.position.set(0, -0.265, 0);
    shoulder.add(elbowCap);
    forearmMeshes.push(elbowCap);

    const forearm = new THREE.Group();
    forearm.position.set(0, -0.265, 0);
    shoulder.add(forearm);

    const forearmGeo = new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.036, -0.255),
        new THREE.Vector2(0.04, -0.18),
        new THREE.Vector2(0.054, -0.07),
        new THREE.Vector2(0.05, 0.0),
      ],
      16
    );
    const forearmMesh = new THREE.Mesh(forearmGeo, skinM);
    forearmMesh.castShadow = true;
    forearm.add(forearmMesh);
    forearmMeshes.push(forearmMesh);

    if (isLeft) {
      const strap = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.024, 14), dark);
      strap.position.set(0, -0.225, 0);
      forearm.add(strap);
      const watchCase = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.012, 14), goldM);
      watchCase.rotation.z = Math.PI / 2;
      watchCase.position.set(-0.038, -0.225, 0);
      forearm.add(watchCase);
      const watchGlass = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.014, 14), lensM);
      watchGlass.rotation.z = Math.PI / 2;
      watchGlass.position.set(-0.039, -0.225, 0);
      forearm.add(watchGlass);
    }

    const hand = buildHumanHand(sx);
    hand.position.set(0, -0.252, 0);
    forearm.add(hand);

    return { shoulder, forearm };
  };
  const armLeftRig = makeArm(-0.268, true);
  const armRightRig = makeArm(0.268, false);
  const armL = armLeftRig.shoulder;
  const armR = armRightRig.shoulder;
  const forearmL = armLeftRig.forearm;
  const forearmR = armRightRig.forearm;
  torso.add(armL, armR);

  // Articulated Neck & High-Definition Lifelike Human Head
  const head = new THREE.Group();
  head.position.set(0, 0.635, 0);
  torso.add(head);

  // Tapered anatomical neck with subtle throat & trapezius blend
  const neckGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.068, 0.0),
      new THREE.Vector2(0.058, 0.045),
      new THREE.Vector2(0.055, 0.095),
      new THREE.Vector2(0.058, 0.13),
    ],
    18
  );
  const neck = new THREE.Mesh(neckGeo, skinM);
  neck.castShadow = true;
  head.add(neck);

  // Sculpted human skull & organic facial contour (forehead + zygomatic cheeks + tapered chin/jaw)
  const headSculptGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.0, 0.065),
      new THREE.Vector2(0.052, 0.075),
      new THREE.Vector2(0.088, 0.115),
      new THREE.Vector2(0.112, 0.165),
      new THREE.Vector2(0.124, 0.215),
      new THREE.Vector2(0.122, 0.265),
      new THREE.Vector2(0.098, 0.308),
      new THREE.Vector2(0.052, 0.332),
      new THREE.Vector2(0.0, 0.338),
    ],
    26
  );
  headSculptGeo.scale(0.9, 1.0, 1.02);
  const cranium = new THREE.Mesh(headSculptGeo, skinM);
  cranium.position.set(0, 0.0, -0.012);
  cranium.castShadow = true;
  head.add(cranium);

  // Subtle cheekbones & chin prominence for lifelike facial structure
  for (const cx of [-0.048, 0.048]) {
    const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.046, 14, 12), skinM);
    cheek.scale.set(0.95, 0.85, 0.75);
    cheek.position.set(cx, 0.175, -0.095);
    head.add(cheek);
  }
  const chin = new THREE.Mesh(new THREE.SphereGeometry(0.038, 12, 10), skinM);
  chin.scale.set(1.05, 0.82, 0.85);
  chin.position.set(0, 0.092, -0.105);
  head.add(chin);

  // Detailed ears (outer helix + inner concha)
  for (const ex of [-0.114, 0.114]) {
    const earG = new THREE.Group();
    earG.position.set(ex, 0.195, 0.004);
    earG.rotation.y = ex < 0 ? 0.22 : -0.22;
    const earOuter = new THREE.Mesh(new THREE.SphereGeometry(0.025, 12, 10), skinM);
    earOuter.scale.set(0.42, 1.25, 0.72);
    const earRim = new THREE.Mesh(new THREE.TorusGeometry(0.018, 0.0055, 8, 14, Math.PI * 1.4), skinM);
    earRim.rotation.y = Math.PI / 2;
    earRim.rotation.z = -0.3;
    earRim.position.x = ex < 0 ? -0.003 : 0.003;
    earG.add(earOuter, earRim);
    head.add(earG);
  }

  // Lifelike Human Eyes (sclera + iris + pupil + specular catchlight + upper & lower eyelids + arched brows)
  const buildEye = (ex: number) => {
    const socket = new THREE.Group();
    socket.position.set(ex, 0.214, -0.108);

    const eyeball = new THREE.Mesh(new THREE.SphereGeometry(0.016, 16, 14), eyeM);
    // Align SphereGeometry u=0.5 (+X) iris center to face forward (-Z)
    eyeball.rotation.y = Math.PI / 2;
    socket.add(eyeball);

    // Upper eyelid (used for subtle natural blinking)
    const upperLid = new THREE.Group();
    const upperCap = new THREE.Mesh(
      new THREE.SphereGeometry(0.0178, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.48),
      skinM
    );
    upperCap.rotation.x = -0.28;
    upperLid.add(upperCap);
    socket.add(upperLid);

    // Lower lid rim
    const lowerLid = new THREE.Mesh(
      new THREE.SphereGeometry(0.0172, 12, 8, 0, Math.PI * 2, Math.PI * 0.58, Math.PI * 0.35),
      skinM
    );
    lowerLid.rotation.x = 0.2;
    socket.add(lowerLid);

    // Curved natural eyebrow
    const browCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(ex < 0 ? 0.018 : -0.018, 0.025, -0.008),
      new THREE.Vector3(0, 0.031, -0.014),
      new THREE.Vector3(ex < 0 ? -0.022 : 0.022, 0.024, -0.002),
    ]);
    const brow = new THREE.Mesh(new THREE.TubeGeometry(browCurve, 10, 0.0046, 6, false), hairM);
    socket.add(brow);

    head.add(socket);
    return upperLid;
  };
  const eyelidL = buildEye(-0.041);
  const eyelidR = buildEye(0.041);

  // Sculpted Anatomical Human Nose (bridge + rounded tip + alar nostrils)
  const noseBridge = new THREE.Mesh(new THREE.CapsuleGeometry(0.0095, 0.036, 4, 10), skinM);
  noseBridge.position.set(0, 0.194, -0.125);
  noseBridge.rotation.x = 0.36;
  const noseTip = new THREE.Mesh(new THREE.SphereGeometry(0.0135, 12, 10), skinM);
  noseTip.scale.set(1.05, 0.88, 1.08);
  noseTip.position.set(0, 0.172, -0.137);
  head.add(noseBridge, noseTip);
  for (const nx of [-0.011, 0.011]) {
    const nostril = new THREE.Mesh(new THREE.SphereGeometry(0.008, 10, 8), skinM);
    nostril.position.set(nx, 0.168, -0.129);
    head.add(nostril);
  }

  // Sculpted Realistic Lips (Upper Cupid's bow + fuller lower lip)
  const upperLipCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.026, 0.138, -0.118),
    new THREE.Vector3(-0.008, 0.143, -0.128),
    new THREE.Vector3(0, 0.14, -0.129),
    new THREE.Vector3(0.008, 0.143, -0.128),
    new THREE.Vector3(0.026, 0.138, -0.118),
  ]);
  const upperLip = new THREE.Mesh(new THREE.TubeGeometry(upperLipCurve, 14, 0.0052, 8, false), lipM);
  const lowerLipCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.024, 0.135, -0.118),
    new THREE.Vector3(0, 0.129, -0.129),
    new THREE.Vector3(0.024, 0.135, -0.118),
  ]);
  const lowerLip = new THREE.Mesh(new THREE.TubeGeometry(lowerLipCurve, 12, 0.0064, 8, false), lipM);
  head.add(upperLip, lowerLip);

  // Layered Modern Styled Human Hair (back/side fade + sideburns + sculpted swept wave locks)
  const hairBack = new THREE.Mesh(
    new THREE.SphereGeometry(0.128, 22, 16, 0, Math.PI * 2, 0, Math.PI * 0.56),
    hairM
  );
  hairBack.scale.set(0.91, 1.04, 1.05);
  hairBack.position.set(0, 0.228, 0.004);
  hairBack.rotation.x = 0.28;
  hairBack.castShadow = true;
  head.add(hairBack);

  for (const sx of [-0.098, 0.098]) {
    const sideburn = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.056, 0.032), hairM);
    sideburn.position.set(sx, 0.205, -0.028);
    sideburn.rotation.y = sx < 0 ? 0.15 : -0.15;
    head.add(sideburn);
  }

  const hairTop = new THREE.Group();
  const crownBase = new THREE.Mesh(new THREE.SphereGeometry(0.112, 18, 12), hairM);
  crownBase.scale.set(0.95, 0.46, 1.15);
  crownBase.position.set(0, 0.312, -0.014);
  crownBase.rotation.x = -0.14;
  hairTop.add(crownBase);
  for (let li = -2; li <= 2; li++) {
    const lockCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(li * 0.026, 0.285, -0.105 + Math.abs(li) * 0.012),
      new THREE.Vector3(li * 0.028 + 0.012, 0.342, -0.04),
      new THREE.Vector3(li * 0.024, 0.326, 0.065),
    ]);
    const lockMesh = new THREE.Mesh(new THREE.TubeGeometry(lockCurve, 12, 0.019 - Math.abs(li) * 0.002, 8, false), hairM);
    hairTop.add(lockMesh);
  }
  head.add(hairTop);

  // Contoured Natural Jawline Beard & Curved Mustache
  const beardGroup = new THREE.Group();
  const beardCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.094, 0.175, -0.032),
    new THREE.Vector3(-0.065, 0.108, -0.088),
    new THREE.Vector3(0, 0.086, -0.114),
    new THREE.Vector3(0.065, 0.108, -0.088),
    new THREE.Vector3(0.094, 0.175, -0.032),
  ]);
  const beardLine = new THREE.Mesh(new THREE.TubeGeometry(beardCurve, 18, 0.016, 8, false), hairM);
  const goatee = new THREE.Mesh(new THREE.SphereGeometry(0.032, 12, 10), hairM);
  goatee.scale.set(1.15, 0.85, 0.65);
  goatee.position.set(0, 0.106, -0.108);
  const stacheCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.036, 0.141, -0.114),
    new THREE.Vector3(-0.014, 0.151, -0.129),
    new THREE.Vector3(0.014, 0.151, -0.129),
    new THREE.Vector3(0.036, 0.141, -0.114),
  ]);
  const mustache = new THREE.Mesh(new THREE.TubeGeometry(stacheCurve, 12, 0.0068, 8, false), hairM);
  beardGroup.add(beardLine, goatee, mustache);
  head.add(beardGroup);

  // Sleek Curved Aviator Sunglasses (Wireframe + Teardrop Smoked Lenses + Temple Arms)
  const glassesGroup = new THREE.Group();
  const aviatorShape = new THREE.Shape();
  aviatorShape.moveTo(-0.024, 0.015);
  aviatorShape.quadraticCurveTo(0, 0.02, 0.024, 0.014);
  aviatorShape.quadraticCurveTo(0.028, -0.008, 0.012, -0.02);
  aviatorShape.quadraticCurveTo(-0.012, -0.024, -0.025, -0.005);
  aviatorShape.closePath();
  const aviatorLensGeo = new THREE.ExtrudeGeometry(aviatorShape, { depth: 0.004, bevelEnabled: false });
  for (const gx of [-0.042, 0.042]) {
    const lens = new THREE.Mesh(aviatorLensGeo, lensM);
    lens.position.set(gx, 0.214, -0.132);
    lens.rotation.y = gx < 0 ? 0.12 : -0.12;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.0024, 8, 22), goldM);
    rim.scale.set(1.06, 0.82, 1);
    rim.position.set(gx, 0.213, -0.131);
    rim.rotation.y = gx < 0 ? 0.12 : -0.12;
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.0018, 0.0018, 0.13, 6), goldM);
    arm.rotation.x = Math.PI / 2;
    arm.position.set(gx < 0 ? -0.072 : 0.072, 0.222, -0.068);
    glassesGroup.add(lens, rim, arm);
  }
  const bridgeBar = new THREE.Mesh(new THREE.CylinderGeometry(0.0018, 0.0018, 0.036, 6), goldM);
  bridgeBar.rotation.z = Math.PI / 2;
  bridgeBar.position.set(0, 0.226, -0.133);
  glassesGroup.add(bridgeBar);
  head.add(glassesGroup);

  // Sculpted Naval Officer Peaked Cap
  const capGroup = new THREE.Group();
  const capBand = new THREE.Mesh(new THREE.CylinderGeometry(0.132, 0.124, 0.048, 22), dark);
  capBand.scale.set(0.94, 1, 1.05);
  capBand.position.set(0, 0.292, -0.004);
  const capCrownGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.128, 0.312),
      new THREE.Vector2(0.158, 0.352),
      new THREE.Vector2(0.166, 0.382),
      new THREE.Vector2(0.115, 0.395),
      new THREE.Vector2(0.0, 0.398),
    ],
    22
  );
  capCrownGeo.scale(0.95, 1, 1.08);
  const capCrown = new THREE.Mesh(capCrownGeo, hatM);
  const capVisor = new THREE.Mesh(
    new THREE.CylinderGeometry(0.145, 0.145, 0.016, 18, 1, false, -Math.PI * 0.36, Math.PI * 0.72),
    shoeM
  );
  capVisor.position.set(0, 0.268, -0.04);
  capVisor.rotation.x = 0.22;
  capVisor.rotation.y = Math.PI;
  const capCord = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.22, 8), goldM);
  capCord.rotation.z = Math.PI / 2;
  capCord.position.set(0, 0.275, -0.128);
  const capBadge = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.014, 14), goldM);
  capBadge.rotation.x = Math.PI / 2;
  capBadge.position.set(0, 0.315, -0.138);
  capGroup.add(capBand, capCrown, capVisor, capCord, capBadge);
  capGroup.visible = false;
  head.add(capGroup);

  playerModel.add(legL, legR, torso);
  playerModel.visible = false;
  scene.add(playerModel);

  const applyCharacterPreset = (preset: CharacterPreset) => {
    shirtM.color.setHex(preset.style === 'navy_blazer' ? 0xf6f8fb : preset.shirtHex);
    jacketM.color.setHex(preset.shirtHex);
    pantM.color.setHex(preset.pantHex);
    skinM.color.setHex(preset.skinHex);
    hairM.color.setHex(preset.hairHex);

    blazerGroup.visible = preset.style === 'navy_blazer';
    vestGroup.visible = preset.style === 'engineer_vest';
    glassesGroup.visible = preset.hasSunglasses;
    capGroup.visible = preset.hasCap;
    hairTop.visible = !preset.hasCap;
    beardGroup.visible = preset.hasBeard;

    const fullSleeves = preset.style === 'navy_blazer';
    for (const fm of forearmMeshes) {
      fm.material = fullSleeves ? jacketM : skinM;
    }
    for (const sm of sleeveMeshes) {
      sm.material = fullSleeves ? jacketM : shirtM;
    }
    for (const ep of epaulettes) {
      ep.visible = preset.style !== 'engineer_vest';
    }
  };

  return {
    playerModel,
    legL,
    legR,
    kneeL,
    kneeR,
    armL,
    armR,
    forearmL,
    forearmR,
    torso,
    head,
    eyelidL,
    eyelidR,
    applyCharacterPreset,
  };
}

/* ---------- Large, Hyper-Realistic, Colorful AI Ships + Animated Deck Cranes + Port Loading/Unloading + Zero-Collision Discipline ---------- */
const AI_LIVERIES = [
  { hull: 0x133560, accent: 0x1d75bd, funnel: 0xd4342a, deck: 0x246d5b },
  { hull: 0x0e5e4e, accent: 0xf4b926, funnel: 0x1f66a6, deck: 0x295f50 },
  { hull: 0x961f24, accent: 0xf2bd38, funnel: 0x143354, deck: 0x2f4e63 },
  { hull: 0x145374, accent: 0xff6b1a, funnel: 0xe85d24, deck: 0x246d5b },
  { hull: 0x1d2d44, accent: 0x28b872, funnel: 0xd93829, deck: 0x2a6656 },
  { hull: 0x5c245a, accent: 0x3bc9db, funnel: 0xeba016, deck: 0x246d5b },
  { hull: 0x0b7285, accent: 0xff922b, funnel: 0xc92a2a, deck: 0x256958 },
  { hull: 0x6b1d36, accent: 0x4dabf7, funnel: 0xf59f00, deck: 0x26594c },
];

function makeDeckDirtSpots(parent: THREE.Group, coords: [number, number, number][]): DeckDirtSpot[] {
  const spots: DeckDirtSpot[] = [];
  const geo = new THREE.CircleGeometry(0.46, 12);
  for (let i = 0; i < coords.length; i++) {
    const [x, y, z] = coords[i];
    const mat = new THREE.MeshBasicMaterial({
      color: i % 2 === 0 ? 0x3b2f24 : 0x2c363e,
      transparent: true,
      opacity: 0.64,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.rotation.z = (i * 1.37) % Math.PI;
    mesh.scale.set(1.15 + (i % 3) * 0.14, 0.82 + ((i + 1) % 2) * 0.18, 1);
    mesh.position.set(x, y, z);
    mesh.renderOrder = 1;
    parent.add(mesh);
    spots.push({ x, y, z, mesh, mat, cleanT: (i * 0.27) % 0.6 });
  }
  return spots;
}

function makeDeckWashBucket(): THREE.Group {
  const bg = new THREE.Group();
  const baseFoot = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.18, 0.04, 14), M(0x162230, { roughness: 0.72 }));
  baseFoot.position.y = 0.02;
  baseFoot.castShadow = baseFoot.receiveShadow = true;
  bg.add(baseFoot);
  const tub = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.16, 0.34, 14), M(0x1e88e5, { roughness: 0.42 }));
  tub.position.y = 0.17;
  tub.castShadow = tub.receiveShadow = true;
  bg.add(tub);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.02, 8, 16), M(0x90caf9, { roughness: 0.38 }));
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.34;
  bg.add(rim);
  const water = new THREE.Mesh(new THREE.CircleGeometry(0.185, 14), M(0x7be0ff, { roughness: 0.15, metalness: 0.15 }));
  water.rotation.x = -Math.PI / 2;
  water.position.y = 0.28;
  bg.add(water);
  return bg;
}

interface BuildCrewOpts {
  task: CrewTask;
  shirtHex: number;
  pantHex: number;
  hatType: 'captain' | 'hardhat' | 'cap' | 'none';
  safetyVest?: boolean;
  pose?: 'stand' | 'sit';
  waypoints?: [number, number, number][];
  speed?: number;
  phase?: number;
  baseRotY?: number;
  stationary?: boolean;
  castShadow?: boolean;
  dirtSpots?: DeckDirtSpot[];
  wheelPos?: [number, number, number];
  wheelRadius?: number;
}

function buildCrewActor(opts: BuildCrewOpts): CrewActor {
  const {
    task,
    shirtHex,
    pantHex,
    hatType,
    safetyVest = false,
    pose = 'stand',
    waypoints,
    speed = 0.24,
    phase = 0,
    baseRotY = 0,
    stationary = false,
    castShadow = false,
    dirtSpots,
    wheelPos,
    wheelRadius,
  } = opts;

  const root = new THREE.Group();
  root.rotation.order = 'YXZ';
  const shirtM = M(shirtHex, { roughness: 0.54 });
  const pantM = M(pantHex, { roughness: 0.66 });
  const skinM = M(0xd89a70, { roughness: 0.54 });
  const hairM = M(0x1f1b19, { roughness: 0.78 });
  const shoeM = M(0x161a20, { roughness: 0.44, metalness: 0.18 });
  const dark = M(0x1c232b, { roughness: 0.55 });
  const goldM = M(0xe6b840, { metalness: 0.8, roughness: 0.24 });
  const vestM = M(0xff7b1c, { roughness: 0.48 });
  const reflM = M(0xecff7a, { roughness: 0.3, emissive: 0x3f4c08, emissiveIntensity: 0.35 });
  const hatM = M(hatType === 'captain' ? 0xf8fafd : hatType === 'hardhat' ? 0xffb703 : 0x163a5f, { roughness: 0.38 });

  const legL = new THREE.Group();
  const legR = new THREE.Group();

  const buildStandingLeg = (hip: THREE.Group, sx: number) => {
    hip.position.set(sx, 0.84, 0);
    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.072, 0.38, 12), pantM);
    thigh.position.set(0, -0.19, 0);
    thigh.castShadow = castShadow;
    hip.add(thigh);
    const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.054, 0.38, 12), pantM);
    shin.position.set(0, -0.54, 0.004);
    shin.castShadow = castShadow;
    hip.add(shin);
    const shoeBase = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.054, 0.18), shoeM);
    shoeBase.position.set(0, -0.785, -0.036);
    shoeBase.castShadow = castShadow;
    hip.add(shoeBase);
    const shoeToe = new THREE.Mesh(new THREE.SphereGeometry(0.046, 10, 8), shoeM);
    shoeToe.scale.set(0.94, 0.62, 1.3);
    shoeToe.position.set(0, -0.785, -0.125);
    hip.add(shoeToe);
  };

  const buildSeatedLeg = (hip: THREE.Group, sx: number) => {
    hip.position.set(sx, 0.08, 0);
    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.072, 0.36, 10), pantM);
    thigh.rotation.x = Math.PI / 2;
    thigh.position.set(0, 0, -0.18);
    hip.add(thigh);
    const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.054, 0.36, 10), pantM);
    shin.position.set(0, -0.22, -0.36);
    hip.add(shin);
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.054, 0.19), shoeM);
    shoe.position.set(0, -0.45, -0.41);
    hip.add(shoe);
  };

  if (pose === 'sit') {
    buildSeatedLeg(legL, -0.11);
    buildSeatedLeg(legR, 0.11);
  } else {
    buildStandingLeg(legL, -0.108);
    buildStandingLeg(legR, 0.108);
  }
  root.add(legL, legR);

  const torso = new THREE.Group();
  torso.position.set(0, pose === 'sit' ? 0.1 : 0.84, 0);
  root.add(torso);

  const pelvis = new THREE.Mesh(new THREE.CylinderGeometry(0.162, 0.155, 0.16, 14), pantM);
  pelvis.position.set(0, 0.06, 0);
  pelvis.scale.set(1.12, 1, 0.74);
  torso.add(pelvis);

  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.166, 0.166, 0.038, 14), dark);
  belt.position.set(0, 0.145, 0);
  belt.scale.set(1.13, 1, 0.75);
  torso.add(belt);
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.042, 0.022), goldM);
  buckle.position.set(0, 0.145, -0.124);
  torso.add(buckle);

  const chest = new THREE.Mesh(new THREE.CylinderGeometry(0.212, 0.158, 0.45, 16), shirtM);
  chest.position.set(0, 0.37, 0);
  chest.scale.set(1.12, 1, 0.7);
  chest.castShadow = castShadow;
  torso.add(chest);

  const shoulderCap = new THREE.Mesh(new THREE.SphereGeometry(0.205, 14, 10), shirtM);
  shoulderCap.position.set(0, 0.56, 0);
  shoulderCap.scale.set(1.22, 0.42, 0.7);
  torso.add(shoulderCap);

  const collarV = new THREE.Mesh(new THREE.ConeGeometry(0.068, 0.14, 4), skinM);
  collarV.rotation.x = Math.PI;
  collarV.rotation.y = Math.PI / 4;
  collarV.position.set(0, 0.535, -0.106);
  torso.add(collarV);

  if (safetyVest) {
    const vestBody = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.17, 0.36, 14), vestM);
    vestBody.position.set(0, 0.35, 0);
    vestBody.scale.set(1.14, 1, 0.74);
    torso.add(vestBody);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.224, 0.195, 0.06, 14), reflM);
    band.position.set(0, 0.28, 0);
    band.scale.set(1.14, 1, 0.75);
    torso.add(band);
  } else if (task === 'captain' || task === 'steer') {
    const anchorPin = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.014, 10), goldM);
    anchorPin.rotation.x = Math.PI / 2;
    anchorPin.position.set(0.086, 0.44, -0.14);
    torso.add(anchorPin);
    for (const ex of [-0.178, 0.178]) {
      const ep = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.024, 0.052), dark);
      ep.position.set(ex, 0.62, 0);
      ep.rotation.z = ex < 0 ? 0.14 : -0.14;
      torso.add(ep);
      const goldStripe = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.026, 0.054), goldM);
      goldStripe.position.set(ex, 0.62, 0);
      goldStripe.rotation.z = ex < 0 ? 0.14 : -0.14;
      torso.add(goldStripe);
    }
  }

  const buildArm = (sx: number): { shoulder: THREE.Group; forearm: THREE.Group } => {
    const shoulder = new THREE.Group();
    shoulder.position.set(sx, 0.55, 0);
    const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.056, 0.23, 10), shirtM);
    upper.position.set(0, -0.115, 0);
    upper.castShadow = castShadow;
    shoulder.add(upper);

    const forearm = new THREE.Group();
    forearm.position.set(0, -0.23, 0);
    shoulder.add(forearm);
    const lower = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.038, 0.22, 10), skinM);
    lower.position.set(0, -0.11, 0);
    lower.castShadow = castShadow;
    forearm.add(lower);

    // Sculpted gripping palm + curled fingers + thumb so hands visibly clasp helm wheel & levers
    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.068, 0.056), skinM);
    hand.position.set(0, -0.235, -0.012);
    forearm.add(hand);
    const fingers = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.034, 0.046), skinM);
    fingers.position.set(0, -0.27, -0.03);
    fingers.rotation.x = 0.72;
    forearm.add(fingers);
    const thumb = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.038, 0.024), skinM);
    thumb.position.set(sx < 0 ? 0.024 : -0.024, -0.238, -0.034);
    thumb.rotation.x = 0.35;
    forearm.add(thumb);

    torso.add(shoulder);
    return { shoulder, forearm };
  };

  const leftArm = buildArm(-0.255);
  const rightArm = buildArm(0.255);

  // Articulated Lifelike Human Head, Jawline, Ears, Hair & Face
  const head = new THREE.Group();
  head.position.set(0, 0.63, 0);
  torso.add(head);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.066, 0.1, 10), skinM);
  neck.position.set(0, 0.03, 0);
  head.add(neck);
  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.132, 16, 12), skinM);
  cranium.position.set(0, 0.175, -0.008);
  cranium.scale.set(0.88, 1.06, 0.96);
  cranium.castShadow = castShadow;
  head.add(cranium);
  const jaw = new THREE.Mesh(new THREE.CylinderGeometry(0.098, 0.068, 0.08, 12), skinM);
  jaw.position.set(0, 0.095, -0.024);
  jaw.scale.set(0.92, 1, 0.96);
  head.add(jaw);
  for (const ex of [-0.118, 0.118]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 6), skinM);
    ear.scale.set(0.45, 1.15, 0.72);
    ear.position.set(ex, 0.17, 0.006);
    head.add(ear);
  }
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.05, 8), skinM);
  nose.rotation.x = -Math.PI / 2;
  nose.position.set(0, 0.165, -0.138);
  head.add(nose);
  for (const ex of [-0.042, 0.042]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.013, 8, 8), dark);
    eye.position.set(ex, 0.19, -0.12);
    head.add(eye);
  }
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.136, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.54), hairM);
  hair.position.set(0, 0.195, 0.014);
  hair.rotation.x = 0.25;
  head.add(hair);

  if (hatType === 'captain') {
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.142, 0.136, 0.048, 16), dark);
    band.position.set(0, 0.275, 0);
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.176, 0.142, 0.078, 16), hatM);
    crown.position.set(0, 0.33, 0.008);
    const visor = new THREE.Mesh(new THREE.CylinderGeometry(0.152, 0.152, 0.022, 14, 1, false, -Math.PI * 0.38, Math.PI * 0.76), dark);
    visor.position.set(0, 0.255, -0.036);
    visor.rotation.x = 0.22;
    visor.rotation.y = Math.PI;
    const badge = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.016, 10), goldM);
    badge.rotation.x = Math.PI / 2;
    badge.position.set(0, 0.295, -0.146);
    head.add(band, crown, visor, badge);
  } else if (hatType === 'hardhat') {
    const shell = new THREE.Mesh(new THREE.SphereGeometry(0.154, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56), hatM);
    shell.position.set(0, 0.22, 0);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.02, 14, 1, false, -Math.PI * 0.4, Math.PI * 0.8), hatM);
    brim.position.set(0, 0.22, -0.04);
    brim.rotation.y = Math.PI;
    head.add(shell, brim);
  } else if (hatType === 'cap') {
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.144, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.54), hatM);
    dome.position.set(0, 0.21, 0);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.156, 0.156, 0.02, 14, 1, false, -Math.PI * 0.36, Math.PI * 0.72), hatM);
    brim.position.set(0, 0.215, -0.048);
    brim.rotation.x = 0.15;
    brim.rotation.y = Math.PI;
    head.add(dome, brim);
  }

  // Role Props attached directly to articulated forward-facing hands
  if (task === 'mop') {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.66, 8), M(0xc89b62, { roughness: 0.6 }));
    pole.rotation.x = -0.14;
    pole.position.set(-0.08, -0.76, 0.04);
    rightArm.forearm.add(pole);
    const mopHead = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.09, 0.16), M(0xf0f7ff, { roughness: 0.9 }));
    mopHead.rotation.x = -0.78;
    mopHead.position.set(-0.08, -1.52, 0.14);
    rightArm.forearm.add(mopHead);
  } else if (task === 'wipe') {
    const rag = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.06), M(0xffe169, { roughness: 0.85 }));
    rag.position.set(0, -0.26, -0.04);
    rightArm.forearm.add(rag);
  } else if (task === 'tally') {
    const board = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.32, 0.024), dark);
    board.position.set(0.06, -0.26, -0.02);
    board.rotation.x = 0.28;
    leftArm.forearm.add(board);
    const paper = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.26, 0.028), M(0xfafcff, { roughness: 0.75 }));
    paper.position.set(0.06, -0.26, -0.026);
    paper.rotation.x = 0.28;
    leftArm.forearm.add(paper);
    const pen = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.14, 6), M(0x1f6feb));
    pen.rotation.x = Math.PI / 2;
    pen.position.set(-0.01, -0.24, -0.05);
    rightArm.forearm.add(pen);
  } else if (task === 'steer') {
    const radioBody = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.13, 0.036), dark);
    radioBody.position.set(0.02, -0.25, -0.025);
    rightArm.forearm.add(radioBody);
    const radioAnt = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.008, 0.12, 6), dark);
    radioAnt.position.set(0.038, -0.14, -0.025);
    rightArm.forearm.add(radioAnt);
    const radioLed = new THREE.Mesh(new THREE.SphereGeometry(0.008, 6, 6), new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
    radioLed.position.set(0.02, -0.20, -0.044);
    rightArm.forearm.add(radioLed);
  }

  if (waypoints && waypoints.length > 0) {
    root.position.set(waypoints[0][0], waypoints[0][1], waypoints[0][2]);
  }
  root.rotation.y = baseRotY;

  return {
    root,
    torso,
    head,
    legL,
    legR,
    armL: leftArm.shoulder,
    armR: rightArm.shoulder,
    forearmL: leftArm.forearm,
    forearmR: rightArm.forearm,
    task,
    waypoints,
    phase,
    speed,
    baseRotY,
    stationary,
    dirtSpots,
    wheelPos,
    wheelRadius,
    gripPhaseL: Math.PI,
    gripPhaseR: 0,
    steerBlend: 1,
  };
}

// Module-level Zero-GC Scratch Math for Analytical 2-Bone Steering Arm IK
const _ikRootM = new THREE.Matrix4();
const _ikTorsoM = new THREE.Matrix4();
const _ikTorsoInvM = new THREE.Matrix4();
const _ikTargetT = new THREE.Vector3();
const _ikShoulderT = new THREE.Vector3();
const _ikDiff = new THREE.Vector3();
const _ikUnit = new THREE.Vector3();
const _ikPole = new THREE.Vector3();
const _ikPoleOrtho = new THREE.Vector3();
const _ikUpper = new THREE.Vector3();
const _ikFore = new THREE.Vector3();
const _ikAxX = new THREE.Vector3();
const _ikAxY = new THREE.Vector3();
const _ikAxZ = new THREE.Vector3();
const _ikRotM = new THREE.Matrix4();
const _ikQuat = new THREE.Quaternion();

const CREW_UPPER_LEN = 0.23;
const CREW_FORE_LEN = 0.245;

function solveArmIK(
  shoulder: THREE.Group,
  forearm: THREE.Group,
  sx: number,
  targetShipX: number,
  targetShipY: number,
  targetShipZ: number,
  invTorsoMatrix: THREE.Matrix4
): void {
  _ikTargetT.set(targetShipX, targetShipY, targetShipZ).applyMatrix4(invTorsoMatrix);
  _ikShoulderT.set(sx, 0.55, 0);
  _ikDiff.subVectors(_ikTargetT, _ikShoulderT);
  const rawDist = _ikDiff.length();
  if (rawDist < 1e-4) return;
  const minD = 0.09;
  const maxD = CREW_UPPER_LEN + CREW_FORE_LEN - 0.008;
  const d = Math.max(minD, Math.min(maxD, rawDist));
  _ikUnit.copy(_ikDiff).multiplyScalar(1 / rawDist);

  // Anatomical elbow pole vector: points outward, downward, and aft (+Z) away from wheel
  _ikPole.set(sx * 1.4, -0.52, 0.92).normalize();
  const dotP = _ikPole.dot(_ikUnit);
  _ikPoleOrtho.copy(_ikPole).addScaledVector(_ikUnit, -dotP);
  if (_ikPoleOrtho.lengthSq() < 1e-5) {
    _ikPoleOrtho.set(sx < 0 ? -1 : 1, -0.2, 0.7).normalize();
    _ikPoleOrtho.addScaledVector(_ikUnit, -_ikPoleOrtho.dot(_ikUnit));
  }
  _ikPoleOrtho.normalize();

  const l1Sq = CREW_UPPER_LEN * CREW_UPPER_LEN;
  const l2Sq = CREW_FORE_LEN * CREW_FORE_LEN;
  const cosAlpha = Math.max(-1, Math.min(1, (l1Sq + d * d - l2Sq) / (2 * CREW_UPPER_LEN * d)));
  const sinAlpha = Math.sqrt(Math.max(0, 1 - cosAlpha * cosAlpha));
  const cosElbow = Math.max(-1, Math.min(1, (l1Sq + l2Sq - d * d) / (2 * CREW_UPPER_LEN * CREW_FORE_LEN)));
  const elbowBend = Math.PI - Math.acos(cosElbow);

  _ikUpper.copy(_ikUnit).multiplyScalar(cosAlpha).addScaledVector(_ikPoleOrtho, sinAlpha).normalize();
  // Direction from elbow to hand target in torso space
  _ikFore.copy(_ikUnit).multiplyScalar(d).addScaledVector(_ikUpper, -CREW_UPPER_LEN);
  if (_ikFore.lengthSq() > 1e-6) {
    _ikFore.normalize();
  } else {
    _ikFore.copy(_ikUnit);
  }

  // Local shoulder basis: -Y points along upper arm, +Z points opposite elbow-flex direction
  _ikAxY.copy(_ikUpper).negate();
  _ikAxZ.copy(_ikFore).negate();
  _ikAxZ.addScaledVector(_ikAxY, -_ikAxZ.dot(_ikAxY));
  if (_ikAxZ.lengthSq() < 1e-5) {
    _ikAxZ.copy(_ikPoleOrtho);
  } else {
    _ikAxZ.normalize();
  }
  _ikAxX.crossVectors(_ikAxY, _ikAxZ).normalize();
  _ikAxZ.crossVectors(_ikAxX, _ikAxY).normalize();

  _ikRotM.makeBasis(_ikAxX, _ikAxY, _ikAxZ);
  _ikQuat.setFromRotationMatrix(_ikRotM);
  shoulder.rotation.setFromQuaternion(_ikQuat);
  forearm.rotation.set(Math.max(0.08, Math.min(2.25, elbowBend)), 0, 0);
}

function wrapAngleRad(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

export function animateCrewActors(
  actors: CrewActor[],
  time: number,
  dt: number,
  helmYaw = 0,
  shipPitch = 0,
  shipRoll = 0,
  engOrderTimer = 0,
  engOrderDir: 1 | -1 = 1,
  hornTimer = 0,
  throttleTimer = 0,
  vhfTimer = 0,
  speedAbs = 0,
  isControlActive = false
): void {
  const safeDt = Math.min(0.05, Math.max(0.001, dt));
  const lerpK = Math.min(1, safeDt * 11);

  for (let i = 0; i < actors.length; i++) {
    const act = actors[i];
    const t = time + act.phase;

    if (act.wpIdx === undefined) {
      const n = act.waypoints?.length ?? 0;
      if (n >= 2 && act.waypoints) {
        const startIdx = act.task === 'steer' || act.task === 'engineer' ? 0 : Math.floor(Math.abs(act.phase) * 1.7) % n;
        act.wpIdx = startIdx;
        const p0 = act.waypoints[startIdx];
        act.root.position.set(p0[0], p0[1], p0[2]);
        const pNext = act.waypoints[(startIdx + 1) % n];
        const dx0 = pNext[0] - p0[0];
        const dz0 = pNext[2] - p0[2];
        act.curYaw =
          act.task === 'steer' || act.task === 'engineer'
            ? act.baseRotY
            : Math.hypot(dx0, dz0) > 0.05
            ? Math.atan2(-dx0, -dz0)
            : act.baseRotY;
        act.dwellTimer =
          act.task === 'steer' ? 5.0 : act.task === 'engineer' ? 2.4 : act.task === 'mop' ? 0 : (Math.abs(act.phase) * 0.85) % 1.4;
      } else {
        act.wpIdx = 0;
        act.curYaw = act.baseRotY;
        act.dwellTimer = 0;
      }
      act.stridePhase = act.phase * 2.1;
    }

    let walking = false;
    let climbing = false;
    let climbDir = 0;
    let targetYaw = act.baseRotY;

    // 3F Bridge Officer override: return smoothly to Helm Station [0, 11.0, 13.64] whenever ship drives or controls engage
    const steerOverride =
      act.task === 'steer' &&
      !act.stationary &&
      (speedAbs > 0.25 ||
        isControlActive ||
        Math.abs(helmYaw) > 0.04 ||
        hornTimer > 0 ||
        throttleTimer > 0 ||
        engOrderTimer > 0 ||
        vhfTimer > 0);
    const engOverride = act.task === 'engineer' && !act.stationary && engOrderTimer > 0;

    let atHelmWheel = act.task === 'steer' && !!act.stationary;

    if (steerOverride && act.waypoints && act.waypoints.length >= 1) {
      const home = act.waypoints[0];
      const px = act.root.position.x;
      const pz = act.root.position.z;
      const distHome = Math.hypot(home[0] - px, home[2] - pz);
      if (distHome > 0.1) {
        // Route safely through open Bridge Wing doorways (|x|=5.5, z=12.3) if standing outside on Wing
        let tx = home[0];
        let tz = home[2];
        if (Math.abs(px) > 5.35) {
          const sideSign = px < 0 ? -1 : 1;
          tx = sideSign * 5.2;
          tz = 12.3;
        }
        const dx = tx - px;
        const dz = tz - pz;
        const dSeg = Math.hypot(dx, dz);
        targetYaw = dSeg > 0.04 ? Math.atan2(-dx, -dz) : act.baseRotY;
        const step = Math.min(dSeg, 2.35 * safeDt);
        if (dSeg > 1e-4) {
          act.root.position.x += (dx / dSeg) * step;
          act.root.position.z += (dz / dSeg) * step;
        }
        act.root.position.y = home[1];
        act.wpIdx = 0;
        act.dwellTimer = 3.5;
        walking = true;
        act.stridePhase = (act.stridePhase ?? 0) + step * 3.8;
      } else {
        act.root.position.set(home[0], home[1], home[2]);
        act.wpIdx = 0;
        act.dwellTimer = Math.max(act.dwellTimer ?? 0, 2.8);
        targetYaw = act.baseRotY;
        atHelmWheel = true;
      }
    } else if (engOverride && act.waypoints && act.waypoints.length >= 1) {
      const home = act.waypoints[0];
      const px = act.root.position.x;
      const pz = act.root.position.z;
      const dx = home[0] - px;
      const dz = home[2] - pz;
      const d = Math.hypot(dx, dz);
      if (d > 0.12) {
        targetYaw = Math.atan2(-dx, -dz);
        const step = Math.min(d, 2.4 * safeDt);
        act.root.position.x += (dx / d) * step;
        act.root.position.z += (dz / d) * step;
        act.root.position.y = home[1];
        act.wpIdx = 0;
        walking = true;
        act.stridePhase = (act.stridePhase ?? 0) + step * 3.8;
      } else {
        act.root.position.set(home[0], home[1], home[2]);
        act.wpIdx = 0;
        targetYaw = act.baseRotY;
      }
    } else if (!act.stationary && act.waypoints && act.waypoints.length >= 2) {
      const pts = act.waypoints;
      const nextIdx = (act.wpIdx + 1) % pts.length;
      const pB = pts[nextIdx];
      const dx = pB[0] - act.root.position.x;
      const dy = pB[1] - act.root.position.y;
      const dz = pB[2] - act.root.position.z;
      const dist = Math.hypot(dx, dz);
      const dist3 = Math.hypot(dx, dy, dz);

      if ((act.dwellTimer ?? 0) > 0) {
        act.dwellTimer = (act.dwellTimer ?? 0) - safeDt;
        if (act.task === 'steer' && act.wpIdx === 0) {
          targetYaw = 0;
          atHelmWheel = true;
        } else if (act.task === 'steer' && (act.wpIdx === 1 || act.wpIdx === 8)) {
          targetYaw = 0; // Face forward bridge console panels
        } else if (act.task === 'steer' && (act.wpIdx === 4 || act.wpIdx === 11)) {
          targetYaw = act.root.position.x < 0 ? Math.PI * 0.45 : -Math.PI * 0.45; // Look out river from bridge wing
        } else if (act.task === 'steer' && act.wpIdx === 7) {
          targetYaw = Math.PI; // Look at 4-channel CCTV monitor
        } else if (act.task === 'engineer' && act.wpIdx === 0) {
          targetYaw = 0; // Face gearbox pedestal
        } else if (act.task === 'engineer') {
          targetYaw = -Math.PI * 0.5; // Face diesel engine block
        } else {
          targetYaw = act.curYaw ?? act.baseRotY;
        }
      } else if (dist < 0.11 && Math.abs(dy) < 0.14) {
        act.root.position.set(pB[0], pB[1], pB[2]);
        act.wpIdx = nextIdx;
        const nextNextIdx = (nextIdx + 1) % pts.length;
        const pAfter = pts[nextNextIdx];
        const stairPrev = Math.abs(pB[1] - pts[(nextIdx - 1 + pts.length) % pts.length][1]) > 0.12;
        const stairNext = Math.abs(pAfter[1] - pB[1]) > 0.12;

        if (act.task === 'steer') {
          if (nextIdx === 0) {
            act.dwellTimer = 5.5;
            atHelmWheel = true;
          } else if (nextIdx === 1 || nextIdx === 7 || nextIdx === 8) {
            act.dwellTimer = 2.0; // Operate/check console switches & CCTV
          } else if (nextIdx === 4 || nextIdx === 11) {
            act.dwellTimer = 2.1; // Wing lookout scan
          } else {
            act.dwellTimer = 0.08; // Pass smoothly through wing doorways & turns
          }
        } else if (act.task === 'engineer') {
          act.dwellTimer = 2.2;
        } else if (stairPrev || stairNext || act.task === 'mop') {
          act.dwellTimer = 0;
        } else if (act.task === 'wipe') {
          let nearDirty = false;
          if (act.dirtSpots) {
            for (let d = 0; d < act.dirtSpots.length; d++) {
              const sp = act.dirtSpots[d];
              if (Math.hypot(sp.x - pB[0], sp.z - pB[2]) < 2.2 && Math.abs(sp.y - pB[1]) < 0.9 && sp.cleanT < 0.85) {
                nearDirty = true;
                break;
              }
            }
          }
          act.dwellTimer = nearDirty ? 1.15 : 0.18;
        } else if (act.task === 'tally') {
          act.dwellTimer = 0.85;
        } else if (act.task === 'captain') {
          act.dwellTimer = 0.65;
        } else {
          act.dwellTimer = 0.28;
        }
        targetYaw = act.curYaw ?? act.baseRotY;
      } else {
        const moveYaw = dist > 0.04 ? Math.atan2(-dx, -dz) : (act.curYaw ?? act.baseRotY);
        targetYaw = moveYaw;
        const turnErr = Math.atan2(
          Math.sin(moveYaw - (act.curYaw ?? act.baseRotY)),
          Math.cos(moveYaw - (act.curYaw ?? act.baseRotY))
        );
        const turnScale = Math.abs(turnErr) > 0.35 ? Math.max(0.45, Math.cos(turnErr * 0.5)) : 1.0;

        const baseWalk = Math.max(1.45, Math.min(2.35, act.speed * 6.5));
        const onStairs = Math.abs(dy) > 0.12 && Math.abs(dy) > dist * 0.14;
        const walkSpd = (onStairs ? Math.min(1.7, baseWalk) : baseWalk) * turnScale;
        const step = Math.min(dist3, walkSpd * safeDt);
        const frac = dist3 > 0.0001 ? step / dist3 : 1;
        act.root.position.x += dx * frac;
        act.root.position.y += dy * frac;
        act.root.position.z += dz * frac;
        walking = true;
        climbing = onStairs;
        climbDir = dy >= 0 ? 1 : -1;
        act.stridePhase = (act.stridePhase ?? 0) + step * (onStairs ? 4.4 : 3.8);
      }
    }

    // Active dirt spot cleaning & gradual re-soiling over voyage
    let scrubbingSpot = false;
    if (act.dirtSpots && act.dirtSpots.length > 0) {
      const px = act.root.position.x;
      const py = act.root.position.y;
      const pz = act.root.position.z;
      for (let d = 0; d < act.dirtSpots.length; d++) {
        const sp = act.dirtSpots[d];
        const hDist = Math.hypot(sp.x - px, sp.z - pz);
        const vDist = Math.abs(sp.y - py);
        if (hDist < 1.85 && vDist < 0.9) {
          sp.cleanT = Math.min(1, sp.cleanT + safeDt * 1.15);
          scrubbingSpot = true;
        } else {
          sp.cleanT = Math.max(0, sp.cleanT - safeDt * 0.03);
        }
        sp.mat.opacity = 0.66 * (1 - sp.cleanT * 0.92);
      }
    }

    // Smooth responsive yaw turning while walking cleanly around corners
    const curY = act.curYaw ?? act.baseRotY;
    const yawErr = Math.atan2(Math.sin(targetYaw - curY), Math.cos(targetYaw - curY));
    const maxYawRate = (climbing ? 12.0 : walking ? 10.5 : atHelmWheel ? 8.5 : 6.4) * safeDt;
    const nextYaw = curY + Math.max(-maxYawRate, Math.min(maxYawRate, yawErr * Math.min(1, safeDt * 12.5)));
    act.curYaw = nextYaw;
    act.root.rotation.y = nextYaw;

    // Upright sea-legs balance against ship wave roll & pitch so crew never lean over or topple
    const cosY = Math.cos(nextYaw);
    const sinY = Math.sin(nextYaw);
    act.root.rotation.x = -(shipPitch * cosY - shipRoll * sinY) * 0.94;
    act.root.rotation.z = -(shipRoll * cosY + shipPitch * sinY) * 0.94;

    const s = act.stridePhase ?? 0;
    const sinS = Math.sin(s);
    const cosS = Math.cos(s);

    // Legs (+X = forward -Z, -X = backward +Z)
    if (walking) {
      if (climbing) {
        const stairAmp = climbDir > 0 ? 0.62 : 0.46;
        const lAng = sinS * stairAmp + (climbDir > 0 ? 0.14 : -0.04);
        const rAng = -sinS * stairAmp + (climbDir > 0 ? 0.14 : -0.04);
        act.legL.rotation.x += (lAng - act.legL.rotation.x) * lerpK;
        act.legR.rotation.x += (rAng - act.legR.rotation.x) * lerpK;
        act.torso.position.y = 0.84 + Math.abs(cosS) * 0.032;
      } else {
        act.legL.rotation.x += (sinS * 0.48 - act.legL.rotation.x) * lerpK;
        act.legR.rotation.x += (-sinS * 0.48 - act.legR.rotation.x) * lerpK;
        act.torso.position.y = (act.task === 'observe' ? 0.1 : 0.84) + Math.abs(cosS) * 0.022;
      }
    } else if (act.task !== 'observe') {
      act.legL.rotation.x += (0 - act.legL.rotation.x) * lerpK;
      act.legR.rotation.x += (0 - act.legR.rotation.x) * lerpK;
      act.torso.position.y += (0.84 - act.torso.position.y) * lerpK;
    }

    // Target torso/head/arm posture
    let tArmL = 0.12;
    let tArmR = 0.12;
    let tArmLY = 0;
    let tArmRY = 0;
    let tArmLZ = 0;
    let tArmRZ = 0;
    let tForeL = 0.32;
    let tForeR = 0.32;
    let tTorsoX = 0;
    let tTorsoY = 0;
    let tTorsoZ = 0;
    let tHeadX = 0;
    let tHeadY = 0;
    let useSteerIK = false;

    if (act.task === 'steer') {
      if (atHelmWheel && !walking && act.wheelPos) {
        useSteerIK = true;
        tTorsoX = -0.11;
        tTorsoY = engOrderTimer > 0 ? -0.16 : throttleTimer > 0 ? 0.16 : Math.sin(t * 0.8) * 0.02;
        tTorsoZ = Math.sin(t * 1.1) * 0.015;
        tHeadX = -0.04;
        tHeadY = engOrderTimer > 0 ? -0.24 : throttleTimer > 0 ? 0.22 : vhfTimer > 0 ? 0.2 : Math.sin(t * 0.6) * 0.22;
      } else if (walking) {
        tArmL = -sinS * 0.4 + 0.12;
        tArmR = sinS * 0.4 + 0.12;
        tForeL = 0.34 + Math.max(0, -sinS) * 0.2;
        tForeR = 0.34 + Math.max(0, sinS) * 0.2;
        tTorsoX = -0.03;
        tHeadY = Math.sin(t * 0.8) * 0.18;
      } else if (act.wpIdx === 1 || act.wpIdx === 8) {
        // Inspecting & pressing switches on 3F Bridge Console
        const pressWave = Math.sin(t * 3.8);
        tArmL = 0.96 + Math.max(0, pressWave) * 0.22;
        tForeL = 0.28;
        tArmR = 0.92 + Math.max(0, -pressWave) * 0.22;
        tForeR = 0.3;
        tTorsoX = -0.1;
        tHeadX = -0.22;
        tHeadY = Math.sin(t * 1.4) * 0.26;
      } else if (act.wpIdx === 4 || act.wpIdx === 11) {
        // Bridge Wing lookout holding binoculars/radio & scanning river
        tArmR = 1.48;
        tArmRY = -0.32;
        tForeR = 1.12;
        tArmL = 0.26;
        tForeL = 0.38;
        tHeadY = Math.sin(t * 0.7) * 0.46;
      } else {
        tArmL = 0.16;
        tArmR = 0.2;
        tForeL = 0.34;
        tForeR = 0.38;
        tHeadY = Math.sin(t * 0.9) * 0.3;
      }
    } else if (act.task === 'mop') {
      const sweepBoost = scrubbingSpot ? 1.35 : 1.0;
      const sweep = Math.sin(time * (scrubbingSpot ? 4.8 : 3.6) + act.phase) * sweepBoost;
      tArmR = 0.46 + sweep * 0.1;
      tArmRY = sweep * 0.3;
      tForeR = 0.34;
      tArmL = 0.42 - sweep * 0.08;
      tArmLY = sweep * 0.22;
      tForeL = 0.42;
      tTorsoX = scrubbingSpot ? -0.14 : -0.09;
      tTorsoY = sweep * 0.14;
      tHeadX = -0.2;
      tHeadY = sweep * 0.16;
    } else if (act.task === 'wipe') {
      if (!walking) {
        const rub = time * (scrubbingSpot ? 7.2 : 6.0) + act.phase;
        tArmR = 1.12 + Math.sin(rub) * 0.22;
        tArmRY = Math.cos(rub) * 0.26;
        tForeR = 0.38 + Math.cos(rub) * 0.22;
        tArmL = 0.3;
        tForeL = 0.36;
        tTorsoX = -0.08;
        tTorsoY = Math.sin(rub * 0.5) * 0.09;
        tHeadX = -0.08;
        tHeadY = Math.sin(t * 0.9) * 0.14;
      } else {
        tArmR = 0.44 + sinS * 0.14;
        tForeR = 0.46;
        tArmL = -sinS * 0.34 + 0.12;
        tForeL = 0.34 + Math.max(0, -sinS) * 0.18;
        tTorsoX = -0.03;
        tHeadY = Math.sin(t * 0.7) * 0.15;
      }
    } else if (act.task === 'tally') {
      tArmL = 0.52;
      tForeL = 0.82;
      if (!walking) {
        const write = Math.sin(time * 6.4 + act.phase);
        tArmR = 0.52;
        tForeR = 0.82 + write * 0.12;
        tTorsoX = -0.04;
        tHeadX = -0.22 + Math.sin(t * 1.3) * 0.08;
        tHeadY = Math.sin(t * 1.0) * 0.32;
      } else {
        tArmR = 0.28 + sinS * 0.18;
        tForeR = 0.38;
        tHeadX = -0.04;
        tHeadY = Math.sin(t * 0.8) * 0.16;
      }
    } else if (act.task === 'captain') {
      if (!walking) {
        const pointPhase = Math.sin(t * 0.85);
        if (pointPhase > 0.2) {
          tArmR = 1.12 + Math.sin(t * 2.2) * 0.1;
          tForeR = 0.26;
        } else {
          tArmR = 0.16;
          tForeR = 0.34;
        }
        tArmL = 0.14;
        tForeL = 0.34;
        tTorsoX = -0.02;
        tHeadY = Math.sin(t * 0.9) * 0.44;
      } else {
        tArmL = -sinS * (climbing ? 0.28 : 0.38) + 0.14;
        tArmR = sinS * (climbing ? 0.28 : 0.38) + 0.14;
        tForeL = 0.36 + Math.max(0, -sinS) * 0.18;
        tForeR = 0.36 + Math.max(0, sinS) * 0.18;
        tTorsoX = climbing ? (climbDir > 0 ? -0.1 : 0.03) : -0.03;
        tHeadX = climbing ? (climbDir > 0 ? 0.08 : -0.14) : 0;
        tHeadY = climbing ? Math.sin(t * 0.5) * 0.12 : Math.sin(t * 0.85) * 0.24;
      }
    } else if (act.task === 'guard' || act.task === 'patrol') {
      if (walking) {
        tArmL = -sinS * 0.38 + 0.12;
        tArmR = sinS * 0.38 + 0.12;
        tForeL = 0.34 + Math.max(0, -sinS) * 0.2;
        tForeR = 0.34 + Math.max(0, sinS) * 0.2;
        tTorsoX = climbing ? (climbDir > 0 ? -0.09 : 0.03) : -0.03;
        tHeadY = Math.sin(t * 0.9) * 0.22;
      } else {
        tArmL = 0.12;
        tArmR = 0.12;
        tForeL = 0.3;
        tForeR = 0.3;
        tHeadY = Math.sin(t * 1.05) * 0.42;
      }
    } else if (act.task === 'observe') {
      tArmL = 0.44;
      tArmR = 0.44;
      tForeL = 0.52;
      tForeR = 0.52;
      tHeadY = Math.sin(t * 0.75) * 0.42;
      tTorsoZ = Math.sin(t * 1.2) * 0.02;
    } else if (act.task === 'engineer') {
      if (walking) {
        tArmL = -sinS * 0.38 + 0.14;
        tArmR = sinS * 0.38 + 0.14;
        tForeL = 0.36 + Math.max(0, -sinS) * 0.16;
        tForeR = 0.36 + Math.max(0, sinS) * 0.16;
        tTorsoX = -0.03;
        tHeadY = Math.sin(t * 0.8) * 0.2;
      } else if (engOrderTimer > 0) {
        if (engOrderDir > 0) {
          tArmR = 2.02;
          tForeR = 0.22;
          tArmL = 0.34;
          tForeL = 0.42;
          tTorsoX = -0.08;
          tHeadX = 0.16;
          tHeadY = -0.05;
        } else {
          tArmR = 0.62;
          tForeR = 0.58;
          tArmL = 0.32;
          tForeL = 0.44;
          tTorsoX = -0.15;
          tHeadX = -0.2;
          tHeadY = -0.05;
        }
      } else {
        const checkOsc = Math.sin(t * 2.4);
        tArmL = 0.48 + checkOsc * 0.12;
        tArmR = 0.58 - checkOsc * 0.14;
        tForeL = 0.52;
        tForeR = 0.56;
        tTorsoX = -0.06;
        tHeadX = -0.1;
        tHeadY = Math.sin(t * 0.85) * 0.36;
      }
    }

    act.torso.rotation.x += (tTorsoX - act.torso.rotation.x) * lerpK;
    act.torso.rotation.y += (tTorsoY - act.torso.rotation.y) * lerpK;
    act.torso.rotation.z += (tTorsoZ - act.torso.rotation.z) * lerpK;
    act.head.rotation.x += (tHeadX - act.head.rotation.x) * lerpK;
    act.head.rotation.y += (tHeadY - act.head.rotation.y) * lerpK;

    if (useSteerIK && act.wheelPos) {
      // Exact Zero-GC 2-Bone Arm IK locking Helmsman's hands physically onto spinning Steering Wheel Rim!
      _ikRootM.makeRotationFromEuler(act.root.rotation).setPosition(act.root.position);
      _ikTorsoM.makeRotationFromEuler(act.torso.rotation).setPosition(act.torso.position);
      _ikTorsoInvM.multiplyMatrices(_ikRootM, _ikTorsoM).invert();

      const wx = act.wheelPos[0];
      const wy = act.wheelPos[1];
      const wz = act.wheelPos[2];
      const wr = act.wheelRadius ?? 0.4;

      // Wheel spins around +Z with helmYaw; lock hands onto rim with smooth hand-over-hand re-grip during deep turns
      const span = 1.28; // +-0.64 rad before re-gripping along rim
      const localL = Math.abs(helmYaw) <= 0.64 ? helmYaw : (((helmYaw + 0.64) % span) + span) % span - 0.64;
      const localR =
        Math.abs(helmYaw) <= 0.64
          ? helmYaw
          : (((helmYaw + span * 0.5 + 0.64) % span) + span) % span - 0.64;

      const goalAngL = Math.PI + localL;
      const goalAngR = localR;
      const prevL = act.gripPhaseL ?? Math.PI;
      const prevR = act.gripPhaseR ?? 0;
      const stepL = wrapAngleRad(goalAngL - prevL);
      const stepR = wrapAngleRad(goalAngR - prevR);
      const smK = Math.min(1, safeDt * 18);
      const curAngL = prevL + stepL * smK;
      const curAngR = prevR + stepR * smK;
      act.gripPhaseL = curAngL;
      act.gripPhaseR = curAngR;

      // Subtle re-grip lift off the wheel surface while shifting hand position
      const liftL = Math.min(0.06, Math.max(0, Math.abs(stepL) - 0.25) * 0.08);
      const liftR = Math.min(0.06, Math.max(0, Math.abs(stepR) - 0.25) * 0.08);

      // Default targets: exact 3D points on the rotating mahogany wheel rim
      let lx = wx + Math.cos(curAngL) * wr;
      let ly = wy + Math.sin(curAngL) * wr;
      let lz = wz + liftL;
      let rx = wx + Math.cos(curAngR) * wr;
      let ry = wy + Math.sin(curAngR) * wr;
      let rz = wz + liftR;

      // Interactive Bridge Control Reaches while staying engaged at helm!
      if (hornTimer > 0) {
        lx = -0.62;
        ly = 12.16;
        lz = 12.48;
      } else if (throttleTimer > 0) {
        lx = -0.65;
        ly = 12.45;
        lz = 12.45;
      }
      if (vhfTimer > 0) {
        // Bring right hand + VHF radio up near right ear
        rx = act.root.position.x + 0.16;
        ry = 12.56;
        rz = act.root.position.z - 0.16;
      } else if (engOrderTimer > 0) {
        rx = 0.64;
        ry = 12.52;
        rz = 13.06;
      }

      solveArmIK(act.armL, act.forearmL, -0.255, lx, ly, lz, _ikTorsoInvM);
      solveArmIK(act.armR, act.forearmR, 0.255, rx, ry, rz, _ikTorsoInvM);
    } else {
      act.armL.rotation.x += (tArmL - act.armL.rotation.x) * lerpK;
      act.armR.rotation.x += (tArmR - act.armR.rotation.x) * lerpK;
      act.armL.rotation.y += (tArmLY - act.armL.rotation.y) * lerpK;
      act.armR.rotation.y += (tArmRY - act.armR.rotation.y) * lerpK;
      act.armL.rotation.z += (tArmLZ - act.armL.rotation.z) * lerpK;
      act.armR.rotation.z += (tArmRZ - act.armR.rotation.z) * lerpK;
      act.forearmL.rotation.x += (tForeL - act.forearmL.rotation.x) * lerpK;
      act.forearmR.rotation.x += (tForeR - act.forearmR.rotation.x) * lerpK;
    }
  }
}

function buildAIContainerUnit(mat: THREE.Material, dark: THREE.Material, castShadow: boolean): THREE.Group {
  const cg = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(2.85, 2.6, 6.4), mat);
  body.castShadow = castShadow;
  body.receiveShadow = true;
  cg.add(body);
  // Corner twistlock castings for crisp realism
  for (const cx of [-1.36, 1.36]) {
    for (const cz of [-3.1, 3.1]) {
      const lock = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.16, 0.18), dark);
      lock.position.set(cx, -1.24, cz);
      cg.add(lock);
    }
  }
  return cg;
}

export function createDetailedAIVessel(
  shipClass: 'cargo' | 'coaster' | 'passenger',
  idx: number,
  aiContMats: THREE.MeshStandardMaterial[],
  tex: ProceduralTextures,
  timeU: { value: number },
  isSoftwareGl: boolean,
  maxAniso = 4
): Omit<
  AIVessel,
  | 'id'
  | 'fromPortId'
  | 'toPortId'
  | 'z'
  | 'x'
  | 'psi'
  | 'speed'
  | 'maxSpeed'
  | 'dwell'
  | 'laneBias'
  | 'overtakeOffset'
  | 'dockState'
  | 'berthPortId'
  | 'berthIdx'
  | 'berthZ'
  | 'opMode'
  | 'opTimer'
  | 'opDuration'
  | 'opSlotIdx'
  | 'opCyclesLeft'
  | 'opSwapped'
> {
  const g = new THREE.Group();
  const isCargo = shipClass === 'cargo';
  const len = isCargo ? 78 : shipClass === 'passenger' ? 64 : 60;
  const wid = isCargo ? 14.8 : shipClass === 'passenger' ? 12.6 : 12.0;
  const liv = AI_LIVERIES[idx % AI_LIVERIES.length];

  const white = M(0xf6f8fa, { roughness: 0.38, metalness: 0.22 });
  const steel = M(0xb8c4ce, { metalness: 0.8, roughness: 0.25 });
  const dark = M(0x20262c);
  const red = M(0xc82a24, { roughness: 0.42 });
  const goldM = M(0xe6b840, { metalness: 0.78, roughness: 0.24 });
  const accentM = M(liv.accent, { roughness: 0.38, metalness: 0.26 });
  const orange = M(0xff6b1a, { roughness: 0.38 });
  const yel = M(0xf4b926, { roughness: 0.4 });
  const winM = M(0x7fd4ff, { roughness: 0.14, metalness: 0.34 });
  const glassM = new THREE.MeshStandardMaterial({
    color: 0xbef0ff,
    transparent: true,
    opacity: 0.13,
    roughness: 0.06,
    metalness: 0.18,
    depthWrite: false,
  });

  const add = (m: THREE.Object3D, x: number, y: number, z: number, par: THREE.Object3D = g) => {
    m.position.set(x, y, z);
    if ('castShadow' in m) {
      (m as THREE.Mesh).castShadow = !isSoftwareGl;
      (m as THREE.Mesh).receiveShadow = true;
    }
    par.add(m);
    return m;
  };
  const bx = (w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material, par: THREE.Object3D = g) =>
    add(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat), x, y, z, par);

  // 1. Larger Multi-Color Sculpted Hull + Bulbous Bow + Twin Rub Rails
  const hullDepth = isCargo ? 7.4 : shipClass === 'coaster' ? 6.2 : 5.6;
  const s = new THREE.Shape();
  s.moveTo(-wid / 2, -len * 0.36);
  s.lineTo(wid / 2, -len * 0.36);
  s.lineTo(wid / 2, len * 0.15);
  s.quadraticCurveTo(wid * 0.45, len * 0.45, 0, len * 0.62);
  s.quadraticCurveTo(-wid * 0.45, len * 0.45, -wid / 2, len * 0.15);
  s.lineTo(-wid / 2, -len * 0.36);

  const hg = new THREE.ExtrudeGeometry(s, {
    depth: hullDepth,
    steps: 24,
    bevelEnabled: true,
    bevelThickness: 0.12,
    bevelSize: 0.12,
    bevelSegments: 2,
    curveSegments: 24,
  });
  hg.rotateX(-Math.PI / 2);
  hg.translate(0, -0.12, 0);
  {
    const P = hg.attributes.position;
    const N = hg.attributes.normal;
    const C = new Float32Array(P.count * 3);
    const col = new THREE.Color();
    const redBottomY = hullDepth * 0.45;
    const whiteBootY = hullDepth * 0.54;
    for (let i = 0; i < P.count; i++) {
      const ny = N.getY(i);
      const y = P.getY(i);
      col.setHex(
        ny > 0.78
          ? liv.deck
          : ny < -0.78 || y < redBottomY
          ? 0xb42620
          : y < whiteBootY
          ? 0xf8fafc
          : y > hullDepth * 0.9
          ? liv.accent
          : liv.hull
      );
      C[i * 3] = col.r;
      C[i * 3 + 1] = col.g;
      C[i * 3 + 2] = col.b;
    }
    hg.setAttribute('color', new THREE.BufferAttribute(C, 3));
  }
  const hullMesh = new THREE.Mesh(hg, M(0xffffff, { vertexColors: true, roughness: 0.36, metalness: 0.36 }));
  hullMesh.position.y = -3.4;
  hullMesh.castShadow = !isSoftwareGl;
  hullMesh.receiveShadow = true;
  g.add(hullMesh);

  const deckY = hullDepth - 3.4;

  // Bulbous bow + twin hull rub rails
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(1.4, 12, 10), red);
  bulb.scale.set(0.85, 0.85, 1.85);
  add(bulb, 0, -1.8, -len * 0.61);
  for (const side of [-1, 1]) {
    bx(0.22, 0.24, len * 0.52, side * (wid * 0.5 + 0.04), deckY - 0.65, len * 0.09, dark);
    bx(0.18, 0.18, len * 0.52, side * (wid * 0.5 + 0.02), 0.7, len * 0.09, white);
  }

  // Smooth Procedural FBM Propeller Wake & White Spray Foam (Zero Pixelation / Zero Additive Glow)
  const wakeGeo = new THREE.PlaneGeometry(wid * 2.25, len * 1.25, 14, 32);
  wakeGeo.rotateX(-Math.PI / 2);
  wakeGeo.translate(0, 0.12, len * 0.36 + len * 0.625);
  const { mat: wakeMat, uniforms: wakeUniforms } = createPropWakeShaderMaterial(timeU);
  const wakeMesh = new THREE.Mesh(wakeGeo, wakeMat);
  wakeMesh.renderOrder = 2;
  wakeMesh.frustumCulled = false;
  g.add(wakeMesh);

  const AI_PF = 48;
  const propSprayPos = new Float32Array(AI_PF * 3);
  const propSprayGeo = new THREE.BufferGeometry();
  for (let p = 0; p < AI_PF; p++) {
    propSprayPos[p * 3] = (Math.random() - 0.5) * 1.8;
    propSprayPos[p * 3 + 1] = 0.08 + Math.random() * 0.2;
    propSprayPos[p * 3 + 2] = len * 0.36 + Math.random() * 14;
  }
  propSprayGeo.setAttribute('position', new THREE.BufferAttribute(propSprayPos, 3));
  const propSpray = new THREE.Points(
    propSprayGeo,
    new THREE.PointsMaterial({
      map: tex.foamPuff,
      color: 0xf4fcff,
      size: 0.62,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
      blending: THREE.NormalBlending,
      sizeAttenuation: true,
    })
  );
  propSpray.frustumCulled = false;
  g.add(propSpray);

  // 2. Bow Anchor Windlass, Twin Hawse Anchors, Foremast & Flag + Helipad
  bx(2.4, 0.6, 1.4, 0, deckY + 0.3, -len * 0.42, yel);
  for (const sSide of [-1, 1]) {
    bx(0.22, 1.15, 0.22, sSide * (wid * 0.31), deckY - 1.25, -len * 0.44, dark);
    bx(0.85, 0.22, 0.25, sSide * (wid * 0.31), deckY - 1.75, -len * 0.44, red);
  }
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, 9.2, 8), steel);
  add(mast, 0, deckY + 4.6, -len * 0.39);
  bx(1.8, 0.08, 0.08, 0, deckY + 7.2, -len * 0.39, steel);
  const aiFlagTex = tex.worldFlags.length > 0 ? tex.worldFlags[idx % tex.worldFlags.length] : tex.bdFlag;
  const aiFlagGeo = new THREE.PlaneGeometry(3.2, 2.0, 16, 8);
  const aiFlagBase = new Float32Array(aiFlagGeo.attributes.position.array);
  const aiFlagGroup = new THREE.Group();
  aiFlagGroup.position.set(0, deckY + 8.1, -len * 0.39);
  g.add(aiFlagGroup);
  const flagM = new THREE.Mesh(
    aiFlagGeo,
    new THREE.MeshStandardMaterial({ map: aiFlagTex, side: THREE.DoubleSide, roughness: 0.7 })
  );
  flagM.position.set(1.6, 0, 0);
  aiFlagGroup.add(flagM);

  if (isCargo) {
    const hPad = new THREE.Mesh(
      new THREE.CircleGeometry(3.2, 36),
      new THREE.MeshStandardMaterial({
        map: tex.helipad,
        transparent: true,
        roughness: 0.7,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    );
    hPad.rotation.x = -Math.PI / 2;
    add(hPad, 0, deckY + 0.04, -len * 0.31);
  }

  // Side deck railings & stern rail (spaced aft cleanly behind rear perimeter walkway)
  for (const side of [-1, 1]) {
    bx(0.08, 0.9, len * 0.6, side * (wid * 0.48), deckY + 0.45, -len * 0.04, white);
  }
  bx(wid * 0.94, 0.9, 0.08, 0, deckY + 0.45, len * 0.365, white);

  // 3. Multi-Tier Superstructure with See-Through Glass Wheelhouse, Captain Steering & Crew Watchers
  const brZ = len * 0.22;
  const brW = wid * 0.76;
  const brD = len * 0.21;
  const tierH = isCargo ? 3.1 : 2.6;
  const tiers = 3;
  const crewActors: CrewActor[] = [];

  for (let t = 0; t < tiers - 1; t++) {
    const yMid = deckY + tierH * (t + 0.5);
    const wScale = 1 - t * 0.06;
    bx(brW * wScale, tierH, brD * (1 - t * 0.05), 0, yMid, brZ, white);
    bx(brW * wScale + 0.14, 0.32, brD * (1 - t * 0.05) + 0.14, 0, deckY + tierH * (t + 1) - 0.14, brZ, accentM);
    bx(brW * wScale + 0.08, tierH * 0.52, brD * (1 - t * 0.05) - 0.6, 0, yMid + 0.22, brZ, winM);
    bx(brW * wScale * 0.88, tierH * 0.55, 0.18, 0, yMid + 0.22, brZ - brD * (1 - t * 0.05) * 0.5 - 0.04, winM);
  }

  const topT = tiers - 1;
  const topFloorY = deckY + tierH * topT;
  const topW = brW * (1 - topT * 0.06);
  const topD = brD * (1 - topT * 0.05);
  // Generous 4.05m bridge height -> ~3.08m clear headroom so captains NEVER clip ceiling
  const bridgeH = 4.05;
  const roofY = topFloorY + bridgeH;
  const bridgeFloorY = topFloorY + 0.66;

  bx(topW, 0.66, topD, 0, topFloorY + 0.33, brZ, white);
  bx(topW + 0.16, 0.22, topD + 0.16, 0, topFloorY + 0.58, brZ, accentM);
  bx(topW + 0.4, 0.32, topD + 0.4, 0, roofY - 0.16, brZ, white);
  // Bridge sun-visor brow over wheelhouse front
  const visor = bx(topW + 0.35, 0.14, 0.95, 0, roofY - 0.32, brZ - topD * 0.52, white);
  visor.rotation.x = 0.22;

  // Exterior 3-Floor Steel Staircase on Port-Aft Side so AI Master climbs cleanly between Decks & 3F Bridge!
  const stairX = -brW * 0.5 - 0.65;
  const midDeckY = deckY + tierH;
  const stairTopZ = brZ - topD * 0.22;
  const stairMidZ = brZ + 1.1;
  const stairBotZ = brZ - 2.6;
  const buildAIStepRun = (zA: number, yA: number, zB: number, yB: number, steps: number) => {
    for (let st = 0; st < steps; st++) {
      const f = (st + 0.5) / steps;
      bx(0.86, 0.08, 0.34, stairX, yA + (yB - yA) * f, zA + (zB - zA) * f, dark);
    }
    const rLen = Math.hypot(zB - zA, yB - yA);
    const rAng = Math.atan2(yB - yA, zB - zA);
    for (const rx of [stairX - 0.42, stairX + 0.42]) {
      const rail = bx(0.06, 0.06, rLen, rx, (yA + yB) * 0.5 + 0.72, (zA + zB) * 0.5, steel);
      rail.rotation.x = -rAng;
    }
  };
  buildAIStepRun(stairBotZ, deckY, stairMidZ, midDeckY, 8);
  bx(1.15, 0.14, 1.4, stairX, midDeckY - 0.06, stairMidZ + 0.45, steel);
  buildAIStepRun(stairMidZ, midDeckY, stairTopZ, bridgeFloorY, 8);

  // Unique Illuminated Bridge-Top Front Billboard (Vessel + Company Name) for Approaching Identity
  const aiShipName = AI_SHIP_NAMES[idx % AI_SHIP_NAMES.length];
  const aiCompanyName = AI_COMPANY_NAMES[idx % AI_COMPANY_NAMES.length];
  const aiAccentHexStr = '#' + liv.accent.toString(16).padStart(6, '0');
  const aiHullHexStr = '#' + liv.hull.toString(16).padStart(6, '0');
  const aiBoardW = Math.min(8.6, topW * 0.94);
  const aiBillboard = makeShipNameBillboard(`${aiShipName} · ${aiCompanyName}`, aiBoardW, 1.18, aiHullHexStr, aiAccentHexStr, maxAniso);
  aiBillboard.position.set(0, roofY + 0.92, brZ - topD * 0.44);
  g.add(aiBillboard);
  for (const px of [-aiBoardW * 0.36, aiBoardW * 0.36]) {
    add(new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.98, 8), steel), px, roofY + 0.44, brZ - topD * 0.44);
  }
  {
    const hc = document.createElement('canvas');
    hc.width = 1024;
    hc.height = 256;
    const hg2 = hc.getContext('2d')!;
    hg2.imageSmoothingEnabled = true;
    hg2.imageSmoothingQuality = 'high';
    hg2.lineJoin = 'round';
    hg2.font = '900 84px "Noto Sans Bengali", system-ui, sans-serif';
    hg2.textAlign = 'center';
    hg2.fillStyle = 'rgba(0,0,0,0.65)';
    hg2.fillText(aiShipName, 516, 108);
    hg2.strokeStyle = '#071424';
    hg2.lineWidth = 8;
    hg2.strokeText(aiShipName, 512, 102);
    hg2.fillStyle = '#ffffff';
    hg2.fillText(aiShipName, 512, 102);
    hg2.font = 'bold 48px system-ui, sans-serif';
    hg2.strokeStyle = '#071424';
    hg2.lineWidth = 5;
    hg2.strokeText(aiCompanyName, 512, 194);
    hg2.fillStyle = '#9be7ff';
    hg2.fillText(aiCompanyName, 512, 194);
    const htx = new THREE.CanvasTexture(hc);
    htx.colorSpace = THREE.SRGBColorSpace;
    htx.generateMipmaps = true;
    htx.minFilter = THREE.LinearMipmapLinearFilter;
    htx.magFilter = THREE.LinearFilter;
    htx.anisotropy = maxAniso;
    htx.needsUpdate = true;
    const hMat = new THREE.MeshBasicMaterial({ map: htx, transparent: true, toneMapped: false });
    for (const sSide of [1, -1]) {
      const hm = new THREE.Mesh(new THREE.PlaneGeometry(11.8, 2.2), hMat);
      hm.position.set(sSide * (wid * 0.5 + 0.14), deckY - 1.35, len * 0.04);
      hm.rotation.y = (sSide * Math.PI) / 2;
      g.add(hm);
    }
  }
  const glassH = bridgeH - 0.98;
  const glassY = bridgeFloorY + glassH * 0.5;
  bx(topW, bridgeH - 0.66, 0.36, 0, bridgeFloorY + (bridgeH - 0.66) / 2, brZ + topD * 0.5 - 0.18, white);
  bx(topW - 0.7, 0.08, topD - 0.7, 0, roofY - 0.34, brZ, new THREE.MeshBasicMaterial({ color: 0xfff2cf }));
  for (const cx of [-topW * 0.47, 0, topW * 0.47]) {
    bx(0.18, bridgeH - 0.66, 0.18, cx, bridgeFloorY + (bridgeH - 0.66) / 2, brZ - topD * 0.47, white);
  }
  for (const sx of [-1, 1]) {
    bx(0.18, bridgeH - 0.66, 0.18, sx * topW * 0.47, bridgeFloorY + (bridgeH - 0.66) / 2, brZ + topD * 0.46, white);
    if (sx > 0) {
      bx(0.05, glassH, topD - 0.5, sx * topW * 0.48, glassY, brZ, glassM);
    } else {
      // Leave wide open side doorway at stairTopZ so AI Captain never clips glass wall when using exterior stair!
      const doorHalfW = 0.86;
      const rearSpan = Math.max(0.4, (brZ + topD * 0.46) - (stairTopZ + doorHalfW));
      const rearCenterZ = brZ + topD * 0.46 - rearSpan * 0.5;
      const foreSpan = Math.max(0.4, (stairTopZ - doorHalfW) - (brZ - topD * 0.46));
      const foreCenterZ = brZ - topD * 0.46 + foreSpan * 0.5;
      bx(0.05, glassH, rearSpan, sx * topW * 0.48, glassY, rearCenterZ, glassM);
      bx(0.05, glassH, foreSpan, sx * topW * 0.48, glassY, foreCenterZ, glassM);
      // Grating platform bridging exterior stair top landing flush into the open bridge doorway
      const wingW = Math.abs(stairX - (-topW * 0.46)) + 0.6;
      bx(wingW, 0.14, 1.5, (stairX - topW * 0.46) * 0.5, bridgeFloorY - 0.07, stairTopZ, steel);
    }
  }
  bx(topW - 0.4, glassH, 0.05, 0, glassY, brZ - topD * 0.48, glassM);

  // Helm Console + Spinning Brass Ship Wheel + Captain Driving Clearly Visible in Tall 3F Glass Wheelhouse!
  const helmZ = brZ - topD * 0.24;
  bx(topW * 0.7, 0.72, 0.74, 0, bridgeFloorY + 0.36, helmZ - 0.45, dark);
  bx(1.02, 0.28, 0.12, -1.1, bridgeFloorY + 0.8, helmZ - 0.42, new THREE.MeshBasicMaterial({ color: 0x5ce1ff }));
  bx(1.02, 0.28, 0.12, 1.1, bridgeFloorY + 0.8, helmZ - 0.42, new THREE.MeshBasicMaterial({ color: 0x52f79c }));

  const helmWheel = new THREE.Group();
  helmWheel.position.set(0, bridgeFloorY + 1.02, helmZ - 0.05);
  g.add(helmWheel);
  helmWheel.add(new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.052, 8, 18), M(0x7a3e16, { roughness: 0.45 })));
  for (let sp = 0; sp < 4; sp++) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.048, 0.048), goldM);
    spoke.rotation.z = (sp * Math.PI) / 4;
    helmWheel.add(spoke);
  }

  const aiCaptain = buildCrewActor({
    task: 'steer',
    shirtHex: 0x15395b,
    pantHex: 0x1a222b,
    hatType: 'captain',
    stationary: true,
    phase: idx * 0.7,
    wheelPos: [0, bridgeFloorY + 1.02, helmZ - 0.05],
    wheelRadius: 0.44,
  });
  aiCaptain.root.position.set(0, bridgeFloorY, helmZ + 0.32);
  g.add(aiCaptain.root);
  crewActors.push(aiCaptain);

  // Shared collision-free deck walkway & clear fore/aft aisle coordinates for every AI crew member
  const walkX = shipClass === 'passenger' ? wid * 0.455 : wid * 0.435;
  const aiForeZ = shipClass === 'passenger' ? -len * 0.27 : isCargo ? -len * 0.25 : -len * 0.295;
  const aiAftZ = len * 0.342;

  // AI Ship Master patrolling 3F Wheelhouse <-> Open Side Door <-> Exterior Stairs <-> Clear Outer Walkways!
  const capXSide = topW * 0.28;
  const capZFront = helmZ + 1.45;
  const bridgeCaptain = buildCrewActor({
    task: 'captain',
    shirtHex: 0xf4f8fc,
    pantHex: 0x1b2736,
    hatType: 'captain',
    waypoints: [
      [-capXSide, bridgeFloorY, stairTopZ],
      [-capXSide, bridgeFloorY, capZFront],
      [capXSide, bridgeFloorY, capZFront],
      [-capXSide, bridgeFloorY, capZFront],
      [-capXSide, bridgeFloorY, stairTopZ],
      [stairX, bridgeFloorY, stairTopZ],
      [stairX, midDeckY, stairMidZ],
      [stairX, deckY, stairBotZ],
      [-walkX, deckY, stairBotZ],
      [-walkX, deckY, aiForeZ],
      [walkX, deckY, aiForeZ],
      [walkX, deckY, aiAftZ],
      [-walkX, deckY, aiAftZ],
      [-walkX, deckY, stairBotZ],
      [stairX, deckY, stairBotZ],
      [stairX, midDeckY, stairMidZ],
      [stairX, bridgeFloorY, stairTopZ],
    ],
    speed: 0.26,
    phase: idx * 1.1,
    baseRotY: 0,
  });
  g.add(bridgeCaptain.root);
  crewActors.push(bridgeCaptain);

  // Full-Ship Deck Mopper + Grime Spots strictly along clear Foredeck, Outer Walkways & Aft Superstructure Clearance
  const aiDirtSpots = makeDeckDirtSpots(g, [
    [-1.6, deckY + 0.025, aiForeZ],
    [1.6, deckY + 0.025, aiForeZ],
    [walkX, deckY + 0.025, 0],
    [0, deckY + 0.025, aiAftZ],
    [-walkX, deckY + 0.025, 0],
  ]);
  const aiBucket = makeDeckWashBucket();
  aiBucket.position.set(shipClass === 'passenger' ? -2.2 : -2.6, deckY, aiForeZ - 1.3);
  g.add(aiBucket);
  const aiMopper = buildCrewActor({
    task: 'mop',
    shirtHex: 0x26658c,
    pantHex: 0x1c242e,
    hatType: 'cap',
    safetyVest: true,
    waypoints: [
      [-walkX, deckY, aiForeZ],
      [walkX, deckY, aiForeZ],
      [walkX, deckY, 0],
      [walkX, deckY, aiAftZ],
      [-walkX, deckY, aiAftZ],
      [-walkX, deckY, 0],
    ],
    speed: 0.28,
    phase: idx * 0.9 + 0.4,
    dirtSpots: aiDirtSpots,
  });
  g.add(aiMopper.root);
  crewActors.push(aiMopper);

  // External Bridge Wing Balconies outside wheelhouse walls (zero interior clipping) + Port/Starboard Nav Lights
  const aiWingExt = Math.max(0.9, (wid * 0.98 - topW) * 0.5);
  const aiWingZ = brZ - brD * 0.28;
  for (const sSide of [-1, 1]) {
    const wxCenter = sSide * (topW * 0.5 + aiWingExt * 0.5);
    bx(aiWingExt, 0.24, 2.5, wxCenter, bridgeFloorY - 0.14, aiWingZ, white);
    bx(0.1, 0.88, 2.5, sSide * (topW * 0.5 + aiWingExt - 0.06), bridgeFloorY + 0.44, aiWingZ, steel);
    bx(aiWingExt, 0.88, 0.1, wxCenter, bridgeFloorY + 0.44, aiWingZ - 1.2, steel);
    bx(aiWingExt, 0.88, 0.1, wxCenter, bridgeFloorY + 0.44, aiWingZ + 1.2, steel);
  }
  add(new THREE.Mesh(new THREE.SphereGeometry(0.24), new THREE.MeshBasicMaterial({ color: 0xff2828 })), -wid * 0.49, bridgeFloorY + 1.05, aiWingZ);
  add(new THREE.Mesh(new THREE.SphereGeometry(0.24), new THREE.MeshBasicMaterial({ color: 0x30ff70 })), wid * 0.49, bridgeFloorY + 1.05, aiWingZ);

  // Twin white radar domes + spinning radar scanner on roof
  for (const dx of [-brW * 0.28, brW * 0.28]) {
    const dm = new THREE.Mesh(new THREE.SphereGeometry(0.75, 14, 12), white);
    dm.scale.set(1.05, 0.82, 1.05);
    add(dm, dx, roofY + 0.58, brZ - brD * 0.2);
  }
  const radarMast = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, 4.2, 10), steel);
  add(radarMast, 0, roofY + 2.1, brZ - brD * 0.15);
  const radar = new THREE.Group();
  radar.position.set(0, roofY + 4.25, brZ - brD * 0.15);
  g.add(radar);
  bx(2.5, 0.16, 0.26, 0, 0, 0, white, radar);

  // Lifeboats mounted cleanly on steel davit arms & deck cradle chocks
  for (const sSide of [-1, 1]) {
    const lbX = sSide * (brW * 0.52 + 0.58);
    const lbY = deckY + tierH + 0.62;
    const lb = new THREE.Mesh(new THREE.SphereGeometry(0.82, 14, 10), orange);
    lb.scale.set(0.92, 0.65, 3.0);
    add(lb, lbX, lbY, brZ);
    for (const bzOff of [-1.45, 1.45]) {
      bx(0.14, 1.35, 0.14, lbX, deckY + tierH - 0.1, brZ + bzOff, steel);
      bx(0.95, 0.16, 0.16, lbX - sSide * 0.42, deckY + tierH + 0.52, brZ + bzOff, steel);
    }
  }

  // Painted Funnel with Gold Band & Twin Exhaust Pipes
  const funM = M(liv.funnel, { roughness: 0.4 });
  const funZ = brZ + brD * 0.36;
  add(new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.42, 3.6, 18), funM), 0, roofY + 1.8, funZ);
  add(new THREE.Mesh(new THREE.CylinderGeometry(1.28, 1.28, 0.7, 18), dark), 0, roofY + 3.7, funZ);
  add(new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.3, 0.48, 18), goldM), 0, roofY + 2.7, funZ);
  add(new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.9, 10), steel), -0.4, roofY + 4.2, funZ);
  add(new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.9, 10), steel), 0.4, roofY + 4.2, funZ);

  // 4. Toggleable Corrugated Containers + Animated Shipboard Deck Crane + Seated Crew Watchers!
  const containers: THREE.Group[] = [];
  let shipCraneArm: THREE.Group | undefined;
  let shipCraneHook: THREE.Group | undefined;
  let shipCraneCarry: THREE.Group | undefined;

  if (isCargo || shipClass === 'coaster') {
    // Shipboard Revolving Deck Crane
    const cranePedZ = isCargo ? -len * 0.19 : -len * 0.22;
    const cranePedX = isCargo ? 0 : -wid * 0.24;
    add(new THREE.Mesh(new THREE.CylinderGeometry(0.85, 1.05, 4.4, 12), yel), cranePedX, deckY + 2.2, cranePedZ);
    shipCraneArm = new THREE.Group();
    shipCraneArm.position.set(cranePedX, deckY + 4.4, cranePedZ);
    g.add(shipCraneArm);
    bx(1.8, 2.0, 2.2, 0, 1.0, 0, orange, shipCraneArm);
    const boomLen = isCargo ? 13.5 : 10.5;
    const boom = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.65, boomLen), yel);
    boom.position.set(0, 3.6, boomLen * 0.38);
    boom.rotation.x = -0.38;
    shipCraneArm.add(boom);

    shipCraneHook = new THREE.Group();
    shipCraneHook.position.set(0, 5.6, boomLen * 0.72);
    shipCraneArm.add(shipCraneHook);
    const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 3.8, 6), dark);
    wire.position.set(0, -1.9, 0);
    shipCraneHook.add(wire);
    bx(1.4, 0.28, 3.2, 0, -3.85, 0, yel, shipCraneHook);

    shipCraneCarry = buildAIContainerUnit(aiContMats[idx % aiContMats.length], dark, !isSoftwareGl);
    shipCraneCarry.position.set(0, -5.25, 0);
    shipCraneCarry.visible = false;
    shipCraneHook.add(shipCraneCarry);
  }

  if (isCargo) {
    // 12 Individual Container Slots (9 base + 3 stacked on upper tier)
    const slots: [number, number, number][] = [];
    for (const cz of [-9.5, -2.0, 5.5]) {
      for (const cx of [-3.9, 0, 3.9]) slots.push([cx, 0, cz]);
    }
    for (const cx of [-3.9, 0, 3.9]) slots.push([cx, 1, -2.0]);

    slots.forEach(([cx, tier, cz], sIdx) => {
      const mat = aiContMats[(idx * 3 + sIdx * 2) % aiContMats.length];
      const box = buildAIContainerUnit(mat, dark, !isSoftwareGl);
      box.position.set(cx, deckY + 1.32 + tier * 2.64, cz);
      // Leave 2 slots empty initially so AI vessels can immediately load & unload at ports
      box.visible = sIdx < 10;
      g.add(box);
      containers.push(box);
    });

    // Observation bench on foredeck + active cargo wiper, cargo guard & seated watcher
    const bench = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.42, 0.7), M(0x8c562c));
    add(bench, 0, deckY + 0.22, -len * 0.31);

    const wiperSide = idx % 2 === 0 ? 1 : -1;
    const aiCargoDirt = makeDeckDirtSpots(g, [
      [wiperSide * walkX, deckY + 0.025, -9.5],
      [wiperSide * walkX, deckY + 0.025, -2.0],
      [wiperSide * walkX, deckY + 0.025, 5.5],
      [0, deckY + 0.025, aiForeZ],
      [-wiperSide * walkX, deckY + 0.025, -2.0],
    ]);
    const aiWiper = buildCrewActor({
      task: 'wipe',
      shirtHex: 0x2a9d8f,
      pantHex: 0x202934,
      hatType: 'hardhat',
      safetyVest: true,
      waypoints: [
        [wiperSide * walkX, deckY, aiForeZ],
        [wiperSide * walkX, deckY, -2.0],
        [wiperSide * walkX, deckY, 7.2],
        [wiperSide * walkX, deckY, aiAftZ],
        [-wiperSide * walkX, deckY, aiAftZ],
        [-wiperSide * walkX, deckY, 7.2],
        [-wiperSide * walkX, deckY, -2.0],
        [-wiperSide * walkX, deckY, aiForeZ],
        [0, deckY, aiForeZ],
      ],
      speed: 0.26,
      phase: idx * 0.8 + 1.2,
      baseRotY: wiperSide > 0 ? Math.PI / 2 : -Math.PI / 2,
      dirtSpots: aiCargoDirt,
    });
    g.add(aiWiper.root);
    crewActors.push(aiWiper);

    const guardSide = -wiperSide;
    const aiGuard = buildCrewActor({
      task: 'guard',
      shirtHex: 0x1d3557,
      pantHex: 0x1a222b,
      hatType: 'cap',
      safetyVest: true,
      waypoints: [
        [guardSide * walkX, deckY, 7.2],
        [guardSide * walkX, deckY, aiForeZ],
        [0, deckY, aiForeZ],
        [-guardSide * walkX, deckY, aiForeZ],
        [-guardSide * walkX, deckY, 7.2],
        [-guardSide * walkX, deckY, aiAftZ],
        [guardSide * walkX, deckY, aiAftZ],
      ],
      speed: 0.27,
      phase: idx * 0.6,
      baseRotY: guardSide > 0 ? -Math.PI / 2 : Math.PI / 2,
    });
    g.add(aiGuard.root);
    crewActors.push(aiGuard);

    const sitter1 = buildCrewActor({
      task: 'observe',
      pose: 'sit',
      shirtHex: 0xe76f51,
      pantHex: 0x1f2d3d,
      hatType: 'hardhat',
      stationary: true,
      phase: idx * 1.3,
      baseRotY: Math.PI / 2,
    });
    sitter1.root.position.set(-5.22, deckY + 2.66, -9.5);
    g.add(sitter1.root);
    crewActors.push(sitter1);
  } else if (shipClass === 'coaster') {
    // 6 Individual Container Slots
    const slots: [number, number][] = [];
    for (const cz of [-9.5, -2.2, 5.1]) {
      for (const cx of [-2.2, 2.2]) slots.push([cx, cz]);
    }
    slots.forEach(([cx, cz], sIdx) => {
      const mat = aiContMats[(idx * 2 + sIdx) % aiContMats.length];
      const box = buildAIContainerUnit(mat, dark, !isSoftwareGl);
      box.position.set(cx, deckY + 1.32, cz);
      box.visible = sIdx < 5;
      g.add(box);
      containers.push(box);
    });

    const coasterWiper = buildCrewActor({
      task: 'wipe',
      shirtHex: 0x2d6a4f,
      pantHex: 0x1e252e,
      hatType: 'hardhat',
      safetyVest: true,
      waypoints: [
        [walkX, deckY, -9.5],
        [walkX, deckY, -2.2],
        [walkX, deckY, 5.1],
      ],
      speed: 0.22,
      phase: idx * 0.9,
      baseRotY: Math.PI / 2,
    });
    g.add(coasterWiper.root);
    crewActors.push(coasterWiper);

    const coasterTally = buildCrewActor({
      task: 'tally',
      shirtHex: 0xf4f7fb,
      pantHex: 0x1c2530,
      hatType: 'cap',
      safetyVest: true,
      waypoints: [
        [-walkX, deckY, 5.1],
        [-walkX, deckY, -2.2],
        [-walkX, deckY, -9.5],
        [-walkX, deckY, -2.2],
      ],
      speed: 0.2,
      phase: idx * 1.1,
      baseRotY: -Math.PI / 2,
    });
    g.add(coasterTally.root);
    crewActors.push(coasterTally);
  } else {
    // Luxury Passenger Ship: Two-story promenade salon + side-stowed luggage boxes + walking & bench-seated passengers
    bx(wid * 0.76, 2.4, len * 0.36, 0, deckY + 1.2, -len * 0.08, white);
    bx(wid * 0.78, 1.05, len * 0.33, 0, deckY + 1.32, -len * 0.08, winM);
    bx(wid * 0.79, 0.28, len * 0.37, 0, deckY + 2.42, -len * 0.08, accentM);

    // 4 supply/luggage cargo boxes cleanly tucked out at port/starboard sides so foredeck center plaza is completely clear
    for (const [cx, cz, sIdx] of [
      [-3.45, -len * 0.34, 0],
      [3.45, -len * 0.34, 1],
      [-2.4, len * 0.34, 2],
      [2.4, len * 0.34, 3],
    ] as [number, number, number][]) {
      const box = buildAIContainerUnit(aiContMats[(idx + sIdx) % aiContMats.length], dark, !isSoftwareGl);
      box.scale.set(0.7, 0.78, 0.72);
      box.position.set(cx, deckY + 1.02, cz);
      box.visible = sIdx < 3;
      g.add(box);
      containers.push(box);
    }

    // Promenade bench tucked flush against salon wall so outer promenade lane (walkX = 0.455*wid) is 100% clear
    const pBench = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.42, 1.65), M(0x8c562c));
    add(pBench, -wid * 0.398, deckY + 0.22, -len * 0.08);

    const passColors = [0xe63946, 0x457b9d, 0xf4a261, 0x2a9d8f];
    const salonWiper = buildCrewActor({
      task: 'wipe',
      shirtHex: 0x3b82f6,
      pantHex: 0x1e293b,
      hatType: 'cap',
      safetyVest: true,
      waypoints: [
        [walkX, deckY, -len * 0.2],
        [walkX, deckY, len * 0.05],
      ],
      speed: 0.2,
      phase: idx * 0.7,
      baseRotY: Math.PI / 2,
    });
    g.add(salonWiper.root);
    crewActors.push(salonWiper);

    for (let pIdx = 0; pIdx < 3; pIdx++) {
      const pxSide = pIdx % 2 === 0 ? -1 : 1;
      const pax = buildCrewActor({
        task: pIdx === 1 ? 'observe' : 'patrol',
        pose: pIdx === 1 ? 'sit' : 'stand',
        shirtHex: passColors[(idx + pIdx) % passColors.length],
        pantHex: 0x222b36,
        hatType: 'none',
        stationary: pIdx === 1,
        waypoints:
          pIdx === 1
            ? undefined
            : [
                [pxSide * walkX, deckY, pIdx === 0 ? -len * 0.22 : len * 0.06],
                [pxSide * walkX, deckY, pIdx === 0 ? len * 0.06 : -len * 0.22],
              ],
        speed: 0.22 + pIdx * 0.03,
        phase: idx + pIdx * 1.4,
        baseRotY: pxSide * (Math.PI / 2),
      });
      if (pIdx === 1) {
        pax.root.position.set(-wid * 0.408, deckY + 0.46, -len * 0.08);
      }
      g.add(pax.root);
      crewActors.push(pax);
    }
  }

  // 5. Stern Propeller & Smoke Particles
  const propeller = new THREE.Group();
  propeller.position.set(0, -1.5, len * 0.37);
  g.add(propeller);
  for (let i = 0; i < 4; i++) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.22, 2.1, 0.5), goldM);
    blade.rotation.z = (i * Math.PI) / 2;
    propeller.add(blade);
  }

  const NS = 18;
  const smokePos = new Float32Array(NS * 3);
  for (let i = 0; i < NS; i++) {
    smokePos[i * 3] = (Math.random() - 0.5) * 0.6;
    smokePos[i * 3 + 1] = roofY + 3.8 + Math.random() * 6;
    smokePos[i * 3 + 2] = funZ + Math.random() * 4;
  }
  const smokeGeo = new THREE.BufferGeometry();
  smokeGeo.setAttribute('position', new THREE.BufferAttribute(smokePos, 3));
  const smokePts = new THREE.Points(
    smokeGeo,
    new THREE.PointsMaterial({ size: 3.8, map: tex.smokePuff, transparent: true, opacity: 0.34, depthWrite: false, color: 0x7c858f })
  );
  smokePts.frustumCulled = false;
  g.add(smokePts);

  // 6. Dockside Mooring Ropes with Coiled Railing & Quay Wraps (shown when AI vessel is berthed at port)
  const dockRopes = new THREE.Group();
  dockRopes.visible = false;
  g.add(dockRopes);
  const aiRopeMat = M(0xc8a46b, { roughness: 0.85 });
  const aiRailCoilGeo = new THREE.TorusGeometry(0.15, 0.045, 7, 14);
  const aiQuayCoilGeo = new THREE.TorusGeometry(0.36, 0.05, 7, 16);
  const quayEdgeLocalX = 9.3;
  const quayHeight = 4.65;
  for (const rz of [-len * 0.26, len * 0.24]) {
    const startV = new THREE.Vector3(wid * 0.47, deckY + 0.55, rz);
    const endV = new THREE.Vector3(quayEdgeLocalX, quayHeight, rz + (rz < 0 ? -2.2 : 2.2));
    const dirV = new THREE.Vector3().subVectors(endV, startV);
    const rLen = Math.max(0.5, dirV.length());
    const ropeMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, rLen, 8), aiRopeMat);
    ropeMesh.position.addVectors(startV, endV).multiplyScalar(0.5);
    ropeMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dirV.normalize());
    dockRopes.add(ropeMesh);
    for (let t = 0; t < 3; t++) {
      const rWrap = new THREE.Mesh(aiRailCoilGeo, aiRopeMat);
      rWrap.rotation.x = Math.PI / 2 + (t % 2 ? 0.14 : -0.14);
      rWrap.position.set(startV.x, startV.y - 0.08 + t * 0.08, startV.z);
      dockRopes.add(rWrap);
      const qWrap = new THREE.Mesh(aiQuayCoilGeo, aiRopeMat);
      qWrap.rotation.x = Math.PI / 2 + (t % 2 ? 0.1 : -0.1);
      qWrap.position.set(endV.x, endV.y - 0.14 + t * 0.09, endV.z);
      dockRopes.add(qWrap);
    }
  }

  return {
    g,
    propeller,
    radar,
    helmWheel,
    crewActors,
    containers,
    shipCraneArm,
    shipCraneHook,
    shipCraneCarry,
    dockRopes,
    wakeMesh,
    wakeUniforms,
    propSpray,
    propSprayPos,
    smokePts,
    smokePos,
    shipClass,
    isCargo,
    halfW: wid / 2,
    halfL: len / 2,
    flagGroup: aiFlagGroup,
    flagGeo: aiFlagGeo,
    flagBase: aiFlagBase,
  };
}

export function createAIFleet(
  scene: THREE.Scene,
  portContMats: THREE.MeshStandardMaterial[],
  tex: ProceduralTextures,
  isSoftwareGl: boolean,
  maxAniso = 4,
  timeU: { value: number } = { value: 0 }
): AIVessel[] {
  const fleet: AIVessel[] = [];
  // 8 crisp corrugated container materials for realistic AI ship cargo (with ship company branding)
  const aiContMats = PORT_CONT_COLORS.map(
    (hex, cIdx) =>
      new THREE.MeshStandardMaterial({
        map: makeContTex(hex, AI_COMPANY_NAMES[cIdx % AI_COMPANY_NAMES.length], maxAniso),
        roughness: 0.44,
        metalness: 0.34,
      })
  );
  if (aiContMats.length === 0) aiContMats.push(...portContMats);

  // Staggered spawn across the river so ships pass nearby cleanly outside Port 0 berth zone
  const spawnZs = [-4450, -3750, -3050, -2350, -1650, -980, -380, 310, 880, 1220];

  for (let i = 0; i < 10; i++) {
    const shipClass: 'cargo' | 'coaster' | 'passenger' = i % 3 === 0 ? 'cargo' : i % 3 === 1 ? 'coaster' : 'passenger';
    const v = createDetailedAIVessel(shipClass, i, aiContMats, tex, timeU, isSoftwareGl, maxAniso);
    const sz = spawnZs[i];
    const dir = i % 2 === 0 ? -1 : 1;
    const fromId = dir < 0 ? 1 : 5;
    const toId = dir < 0 ? 5 : 1;
    const laneSign = -dir;
    const laneX = cen(sz) + laneSign * 22.5;
    scene.add(v.g);

    fleet.push({
      ...v,
      id: i,
      fromPortId: fromId,
      toPortId: toId,
      z: sz,
      x: laneX,
      psi: dir < 0 ? 0 : Math.PI,
      speed: 8.5,
      maxSpeed: (shipClass === 'cargo' ? 9.4 : shipClass === 'passenger' ? 12.0 : 13.2) + (i % 2) * 0.8,
      dwell: 0,
      laneBias: laneSign,
      overtakeOffset: 0,
      dockState: 'sailing',
      berthPortId: -1,
      berthIdx: 0,
      berthZ: sz,
      opMode: 'unload',
      opTimer: 0,
      opDuration: 4.5,
      opSlotIdx: 0,
      opCyclesLeft: 0,
      opSwapped: false,
    });
  }
  return fleet;
}

const pickAINextDest = (curId: number, curZ: number): number => {
  const sorted = PORTS.filter((p) => p.id !== curId).sort((a, b) => Math.abs(b.z - curZ) - Math.abs(a.z - curZ));
  return sorted[Math.floor(Math.random() * Math.min(3, sorted.length))].id;
};

function setupNextAICycle(ai: AIVessel): boolean {
  const n = ai.containers.length;
  if (n === 0) return false;
  let visibleCount = 0;
  for (let i = 0; i < n; i++) if (ai.containers[i].visible) visibleCount++;

  // Alternate load & unload naturally depending on how full the deck is (keep slot 0 on cargo ships so container-watcher stays seated!)
  const minKeepIdx = ai.isCargo ? 1 : 0;
  const preferUnload = visibleCount >= Math.max(2, Math.ceil(n * 0.55));
  if (preferUnload && visibleCount > minKeepIdx) {
    // Unload top/last visible slots first
    for (let i = n - 1; i >= minKeepIdx; i--) {
      if (ai.containers[i].visible) {
        ai.opMode = 'unload';
        ai.opSlotIdx = i;
        ai.opTimer = 0;
        ai.opDuration = 4.6;
        ai.opSwapped = false;
        return true;
      }
    }
  }
  // Load into first empty slot (ensuring tier-1 slots on cargo ships load onto tier-0 base!)
  for (let i = 0; i < n; i++) {
    if (!ai.containers[i].visible) {
      if (ai.isCargo && i >= 9 && !ai.containers[i - 6]?.visible) continue;
      ai.opMode = 'load';
      ai.opSlotIdx = i;
      ai.opTimer = 0;
      ai.opDuration = 4.6;
      ai.opSwapped = false;
      return true;
    }
  }
  // Fallback unload any visible slot
  for (let i = n - 1; i >= minKeepIdx; i--) {
    if (ai.containers[i].visible) {
      ai.opMode = 'unload';
      ai.opSlotIdx = i;
      ai.opTimer = 0;
      ai.opDuration = 4.6;
      ai.opSwapped = false;
      return true;
    }
  }
  return false;
}

function setAuxCranePose(crane: PortCraneRig, tx: number, ty: number, carryVisible: boolean): void {
  crane.trolleyX = tx;
  crane.spreaderY = ty;
  crane.trolley.position.x = tx;
  crane.spreader.position.y = ty;
  const len = Math.max(1, -ty - 0.4);
  for (const cab of crane.cables) {
    cab.scale.y = len;
    cab.position.y = -len / 2;
  }
  if (crane.carrySlot.children[0]) {
    crane.carrySlot.children[0].visible = carryVisible;
  }
}

// Multi-station tapered hull circles covering full bow-to-stern extent (Zero bow/stern clipping!)
const PLAYER_HULL_STATIONS: [number, number][] = [
  [-49.5, 3.6],
  [-41.0, 5.6],
  [-30.0, 7.6],
  [-18.0, 8.6],
  [-5.5, 9.0],
  [7.0, 9.0],
  [19.5, 9.0],
  [30.5, 8.8],
];
const AI_HULL_STATIONS: [number, number][] = [
  [-1.14, 0.48],
  [-0.90, 0.72],
  [-0.62, 0.92],
  [-0.30, 1.04],
  [0.02, 1.06],
  [0.34, 1.04],
  [0.64, 1.00],
];

export function updateAIFleetAndCollisions(
  fleet: AIVessel[],
  playerShip: THREE.Group,
  playerPsi: number,
  playerSpeedRef: { speed: number },
  portAuxCranes: Record<number, [PortCraneRig, PortCraneRig]>,
  dt: number,
  time: number,
  mapOpen: boolean,
  waveFn: (x: number, z: number) => number,
  lobbyMode = false,
  playerAnchored = false,
  playerPushing = false,
  duskV = 0,
  nightV = 0,
  playerScale = 1.0
): void {
  const px = playerShip.position.x;
  const pz = playerShip.position.z;

  // 1. Right-Hand Lane-Keeping, Port Berthing & Container Loading/Unloading Operations
  for (let i = 0; i < fleet.length; i++) {
    const ai = fleet[i];
    const dest = PORTS[ai.toPortId];

    if (ai.dockState === 'berthing') {
      const pt = PORTS[ai.berthPortId] || dest;
      const tx = pt.side * 28.5;
      const tz = ai.berthZ;
      const blockedNow = !lobbyMode && Math.abs(pz - tz) < 110 && Math.abs(px - tx) < 34;
      if (blockedNow) {
        ai.dockState = 'departing';
        ai.fromPortId = pt.id;
        ai.toPortId = pickAINextDest(pt.id, ai.z);
        ai.dwell = 1.2;
        ai.berthPortId = -1;
        continue;
      }
      const dx = tx - ai.x;
      const dz = tz - ai.z;
      const dist = Math.hypot(dx, dz);
      const tPsi = pt.side > 0 ? 0 : Math.PI;
      const errPsi = Math.atan2(Math.sin(tPsi - ai.psi), Math.cos(tPsi - ai.psi));

      if (dist < 2.2 && Math.abs(errPsi) < 0.16) {
        ai.x = tx;
        ai.z = tz;
        ai.psi = tPsi;
        ai.speed = 0;
        ai.dockState = 'craneOp';
        ai.opCyclesLeft = ai.isCargo ? 2 : 1;
        setupNextAICycle(ai);
      } else {
        ai.speed = Math.min(4.2, Math.max(0.8, dist * 0.16));
        ai.x += Math.max(-3.0 * dt, Math.min(3.0 * dt, dx * 0.9));
        ai.z += Math.max(-4.8 * dt, Math.min(4.8 * dt, dz * 0.9));
        ai.psi += Math.max(-0.35 * dt, Math.min(0.35 * dt, errPsi * 1.4));
      }
      continue;
    }

    if (ai.dockState === 'craneOp') {
      const pt = PORTS[ai.berthPortId];
      const auxPair = portAuxCranes[ai.berthPortId];
      const crane = auxPair?.[ai.berthIdx];
      ai.speed = 0;
      ai.opTimer += dt;
      const u = Math.min(1, ai.opTimer / Math.max(0.5, ai.opDuration));

      let tx = -4;
      let ty = -4.5;
      let carryOn = false;
      const shipX = -15.5;
      const shipY = -11.6;
      const quayX = 0;
      const quayY = -13.8;
      const highY = -2.8;

      if (ai.opMode === 'unload') {
        if (u < 0.22) {
          const p = u / 0.22;
          tx = -4 + (shipX + 4) * p;
          ty = highY + (shipY - highY) * p;
        } else if (u < 0.46) {
          if (!ai.opSwapped) {
            ai.opSwapped = true;
            if (ai.containers[ai.opSlotIdx]) ai.containers[ai.opSlotIdx].visible = false;
          }
          const p = (u - 0.22) / 0.24;
          tx = shipX;
          ty = shipY + (highY - shipY) * p;
          carryOn = true;
        } else if (u < 0.72) {
          const p = (u - 0.46) / 0.26;
          tx = shipX + (quayX - shipX) * p;
          ty = highY;
          carryOn = true;
        } else if (u < 0.88) {
          const p = (u - 0.72) / 0.16;
          tx = quayX;
          ty = highY + (quayY - highY) * p;
          carryOn = true;
        } else {
          const p = (u - 0.88) / 0.12;
          tx = quayX + (-4 - quayX) * p;
          ty = quayY + (-4.5 - quayY) * p;
        }
      } else {
        if (u < 0.22) {
          const p = u / 0.22;
          tx = -4 + (quayX + 4) * p;
          ty = highY + (quayY - highY) * p;
        } else if (u < 0.46) {
          const p = (u - 0.22) / 0.24;
          tx = quayX;
          ty = quayY + (highY - quayY) * p;
          carryOn = true;
        } else if (u < 0.72) {
          const p = (u - 0.46) / 0.26;
          tx = quayX + (shipX - quayX) * p;
          ty = highY;
          carryOn = true;
        } else if (u < 0.88) {
          const p = (u - 0.72) / 0.16;
          tx = shipX;
          ty = highY + (shipY - highY) * p;
          carryOn = true;
        } else {
          if (!ai.opSwapped) {
            ai.opSwapped = true;
            if (ai.containers[ai.opSlotIdx]) ai.containers[ai.opSlotIdx].visible = true;
          }
          const p = (u - 0.88) / 0.12;
          tx = shipX + (-4 - shipX) * p;
          ty = shipY + (-4.5 - shipY) * p;
        }
      }

      if (crane && pt && Math.abs(pt.z - pz) < 860) {
        setAuxCranePose(crane, tx, ty, carryOn);
      }

      if (ai.shipCraneArm && ai.shipCraneHook && ai.shipCraneCarry) {
        const swingPhase = Math.sin(u * Math.PI);
        ai.shipCraneArm.rotation.y = swingPhase * 1.45;
        ai.shipCraneHook.position.y = 5.6 - swingPhase * 2.1;
        ai.shipCraneCarry.visible = carryOn;
      }

      if (ai.opTimer >= ai.opDuration) {
        ai.opCyclesLeft--;
        if (ai.opCyclesLeft > 0 && setupNextAICycle(ai)) {
          ai.opTimer = 0;
        } else {
          if (crane) setAuxCranePose(crane, -4, -4.5, false);
          if (ai.shipCraneArm) ai.shipCraneArm.rotation.y = 0;
          if (ai.shipCraneCarry) ai.shipCraneCarry.visible = false;
          ai.fromPortId = ai.berthPortId >= 0 ? ai.berthPortId : ai.toPortId;
          ai.toPortId = pickAINextDest(ai.fromPortId, ai.z);
          ai.dockState = 'departing';
          ai.dwell = 2.2;
          ai.berthPortId = -1;
        }
      }
      continue;
    }

    if (ai.dockState === 'departing') {
      const nextDest = PORTS[ai.toPortId];
      const nextDir = nextDest.z < ai.z ? -1 : 1;
      const laneSign = -nextDir;
      const targetX = cen(ai.z) + laneSign * 22.0;
      const tPsi = nextDir < 0 ? 0 : Math.PI;
      ai.dwell -= dt;
      ai.speed = Math.min(5.2, ai.speed + dt * 2.2);
      ai.x += (targetX - ai.x) * Math.min(1, dt * 0.9);
      ai.z -= Math.cos(ai.psi) * ai.speed * dt;
      const errPsi = Math.atan2(Math.sin(tPsi - ai.psi), Math.cos(tPsi - ai.psi));
      ai.psi += Math.max(-0.45 * dt, Math.min(0.45 * dt, errPsi * 1.6));
      if (ai.dwell <= 0 || Math.abs(ai.x - targetX) < 3.5) {
        ai.dockState = 'sailing';
      }
      continue;
    }

    // Standard 'sailing' state
    const dzGoal = dest.z - ai.z;
    const dir = dzGoal < 0 ? -1 : 1;
    const laneSign = -dir;
    const distGoal = Math.abs(dzGoal);

    if (distGoal < 185) {
      let chosenBerth: 0 | 1 | -1 = -1;
      for (const bIdx of [0, 1] as (0 | 1)[]) {
        const candZ = dest.z + (bIdx === 0 ? -98 : 88);
        const busyByAI = fleet.some(
          (other) => other.id !== ai.id && other.dockState !== 'sailing' && other.berthPortId === dest.id && other.berthIdx === bIdx
        );
        const blockedByPlayer = !lobbyMode && Math.abs(pz - candZ) < 110 && Math.abs(px - dest.side * 28.5) < 34;
        if (!busyByAI && !blockedByPlayer) {
          chosenBerth = bIdx;
          break;
        }
      }
      if (chosenBerth !== -1) {
        ai.dockState = 'berthing';
        ai.berthPortId = dest.id;
        ai.berthIdx = chosenBerth;
        ai.berthZ = dest.z + (chosenBerth === 0 ? -98 : 88);
        continue;
      } else if (distGoal < 55) {
        ai.fromPortId = ai.toPortId;
        ai.toPortId = pickAINextDest(ai.fromPortId, ai.z);
      }
    }

    let desiredSpd = distGoal < 210 ? Math.max(4.2, ai.maxSpeed * (distGoal / 210)) : ai.maxSpeed;
    const lookZ = ai.z + dir * 74;
    const halfRiver = rw(lookZ);
    let targetOffset = laneSign * Math.min(25.0, halfRiver * 0.4);

    for (const pt of PORTS) {
      if (Math.abs(lookZ - pt.z) < 205 && pt.side === laneSign) {
        targetOffset = laneSign * 11.2;
        break;
      }
    }

    let targetOvertake = 0;
    let oncomingThreat = false;

    for (let j = 0; j < fleet.length; j++) {
      if (i === j) continue;
      const ot = fleet[j];
      const otDir = PORTS[ot.toPortId].z < ot.z ? -1 : 1;
      const dzAhead = (ot.z - ai.z) * dir;
      const dxSep = Math.abs(ot.x - ai.x);
      const safeLon = ai.halfL + ot.halfL + 60;
      const safeLat = ai.halfW + ot.halfW + 15;

      if (otDir !== dir && ot.dockState === 'sailing') {
        if (dzAhead > -30 && dzAhead < 310) {
          oncomingThreat = true;
          targetOffset = laneSign * Math.min(28.0, halfRiver * 0.45);
        }
      } else {
        if (dzAhead > 0 && dzAhead < safeLon + 90 && dxSep < safeLat) {
          const playerInPassZone = !lobbyMode && Math.abs(pz - ai.z) < 260;
          if (!oncomingThreat && !playerInPassZone && ot.dockState === 'sailing' && dzAhead > safeLon * 0.84 && ai.maxSpeed > ot.maxSpeed + 1.2) {
            targetOvertake = -laneSign * 13.5;
          } else {
            const brakeFactor = Math.max(0, Math.min(1, (dzAhead - (ai.halfL + ot.halfL + 30)) / 70));
            desiredSpd = Math.min(desiredSpd, Math.max(0, ot.speed * 0.92 * brakeFactor));
          }
        }
      }
    }

    if (oncomingThreat) targetOvertake = 0;
    ai.overtakeOffset += (targetOvertake - ai.overtakeOffset) * Math.min(1, dt * 1.4);

    let laneX = cen(lookZ) + targetOffset + ai.overtakeOffset;

    if (!lobbyMode) {
      const dPlayerZ = (pz - ai.z) * dir;
      const dPlayerX = px - ai.x;
      const dPlayer = Math.hypot(dPlayerX, pz - ai.z);
      if (dPlayer < 230 && dPlayerZ > -65) {
        const playerOnRight = (px - cen(pz)) * laneSign > 10;
        const avoidSign = playerOnRight ? (ai.x >= px ? 1 : -1) : laneSign;
        const neededPush = Math.max(0, 42 - Math.abs(dPlayerX));
        laneX += avoidSign * neededPush;
        if (dPlayer < 145 && Math.abs(dPlayerX) < ai.halfW + 19) {
          const pBrake = Math.max(0, Math.min(1, (dPlayer - 72) / 73));
          desiredSpd = Math.min(desiredSpd, 0.3 + pBrake * 4.8);
        }
      }
    }

    const safeW = westEdge(ai.z) + ai.halfW + 5;
    const safeE = eastEdge(ai.z) - ai.halfW - 5;
    laneX = Math.max(safeW, Math.min(safeE, laneX));

    ai.speed += (desiredSpd - ai.speed) * Math.min(1, dt * 1.25);
    const targetPsi = Math.atan2(-(laneX - ai.x), -(lookZ - ai.z));
    const err = Math.atan2(Math.sin(targetPsi - ai.psi), Math.cos(targetPsi - ai.psi));
    ai.psi += Math.max(-0.48 * dt, Math.min(0.48 * dt, err * 1.9));
    ai.x -= Math.sin(ai.psi) * ai.speed * dt;
    ai.z -= Math.cos(ai.psi) * ai.speed * dt;
    ai.x = Math.max(safeW, Math.min(safeE, ai.x));
  }

  // 2. Smooth Deepest-Contact Multi-Station Hull Separation (Zero-Clipping Without Frame-to-Frame Jitter)
  const sinP = Math.sin(playerPsi);
  const cosP = Math.cos(playerPsi);
  const pMovingOrPushing = !playerAnchored && (Math.abs(playerSpeedRef.speed) > 0.65 || playerPushing);

  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < fleet.length; i++) {
      const a = fleet[i];
      const sinA = Math.sin(a.psi);
      const cosA = Math.cos(a.psi);

      for (let j = i + 1; j < fleet.length; j++) {
        const b = fleet[j];
        if (Math.abs(a.z - b.z) > (a.halfL + b.halfL) * 1.25 + 24) continue;
        const sinB = Math.sin(b.psi);
        const cosB = Math.cos(b.psi);

        let maxOv = 0;
        let bestNx = 0;
        let bestNz = 0;
        for (const [fa, rMulA] of AI_HULL_STATIONS) {
          const ax = a.x + sinA * (a.halfL * fa);
          const az = a.z + cosA * (a.halfL * fa);
          const rA = (a.halfW + 1.8) * rMulA;
          for (const [fb, rMulB] of AI_HULL_STATIONS) {
            const bx = b.x + sinB * (b.halfL * fb);
            const bz = b.z + cosB * (b.halfL * fb);
            const rB = (b.halfW + 1.8) * rMulB;
            const minD = rA + rB + 2.4;
            const dx = ax - bx;
            const dz = az - bz;
            const d = Math.hypot(dx, dz);
            const ov = minD - d;
            if (ov > maxOv) {
              maxOv = ov;
              bestNx = d > 0.01 ? dx / d : a.x >= b.x ? 1 : -1;
              bestNz = d > 0.01 ? dz / d : 0;
            }
          }
        }
        if (maxOv > 0.001) {
          const push = Math.min(maxOv, 1.5);
          const aShare = a.dockState === 'craneOp' ? 0.1 : b.dockState === 'craneOp' ? 0.9 : 0.5;
          a.x += bestNx * push * aShare;
          a.z += bestNz * push * aShare;
          b.x -= bestNx * push * (1 - aShare);
          b.z -= bestNz * push * (1 - aShare);
        }
      }
    }

    if (!lobbyMode) {
      for (let i = 0; i < fleet.length; i++) {
        const a = fleet[i];
        if (Math.abs(a.z - playerShip.position.z) > a.halfL * 1.25 + 78 * playerScale) continue;
        const sinA = Math.sin(a.psi);
        const cosA = Math.cos(a.psi);

        let maxOv = 0;
        let bestNx = 0;
        let bestNz = 0;
        for (const [lzP0, rP0] of PLAYER_HULL_STATIONS) {
          const lzP = lzP0 * playerScale;
          const rP = rP0 * playerScale;
          const pxC = playerShip.position.x + sinP * lzP;
          const pzC = playerShip.position.z + cosP * lzP;

          for (const [fa, rMulA] of AI_HULL_STATIONS) {
            const ax = a.x + sinA * (a.halfL * fa);
            const az = a.z + cosA * (a.halfL * fa);
            const rA = (a.halfW + 1.8) * rMulA;
            const minD = rP + rA + 1.8;
            const dx = pxC - ax;
            const dz = pzC - az;
            const d = Math.hypot(dx, dz);
            const ov = minD - d;
            if (ov > maxOv) {
              maxOv = ov;
              bestNx = d > 0.01 ? dx / d : pxC >= ax ? 1 : -1;
              bestNz = d > 0.01 ? dz / d : 0;
            }
          }
        }

        if (maxOv > 0.001) {
          const ov = Math.min(maxOv, 1.8);
          if (playerAnchored) {
            a.x -= bestNx * ov;
            a.z -= bestNz * ov;
            a.speed *= 0.65;
          } else if (pMovingOrPushing) {
            const pShare = a.dockState === 'craneOp' ? 0.42 : 0.06;
            playerShip.position.x += bestNx * ov * pShare;
            playerShip.position.z += bestNz * ov * pShare;
            a.x -= bestNx * ov * (1 - pShare);
            a.z -= bestNz * ov * (1 - pShare);
            playerSpeedRef.speed *= 0.985;
            a.speed *= 0.68;
          } else {
            const pShare = a.dockState === 'craneOp' ? 0.45 : 0.18;
            playerShip.position.x += bestNx * ov * pShare;
            playerShip.position.z += bestNz * ov * pShare;
            a.x -= bestNx * ov * (1 - pShare);
            a.z -= bestNz * ov * (1 - pShare);
            playerSpeedRef.speed *= 0.95;
            a.speed *= 0.72;
          }
        }
      }
    }
  }

  // 3. Clamp inside riverbanks first, then run a single deepest-contact Player-vs-AI de-overlap check
  for (let i = 0; i < fleet.length; i++) {
    const ai = fleet[i];
    const safeW = westEdge(ai.z) + ai.halfW + 3.5;
    const safeE = eastEdge(ai.z) - ai.halfW - 3.5;
    ai.x = Math.max(safeW, Math.min(safeE, ai.x));
  }

  if (!lobbyMode) {
    for (let i = 0; i < fleet.length; i++) {
      const a = fleet[i];
      if (Math.abs(a.z - playerShip.position.z) > a.halfL * 1.25 + 78 * playerScale) continue;
      const sinA = Math.sin(a.psi);
      const cosA = Math.cos(a.psi);
      let maxOv = 0;
      let bestNx = 0;
      let bestNz = 0;
      for (const [lzP0, rP0] of PLAYER_HULL_STATIONS) {
        const lzP = lzP0 * playerScale;
        const rP = rP0 * playerScale;
        const pxC = playerShip.position.x + sinP * lzP;
        const pzC = playerShip.position.z + cosP * lzP;
        for (const [fa, rMulA] of AI_HULL_STATIONS) {
          const ax = a.x + sinA * (a.halfL * fa);
          const az = a.z + cosA * (a.halfL * fa);
          const minD = rP + (a.halfW + 1.8) * rMulA + 1.5;
          const dx = pxC - ax;
          const dz = pzC - az;
          const d = Math.hypot(dx, dz);
          const ov = minD - d;
          if (ov > maxOv) {
            maxOv = ov;
            bestNx = d > 0.01 ? dx / d : pxC >= ax ? 1 : -1;
            bestNz = d > 0.01 ? dz / d : 0;
          }
        }
      }
      if (maxOv > 0.001) {
        const ov = Math.min(maxOv, 1.5);
        a.x -= bestNx * ov;
        a.z -= bestNz * ov;
        a.speed *= 0.6;
      }
    }
  }

  // 4. Animate all visible AI meshes, waving flags, wakes, crew & dock ropes
  for (let i = 0; i < fleet.length; i++) {
    const ai = fleet[i];

    ai.g.visible = !mapOpen && Math.abs(ai.z - pz) < 940;
    if (ai.g.visible) {
      const wY = waveFn(ai.x, ai.z) - 0.15;
      ai.g.position.set(ai.x, Number.isFinite(wY) ? Math.max(-2.0, Math.min(2.0, wY)) : -0.15, ai.z);
      ai.g.rotation.set(Math.sin(time * 1.6 + ai.id) * 0.014, ai.psi, Math.cos(time * 1.3 + ai.id) * 0.018);
      ai.radar.rotation.y += dt * 2.5;
      ai.propeller.rotation.z += dt * (2.5 + ai.speed * 2.2);

      if (ai.flagGroup && ai.flagGeo && ai.flagBase) {
        const fSpd = 4.8 + Math.min(1, ai.speed / 12) * 3.0;
        const fAmp = 0.34 + Math.min(1, ai.speed / 12) * 0.22;
        ai.flagGroup.rotation.y = -0.32 + 0.14 * Math.sin(time * 1.4 + ai.id);
        const fp = ai.flagGeo.attributes.position;
        for (let k = 0; k < fp.count; k++) {
          const fx = ai.flagBase[k * 3];
          const fy = ai.flagBase[k * 3 + 1];
          const u = (fx + 1.6) / 3.2;
          fp.setZ(k, u * u * (fAmp * Math.sin(time * fSpd - u * 7.0 + fy * 2.2 + ai.id) + 0.12 * Math.sin(time * fSpd * 1.6 - u * 12)));
        }
        fp.needsUpdate = true;
        ai.flagGeo.computeVertexNormals();
      }

      if (ai.dockRopes) {
        ai.dockRopes.visible = ai.dockState === 'craneOp';
      }
      if (ai.helmWheel) {
        ai.helmWheel.rotation.z = ai.dockState === 'craneOp' ? 0 : Math.sin(time * 1.2 + ai.id) * 0.42;
      }
      if (ai.wakeMesh && ai.wakeUniforms) {
        const spRatio = Math.min(1, ai.speed / Math.max(1, ai.maxSpeed));
        ai.wakeMesh.visible = spRatio > 0.04;
        ai.wakeUniforms.uTime.value = time;
        ai.wakeUniforms.uSpeed.value = spRatio;
        ai.wakeUniforms.uRudder.value = ai.dockState === 'craneOp' ? 0 : Math.sin(time * 0.8 + ai.id) * 0.12;
        ai.wakeUniforms.uRev.value = 0;
        ai.wakeUniforms.uDusk.value = duskV;
        ai.wakeUniforms.uNight.value = nightV;
      }
      if (ai.propSpray && ai.propSprayPos) {
        const spRatio = Math.min(1, ai.speed / Math.max(1, ai.maxSpeed));
        ai.propSpray.visible = spRatio > 0.08;
        if (ai.propSpray.visible) {
          const ps = ai.propSprayPos;
          const propZ = ai.halfL * 0.72;
          for (let k = 0; k < ps.length; k += 3) {
            ps[k + 2] += dt * (2.6 + ai.speed * 1.15);
            ps[k] += (Math.random() - 0.5) * dt * (0.9 + spRatio * 1.4);
            ps[k + 1] = 0.08 + Math.abs(Math.sin(time * 6 + k)) * 0.24;
            if (ps[k + 2] > propZ + 18) {
              ps[k] = (Math.random() - 0.5) * (1.2 + spRatio * 1.0);
              ps[k + 1] = 0.09 + Math.random() * 0.16;
              ps[k + 2] = propZ + Math.random() * 1.8;
            }
          }
          ai.propSpray.geometry.attributes.position.needsUpdate = true;
        }
      }
      if (ai.crewActors) {
        animateCrewActors(ai.crewActors, time, dt, ai.helmWheel ? ai.helmWheel.rotation.z : 0, ai.g.rotation.x, ai.g.rotation.z);
      }

      const sp = ai.smokePos;
      for (let k = 0; k < sp.length; k += 3) {
        sp[k + 1] += dt * (2.2 + ai.speed * 0.18);
        sp[k + 2] += dt * (1.2 + ai.speed * 0.12);
        if (sp[k + 1] > 21) {
          sp[k] = (Math.random() - 0.5) * 0.6;
          sp[k + 1] = 11.5;
          sp[k + 2] = ai.halfL * 0.29 + Math.random() * 1.5;
        }
      }
      ai.smokePts.geometry.attributes.position.needsUpdate = true;
    }
  }
}
