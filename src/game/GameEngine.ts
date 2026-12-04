import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { AIVessel, DeckSlot, EarnEvent, GameHUDState, OpenableContainer, PortDef } from './types';
import { PORTS, activePortAt, cen, eastEdge, onHighwayCorridor, terr, westEdge } from './worldMath';
import { createProceduralTextures } from './textures';
import { createWaterAndSky, waveH } from './waterSky';
import { PORT_CONT_COLORS, buildWorldEnvironment, createOpenableContainer, disposeContainerGroup } from './environment';
import { createTrafficSystem } from './vehicles';
import { animateCrewActors, buildCaptainModel, buildPlayerShip, createAIFleet, updateAIFleetAndCollisions } from './ships';
import { createEarthMapScene } from './mapScene';
import { MaritimeAudio } from './audio';
import {
  CHARACTER_CATALOG,
  LOBBY_MAPS,
  SHIP_CATALOG,
  getCargoBonusMultForLevel,
  getCharSpeedMultForLevel,
  getEngineMultForLevel,
  getFuelCapMultForLevel,
  getHullArmorMultForLevel,
  getShipScaleForLevel,
  type ShipCustomColors,
} from './progression';
import { MaritimePhysicsWorld } from './physics';

export type LobbyCameraView = 'overview' | 'back' | 'middle' | 'front';

const SPOT: [string, number, number, number, boolean][] = [
  ['সামনের ডেক (বো)', 0, -42, 4, false],
  ['কন্টেইনারের উপর (বসার আসন)', -4.9, -14.5, 9.52, false],
  ['৩য় তলা — কন্ট্রোল রুম', 0, 14.8, 11.0, false],
  ['৩য় তলা — ব্রিজ উইং', -6.4, 12.5, 11.0, false],
  ['২য় তলা — বেডরুম', -3.0, 16.5, 7.5, false],
  ['২য় তলা — কিচেন', -2.5, 22.5, 7.5, false],
  ['২য় তলা — বারান্দা', 0, 11.2, 7.5, false],
  ['ছাদ (ফ্লাইব্রিজ)', 0, 17, 14.8, false],
  ['১ম তলা — ইঞ্জিন রুম', 2, 14, 4, false],
  ['পিছনের ডেক', 0, 31, 4, false],
  ['বন্দর ঘাট (জেটি)', 0, 0, 3.8, true],
];

const CS: [[number, number, number], [number, number, number]][] = [
  [
    [2.35, 6.75, 11.8],
    [-1.6, 5.0, 19.6],
  ],
  [
    [0.25, 10.25, 13.6],
    [-3.6, 8.35, 17.8],
  ],
  [
    [4.65, 13.85, 25.8],
    [-0.5, 12.15, 12.8],
  ],
  [
    [0, 15.65, 10.4],
    [0, 4.6, -19.0],
  ],
];

const HULL_PTS: [number, number][] = [
  [0, -54.5],
  [-6, -38],
  [6, -38],
  [-8, -18],
  [8, -18],
  [-8, 8],
  [8, 8],
  [-8, 34],
  [8, 34],
];

const R = 0.20;
const MAXV = 36;
const HELM = { x: 0, z: 14.0, lv: 11.0 };
const EP = { x: -4.6, z: 19, lv: 4 };
const GEAR_SW = { x: -3.78, z: 17.5, lv: 4 };
const GW_SHIP = { x: 7.0, z: 8.4, lv: 4 };
const GEAR_LABELS = ['আইডল (G0)', 'ডেড স্লো (G1)', 'স্লো (G2)', 'হাফ (G3)', 'ফুল (G4)', 'ফ্ল্যাঙ্ক (G5)'];
const GEAR_MULTS = [0, 0.36, 0.58, 0.8, 1.0, 1.26];

function detectSoftwareWebGL(): boolean {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

export class RiverShipGameEngine {
  private host: HTMLElement;
  private onHudUpdate: (hud: GameHUDState) => void;
  private onEarn?: (ev: EarnEvent) => void;
  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private audio = new MaritimeAudio();
  private maxShipSpeed = MAXV;
  private baseShipMaxSpeed = MAXV;
  private engineTuneBonus = false;
  private shipScale = 1.0;
  private enginePowerMult = 1.0;
  private charSpeedMult = 1.0;
  private hullArmorMult = 1.0;
  private fuelCapMult = 1.0;
  private cargoBonusMult = 1.0;
  private originPortId = 0;
  private routeConfirmed = false;
  private selectedMapIdx = 0;
  private customShipName = '';
  private companyName = 'বেঙ্গল শিপিং লাইন';
  private yawRate = 0;
  private sailedDistAccum = 0;
  private lastShipPos = new THREE.Vector2(28, 0);
  private lobbyStage = new THREE.Group();
  private lobbyFlagGeo: THREE.PlaneGeometry | null = null;
  private lobbyFlagBase: Float32Array | null = null;
  private lobbyFlagGroup: THREE.Group | null = null;
  private lobbyCamPreset: LobbyCameraView = 'overview';
  private lobbyCamPos = new THREE.Vector3(43.8, 5.5, 25.4);
  private lobbyCamTarget = new THREE.Vector3(27.5, 5.2, 2.0);

  private frameId = 0;
  private disposed = false;
  private contextLost = false;

  // Game State
  private keys: Record<string, boolean> = {};
  private running = false;
  private sea = 1;
  private T = 0;
  private dayMode = 0;
  private muted = false;
  private apOn = false;
  private apSlowing = false;
  private cctvOn = false;
  private helm = false;
  private sitting = false;
  private binocularOn = false;
  private camMode = 0;
  private fromHelm = false;
  private engineOn = false;
  private thr = 0;
  private rud = 0;
  private rpm = 0;
  private engineGear = 2;
  private targetGear = 2;
  private pendingGearTimer = 0;
  private engOrderTimer = 0;
  private engOrderDir: 1 | -1 = 1;
  private hornAnimTimer = 0;
  private throttleAnimTimer = 0;
  private vhfTimer = 0;
  private vhfMessage = '';
  private vhfMsgTimer = 0;
  private speedObj = { speed: 0 };
  private psi = 0;
  private yaw = 0;
  private pitch = 0;
  private yawT = 0;
  private pitchT = 0;
  private gangwayDown = true;
  private onPort = false;
  private mapOpen = false;
  private autoDocking: { port: PortDef; phase: 'approach' | 'align' | 'berth' } | null = null;
  private anchored = true;
  private anchorDrop = 1;
  private anchorSplashT = 0;
  private deliveredCount = 0;
  private targetPortId = 2;
  private spi = 0;
  private graphicsQuality: 'high' | 'hd' | 'ultra90' = 'ultra90';
  private fpsTarget: 60 | 90 = 90;
  private msaaEnabled = true;
  private cameraSens = 1.0;
  private fppSens = 1.0;
  private msaaSens = 1.0;
  private lastRafMs = 0;
  private isCoarsePointer =
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(pointer:coarse)').matches
      : false;

  private p = { x: 0, y: 4, z: 31 };
  private jmp = { o: 0, v: 0 };
  private shipTrail: [number, number][] = [];
  private trailT = 0;
  private walkAnim = 0;
  private hudT = 0;
  private duskV = 0;
  private nightV = 0;
  private prevPsi = 0;
  private fN = 0;
  private cctvTimer = 0;
  private cctvRect: DOMRect | null = null;

  // Touch / Mouse control state
  private tm = { jx: 0, jy: 0, rud: 0, autoSprint: false, sprintToggle: false };
  private lastCursor: { x: number; y: number } | null = null;
  private edgeTurn = 0;
  private lookId: number | null = null;
  private lookPrev: { x: number; y: number } | null = null;
  private tapStart: { x: number; y: number } | null = null;

  // World modules
  private env: ReturnType<typeof buildWorldEnvironment>;
  private traffic: ReturnType<typeof createTrafficSystem>;
  private pShip: ReturnType<typeof buildPlayerShip>;
  private captain: ReturnType<typeof buildCaptainModel>;
  private fleet: AIVessel[];
  private mapRig: ReturnType<typeof createEarthMapScene>;
  private waterSky: ReturnType<typeof createWaterAndSky>;
  private physics = new MaritimePhysicsWorld();
  private sun: THREE.DirectionalLight;
  private hemi: THREE.HemisphereLight;
  private sunDir = new THREE.Vector3(-0.38, 0.38, -0.84).normalize();
  private tvScene = new THREE.Scene();
  private tvCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private rcst = new THREE.Raycaster();
  private maxAniso: number;
  private tex: ReturnType<typeof createProceduralTextures>;

  // Crane job state
  private craneJob: {
    active: boolean;
    mode: string;
    port: PortDef | null;
    slot: DeckSlot | null;
    phase: number;
    carriedMesh: THREE.Group | null;
    hex: number;
    kind: number;
  } = { active: false, mode: '', port: null, slot: null, phase: 0, carriedMesh: null, hex: 0, kind: 0 };

  // Scratch vectors & bound helpers (Zero-GC 90fps loop)
  private tmp = new THREE.Vector3();
  private tgt = new THREE.Vector3();
  private cctvPosTmp = new THREE.Vector3();
  private cctvTgtTmp = new THREE.Vector3();
  private cctvCamSave = new THREE.Vector3();
  private waveFnBound = (x: number, z: number) => waveH(x, z, this.T, this.sea);
  private clock = new THREE.Clock();
  private fogDay = new THREE.Color(0xc4dff0);
  private fogDusk = new THREE.Color(0xe68b5a);
  private fogNight = new THREE.Color(0x0d1c30);
  private sunDayDir = new THREE.Vector3(-0.38, 0.38, -0.84).normalize();
  private sunDuskDir = new THREE.Vector3(-0.55, 0.09, -0.82).normalize();
  private sunNightDir = new THREE.Vector3(0.3, 0.42, -0.85).normalize();
  private shoreFX: { mesh: THREE.Mesh; side: number; j: number; mat: THREE.MeshBasicMaterial }[] = [];
  private shoreRings: { mesh: THREE.Mesh; side: number; j: number; mat: THREE.MeshBasicMaterial }[] = [];
  private envMapRT: THREE.WebGLRenderTarget | null = null;

  constructor(host: HTMLElement, onHudUpdate: (hud: GameHUDState) => void, onEarn?: (ev: EarnEvent) => void) {
    this.host = host;
    this.onHudUpdate = onHudUpdate;
    this.onEarn = onEarn;
    this.isSoftwareGl = detectSoftwareWebGL();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(Math.max(window.devicePixelRatio || 1, 2.0), 2.6));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.24;
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.host.appendChild(this.renderer.domElement);

    this.maxAniso = Math.min(16, this.renderer.capabilities.getMaxAnisotropy() || 8);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.15, 4200);
    this.camera.rotation.order = 'YXZ';
    this.scene.fog = new THREE.FogExp2(0xc4dff0, 0.00068);

    // Studio Environment Reflection Map for crisp metallic & glass PBR fidelity
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envMapRT = pmrem.fromScene(roomEnv, 0.04);
    this.scene.environment = this.envMapRT.texture;
    (this.scene as THREE.Scene & { environmentIntensity?: number }).environmentIntensity = 0.78;
    roomEnv.dispose();
    pmrem.dispose();

    // Warm Key Sunlight + Cool Sky/Ground Hemisphere Light
    this.hemi = new THREE.HemisphereLight(0xe6f5ff, 0x4a5d48, 1.38);
    this.scene.add(this.hemi);

    this.sun = new THREE.DirectionalLight(0xfff4df, 2.3);
    this.sun.castShadow = !this.isSoftwareGl;
    this.sun.shadow.mapSize.set(2048, 2048);
    Object.assign(this.sun.shadow.camera, { left: -78, right: 78, top: 78, bottom: -78, near: 1, far: 280 });
    this.sun.shadow.bias = -0.00028;
    this.sun.shadow.normalBias = 0.018;
    this.scene.add(this.sun, this.sun.target);

    this.tex = createProceduralTextures(this.maxAniso);
    this.waterSky = createWaterAndSky(this.scene, this.sunDir);
    this.env = buildWorldEnvironment(this.scene, this.tex, this.maxAniso, this.isSoftwareGl);
    this.traffic = createTrafficSystem(this.scene, this.env.BRIDGES, this.tex, this.maxAniso);
    this.pShip = buildPlayerShip(this.scene, this.tex, this.maxAniso, this.isSoftwareGl, this.waterSky.timeU);
    this.captain = buildCaptainModel(this.scene);
    this.fleet = createAIFleet(this.scene, this.env.portContMats, this.tex, this.isSoftwareGl, this.maxAniso, this.waterSky.timeU);
    this.mapRig = createEarthMapScene(this.env.BRIDGES, this.maxAniso);

    this.tvScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.pShip.tvMat));

    this.buildLobbyShowcaseProps();
    this.pShip.ship.position.set(28.0, 0, 0);
    this.pShip.syncStackStairs();
    this.setupLobbyPose();

    for (const side of [-1, 1]) {
      for (let j = 0; j < 5; j++) {
        const mat = new THREE.MeshBasicMaterial({ color: 0xe9faff, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
        const strip = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
        strip.rotation.x = -Math.PI / 2;
        this.scene.add(strip);
        this.shoreFX.push({ mesh: strip, side, j, mat });
      }
      for (let j = 0; j < 3; j++) {
        const mat = new THREE.MeshBasicMaterial({ color: 0xd9f5ff, transparent: true, opacity: 0, depthWrite: false });
        const ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.09, 6, 36), mat);
        ring.rotation.x = -Math.PI / 2;
        this.scene.add(ring);
        this.shoreRings.push({ mesh: ring, side, j, mat });
      }
    }

    // Initial terrain & foliage build before first render
    this.env.updateTerrain(this.pShip.ship.position.x, this.pShip.ship.position.z);
    this.env.updateFoliageAndCity(this.pShip.ship.position.z);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.pushHudState();
    this.tick();
  }

  private buildLobbyShowcaseProps(): void {
    const g = this.lobbyStage;
    const metalM = new THREE.MeshStandardMaterial({ color: 0xb7c2cc, roughness: 0.35, metalness: 0.72 });
    const yellowM = new THREE.MeshStandardMaterial({ color: 0xf4b926, roughness: 0.42 });
    const darkM = new THREE.MeshStandardMaterial({ color: 0x1e242b, roughness: 0.55 });
    const crateM = new THREE.MeshStandardMaterial({ color: 0xf2aa1f, roughness: 0.52 });
    const orangeM = new THREE.MeshStandardMaterial({ color: 0xff5a1f, roughness: 0.38 });
    const whiteM = new THREE.MeshStandardMaterial({ color: 0xf6f8fa, roughness: 0.4 });

    // Harbor steel-and-yellow promenade railing along Port 0 quay curb (x = 37.3)
    const railZStart = -14;
    const railZEnd = 26;
    for (let rz = railZStart; rz <= railZEnd; rz += 3.2) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 1.05, 10), metalM);
      post.position.set(37.4, 4.38, rz);
      post.castShadow = !this.isSoftwareGl;
      g.add(post);
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.22, 10), yellowM);
      collar.position.set(37.4, 4.7, rz);
      g.add(collar);
    }
    for (const ry of [4.85, 4.42]) {
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, railZEnd - railZStart, 8), ry > 4.6 ? metalM : yellowM);
      bar.rotation.x = Math.PI / 2;
      bar.position.set(37.4, ry, (railZStart + railZEnd) / 2);
      g.add(bar);
    }

    // Prominent yellow-and-black mooring bollard right of Captain along quay curb
    const bollBase = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.52, 0.32, 16), darkM);
    bollBase.position.set(37.75, 3.98, 12.0);
    const bollBody = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.4, 0.9, 16), yellowM);
    bollBody.position.set(37.75, 4.55, 12.0);
    bollBody.castShadow = !this.isSoftwareGl;
    const bollCap = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.44, 0.18, 16), darkM);
    bollCap.position.set(37.75, 5.05, 12.0);
    g.add(bollBase, bollBody, bollCap);

    // Yellow harbor crates + orange/white lifebuoy ring on left foreground pier
    const crate1 = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.15, 1.4), crateM);
    crate1.position.set(38.3, 4.42, 21.8);
    crate1.rotation.y = 0.25;
    crate1.castShadow = !this.isSoftwareGl;
    const crate2 = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.82, 1.0), crateM);
    crate2.position.set(38.4, 5.4, 21.7);
    crate2.rotation.y = -0.1;
    g.add(crate1, crate2);

    const buoyGroup = new THREE.Group();
    buoyGroup.position.set(39.05, 4.46, 21.2);
    buoyGroup.rotation.set(-0.24, 0.55, 0);
    const buoyRing = new THREE.Mesh(new THREE.TorusGeometry(0.54, 0.135, 12, 24), orangeM);
    buoyRing.castShadow = !this.isSoftwareGl;
    buoyGroup.add(buoyRing);
    for (let k = 0; k < 4; k++) {
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.29, 0.29), whiteM);
      const ang = (k * Math.PI) / 2;
      stripe.position.set(Math.cos(ang) * 0.54, Math.sin(ang) * 0.54, 0);
      stripe.rotation.z = ang;
      buoyGroup.add(stripe);
    }
    g.add(buoyGroup);

    // Tall white flagpole with waving Bangladesh flag on left behind crates
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 8.8, 12), whiteM);
    pole.position.set(37.6, 8.2, 18.8);
    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), yellowM);
    finial.position.set(37.6, 12.7, 18.8);
    g.add(pole, finial);

    this.lobbyFlagGeo = new THREE.PlaneGeometry(3.1, 1.9, 20, 10);
    this.lobbyFlagBase = new Float32Array(this.lobbyFlagGeo.attributes.position.array);
    this.lobbyFlagGroup = new THREE.Group();
    this.lobbyFlagGroup.position.set(37.6, 11.45, 18.8);
    const flagMesh = new THREE.Mesh(
      this.lobbyFlagGeo,
      new THREE.MeshStandardMaterial({ map: this.tex.bdFlag, side: THREE.DoubleSide, roughness: 0.65 })
    );
    flagMesh.position.set(1.55, 0, 0);
    this.lobbyFlagGroup.add(flagMesh);
    g.add(this.lobbyFlagGroup);

    // Subtle warm studio key-fill light for the Lobby Captain hero
    const lobbyHeroFill = new THREE.PointLight(0xfff1dc, 2.8, 12, 1.4);
    lobbyHeroFill.position.set(42.0, 5.9, 23.4);
    g.add(lobbyHeroFill);

    this.scene.add(g);
  }

  private setupLobbyPose(): void {
    this.lobbyStage.visible = true;
    this.scene.add(this.camera);
    this.camera.scale.setScalar(1);
    this.camera.fov = 50;
    this.camera.updateProjectionMatrix();

    // Position player ship anchored in sunny harbor with BOW facing diagonally toward foreground pier & camera
    this.psi = 3.84;
    this.pShip.ship.scale.setScalar(this.shipScale);
    this.pShip.ship.position.set(-4.5, 0, -45.0);
    this.pShip.ship.rotation.set(0, this.psi, 0);
    this.pShip.gangwayPivot.rotation.z = 1.2;

    // Position lifelike Captain hero standing naturally in foreground pier looking toward camera
    this.captain.playerModel.visible = true;
    this.captain.playerModel.position.set(40.3, 3.84, 21.6);
    this.captain.playerModel.rotation.set(0, -2.42, 0);
    this.captain.torso.position.set(0, 0.90, 0);
    this.captain.torso.rotation.set(0, 0.04, 0);
    this.captain.head.rotation.set(-0.02, -0.08, 0);
    this.captain.legL.rotation.set(0.06, 0, 0.02);
    this.captain.legR.rotation.set(-0.05, 0, -0.02);
    this.captain.kneeL.rotation.x = -0.08;
    this.captain.kneeR.rotation.x = -0.04;
    this.captain.armL.rotation.set(0.04, 0, 0.08);
    this.captain.armR.rotation.set(-0.02, 0, -0.08);
    this.captain.forearmL.rotation.x = 0.22;
    this.captain.forearmR.rotation.x = 0.18;

    // Reset Lobby camera framing
    this.lobbyCamPreset = 'overview';
    this.lobbyCamPos.set(43.4, 5.5, 25.0);
    this.lobbyCamTarget.set(27.5, 5.2, 2.0);
    this.camera.position.copy(this.lobbyCamPos);
    this.camera.lookAt(this.lobbyCamTarget);
  }

  public setLobbyCameraPreset(view: LobbyCameraView): void {
    this.lobbyCamPreset = view;
    if (!this.running) {
      this.captain.playerModel.visible = view === 'overview';
    }
  }

  private bindEvents(): void {
    window.addEventListener('resize', this.onResize);
    document.addEventListener('fullscreenchange', this.onFsResize);
    document.addEventListener('webkitfullscreenchange', this.onFsResize);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('mouseleave', this.onMouseLeave);

    const dom = this.renderer.domElement;
    dom.addEventListener('mousedown', this.onMouseDown);
    dom.addEventListener('touchstart', this.onTouchStart, { passive: true });
    dom.addEventListener('touchmove', this.onTouchMove, { passive: true });
    dom.addEventListener('touchend', this.onTouchEnd);
    dom.addEventListener('touchcancel', this.onTouchEnd);
    dom.addEventListener('wheel', this.onMapWheel, { passive: false });
    dom.addEventListener('contextmenu', this.onContextMenu);
    dom.addEventListener('pointerdown', this.onMapPointerDown);
    window.addEventListener('pointermove', this.onMapPointerMove);
    window.addEventListener('pointerup', this.onMapPointerUp);
    window.addEventListener('pointercancel', this.onMapPointerUp);
    dom.addEventListener('webglcontextlost', this.onContextLost);
    dom.addEventListener('webglcontextrestored', this.onContextRestored);
  }

  private onContextLost = (e: Event) => {
    e.preventDefault();
    this.contextLost = true;
    this.pushHudState();
  };

  private onContextRestored = () => {
    this.contextLost = false;
    this.pushHudState();
  };

  private applyRendererQuality(): void {
    if (this.isSoftwareGl) return;
    const nativeDpr = window.devicePixelRatio || 1;
    // Always enforce crisp, pixel-free high-definition rendering across every preset
    const floor = this.graphicsQuality === 'ultra90' ? 2.0 : 1.75;
    const cap = this.graphicsQuality === 'ultra90' ? 2.6 : this.msaaEnabled ? 2.35 : 2.15;
    this.renderer.setPixelRatio(Math.min(Math.max(nativeDpr, floor), cap));
    this.renderer.toneMappingExposure =
      this.graphicsQuality === 'ultra90' ? 1.25 : this.graphicsQuality === 'hd' ? 1.23 : 1.21;
    (this.scene as THREE.Scene & { environmentIntensity?: number }).environmentIntensity =
      this.graphicsQuality === 'ultra90' ? 0.78 : this.graphicsQuality === 'hd' ? 0.74 : 0.7;
  }

  private onResize = () => {
    if (this.disposed) return;
    if (typeof window.matchMedia === 'function') {
      this.isCoarsePointer = window.matchMedia('(pointer:coarse)').matches;
    }
    this.applyRendererQuality();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.mapRig.mapCamera.aspect = window.innerWidth / window.innerHeight;
    this.mapRig.mapCamera.updateProjectionMatrix();
  };

  private onFsResize = () => {
    setTimeout(this.onResize, 80);
  };

  private onKeyDown = (e: KeyboardEvent) => {
    this.audio.unlock();
    this.keys[e.code] = true;
    if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
    if (!e.repeat) this.once(e.code);
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.keys[e.code] = false;
  };

  private look(dx: number, dy: number): void {
    this.yawT -= dx;
    this.pitchT = Math.max(-1.46, Math.min(1.46, this.pitchT - dy));
  }

  private getSensMultiplier(): number {
    const modeSens = this.camMode === 0 && !this.helm ? this.fppSens : this.cameraSens;
    return Math.max(0.25, modeSens * (0.7 + this.msaaSens * 0.3));
  }

  private onMouseMove = (e: MouseEvent) => {
    if (!this.running || this.isCoarsePointer || this.mapOpen) return;
    const sens = this.getSensMultiplier();
    if (document.pointerLockElement === this.renderer.domElement) {
      this.look(e.movementX * 0.0032 * sens, e.movementY * 0.0032 * sens);
      this.edgeTurn = 0;
    } else {
      if (this.lastCursor) {
        const dx = e.clientX - this.lastCursor.x;
        const dy = e.clientY - this.lastCursor.y;
        if (Math.abs(dx) < 120 && Math.abs(dy) < 120) this.look(dx * 0.0048 * sens, dy * 0.0048 * sens);
      }
      this.lastCursor = { x: e.clientX, y: e.clientY };
      this.edgeTurn = e.clientX < 42 ? 1.6 : e.clientX > window.innerWidth - 42 ? -1.6 : 0;
    }
  };

  private onMouseLeave = () => {
    this.lastCursor = null;
    this.edgeTurn = 0;
  };

  private onMouseDown = (e: MouseEvent) => {
    this.audio.unlock();
    if (!this.running || this.isCoarsePointer || this.mapOpen) return;
    if (document.pointerLockElement === this.renderer.domElement) this.pick(0, 0);
    else {
      this.tryPointerLock();
      this.pick((e.clientX / window.innerWidth) * 2 - 1, 1 - (e.clientY / window.innerHeight) * 2);
    }
  };

  private onTouchStart = (e: TouchEvent) => {
    this.audio.unlock();
    if (this.mapOpen) return;
    for (const t of Array.from(e.changedTouches)) {
      if (this.lookId === null) {
        this.lookId = t.identifier;
        this.lookPrev = { x: t.clientX, y: t.clientY };
        this.tapStart = { x: t.clientX, y: t.clientY };
      }
    }
  };

  private onTouchMove = (e: TouchEvent) => {
    if (this.mapOpen) return;
    const sens = this.getSensMultiplier();
    for (const t of Array.from(e.changedTouches)) {
      if (t.identifier === this.lookId && this.lookPrev) {
        this.look((t.clientX - this.lookPrev.x) * 0.0082 * sens, (t.clientY - this.lookPrev.y) * 0.0082 * sens);
        this.lookPrev = { x: t.clientX, y: t.clientY };
      }
    }
  };

  private onTouchEnd = (e: TouchEvent) => {
    for (const t of Array.from(e.changedTouches)) {
      if (t.identifier === this.lookId) {
        if (!this.mapOpen && this.tapStart && this.running && Math.hypot(t.clientX - this.tapStart.x, t.clientY - this.tapStart.y) < 12) {
          this.pick((t.clientX / window.innerWidth) * 2 - 1, 1 - (t.clientY / window.innerHeight) * 2);
        }
        this.lookId = null;
        this.lookPrev = null;
        this.tapStart = null;
      }
    }
  };

  // Map Pointer / Wheel interactions
  private mDrag = false;
  private mRight = false;
  private mStart: { x: number; y: number } | null = null;
  private mMoved = 0;
  private pinchDist0: number | null = null;
  private activeTouches = new Map<number, { x: number; y: number }>();

  private onMapWheel = (e: WheelEvent) => {
    if (!this.mapOpen) return;
    e.preventDefault();
    this.mapRig.zoomBy(1 + e.deltaY * 0.0011);
  };

  private onContextMenu = (e: MouseEvent) => {
    if (this.mapOpen) e.preventDefault();
  };

  private onMapPointerDown = (e: PointerEvent) => {
    if (!this.mapOpen) return;
    this.activeTouches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    this.mDrag = true;
    this.mRight = e.button === 2 || e.shiftKey;
    this.mStart = { x: e.clientX, y: e.clientY };
    this.mMoved = 0;
    if (this.activeTouches.size === 2) {
      const pts = Array.from(this.activeTouches.values());
      this.pinchDist0 = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    }
  };

  private onMapPointerMove = (e: PointerEvent) => {
    if (!this.mapOpen || !this.mDrag) return;
    if (this.activeTouches.has(e.pointerId)) this.activeTouches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.activeTouches.size === 2) {
      const pts = Array.from(this.activeTouches.values());
      const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (this.pinchDist0) this.mapRig.zoomBy(this.pinchDist0 / Math.max(20, d));
      this.pinchDist0 = d;
      return;
    }
    if (!this.mStart) return;
    const dx = e.clientX - this.mStart.x;
    const dy = e.clientY - this.mStart.y;
    this.mMoved += Math.hypot(dx, dy);
    this.mStart = { x: e.clientX, y: e.clientY };
    if (this.mRight) this.mapRig.orbitBy(dx, dy);
    else this.mapRig.panBy(dx, dy);
  };

  private onMapPointerUp = (e: PointerEvent) => {
    this.activeTouches.delete(e.pointerId);
    if (this.activeTouches.size < 2) this.pinchDist0 = null;
    if (this.mapOpen && this.mDrag && this.mMoved < 10 && !this.mRight) {
      this.rcst.setFromCamera(
        new THREE.Vector2((e.clientX / window.innerWidth) * 2 - 1, 1 - (e.clientY / window.innerHeight) * 2),
        this.mapRig.mapCamera
      );
      const h = this.rcst.intersectObjects(this.mapRig.mapPortPickers)[0];
      if (h && h.object.userData.portId !== undefined) {
        this.selectTargetPort(h.object.userData.portId);
      }
    }
    if (this.activeTouches.size === 0) this.mDrag = false;
  };

  private tryPointerLock(): void {
    try {
      const req = this.renderer.domElement.requestPointerLock?.() as unknown as Promise<void> | undefined;
      if (req && typeof req.catch === 'function') req.catch(() => {});
    } catch {
      // Ignore
    }
  }

  public applyLobbySelection(
    shipId: string,
    charId: string,
    mapIdx: number,
    customShipName?: string,
    companyName?: string,
    customColors?: ShipCustomColors
  ): void {
    const shipPreset = SHIP_CATALOG.find((s) => s.id === shipId) || SHIP_CATALOG[0];
    this.customShipName = (customShipName ?? '').trim();
    this.companyName = (companyName ?? '').trim() || 'বেঙ্গল শিপিং লাইন';
    this.pShip.setShipAppearance(shipPreset, this.customShipName, this.companyName, customColors);
    this.baseShipMaxSpeed = shipPreset.maxKnots / 1.944;
    this.maxShipSpeed = this.baseShipMaxSpeed * this.enginePowerMult * (this.engineTuneBonus ? 1.12 : 1);

    const charPreset = CHARACTER_CATALOG.find((c) => c.id === charId) || CHARACTER_CATALOG[0];
    this.captain.applyCharacterPreset(charPreset);

    this.selectedMapIdx = Math.max(0, Math.min(LOBBY_MAPS.length - 1, mapIdx));
    const mapDef = LOBBY_MAPS[this.selectedMapIdx];
    this.targetPortId = mapDef.targetPortId;
    this.pushHudState();
  }

  public applyUpgrades(
    shipScaleLevel: number,
    enginePowerLevel: number,
    charSpeedLevel: number,
    hullArmorLevel = 1,
    fuelCapLevel = 1,
    cargoBonusLevel = 1
  ): void {
    this.shipScale = getShipScaleForLevel(shipScaleLevel);
    this.enginePowerMult = getEngineMultForLevel(enginePowerLevel);
    this.charSpeedMult = getCharSpeedMultForLevel(charSpeedLevel);
    this.hullArmorMult = getHullArmorMultForLevel(hullArmorLevel);
    this.fuelCapMult = getFuelCapMultForLevel(fuelCapLevel);
    this.cargoBonusMult = getCargoBonusMultForLevel(cargoBonusLevel);
    this.pShip.ship.scale.setScalar(this.shipScale);
    if (!this.onPort && this.camMode !== 2 && this.running) {
      this.camera.scale.setScalar(1 / this.shipScale);
    }
    this.maxShipSpeed = this.baseShipMaxSpeed * this.enginePowerMult * (this.engineTuneBonus ? 1.12 : 1);
    this.pushHudState();
  }

  public applySettings(
    soundEnabled: boolean,
    dayMode: 0 | 1 | 2,
    seaLevel: number,
    engineTuneBonus: boolean,
    graphicsQuality: 'high' | 'hd' | 'ultra90' = 'hd',
    fpsTarget: 60 | 90 = 90,
    msaaEnabled = true,
    cameraSens = 1.0,
    fppSens = 1.0,
    msaaSens = 1.0
  ): void {
    this.muted = !soundEnabled;
    this.dayMode = dayMode;
    this.sea = seaLevel;
    this.engineTuneBonus = engineTuneBonus;
    this.maxShipSpeed = this.baseShipMaxSpeed * this.enginePowerMult * (engineTuneBonus ? 1.12 : 1);
    this.graphicsQuality = graphicsQuality;
    this.fpsTarget = fpsTarget;
    this.msaaEnabled = msaaEnabled;
    this.cameraSens = cameraSens;
    this.fppSens = fppSens;
    this.msaaSens = msaaSens;

    this.applyRendererQuality();
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.pushHudState();
  }

  private resetCraneJob(): void {
    const pt = this.craneJob.port;
    if (pt) {
      const crane = this.env.portCranes[pt.id];
      const st = this.traffic.portServiceTrucks[pt.id];
      if (crane) {
        if (this.craneJob.carriedMesh) {
          crane.carrySlot.remove(this.craneJob.carriedMesh);
          disposeContainerGroup(this.craneJob.carriedMesh, this.tex.wood);
        }
        while (crane.carrySlot.children.length) {
          const ch = crane.carrySlot.children[0];
          crane.carrySlot.remove(ch);
          disposeContainerGroup(ch, this.tex.wood);
        }
        crane.trolleyX = -4;
        crane.spreaderY = -4.5;
        crane.trolley.position.x = -4;
        crane.spreader.position.y = -4.5;
        const len = Math.max(1, -crane.spreaderY - 0.4);
        for (const cab of crane.cables) {
          cab.scale.y = len;
          cab.position.y = -len / 2;
        }
      }
      if (st) {
        while (st.tr.cargoMount.children.length) {
          const ch = st.tr.cargoMount.children[0];
          st.tr.cargoMount.remove(ch);
          disposeContainerGroup(ch, this.tex.wood);
        }
        st.z = st.homeZ;
        st.hasBox = false;
        st.tr.tg.position.set(pt.side * 44, 3.82, st.homeZ);
      }
    } else if (this.craneJob.carriedMesh) {
      this.craneJob.carriedMesh.parent?.remove(this.craneJob.carriedMesh);
      disposeContainerGroup(this.craneJob.carriedMesh, this.tex.wood);
    }
    this.craneJob = { active: false, mode: '', port: null, slot: null, phase: 0, carriedMesh: null, hex: 0, kind: 0 };
  }

  public startGame(): void {
    const mapDef = LOBBY_MAPS[this.selectedMapIdx] || LOBBY_MAPS[0];
    const startPort = PORTS[mapDef.portId] || PORTS[0];

    this.resetCraneJob();
    this.lobbyStage.visible = false;
    if (this.env.portCranes[0]) this.env.portCranes[0].cg.visible = true;
    this.running = true;
    this.mapOpen = false;
    this.cctvOn = false;
    this.binocularOn = false;
    this.routeConfirmed = false;
    this.originPortId = startPort.id;
    this.onPort = false;
    this.helm = false;
    this.sitting = false;
    this.anchored = true;
    this.anchorDrop = 1;
    this.anchorSplashT = 0;
    this.gangwayDown = true;
    this.engineOn = false;
    this.thr = 0;
    this.rud = 0;
    this.rpm = 0;
    this.yawRate = 0;
    this.engineGear = 2;
    this.targetGear = 2;
    this.pendingGearTimer = 0;
    this.engOrderTimer = 0;
    this.speedObj.speed = 0;
    this.autoDocking = null;
    this.apOn = false;
    this.keys = {};
    this.tm = { jx: 0, jy: 0, rud: 0, autoSprint: false, sprintToggle: false };
    this.shipTrail = [];
    this.trailT = 0;

    this.psi = startPort.side > 0 ? 0 : Math.PI;
    this.prevPsi = this.psi;
    this.pShip.ship.scale.setScalar(this.shipScale);
    this.pShip.ship.position.set(startPort.side * 28.0, 0, startPort.z);
    this.pShip.ship.rotation.set(0, this.psi, 0);
    this.physics.lockAnchor(true, startPort.side * 28.0, startPort.z, this.psi);
    this.lastShipPos.set(startPort.side * 28.0, startPort.z);
    this.sailedDistAccum = 0;
    this.targetPortId =
      mapDef.targetPortId !== startPort.id ? mapDef.targetPortId : (startPort.id + 2) % PORTS.length;

    this.p = { x: 0, y: 4, z: 31 };
    this.jmp = { o: 0, v: 0 };
    this.yaw = this.yawT = 0;
    this.pitch = this.pitchT = 0;
    this.camMode = 0;
    this.captain.playerModel.visible = false;
    this.pShip.ship.add(this.camera);
    this.camera.scale.setScalar(1 / this.shipScale);
    this.camera.fov = 58;
    this.camera.updateProjectionMatrix();

    const tp = PORTS[this.targetPortId] || PORTS[2];
    this.mapRig.setCenter((startPort.side * 40 + tp.side * 40) * 0.5, (startPort.z + tp.z) * 0.5);
    this.mapRig.setDist(1750);

    this.env.updateTerrain(this.pShip.ship.position.x, this.pShip.ship.position.z);
    this.env.updateFoliageAndCity(this.pShip.ship.position.z);

    this.audio.init();
    this.requestFullscreen(true);
    this.pushHudState();
  }

  public saveRoute(): void {
    if (this.originPortId === this.targetPortId) {
      this.targetPortId = (this.targetPortId + 1) % PORTS.length;
    }
    this.routeConfirmed = true;
    this.mapOpen = false;
    const coarse = window.matchMedia('(pointer:coarse)').matches;
    if (!coarse) this.tryPointerLock();
    this.pushHudState();
  }

  public returnToLobby(): void {
    if (document.pointerLockElement === this.renderer.domElement) {
      document.exitPointerLock();
    }
    this.resetCraneJob();
    this.running = false;
    this.mapOpen = false;
    this.cctvOn = false;
    this.binocularOn = false;
    this.engineOn = false;
    this.anchored = true;
    this.anchorDrop = 1;
    this.anchorSplashT = 0;
    this.gangwayDown = true;
    this.helm = false;
    this.sitting = false;
    this.apOn = false;
    this.autoDocking = null;
    this.thr = 0;
    this.rud = 0;
    this.rpm = 0;
    this.yawRate = 0;
    this.engineGear = 2;
    this.targetGear = 2;
    this.pendingGearTimer = 0;
    this.engOrderTimer = 0;
    this.speedObj.speed = 0;
    this.keys = {};
    this.tm = { jx: 0, jy: 0, rud: 0, autoSprint: false, sprintToggle: false };
    this.shipTrail = [];
    this.audio.update(this.muted, false, 0, false, 0);
    this.setupLobbyPose();
    this.pushHudState();
  }

  public requestFullscreen(enterOnly = false): void {
    try {
      const el = document.documentElement as HTMLElement & {
        webkitRequestFullscreen?: () => Promise<void>;
      };
      const doc = document as Document & {
        webkitFullscreenElement?: Element;
        webkitExitFullscreen?: () => Promise<void>;
      };
      const isFs = !!(document.fullscreenElement || doc.webkitFullscreenElement);
      if (!isFs) {
        const req = el.requestFullscreen || el.webkitRequestFullscreen;
        if (req) {
          Promise.resolve(req.call(el))
            .then(() => {
              const coarse = window.matchMedia('(pointer:coarse)').matches;
              if (coarse && screen.orientation && 'lock' in screen.orientation) {
                (screen.orientation as ScreenOrientation & { lock: (o: string) => Promise<void> }).lock('landscape').catch(() => {});
              }
              setTimeout(this.onResize, 100);
            })
            .catch(() => {});
        }
      } else if (!enterOnly) {
        const ex = document.exitFullscreen || doc.webkitExitFullscreen;
        if (ex) Promise.resolve(ex.call(document)).catch(() => {});
      }
    } catch {
      // Ignore
    }
  }

  // Keep windshield 100% unobstructed: never push toast banners/notifications over the front glass during driving
  private say(_t: string): void {
    // Intentional no-op to keep driving windshield unobstructed
  }

  private near(h: { x: number; z: number; lv: number }): boolean {
    return !this.onPort && Math.hypot(this.p.x - h.x, this.p.z - h.z) < 2.3 && Math.abs(this.p.y - h.lv) < 1.5;
  }

  private getDockedPort(): PortDef | null {
    for (const pt of PORTS) {
      const tP = pt.side > 0 ? 0 : Math.PI;
      if (
        Math.abs(this.pShip.ship.position.z - pt.z) < 136 &&
        Math.abs(this.pShip.ship.position.x - pt.side * 28.0) < 3.6 &&
        Math.abs(Math.atan2(Math.sin(this.psi - tP), Math.cos(this.psi - tP))) < 0.3
      ) {
        return pt;
      }
    }
    return null;
  }

  private getApproachPort(): PortDef | null {
    for (const pt of PORTS) {
      if (Math.hypot(this.pShip.ship.position.x - pt.side * 28.0, this.pShip.ship.position.z - pt.z) < 165) return pt;
    }
    return null;
  }

  private nearGangway(): boolean {
    if (!this.onPort) return this.near(GW_SHIP);
    if (!this.gangwayDown) return false;
    const lp = this.pShip.ship.worldToLocal(new THREE.Vector3(this.p.x, this.p.y, this.p.z));
    return lp.x > 7.0 && lp.x < 14.2 && Math.abs(lp.z - 8.4) < 2.4;
  }

  private findNearestContainerDoor(): OpenableContainer | null {
    if (!this.onPort) {
      let best: OpenableContainer | null = null;
      let bd = 2.6;
      for (const sl of this.pShip.DECK_SLOTS) {
        if (!sl.hasContainer || Math.abs(this.p.y - sl.y) > 1.8) continue;
        const d = Math.hypot(this.p.x - sl.x, this.p.z - (sl.z + 3.15));
        if (d < bd) {
          bd = d;
          best = sl;
        }
      }
      return best;
    }
    let best: OpenableContainer | null = null;
    let bd = 2.6;
    for (const pc of this.env.portOpenContainers) {
      const d = Math.hypot(this.p.x - pc.x, this.p.z - (pc.z + 3.15));
      if (d < bd) {
        bd = d;
        best = pc;
      }
    }
    return best;
  }

  private findSitSpot(): { x: number; y: number; z: number; faceYaw: number; label: string } | null {
    if (this.onPort || this.helm) return null;
    for (const s of this.pShip.SEAT_SPOTS) {
      if (Math.hypot(this.p.x - s.x, this.p.z - s.z) < 2.2 && Math.abs(this.p.y - s.y) < 1.35) {
        return s;
      }
    }
    for (const sl of this.pShip.DECK_SLOTS) {
      if (!sl.hasContainer) continue;
      const topY = sl.y + 2.72;
      if (Math.abs(this.p.x - sl.x) < 1.6 && Math.abs(this.p.z - sl.z) < 3.25 && Math.abs(this.p.y - topY) < 0.75) {
        return {
          x: sl.x,
          y: topY,
          z: sl.z,
          faceYaw: sl.x < 0 ? 0.55 : -0.55,
          label: 'কন্টেইনারের উপর পর্যবেক্ষণ আসন',
        };
      }
    }
    return null;
  }

  public toggleBinoculars(): void {
    this.binocularOn = !this.binocularOn;
    this.say(this.binocularOn ? '🔭 দূরবীন জুম চালু (অন্য জাহাজ কাছ থেকে দেখুন)' : '🔭 স্বাভাবিক ভিউ');
    this.pushHudState();
  }

  private toggleContainerDoor(c: OpenableContainer): void {
    if (this.craneJob.active && this.craneJob.slot === c) {
      this.say('⏳ ক্রেন এই কন্টেইনারটি নিয়ে কাজ করছে!');
      return;
    }
    c.open = !c.open;
    this.say(c.open ? '📦 কন্টেইনারের দরজা খোলা হয়েছে — ভেতরের মাল দেখুন' : '📦 কন্টেইনারের দরজা বন্ধ করা হয়েছে');
  }

  public startCraneOp(mode: 'load' | 'unload'): void {
    const pt = this.getDockedPort();
    if (!pt) {
      this.say('⚠ ক্রেন চালাতে যেকোনো বন্দরে নোঙর (K) করুন!');
      return;
    }
    if (Math.abs(this.speedObj.speed) > 0.8) {
      this.say('⚠ ক্রেন ব্যবহারের আগে জাহাজ সম্পূর্ণ থামান!');
      return;
    }
    if (this.craneJob.active) {
      this.say('⏳ একটি ক্রেন কাজ চলছে...');
      return;
    }
    const crane = this.env.portCranes[pt.id];
    const st = this.traffic.portServiceTrucks[pt.id];
    if (!crane || !st) return;

    if (mode === 'unload') {
      const slot =
        this.pShip.DECK_SLOTS.find((s) => s.hasContainer && s.tier === 1) ||
        this.pShip.DECK_SLOTS.find((s) => s.hasContainer && (s.tier === 1 || !this.pShip.DECK_SLOTS[s.topIdx].hasContainer));
      if (!slot) {
        this.say('📦 জাহাজে আনলোড করার মতো কন্টেইনার নেই!');
        return;
      }
      slot.open = false;
      this.craneJob = { active: true, mode: 'unload', port: pt, slot, phase: 0, carriedMesh: null, hex: slot.hex, kind: slot.cargoKind };
      st.z = st.homeZ;
      st.hasBox = false;
      this.say(`🏗️ ${pt.name}: ক্রেন কন্টেইনার নামিয়ে ট্রাকে তুলছে...`);
    } else {
      const slot =
        this.pShip.DECK_SLOTS.find((s) => !s.hasContainer && s.tier === 0) ||
        this.pShip.DECK_SLOTS.find((s) => !s.hasContainer && this.pShip.DECK_SLOTS[s.baseIdx].hasContainer);
      if (!slot) {
        this.say('📦 জাহাজের সব ১২টি স্লট পূর্ণ!');
        return;
      }
      const hex = PORT_CONT_COLORS[Math.floor(Math.random() * PORT_CONT_COLORS.length)];
      const kind = Math.floor(Math.random() * 3);
      this.craneJob = { active: true, mode: 'load', port: pt, slot, phase: 0, carriedMesh: null, hex, kind };
      while (st.tr.cargoMount.children.length) {
        const ch = st.tr.cargoMount.children[0];
        st.tr.cargoMount.remove(ch);
        disposeContainerGroup(ch, this.tex.wood);
      }
      st.tr.cargoMount.add(createOpenableContainer(hex, kind, pt.name.split(' ')[0], this.tex, this.maxAniso).g);
      st.hasBox = true;
      st.z = st.homeZ;
      this.say(`🏗️ ${pt.name}: ট্রাক থেকে কন্টেইনার তুলে ${slot.tier === 1 ? '২য় তলায় স্ট্যাক ও ' : ''}লক করা হচ্ছে...`);
    }
  }

  private updateCraneJob(dt: number): void {
    for (const pt of PORTS) {
      const crane = this.env.portCranes[pt.id];
      const st = this.traffic.portServiceTrucks[pt.id];
      if (!crane || !st) continue;

      if (!this.craneJob.active || this.craneJob.port?.id !== pt.id || !this.craneJob.slot) {
        crane.trolleyX += (-4 - crane.trolleyX) * Math.min(1, dt * 2);
        crane.spreaderY += (-4.5 - crane.spreaderY) * Math.min(1, dt * 2);
        crane.trolley.position.x = crane.trolleyX;
        crane.spreader.position.y = crane.spreaderY;
        const len = Math.max(1, -crane.spreaderY - 0.4);
        for (const cab of crane.cables) {
          cab.scale.y = len;
          cab.position.y = -len / 2;
        }
        continue;
      }

      const s = pt.side;
      const slot = this.craneJob.slot;
      const slotWorld = this.pShip.ship.localToWorld(this.tmp.set(slot.x, slot.y, slot.z));
      const slotCraneX = (slotWorld.x - s * 44) * (s > 0 ? 1 : -1);
      const truckCraneX = 0;
      const truckY = -14.0;
      const shipY = slot.tier === 1 ? -11.0 : -13.7;
      const highY = -3.0;

      const moveTrolley = (tx: number, ty: number) => {
        crane.trolleyX += (tx - crane.trolleyX) * Math.min(1, dt * 3.2);
        crane.spreaderY += (ty - crane.spreaderY) * Math.min(1, dt * 3.2);
        crane.trolley.position.x = crane.trolleyX;
        crane.spreader.position.y = crane.spreaderY;
        const len = Math.max(1, -crane.spreaderY - 0.4);
        for (const cab of crane.cables) {
          cab.scale.y = len;
          cab.position.y = -len / 2;
        }
        return Math.abs(tx - crane.trolleyX) < 0.35 && Math.abs(ty - crane.spreaderY) < 0.35;
      };

      if (this.craneJob.mode === 'unload') {
        if (this.craneJob.phase === 0) {
          st.z += (st.craneZ - st.z) * Math.min(1, dt * 1.8);
          st.tr.tg.position.set(s * 44, 3.82, st.z);
          for (const w of st.tr.wheels) w.rotation.x -= dt * 6;
          if (moveTrolley(slotCraneX, highY) && Math.abs(st.z - st.craneZ) < 0.6) this.craneJob.phase = 1;
        } else if (this.craneJob.phase === 1) {
          if (moveTrolley(slotCraneX, shipY)) {
            slot.hasContainer = false;
            slot.locked = false;
            slot.mesh.visible = false;
            this.pShip.syncStackStairs();
            const c = createOpenableContainer(this.craneJob.hex, this.craneJob.kind, 'PORT CARGO', this.tex, this.maxAniso);
            crane.carrySlot.add(c.g);
            this.craneJob.carriedMesh = c.g;
            this.craneJob.phase = 2;
          }
        } else if (this.craneJob.phase === 2) {
          if (moveTrolley(slotCraneX, highY)) this.craneJob.phase = 3;
        } else if (this.craneJob.phase === 3) {
          if (moveTrolley(truckCraneX, highY)) this.craneJob.phase = 4;
        } else if (this.craneJob.phase === 4) {
          if (moveTrolley(truckCraneX, truckY)) {
            if (this.craneJob.carriedMesh) {
              crane.carrySlot.remove(this.craneJob.carriedMesh);
              disposeContainerGroup(this.craneJob.carriedMesh, this.tex.wood);
              this.craneJob.carriedMesh = null;
            }
            while (st.tr.cargoMount.children.length) {
              const ch = st.tr.cargoMount.children[0];
              st.tr.cargoMount.remove(ch);
              disposeContainerGroup(ch, this.tex.wood);
            }
            st.tr.cargoMount.add(
              createOpenableContainer(this.craneJob.hex, this.craneJob.kind, 'PORT CARGO', this.tex, this.maxAniso).g
            );
            st.hasBox = true;
            this.craneJob.phase = 5;
          }
        } else if (this.craneJob.phase === 5) {
          moveTrolley(truckCraneX, highY);
          st.z += (st.outZ - st.z) * Math.min(1, dt * 0.55);
          st.tr.tg.position.set(s * 44, 3.82, st.z);
          for (const w of st.tr.wheels) w.rotation.x -= dt * 8;
          if (Math.abs(st.z - st.outZ) < 2.0) {
            st.z = st.homeZ;
            st.hasBox = false;
            while (st.tr.cargoMount.children.length) {
              const ch = st.tr.cargoMount.children[0];
              st.tr.cargoMount.remove(ch);
              disposeContainerGroup(ch, this.tex.wood);
            }
            st.tr.tg.position.set(s * 44, 3.82, st.z);
            this.craneJob.active = false;
            const cargoSizeBonus = (1 + (this.shipScale - 1) * 0.85) * this.cargoBonusMult;
            if (slot.originPortId !== pt.id) {
              this.deliveredCount++;
              this.onEarn?.({
                type: 'delivery',
                taka: Math.round(2500 * cargoSizeBonus),
                coins: 0,
                diamonds: 2,
                xp: 80,
                portId: pt.id,
                isNight: this.dayMode > 0,
              });
            } else {
              this.onEarn?.({
                type: 'unload',
                taka: Math.round(800 * cargoSizeBonus),
                coins: 0,
                diamonds: 0,
                xp: 35,
                portId: pt.id,
                isNight: this.dayMode > 0,
              });
            }
          }
        }
      } else if (this.craneJob.mode === 'load') {
        if (this.craneJob.phase === 0) {
          st.z += (st.craneZ - st.z) * Math.min(1, dt * 1.8);
          st.tr.tg.position.set(s * 44, 3.82, st.z);
          for (const w of st.tr.wheels) w.rotation.x -= dt * 6;
          if (moveTrolley(truckCraneX, highY) && Math.abs(st.z - st.craneZ) < 0.6) this.craneJob.phase = 1;
        } else if (this.craneJob.phase === 1) {
          if (moveTrolley(truckCraneX, truckY)) {
            while (st.tr.cargoMount.children.length) {
              const ch = st.tr.cargoMount.children[0];
              st.tr.cargoMount.remove(ch);
              disposeContainerGroup(ch, this.tex.wood);
            }
            st.hasBox = false;
            const tag = this.companyName || 'TAMIM SHIP';
            const c = createOpenableContainer(this.craneJob.hex, this.craneJob.kind, tag, this.tex, this.maxAniso);
            crane.carrySlot.add(c.g);
            this.craneJob.carriedMesh = c.g;
            this.craneJob.phase = 2;
          }
        } else if (this.craneJob.phase === 2) {
          if (moveTrolley(truckCraneX, highY)) this.craneJob.phase = 3;
        } else if (this.craneJob.phase === 3) {
          if (moveTrolley(slotCraneX, highY)) this.craneJob.phase = 4;
        } else if (this.craneJob.phase === 4) {
          if (moveTrolley(slotCraneX, shipY)) {
            if (this.craneJob.carriedMesh) {
              crane.carrySlot.remove(this.craneJob.carriedMesh);
              disposeContainerGroup(this.craneJob.carriedMesh, this.tex.wood);
              this.craneJob.carriedMesh = null;
            }
            this.pShip.ship.remove(slot.mesh);
            disposeContainerGroup(slot.mesh, this.tex.wood);
            const tag = this.companyName || 'TAMIM SHIP';
            const fresh = createOpenableContainer(this.craneJob.hex, this.craneJob.kind, tag, this.tex, this.maxAniso);
            fresh.g.position.set(slot.x, slot.y, slot.z);
            this.pShip.ship.add(fresh.g);
            slot.mesh = fresh.g;
            slot.leftHinge = fresh.leftHinge;
            slot.rightHinge = fresh.rightHinge;
            slot.lockMat = fresh.lockMat;
            slot.hex = this.craneJob.hex;
            slot.cargoKind = this.craneJob.kind;
            slot.originPortId = pt.id;
            slot.hasContainer = true;
            slot.locked = true;
            slot.open = false;
            slot.angle = 0;
            this.pShip.syncStackStairs();
            this.craneJob.phase = 5;
          }
        } else if (this.craneJob.phase === 5) {
          moveTrolley(slotCraneX, highY);
          st.z += (st.outZ - st.z) * Math.min(1, dt * 0.55);
          st.tr.tg.position.set(s * 44, 3.82, st.z);
          for (const w of st.tr.wheels) w.rotation.x -= dt * 8;
          if (Math.abs(st.z - st.outZ) < 2.0) {
            st.z = st.homeZ;
            st.tr.tg.position.set(s * 44, 3.82, st.z);
            this.craneJob.active = false;
            const loadBonus = (1 + (this.shipScale - 1) * 0.85) * this.cargoBonusMult;
            this.onEarn?.({
              type: 'load',
              taka: Math.round(350 * loadBonus),
              coins: 0,
              diamonds: 0,
              xp: 15,
              portId: pt.id,
            });
          }
        }
      }
    }
  }

  private startSlowDocking(pt: PortDef): void {
    this.apOn = false;
    this.autoDocking = { port: pt, phase: 'approach' };
    this.say(`⚓ ${pt.name}-এ ধীরে ধীরে ও রিয়েলিস্টিকভাবে বার্থিং শুরু হয়েছে...`);
  }

  private toggleAnchorOrDock(): void {
    if (this.autoDocking) {
      this.autoDocking = null;
      this.say('⚓ অটো-বার্থিং বাতিল');
      return;
    }
    if (this.anchored) {
      if (this.gangwayDown) {
        this.say('⚠ আগে বোর্ডিং সিঁড়ি তুলুন (G)');
        return;
      }
      this.anchored = false;
      this.physics.lockAnchor(false, this.pShip.ship.position.x, this.pShip.ship.position.z, this.psi);
      this.audio.playAnchorSound(this.muted, false);
      this.say('⚓ অ্যাঙ্কর তোলা হচ্ছে — এখন যাত্রা শুরু করতে পারেন!');
      return;
    }
    const apPt = this.getApproachPort();
    if (apPt && !this.getDockedPort()) this.startSlowDocking(apPt);
    else {
      if (Math.abs(this.speedObj.speed) > 3.5) {
        this.say('⚠ অ্যাঙ্কর ফেলতে আগে জাহাজের গতি কমান!');
        return;
      }
      this.anchored = true;
      this.thr = 0;
      this.apOn = false;
      this.speedObj.speed = 0;
      this.physics.lockAnchor(true, this.pShip.ship.position.x, this.pShip.ship.position.z, this.psi);
      this.anchorSplashT = 1.0;
      this.audio.playAnchorSound(this.muted, true);
      const dp = this.getDockedPort();
      this.say(dp ? `⚓ ${dp.name}-এ অ্যাঙ্কর ফেলা হয়েছে!` : '⚓ নদীতে অ্যাঙ্কর ফেলা হয়েছে — জাহাজ স্থির');
    }
  }

  private setCamMode(m: number): void {
    const prev = this.camMode;
    this.camMode = (m + 3) % 3;
    if (this.camMode === 2) {
      this.fromHelm = this.helm;
      this.helm = true;
      this.scene.add(this.camera);
      this.camera.scale.setScalar(1);
      this.captain.playerModel.visible = false;
      this.say('🎥 শিপ এরিয়াল চেজ ক্যামেরা');
    } else {
      if (prev === 2) this.helm = this.fromHelm;
      if (this.onPort) {
        this.scene.add(this.camera);
        this.camera.scale.setScalar(1);
      } else {
        this.pShip.ship.add(this.camera);
        this.camera.scale.setScalar(1 / this.shipScale);
      }
      if (this.camMode === 1) {
        this.helm = false;
        this.captain.playerModel.visible = true;
        this.say('🧍 পাবজি ৩য় পার্সন ক্যারেক্টার ভিউ');
      } else {
        this.captain.playerModel.visible = false;
        this.camera.rotation.set(this.pitch, this.yaw, 0);
        this.say('👁️ ১ম পার্সন ফুল ভিউ');
      }
    }
    this.pushHudState();
  }

  private tele(): void {
    this.sitting = false;
    const s = SPOT[this.spi++ % SPOT.length];
    if (s[4]) {
      const pt = this.getDockedPort();
      if (!pt) {
        this.say('⚠ কোন বন্দরের ঘাটে বাঁধা নেই — আগে বন্দরে নোঙর করুন!');
        return;
      }
      if (!this.gangwayDown) this.gangwayDown = true;
      if (!this.onPort) {
        this.onPort = true;
        this.scene.add(this.camera);
        this.camera.scale.setScalar(1);
      }
      if (this.camMode === 2) {
        this.fromHelm = false;
        this.setCamMode(0);
      }
      this.helm = false;
      this.p.x = pt.side * 46;
      this.p.z = pt.z + (pt.side > 0 ? 8.4 : -8.4);
      this.p.y = 3.82;
      this.say('📍 ' + pt.name);
    } else {
      if (this.onPort) {
        this.onPort = false;
        this.pShip.ship.add(this.camera);
        this.camera.scale.setScalar(1 / this.shipScale);
      }
      if (this.camMode === 2) {
        this.fromHelm = false;
        this.setCamMode(0);
      }
      this.helm = false;
      if (s[0].includes('কন্টেইনারের উপর')) {
        const sl =
          this.pShip.DECK_SLOTS.find((c) => c.hasContainer && c.tier === 1) ||
          this.pShip.DECK_SLOTS.find((c) => c.hasContainer);
        if (sl) {
          this.p.x = sl.x;
          this.p.z = sl.z;
          this.p.y = sl.y + 2.72;
        } else {
          this.p.x = 0;
          this.p.z = -31.5;
          this.p.y = 4.0;
        }
      } else {
        this.p.x = s[1];
        this.p.z = s[2];
        this.p.y = s[3];
      }
      this.say('📍 ' + s[0]);
    }
    this.yaw = this.yawT = 0;
    this.pitch = this.pitchT = 0;
    this.jmp.o = 0;
  }

  private toggleGangway(): void {
    if (this.gangwayDown) {
      if (this.onPort) {
        this.say('আগে সিঁড়ি বেয়ে জাহাজে উঠুন!');
        return;
      }
      this.gangwayDown = false;
      this.say('🪜 বোর্ডিং সিঁড়ি তোলা হচ্ছে');
    } else {
      if (Math.abs(this.speedObj.speed) > 1.2) {
        this.say('⚠ সিঁড়ি নামাতে আগে জাহাজ থামান!');
        return;
      }
      const pt = this.getDockedPort();
      if (!pt) {
        this.say('⚠ বন্দর ঘাটে নোঙর (K) করে সিঁড়ি নামান!');
        return;
      }
      this.gangwayDown = true;
      this.thr = 0;
      this.say(`🪜 ${pt.name}-এ সিঁড়ি নামানো হয়েছে`);
    }
  }

  private toggleAutopilot(): void {
    if (!this.apOn) {
      if (this.onPort) {
        this.onPort = false;
        this.p = { x: HELM.x, y: HELM.lv, z: HELM.z };
        this.pShip.ship.add(this.camera);
        this.camera.scale.setScalar(1 / this.shipScale);
      }
      if (this.gangwayDown) {
        this.gangwayDown = false;
      }
      if (this.anchored) {
        this.anchored = false;
        this.physics.lockAnchor(false, this.pShip.ship.position.x, this.pShip.ship.position.z, this.psi);
        this.audio.playAnchorSound(this.muted, false);
      }
      this.autoDocking = null;
      this.apOn = true;
      this.engineOn = true;
      if (this.engineGear < 3) {
        this.engineGear = 3;
        this.targetGear = 3;
      }
      if (this.thr < 0.45) this.thr = 0.72;
      this.say(`🧭 অটোপাইলট চালু — গন্তব্য: ${PORTS[this.targetPortId].name}`);
    } else {
      this.apOn = false;
      this.say('🧭 অটোপাইলট বন্ধ');
    }
  }

  public toggleMap(force?: boolean): void {
    this.mapOpen = force !== undefined ? force : !this.mapOpen;
    if (this.mapOpen) {
      if (document.pointerLockElement === this.renderer.domElement) document.exitPointerLock();
      this.mapRig.setCenter(this.pShip.ship.position.x, this.pShip.ship.position.z);
    }
    this.pushHudState();
  }

  public selectOriginPort(portId: number): void {
    const pt = PORTS[portId];
    if (!pt) return;
    this.originPortId = pt.id;
    if (this.targetPortId === pt.id) {
      this.targetPortId = (pt.id + 1) % PORTS.length;
    }
    if (this.anchored && Math.abs(this.speedObj.speed) < 0.25 && this.getDockedPort()) {
      this.psi = pt.side > 0 ? 0 : Math.PI;
      this.pShip.ship.position.set(pt.side * 28.0, 0, pt.z);
      this.pShip.ship.rotation.set(0, this.psi, 0);
      this.physics.lockAnchor(true, pt.side * 28.0, pt.z, this.psi);
      this.lastShipPos.set(pt.side * 28.0, pt.z);
      this.env.updateTerrain(this.pShip.ship.position.x, this.pShip.ship.position.z);
      this.env.updateFoliageAndCity(this.pShip.ship.position.z);
      if (this.onPort) {
        this.onPort = false;
        this.p = { x: 0, y: 4, z: 31 };
        this.pShip.ship.add(this.camera);
        this.camera.scale.setScalar(1 / this.shipScale);
      }
    }
    this.mapRig.setCenter(pt.side * 50, pt.z);
    this.mapRig.setDist(Math.min(this.mapRig.getDist(), 1400));
    this.pushHudState();
  }

  public selectTargetPort(portId: number): void {
    if (portId === this.originPortId && PORTS.length > 1) {
      this.targetPortId = (portId + 1) % PORTS.length;
    } else {
      this.targetPortId = portId;
    }
    const pt = PORTS[this.targetPortId];
    const dist = Math.hypot(pt.side * 28 - this.pShip.ship.position.x, pt.z - this.pShip.ship.position.z);
    const distTxt = dist >= 1000 ? (dist / 1000).toFixed(2) + ' কি.মি.' : Math.round(dist) + ' মি.';
    this.mapRig.setCenter(pt.side * 50, pt.z);
    this.mapRig.setDist(Math.min(this.mapRig.getDist(), 1400));
    this.say(`🎯 গন্তব্য মার্ক: ${pt.name} (${distTxt})`);
    this.pushHudState();
  }

  public mapZoomIn = () => this.mapRig.zoomBy(0.72);
  public mapZoomOut = () => this.mapRig.zoomBy(1.38);
  public mapToggleTilt = () => this.mapRig.toggleTilt();
  public mapCenterOnShip = () => {
    this.mapRig.setCenter(this.pShip.ship.position.x, this.pShip.ship.position.z);
    this.mapRig.setDist(950);
  };

  public setThrottle(v: number): void {
    if (this.gangwayDown && v !== 0) {
      this.say('⚠ আগে বোর্ডিং সিঁড়ি তুলুন (G)');
      this.thr = 0;
      this.pushHudState();
      return;
    }
    if (this.anchored && v !== 0) {
      this.say('⚠ আগে অ্যাঙ্কর তুলুন (K)');
      this.thr = 0;
      this.pushHudState();
      return;
    }
    if (!this.engineOn && Math.abs(v) > 0.02) this.engineOn = true;
    this.autoDocking = null;
    this.apOn = false;
    this.throttleAnimTimer = 0.55;
    this.thr = Math.max(-0.75, Math.min(1, v));
    this.pushHudState();
  }

  public setRudderDelta(d: number): void {
    this.apOn = false;
    this.autoDocking = null;
    this.tm.rud = Math.max(-1, Math.min(1, this.tm.rud + d));
    this.rud += (this.tm.rud - this.rud) * 0.45;
    this.pushHudState();
  }

  public centerRudder(): void {
    this.apOn = false;
    this.tm.rud = 0;
    this.pushHudState();
  }

  public setJoystick(jx: number, jy: number, autoSprint: boolean): void {
    const prevAuto = this.tm.autoSprint;
    this.tm.jx = jx;
    this.tm.jy = jy;
    this.tm.autoSprint = autoSprint;
    if (prevAuto !== autoSprint) this.pushHudState();
  }

  public toggleSprint(): void {
    this.tm.sprintToggle = !this.tm.sprintToggle;
    this.pushHudState();
  }

  public setJumpHeld(held: boolean): void {
    this.keys.Space = held;
    if (held) this.once('Space');
  }

  public setHornHeld(held: boolean): void {
    this.keys.KeyH = held;
  }

  public setCCTVRect(rect: DOMRect | null): void {
    this.cctvRect = rect;
  }

  public triggerKey(code: string): void {
    this.once(code);
    this.pushHudState();
  }

  public triggerVhfCall(): void {
    this.vhfTimer = 1.65;
    this.vhfMsgTimer = 5.0;
    this.audio.playVhfRadioChime(this.muted);
    const sx = this.pShip.ship.position.x;
    const sz = this.pShip.ship.position.z;
    let nearestDist = 99999;
    let nearVesselIdx = -1;
    for (let i = 0; i < this.fleet.length; i++) {
      const d = Math.hypot(this.fleet[i].x - sx, this.fleet[i].z - sz);
      if (d < nearestDist) {
        nearestDist = d;
        nearVesselIdx = i;
      }
    }
    const targetPort = PORTS[this.targetPortId] || PORTS[0];
    const msg =
      nearVesselIdx >= 0 && nearestDist < 550
        ? `📻 VHF Ch.16: নিকটবর্তী জাহাজ #${nearVesselIdx + 1} (${Math.round(nearestDist)}মি.) — নিরাপদ ক্রসিং ক্লিয়ার!`
        : `📻 VHF Ch.16: ${targetPort.name} পোর্ট কন্ট্রোল — বার্থ ক্লিয়ারেন্স নিশ্চিত!`;
    this.vhfMessage = msg;
    this.say(msg);
    this.pushHudState();
  }

  private cycleDay(): void {
    this.dayMode = (this.dayMode + 1) % 3;
    this.say(['☀️ দিন', '🌅 গোধূলি (সানসেট)', '🌙 রাত'][this.dayMode]);
  }

  private toggleMute(): void {
    this.muted = !this.muted;
    this.say(this.muted ? '🔇 সাউন্ড বন্ধ' : '🔊 সাউন্ড চালু');
  }

  public shiftEngineGearDirect(delta: 1 | -1): void {
    const next = Math.max(0, Math.min(5, this.engineGear + delta));
    if (next === this.engineGear) return;
    if (delta > 0 && !this.engineOn) this.engineOn = true;
    this.engineGear = next;
    this.targetGear = next;
    this.pendingGearTimer = 0;
    this.engOrderTimer = 0.45;
    this.engOrderDir = delta;
    this.audio.playGearSwitchClick(this.muted, delta > 0);
    this.pushHudState();
  }

  public orderTelegraphGear(delta: 1 | -1): void {
    const next = Math.max(0, Math.min(5, this.targetGear + delta));
    if (next === this.targetGear) return;
    if (delta > 0 && !this.engineOn) this.engineOn = true;
    this.targetGear = next;
    this.engOrderDir = delta;
    this.engOrderTimer = 0.72;
    this.pendingGearTimer = 0.36;
    this.audio.playTelegraphBell(this.muted, delta > 0);
    this.pushHudState();
  }

  private once(k: string): void {
    if (k === 'Escape' && this.mapOpen) {
      this.toggleMap(false);
      return;
    }
    if (k === 'KeyE') {
      const nearDoor = this.findNearestContainerDoor();
      const sitSpot = this.findSitSpot();
      if (this.helm) {
        if (this.camMode === 2) this.setCamMode(0);
        this.helm = false;
        this.say('হেলম ছেড়েছেন');
      } else if (this.sitting) {
        this.sitting = false;
        this.say('দাঁড়িয়েছেন');
      } else if (this.near(HELM)) {
        if (this.camMode === 1) this.setCamMode(0);
        this.helm = true;
        this.sitting = false;
        this.p.x = HELM.x;
        this.p.z = HELM.z;
        this.say('৩য় তলা হেলমে বসেছেন (▲ ▼ ◄ ► দিয়ে চালান)');
      } else if (this.near(GEAR_SW)) {
        this.shiftEngineGearDirect(this.engineGear >= 5 ? -1 : 1);
      } else if (this.near(EP)) {
        this.engineOn = !this.engineOn;
        this.say(this.engineOn ? 'ইঞ্জিন চালু হয়েছে' : 'ইঞ্জিন বন্ধ করা হয়েছে');
      } else if (nearDoor) {
        this.toggleContainerDoor(nearDoor);
      } else if (this.nearGangway()) {
        this.toggleGangway();
      } else if (sitSpot) {
        this.sitting = true;
        this.p.x = sitSpot.x;
        this.p.z = sitSpot.z;
        this.p.y = sitSpot.y;
        this.yaw = this.yawT = sitSpot.faceYaw;
        this.say('🪑 ' + sitSpot.label + ' — বসে অন্য জাহাজ দেখুন (F জুম / E উঠুন)');
      }
    }
    if (k === 'BracketRight' || k === 'Equal') this.orderTelegraphGear(1);
    if (k === 'BracketLeft' || k === 'Minus') this.orderTelegraphGear(-1);
    if (k === 'KeyB') this.toggleMap();
    if (k === 'KeyK') this.toggleAnchorOrDock();
    if (k === 'KeyU') this.startCraneOp('unload');
    if (k === 'KeyR') this.startCraneOp('load');
    if (k === 'KeyG') this.toggleGangway();
    if (k === 'KeyO') this.toggleAutopilot();
    if (k === 'KeyC') this.setCamMode(this.camMode + 1);
    if (k === 'KeyF') this.toggleBinoculars();
    if (k === 'KeyV') this.cctvOn = !this.cctvOn;
    if (k === 'KeyP') this.tele();
    if (k === 'KeyL') this.cycleDay();
    if (k === 'KeyM') this.toggleMute();
    if (k === 'KeyT') this.triggerVhfCall();
    if (k === 'Space' && !this.helm && this.jmp.o < 0.02) {
      if (this.sitting) {
        this.sitting = false;
      }
      this.jmp.v = 4.9;
    }
    if (k === 'KeyI') {
      this.engineOn = !this.engineOn;
      this.say(this.engineOn ? 'ইঞ্জিন চালু হয়েছে' : 'ইঞ্জিন বন্ধ করা হয়েছে');
    }
    if (k === 'KeyZ') {
      this.sea = Math.max(0.2, this.sea - 0.3);
      this.say('ঢেউ: ' + this.sea.toFixed(1));
    }
    if (k === 'KeyX') {
      this.sea = Math.min(2.5, this.sea + 0.3);
      this.say('ঢেউ: ' + this.sea.toFixed(1));
    }
  }

  private doBtn(a: string): void {
    if (a === 'eng') {
      this.engineOn = !this.engineOn;
      this.say(this.engineOn ? 'ইঞ্জিন চালু' : 'ইঞ্জিন বন্ধ');
    } else if (a === 'gearUp') this.shiftEngineGearDirect(1);
    else if (a === 'gearDown') this.shiftEngineGearDirect(-1);
    else if (a === 'telUp') this.orderTelegraphGear(1);
    else if (a === 'telDown') this.orderTelegraphGear(-1);
    else if (a === 'stop') {
      this.thr = 0;
      this.throttleAnimTimer = 0.45;
    } else if (a === 'tu') this.setThrottle(Math.min(1, Math.round(this.thr * 5 + 1) / 5));
    else if (a === 'td') this.setThrottle(Math.max(-0.4, Math.round(this.thr * 5 - 1) / 5));
    else if (a === 'horn') {
      this.keys.KeyH = true;
      this.hornAnimTimer = 0.85;
      setTimeout(() => {
        if (!this.disposed) this.keys.KeyH = false;
      }, 800);
    } else if (a === 'vhf') this.triggerVhfCall();
    else if (a === 'map') this.toggleMap();
    else if (a === 'dock') this.toggleAnchorOrDock();
    else if (a === 'gang') this.toggleGangway();
    else if (a === 'rl') this.tm.rud = Math.max(-1, this.tm.rud - 0.25);
    else if (a === 'rr') this.tm.rud = Math.min(1, this.tm.rud + 0.25);
    else if (a === 'rc') this.tm.rud = 0;
    else if (a === 'ap') this.toggleAutopilot();
    else if (a === 'cctv') this.cctvOn = !this.cctvOn;
    else if (a === 'cam') this.setCamMode(this.camMode + 1);
    else if (a === 'day') this.cycleDay();
  }

  private pick(x: number, y: number): void {
    this.camera.updateWorldMatrix(true, false);
    this.rcst.setFromCamera(new THREE.Vector2(x, y), this.camera);
    const h = this.rcst.intersectObjects(this.pShip.BTN)[0];
    const maxDist = h && h.object.userData.a === 'cctv' ? 12.5 : 5.4;
    if (h && h.distance < maxDist && this.camMode !== 2) {
      if (h.object.userData.y !== undefined) h.object.userData.t = 0.18;
      this.doBtn(h.object.userData.a);
      return;
    }
    const nearDoor = this.findNearestContainerDoor();
    if (nearDoor && this.camMode !== 2) this.toggleContainerDoor(nearDoor);
  }

  private blockedHollowContainer(
    px: number,
    py: number,
    pz: number,
    cx: number,
    cy: number,
    cz: number,
    isOpen: boolean,
    angle: number
  ): boolean {
    if (py + 1.65 <= cy + 0.05 || py + 0.48 >= cy + 2.72) return false;
    if (px < cx - 1.38 - R || px > cx + 1.38 + R || pz < cz - 3.12 - R || pz > cz + 3.18 + R) return false;
    if (px < cx - 1.22 + R && pz > cz - 3.15 - R && pz < cz + 3.12 + R) return true;
    if (px > cx + 1.22 - R && pz > cz - 3.15 - R && pz < cz + 3.12 + R) return true;
    if (pz < cz - 2.96 + R) return true;
    if ((!isOpen || angle < 0.75) && pz > cz + 2.9 - R && pz < cz + 3.2 + R) return true;
    if (pz < cz + 1.68 + R && px > cx - 1.15 - R && px < cx + 1.15 + R) return true;
    return false;
  }

  private blockedShip(x: number, z: number): boolean {
    if (this.gangwayDown && x > 7.0 && x < 13.4 && z > 7.4 && z < 9.4) return false;
    if (this.p.y > 13.6) {
      const onRoof = x >= -5.65 && x <= 5.65 && z >= 10.75 && z <= 27.3;
      const onLanding = x >= 2.85 && x <= 5.45 && z >= 26.75 && z <= 28.88;
      const onExtStair =
        x >= -4.75 &&
        x <= 5.15 &&
        z >= 27.12 &&
        z <= 28.84 &&
        Math.abs(this.p.y - (4.0 + Math.max(0, Math.min(1, (x + 4.3) / 8.8)) * 10.8)) < 2.25;
      if (!onRoof && !onLanding && !onExtStair) return true;
    }
    if (this.p.y > 4.4 && this.p.y <= 13.6 && z > 27.0) {
      const onLanding = x >= 2.85 && x <= 5.45 && z >= 26.75 && z <= 28.88;
      const onExtStair = x >= -4.75 && x <= 5.15 && z >= 27.12 && z <= 28.84;
      if (!onExtStair && !onLanding) return true;
      if (onExtStair) {
        const sy2 = 4.0 + Math.max(0, Math.min(1, (x + 4.3) / 8.8)) * 10.8;
        if (sy2 - this.p.y > 1.55) return true;
      }
    }
    if (this.p.y < 6.8 && x >= 3.05 && x <= 5.4 && z >= 14.9 && z <= 25.3) {
      const s1 = 4.0 + Math.max(0, Math.min(1, (25.0 - z) / 9.6)) * 3.5;
      if (s1 - this.p.y > 1.55) return true;
    }
    if (this.p.y >= 6.6 && this.p.y < 10.4 && x >= 0.72 && x <= 3.02 && z >= 15.2 && z <= 25.4) {
      const s2 = 7.5 + Math.max(0, Math.min(1, (z - 15.5) / 9.5)) * 3.5;
      if (s2 - this.p.y > 1.55) return true;
    }

    const maxW =
      this.p.y > 6.6 && this.p.y < 10.6 && z >= 9.6 && z <= 27.2
        ? 7.22
        : this.p.y > 9.8 && z >= 11.0 && z <= 14.0
        ? 7.05
        : this.pShip.hw(z) - 0.75;
    if (Math.abs(x) > maxW || z > 34.2 || z < -49.5) return true;

    for (const st of this.pShip.STACK_STAIRS) {
      if (!st.group.visible) continue;
      if (Math.abs(x - st.sx) < 0.65 && z >= st.cz - 2.9 && z <= st.cz + 2.9) {
        const sy2 = 4.0 + Math.max(0, Math.min(1, (st.cz + 2.7 - z) / 5.4)) * 5.52;
        if (sy2 - this.p.y > 1.45) return true;
      }
    }
    for (const sl of this.pShip.DECK_SLOTS) {
      if (sl.hasContainer && this.blockedHollowContainer(x, this.p.y, z, sl.x, sl.y, sl.z, sl.open, sl.angle)) return true;
    }
    for (const c of this.pShip.COL) {
      if (x > c[0] - R && x < c[1] + R && z > c[2] - R && z < c[3] + R && c[4] < this.p.y + 1.65 && c[5] > this.p.y + 0.36) return true;
    }
    return false;
  }

  private groundShipY(x: number, z: number, y: number): number {
    if (this.gangwayDown && x >= 7.6 && x <= 13.2 && z >= 7.3 && z <= 9.5) {
      return 4.0 - Math.max(0, Math.min(1, (x - 7.8) / 4.8)) * 0.2;
    }
    if (x >= -4.75 && x <= 5.25 && z >= 27.08 && z <= 28.92) {
      const u = Math.max(0, Math.min(1, (x + 4.3) / 8.8));
      const stairY = 4.0 + u * 10.8;
      if (Math.abs(y - stairY) < 2.2) return stairY;
    }
    if (y > 13.0 && x >= 2.85 && x <= 5.45 && z >= 26.75 && z <= 28.92) return 14.8;
    if (y > 13.0 && x > -5.9 && x < 5.9 && z > 10.6 && z < 27.4) return 14.8;

    if (x >= 0.72 && x <= 3.02 && z >= 15.2 && z <= 25.5) {
      const stairY = 7.5 + Math.max(0, Math.min(1, (z - 15.5) / 9.5)) * 3.5;
      if (Math.abs(y - stairY) < 2.15) return stairY;
    }
    if (y > 9.6) {
      if (Math.abs(x) >= 5.25 && Math.abs(x) <= 7.5 && z >= 10.9 && z <= 14.1) return 11.0;
      if (x > -5.5 && x < 5.5 && z >= 10.9 && z <= 27.1 && !(x >= 0.72 && x <= 3.02 && z >= 15.2 && z <= 24.9 && y < 10.6)) return 11.0;
    }
    if (x >= 3.05 && x <= 5.4 && z >= 14.9 && z <= 25.4) {
      const stairY = 4.0 + Math.max(0, Math.min(1, (25.0 - z) / 9.6)) * 3.5;
      if (Math.abs(y - stairY) < 2.15) return stairY;
    }
    if (y > 6.1 && y < 10.6) {
      if (x >= -7.3 && x <= 7.3 && z >= 9.5 && z <= 13.3) return 7.5;
      if (Math.abs(x) >= 5.25 && Math.abs(x) <= 7.35 && z >= 12.9 && z <= 27.3) return 7.5;
      if (x > -5.5 && x < 5.5 && z >= 12.9 && z <= 27.1) return 7.5;
    }

    for (const st of this.pShip.STACK_STAIRS) {
      if (!st.group.visible) continue;
      if (Math.abs(x - st.sx) < 0.85 && z >= st.cz - 3.2 && z <= st.cz + 3.05) {
        const sy2 = 4.0 + Math.max(0, Math.min(1, (st.cz + 2.7 - z) / 5.4)) * 5.52;
        if (Math.abs(y - sy2) < 1.85) return sy2;
      }
      if (Math.abs(z - st.cz) < 1.35 && Math.abs(x - st.bridgeX) < 1.15 && Math.abs(y - 6.8) < 1.6) return 6.8;
      if (Math.abs(z - (st.cz - 2.6)) < 1.35 && Math.abs(x - st.bridgeX) < 1.15 && Math.abs(y - 9.52) < 1.6) return 9.52;
    }
    for (const sl of this.pShip.DECK_SLOTS) {
      if (!sl.hasContainer) continue;
      if (sl.tier === 1 && y >= 7.8 && Math.abs(x - sl.x) < 1.62 && Math.abs(z - sl.z) < 3.35) return 9.52;
      if (sl.tier === 0 && y >= 5.3 && y < 8.6 && Math.abs(x - sl.x) < 1.62 && Math.abs(z - sl.z) < 3.35) return 6.8;
    }
    return 4.0;
  }

  private blockedPort(wx: number, wz: number): boolean {
    if (this.gangwayDown) {
      const lp = this.pShip.ship.worldToLocal(this.tmp.set(wx, this.p.y, wz));
      if (lp.x > 7.2 && lp.x < 13.8 && lp.z > 7.4 && lp.z < 9.4) return false;
    }
    const pt = activePortAt(wz);
    if (pt) {
      if (pt.side > 0 && (wx < 37.0 || wx > 164)) return true;
      if (pt.side < 0 && (wx > -37.0 || wx < -164)) return true;
    } else if (terr(wx, wz) < 0.45) return true;
    for (const pc of this.env.portOpenContainers) {
      if (this.blockedHollowContainer(wx, this.p.y, wz, pc.x, pc.y, pc.z, pc.open, pc.angle)) return true;
    }
    for (const c of this.env.PORT_COL) {
      if (wx > c[0] - R && wx < c[1] + R && wz > c[2] - R && wz < c[3] + R && c[4] < this.p.y + 1.65 && c[5] > this.p.y + 0.32) return true;
    }
    return false;
  }

  private groundPortY(wx: number, wz: number): number {
    if (this.gangwayDown) {
      const lp = this.pShip.ship.worldToLocal(this.tmp.set(wx, this.p.y, wz));
      if (lp.x >= 7.6 && lp.x <= 13.2 && lp.z >= 7.3 && lp.z <= 9.5) {
        return 4.0 - Math.max(0, Math.min(1, (lp.x - 7.8) / 4.8)) * 0.2;
      }
    }
    const pt = activePortAt(wz);
    if (pt && ((pt.side > 0 && wx >= 36.6 && wx <= 165) || (pt.side < 0 && wx <= -36.6 && wx >= -165))) return 3.82;
    if (onHighwayCorridor(wx, wz)) return 3.84;
    return Math.max(0.4, terr(wx, wz));
  }

  private resolveUnstick(blockedFn: (x: number, z: number) => boolean): void {
    if (!blockedFn(this.p.x, this.p.z)) return;
    for (const rad of [0.05, 0.12, 0.22, 0.34, 0.5]) {
      for (let k = 0; k < 8; k++) {
        const ang = (k * Math.PI) / 4;
        const nx = this.p.x + Math.cos(ang) * rad;
        const nz = this.p.z + Math.sin(ang) * rad;
        if (!blockedFn(nx, nz)) {
          this.p.x = nx;
          this.p.z = nz;
          return;
        }
      }
    }
  }

  private movePlayer(vx: number, vz: number): void {
    const shipBlocked = (x: number, z: number) => this.blockedShip(x, z);
    const portBlocked = (x: number, z: number) => this.blockedPort(x, z);
    if (!this.onPort) this.resolveUnstick(shipBlocked);
    else this.resolveUnstick(portBlocked);

    const dist = Math.hypot(vx, vz);
    const steps = Math.max(1, Math.ceil(dist / 0.08));
    const sx = vx / steps;
    const sz = vz / steps;
    for (let i = 0; i < steps; i++) {
      if (!this.onPort) {
        let moved = false;
        if (!this.blockedShip(this.p.x + sx, this.p.z)) {
          this.p.x += sx;
          moved = true;
        }
        if (!this.blockedShip(this.p.x, this.p.z + sz)) {
          this.p.z += sz;
          moved = true;
        }
        // Smooth corner/doorway slide if caught slightly off-center against an obstacle
        if (!moved) {
          const slide = Math.hypot(sx, sz) * 0.72;
          if (Math.abs(sz) >= Math.abs(sx)) {
            if (!this.blockedShip(this.p.x + slide, this.p.z + sz * 0.5)) {
              this.p.x += slide;
              this.p.z += sz * 0.5;
            } else if (!this.blockedShip(this.p.x - slide, this.p.z + sz * 0.5)) {
              this.p.x -= slide;
              this.p.z += sz * 0.5;
            }
          } else {
            if (!this.blockedShip(this.p.x + sx * 0.5, this.p.z + slide)) {
              this.p.x += sx * 0.5;
              this.p.z += slide;
            } else if (!this.blockedShip(this.p.x + sx * 0.5, this.p.z - slide)) {
              this.p.x += sx * 0.5;
              this.p.z -= slide;
            }
          }
        }
        if (this.gangwayDown && this.p.x > 12.5 && this.p.z > 7.4 && this.p.z < 9.4) {
          const wp = this.pShip.ship.localToWorld(this.tmp.set(this.p.x, this.p.y, this.p.z));
          this.onPort = true;
          this.p.x = wp.x;
          this.p.y = wp.y;
          this.p.z = wp.z;
          this.yaw += this.psi;
          this.yawT += this.psi;
          this.scene.add(this.camera);
          this.camera.scale.setScalar(1);
          const dp = this.getDockedPort();
          this.say('🏛️ ' + (dp ? dp.name : 'বন্দর') + ' জেটিতে নেমেছেন');
          break;
        }
      } else {
        if (!this.blockedPort(this.p.x + sx, this.p.z)) this.p.x += sx;
        if (!this.blockedPort(this.p.x, this.p.z + sz)) this.p.z += sz;
        if (this.gangwayDown) {
          const lp = this.pShip.ship.worldToLocal(this.tmp.set(this.p.x, this.p.y, this.p.z));
          if (lp.x < 12.1 && lp.x > 7.2 && lp.z > 7.4 && lp.z < 9.4) {
            this.onPort = false;
            this.p.x = lp.x;
            this.p.y = lp.y;
            this.p.z = lp.z;
            this.yaw -= this.psi;
            this.yawT -= this.psi;
            this.pShip.ship.add(this.camera);
            this.camera.scale.setScalar(1 / this.shipScale);
            this.say('🚢 জাহাজে উঠেছেন');
            break;
          }
        }
      }
    }
  }

  private radarAndGPS(kn: number, hdg: number, latStr: string, lonStr: string): void {
    const { rx, rtex, dx, dtex, gx, gtex } = this.pShip;
    const sx = this.pShip.ship.position.x;
    const sz = this.pShip.ship.position.z;
    const s = Math.sin(this.psi);
    const c = Math.cos(this.psi);

    rx.fillStyle = '#021a0a';
    rx.fillRect(0, 0, 320, 320);
    rx.strokeStyle = '#1c7a3a';
    rx.lineWidth = 2;
    for (const r of [48, 96, 144]) {
      rx.beginPath();
      rx.arc(160, 160, r, 0, 6.283);
      rx.stroke();
    }
    rx.fillStyle = '#4dff88';
    for (let a = 0; a < 6.283; a += 0.065) {
      const fx = -s * Math.cos(a) + c * Math.sin(a);
      const fz = -c * Math.cos(a) - s * Math.sin(a);
      for (let r = 16; r < 260; r += 12) {
        if (terr(sx + fx * r, sz + fz * r) > 0.2) {
          rx.fillRect(160 + Math.sin(a) * r * 0.54, 160 - Math.cos(a) * r * 0.54, 4.2, 4.2);
          break;
        }
      }
    }
    rx.fillStyle = '#5ce1ff';
    for (const ai of this.fleet) {
      const ddx = ai.x - sx;
      const ddz = ai.z - sz;
      if (Math.hypot(ddx, ddz) < 260) {
        const lx = ddx * c - ddz * s;
        const lz = ddx * s + ddz * c;
        rx.fillRect(160 + lx * 0.54 - 3, 160 + lz * 0.54 - 3, 6, 6);
      }
    }
    rx.strokeStyle = '#9dffb8';
    rx.lineWidth = 2.5;
    rx.beginPath();
    rx.moveTo(160, 160);
    rx.lineTo(160 + Math.sin(this.T * 2.2) * 148, 160 - Math.cos(this.T * 2.2) * 148);
    rx.stroke();
    rx.fillStyle = '#fff';
    rx.fillRect(156, 156, 8, 8);
    rtex.needsUpdate = true;

    dx.fillStyle = '#041822';
    dx.fillRect(0, 0, 512, 256);
    dx.fillStyle = '#7df';
    dx.font = 'bold 34px monospace';
    dx.fillText('SPD ' + kn.toFixed(1) + ' kn  HDG ' + hdg + '°', 20, 52);
    dx.fillText('RPM ' + Math.round(this.rpm * 100) + '%  THR ' + Math.round(this.thr * 100) + '%', 20, 104);
    dx.fillStyle = this.anchored ? '#ffd166' : this.engineOn ? '#6f9' : '#f77';
    dx.fillText((this.anchored ? 'ANCHOR:DROP ' : 'ENG:' + (this.engineOn ? 'ON ' : 'OFF ')) + 'AUTO:' + (this.apOn ? 'ON' : 'OFF'), 20, 160);
    dx.fillStyle = '#5ce1ff';
    dx.fillText('CARGO: ' + this.pShip.DECK_SLOTS.filter((s2) => s2.hasContainer).length + '/12 LOCKED', 20, 216);
    dtex.needsUpdate = true;

    gx.fillStyle = '#072033';
    gx.fillRect(0, 0, 400, 280);
    gx.strokeStyle = '#154d73';
    gx.lineWidth = 52;
    gx.beginPath();
    for (let dy = -260; dy <= 260; dy += 22) {
      const wz = sz - dy;
      const cx = cen(wz);
      const px = 200 + (cx - sx) * 0.44;
      const py = 150 - dy * 0.44;
      if (dy === -260) gx.moveTo(px, py);
      else gx.lineTo(px, py);
    }
    gx.stroke();
    for (const pt of PORTS) {
      if (Math.abs(sz - pt.z) < 420) {
        const qx = pt.side > 0 ? 200 + (36.6 - sx) * 0.44 : 200 + (-36.6 - sx) * 0.44 - 28;
        const qy0 = 150 - (pt.z + 150 - sz) * 0.44;
        const qy1 = 150 - (pt.z - 150 - sz) * 0.44;
        gx.fillStyle = pt.id === this.targetPortId ? '#ffd166' : '#2c9cb8';
        gx.fillRect(qx, Math.min(qy0, qy1), 28, Math.abs(qy1 - qy0));
      }
    }
    gx.save();
    gx.translate(200, 150);
    gx.rotate(-this.psi);
    gx.fillStyle = '#ffd166';
    gx.beginPath();
    gx.moveTo(0, -18);
    gx.lineTo(12, 14);
    gx.lineTo(-12, 14);
    gx.closePath();
    gx.fill();
    gx.restore();
    const tp = PORTS[this.targetPortId];
    const dist = Math.round(Math.hypot(tp.side * 28 - sx, tp.z - sz));
    gx.fillStyle = '#9ef';
    gx.font = 'bold 20px monospace';
    gx.fillText('GPS ' + latStr + ' ' + lonStr, 12, 28);
    gx.fillStyle = '#ffd166';
    gx.fillText('DEST: ' + dist + 'm (3D MAP)', 12, 262);
    gtex.needsUpdate = true;
  }

  private pushHudState(): void {
    const kn = Math.abs(this.speedObj.speed * 1.944);
    const hdg = Math.round((((-this.psi * 180) / Math.PI) % 360 + 360) % 360);
    const card = ['উ', 'উ-পূ', 'পূ', 'দ-পূ', 'দ', 'দ-প', 'প', 'উ-প'][Math.round(hdg / 45) % 8];
    const docked = this.getDockedPort();
    const tp = PORTS[this.targetPortId];
    const sx = this.pShip.ship.position.x;
    const sz = this.pShip.ship.position.z;
    const distTarget = Math.round(Math.hypot(tp.side * 28 - sx, tp.z - sz));
    const distStr = distTarget >= 1000 ? (distTarget / 1000).toFixed(1) + ' কি.মি.' : distTarget + ' মি.';
    const floorLbl = this.onPort ? 'বন্দর' : this.p.y > 13.5 ? 'ছাদ' : this.p.y > 10.2 ? '৩য় তলা' : this.p.y > 6.8 ? '২য় তলা' : 'ডেক';

    const dDoor = this.findNearestContainerDoor();
    const sitSpot = this.findSitSpot();
    const curPort = docked || activePortAt(sz);

    const ctx = this.helm
      ? 'ছাড়ুন'
      : this.sitting
      ? 'উঠুন'
      : this.near(HELM)
      ? 'হেলম'
      : this.near(GEAR_SW)
      ? 'গিয়ার সুইচ'
      : this.near(EP)
      ? 'ইঞ্জিন'
      : dDoor
      ? dDoor.open
        ? 'বন্ধ'
        : 'খুলুন'
      : this.nearGangway()
      ? 'সিঁড়ি'
      : sitSpot
      ? 'বসুন'
      : '';

    const portsInfo = PORTS.map((pt) => {
      const d = Math.hypot(pt.side * 28 - sx, pt.z - sz);
      return {
        id: pt.id,
        name: pt.name,
        sideLabel: pt.side > 0 ? 'পূর্ব তীর' : 'পশ্চিম তীর',
        distText: d >= 1000 ? (d / 1000).toFixed(2) + ' কি.মি.' : Math.round(d) + ' মি.',
        color: pt.color,
        selected: pt.id === this.targetPortId,
      };
    });

    this.onHudUpdate({
      running: this.running,
      knots: kn,
      heading: hdg,
      cardinal: card,
      throttle: this.thr,
      rudder: this.rud,
      gear: this.engineGear,
      targetGear: this.targetGear,
      gearLabel: GEAR_LABELS[this.engineGear] || 'G2',
      anchored: this.anchored,
      mooringActive: !!(docked && this.anchored),
      autoDocking: !!this.autoDocking,
      deliveredCount: this.deliveredCount,
      floorLabel: floorLbl,
      targetPortId: this.targetPortId,
      targetPortName: tp.name,
      originPortId: this.originPortId,
      originPortName: (PORTS[this.originPortId] || PORTS[0]).name,
      routeConfirmed: this.routeConfirmed,
      targetDistStr: distStr,
      currentPortName: curPort ? curPort.name : 'খোলা নদী',
      containerCount: this.pShip.DECK_SLOTS.filter((s) => s.hasContainer).length,
      craneActive: this.craneJob.active,
      docked: !!docked,
      engineOn: this.engineOn,
      gangwayDown: this.gangwayDown,
      autopilotOn: this.apOn,
      apSlowing: this.apSlowing,
      camMode: this.camMode,
      cctvOn: this.cctvOn,
      dayMode: this.dayMode,
      muted: this.muted,
      helm: this.helm,
      sitting: this.sitting,
      binocularOn: this.binocularOn,
      mapOpen: this.mapOpen,
      message: '',
      hint: '',
      contextActionLabel: ctx || 'ব্যবহার',
      contextActionActive: !!ctx,
      canSprint: !this.helm,
      sprintActive: this.tm.sprintToggle || this.tm.autoSprint,
      sprintLocked: this.tm.sprintToggle,
      vhfMessage: this.vhfMsgTimer > 0 ? this.vhfMessage : '',
      portsInfo,
      contextLost: this.contextLost,
    });
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (nowMs = performance.now()): void => {
    if (this.disposed) return;
    // Never drop frames on 60Hz displays; only cap >90Hz displays when user selects 60 FPS
    if (!this.isSoftwareGl && this.fpsTarget === 60 && nowMs - this.lastRafMs < 11.2) {
      this.frameId = requestAnimationFrame(this.tick);
      return;
    }
    this.lastRafMs = nowMs;
    const dt = Math.min(this.clock.getDelta(), 0.05);
    if (!document.hidden && !this.contextLost) {
      this.stepSimulation(dt);
    }
    if (this.isSoftwareGl) {
      this.afterDraw(() => this.tick(performance.now()));
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private stepSimulation(dt: number): void {
    this.T += dt;
    this.waterSky.timeU.value = this.T;

    const nightLights = this.duskV > 0.3 || this.nightV > 0.3;
    this.traffic.updateTraffic(dt, this.pShip.ship.position.z, this.mapOpen, nightLights);

    const waveFn = this.waveFnBound;
    updateAIFleetAndCollisions(
      this.fleet,
      this.pShip.ship,
      this.psi,
      this.speedObj,
      this.env.portAuxCranes,
      dt,
      this.T,
      this.mapOpen,
      waveFn,
      !this.running,
      this.anchored,
      Math.abs(this.thr) > 0.04 && this.engineOn,
      this.duskV,
      this.nightV,
      this.shipScale
    );

    if (this.mapOpen) {
      this.mapRig.updateMapView(
        this.T,
        this.pShip.ship.position,
        this.psi,
        this.targetPortId,
        this.shipTrail,
        this.fleet,
        this.traffic.movingVehicles
      );
      this.renderer.render(this.mapRig.mapScene, this.mapRig.mapCamera);
      return;
    }

    // Live 3D Dockyard Lobby Mode (when !this.running)
    if (!this.running) {
      if (this.env.portCranes[0]) this.env.portCranes[0].cg.visible = false;
      this.duskV += ((this.dayMode === 1 ? 1 : 0) - this.duskV) * Math.min(1, dt * 3);
      this.nightV += ((this.dayMode === 2 ? 1 : 0) - this.nightV) * Math.min(1, dt * 3);
      this.waterSky.duskU.value = this.duskV;
      this.waterSky.nightU.value = this.nightV;
      this.sunDir.copy(this.sunDayDir).lerp(this.sunDuskDir, this.duskV).lerp(this.sunNightDir, this.nightV).normalize();
      this.waterSky.fogColU.value.copy(this.fogDay).lerp(this.fogDusk, this.duskV).lerp(this.fogNight, this.nightV);
      const fog = this.scene.fog as THREE.FogExp2;
      fog.color.copy(this.waterSky.fogColU.value);
      fog.density = 0.00068 + this.duskV * 0.00018 + this.nightV * 0.00010;
      this.waterSky.fogDenU.value = fog.density;
      this.sun.intensity = 2.35 - 0.32 * this.duskV - 1.52 * this.nightV;
      this.sun.color.setRGB(
        1 - 0.2 * this.nightV,
        0.95 - 0.3 * this.duskV - 0.06 * this.nightV,
        0.86 - 0.44 * this.duskV + 0.14 * this.nightV
      );
      this.hemi.intensity = 1.42 - 0.22 * this.duskV - 0.68 * this.nightV;
      this.hemi.color.setRGB(
        0.9 - 0.45 * this.nightV,
        0.96 - 0.34 * this.nightV - 0.16 * this.duskV,
        1.0 - 0.08 * this.duskV
      );
      this.hemi.groundColor.setRGB(
        0.29 - 0.16 * this.nightV,
        0.36 - 0.16 * this.nightV,
        0.28 - 0.04 * this.nightV
      );
      this.env.houseWinMat.emissiveIntensity = 0.22 + this.duskV * 0.95 + this.nightV * 2.2;

      // Gentle harbor wave bob on moored showcase ship (bow-first toward camera) + dockside mooring ropes
      const syWave = waveFn(-4.5, -45.0);
      this.pShip.ship.position.set(-4.5, syWave * 0.45 - 0.12, -45.0);
      this.pShip.ship.rotation.set(Math.sin(this.T * 1.1) * 0.008, 3.84, Math.cos(this.T * 0.9) * 0.01);
      this.pShip.updateMooringRopes(
        true,
        [
          [37.8, 4.46, -24.0],
          [37.8, 4.46, 0.0],
          [37.75, 4.46, 12.0],
        ],
        [
          [-7.46, 4.56, -10],
          [-7.46, 4.56, 2],
          [-4.95, 4.56, -32],
        ]
      );
      this.pShip.radarG.rotation.y += dt * 1.8;
      this.pShip.sternWakeMesh.visible = false;
      this.pShip.sternWakeUniforms.uSpeed.value = 0;
      this.pShip.propFoam.visible = false;

      // Lifelike hero breathing, subtle shoulder/elbow relaxation, head gaze & realistic eye blinking
      const breath = Math.sin(this.T * 1.65);
      this.captain.torso.position.y = 0.90 + breath * 0.004;
      this.captain.torso.rotation.x = breath * 0.014;
      this.captain.armL.rotation.x = 0.04 + breath * 0.018;
      this.captain.armR.rotation.x = -0.02 - breath * 0.018;
      this.captain.forearmL.rotation.x = 0.22 + Math.sin(this.T * 1.1) * 0.025;
      this.captain.forearmR.rotation.x = 0.18 - Math.sin(this.T * 1.1) * 0.025;
      this.captain.head.rotation.y = -0.08 + Math.sin(this.T * 0.55) * 0.08;
      this.captain.head.rotation.x = -0.02 + Math.sin(this.T * 0.85) * 0.025;
      const blinkCycle = this.T % 4.2;
      const blinkClosed = blinkCycle > 4.02 ? Math.sin(((blinkCycle - 4.02) / 0.18) * Math.PI) : 0;
      this.captain.eyelidL.rotation.x = -blinkClosed * 0.85;
      this.captain.eyelidR.rotation.x = -blinkClosed * 0.85;

      // Wave both ship flag & pier Bangladesh flag
      this.pShip.flagGroup.rotation.y = -0.35 + 0.14 * Math.sin(this.T * 1.3);
      const fp = this.pShip.flagGeo.attributes.position;
      for (let i = 0; i < fp.count; i++) {
        const x = this.pShip.flagBase[i * 3];
        const y = this.pShip.flagBase[i * 3 + 1];
        const u = (x + 2.0) / 4.0;
        fp.setZ(i, u * u * (0.45 * Math.sin(this.T * 5.2 - u * 7.2 + y * 2.1)));
      }
      fp.needsUpdate = true;
      this.pShip.flagGeo.computeVertexNormals();

      if (this.lobbyFlagGeo && this.lobbyFlagBase && this.lobbyFlagGroup) {
        this.lobbyFlagGroup.rotation.y = 0.42 + 0.08 * Math.sin(this.T * 1.4);
        const lfp = this.lobbyFlagGeo.attributes.position;
        for (let i = 0; i < lfp.count; i++) {
          const x = this.lobbyFlagBase[i * 3];
          const y = this.lobbyFlagBase[i * 3 + 1];
          const u = (x + 1.55) / 3.1;
          lfp.setZ(i, u * u * (0.32 * Math.sin(this.T * 5.5 - u * 7.5 + y * 2.2)));
        }
        lfp.needsUpdate = true;
        this.lobbyFlagGeo.computeVertexNormals();
      }

      const sc = 0.88 + 0.12 * this.shipScale;
      const cosH = Math.cos(3.84);
      const sinH = Math.sin(3.84);
      const shipWorldPt = (lx: number, ly: number, lz: number): [number, number, number] => [
        -4.5 + lx * cosH + lz * sinH,
        ly,
        -45.0 - lx * sinH + lz * cosH,
      ];
      let goalCam: [number, number, number] = [43.4, 5.5, 25.0];
      let goalTgt: [number, number, number] = [27.5, 5.2, 2.0];
      if (this.lobbyCamPreset === 'front') {
        goalCam = shipWorldPt(28 * sc, 17.5 * sc, -66 * sc);
        goalTgt = shipWorldPt(0, 5.6, -20);
      } else if (this.lobbyCamPreset === 'middle') {
        goalCam = shipWorldPt(52 * sc, 18.0 * sc, -8);
        goalTgt = shipWorldPt(0, 6.2, -8);
      } else if (this.lobbyCamPreset === 'back') {
        goalCam = shipWorldPt(22 * sc, 17.5 * sc, 44 * sc);
        goalTgt = shipWorldPt(0, 8.2, 14);
      }
      this.lobbyCamPos.x = THREE.MathUtils.damp(this.lobbyCamPos.x, goalCam[0], 5.5, dt);
      this.lobbyCamPos.y = THREE.MathUtils.damp(this.lobbyCamPos.y, goalCam[1], 5.5, dt);
      this.lobbyCamPos.z = THREE.MathUtils.damp(this.lobbyCamPos.z, goalCam[2], 5.5, dt);
      this.lobbyCamTarget.x = THREE.MathUtils.damp(this.lobbyCamTarget.x, goalTgt[0], 5.5, dt);
      this.lobbyCamTarget.y = THREE.MathUtils.damp(this.lobbyCamTarget.y, goalTgt[1], 5.5, dt);
      this.lobbyCamTarget.z = THREE.MathUtils.damp(this.lobbyCamTarget.z, goalTgt[2], 5.5, dt);
      this.camera.position.copy(this.lobbyCamPos);
      this.camera.lookAt(this.lobbyCamTarget);

      this.camera.updateWorldMatrix(true, false);
      this.camera.getWorldPosition(this.tmp);
      this.waterSky.dome.position.copy(this.tmp);
      const lobbyGs = 960 / 224;
      this.waterSky.water.position.set(
        Math.round(this.tmp.x / lobbyGs) * lobbyGs,
        0,
        Math.round(this.tmp.z / lobbyGs) * lobbyGs
      );
      const U = this.waterSky.wmat.uniforms;
      U.uCam.value.copy(this.tmp);
      U.uShip.value.copy(this.pShip.ship.position);
      U.uYaw.value = 3.84;
      U.uSea.value = this.sea;
      U.uSp.value = 0.12;

      const snapX = Math.round(this.tmp.x / 4) * 4;
      const snapZ = Math.round(this.tmp.z / 4) * 4;
      this.sun.target.position.set(snapX, 0, snapZ);
      this.sun.position.set(snapX, 0, snapZ).addScaledVector(this.sunDir, 130);

      this.env.updateTerrain(this.pShip.ship.position.x, this.pShip.ship.position.z);
      this.env.updateFoliageAndCity(this.pShip.ship.position.z);
      this.env.updateDynamicEnv(this.T, this.pShip.ship.position.x, this.pShip.ship.position.z, this.nightV, this.sea, waveFn);

      this.renderer.render(this.scene, this.camera);
      return;
    }

    this.duskV += ((this.dayMode === 1 ? 1 : 0) - this.duskV) * Math.min(1, dt * 3);
    this.nightV += ((this.dayMode === 2 ? 1 : 0) - this.nightV) * Math.min(1, dt * 3);
    this.waterSky.duskU.value = this.duskV;
    this.waterSky.nightU.value = this.nightV;
    this.sunDir.copy(this.sunDayDir).lerp(this.sunDuskDir, this.duskV).lerp(this.sunNightDir, this.nightV).normalize();
    this.waterSky.fogColU.value.copy(this.fogDay).lerp(this.fogDusk, this.duskV).lerp(this.fogNight, this.nightV);
    const fog = this.scene.fog as THREE.FogExp2;
    fog.color.copy(this.waterSky.fogColU.value);
    fog.density = 0.00068 + this.duskV * 0.00018 + this.nightV * 0.00010;
    this.waterSky.fogDenU.value = fog.density;

    this.sun.intensity = 2.35 - 0.32 * this.duskV - 1.52 * this.nightV;
    this.sun.color.setRGB(
      1 - 0.2 * this.nightV,
      0.95 - 0.3 * this.duskV - 0.06 * this.nightV,
      0.86 - 0.44 * this.duskV + 0.14 * this.nightV
    );
    this.hemi.intensity = 1.42 - 0.22 * this.duskV - 0.68 * this.nightV;
    this.hemi.color.setRGB(
      0.9 - 0.45 * this.nightV,
      0.96 - 0.34 * this.nightV - 0.16 * this.duskV,
      1.0 - 0.08 * this.duskV
    );
    this.hemi.groundColor.setRGB(
      0.29 - 0.16 * this.nightV,
      0.36 - 0.16 * this.nightV,
      0.28 - 0.04 * this.nightV
    );
    this.pShip.searchLight.intensity = this.nightV * 28.0 + this.duskV * 6.5;
    this.env.houseWinMat.emissiveIntensity = 0.22 + this.duskV * 0.95 + this.nightV * 2.2;
    this.env.lampBulbM.color.setHex(nightLights ? 0xffe494 : 0xbcc6cc);
    this.env.bridgeLampBulbM.color.setHex(nightLights ? 0xfff0aa : 0xc5d0d8);

    this.pShip.gangwayPivot.rotation.z += ((this.gangwayDown ? 0 : 1.32) - this.pShip.gangwayPivot.rotation.z) * Math.min(1, dt * 4.5);
    for (const sl of this.pShip.DECK_SLOTS) {
      sl.angle += ((sl.open ? 2.05 : 0) - sl.angle) * Math.min(1, dt * 5.5);
      sl.leftHinge.rotation.y = -sl.angle;
      sl.rightHinge.rotation.y = sl.angle;
      sl.lockMat.color.setHex(sl.locked ? 0x30ff70 : 0xffa820);
    }
    for (const pc of this.env.portOpenContainers) {
      pc.angle += ((pc.open ? 2.05 : 0) - pc.angle) * Math.min(1, dt * 5.5);
      pc.leftHinge.rotation.y = -pc.angle;
      pc.rightHinge.rotation.y = pc.angle;
    }

    const prevAD = this.anchorDrop;
    this.anchorDrop += ((this.anchored ? 1 : 0) - this.anchorDrop) * Math.min(1, dt * 2.4);
    if (Math.abs(this.anchorDrop - prevAD) > 0.001) this.pShip.windlassDrum.rotation.x += (this.anchorDrop - prevAD) * 14;
    const ancY = 2.2 - this.anchorDrop * 6.4;
    for (let i = 0; i < 2; i++) {
      this.pShip.anchorMeshes[i].position.y = ancY;
      const chLen = Math.max(0.4, 3.1 - ancY);
      this.pShip.anchorChains[i].scale.y = chLen;
      this.pShip.anchorChains[i].position.y = 3.1 - chLen / 2;
    }
    if (this.anchorSplashT > 0) {
      this.anchorSplashT = Math.max(0, this.anchorSplashT - dt * 1.4);
      this.pShip.anchorSplash.visible = true;
      this.pShip.anchorSplash.position.y = waveFn(this.pShip.ship.position.x, this.pShip.ship.position.z - 40) + 0.18;
      this.pShip.anchorSplash.scale.setScalar(1 + (1 - this.anchorSplashT) * 3.5);
      this.pShip.anchorSplashMat.opacity = this.anchorSplashT * 0.75;
    } else {
      this.pShip.anchorSplash.visible = false;
    }

    for (const pt of PORTS) {
      if (this.env.portGroups[pt.id]) this.env.portGroups[pt.id].visible = Math.abs(this.pShip.ship.position.z - pt.z) < 960;
    }
    for (const b of this.env.BRIDGES) b.group.visible = Math.abs(this.pShip.ship.position.z - b.z) < 980;
    this.updateCraneJob(dt);

    if (this.edgeTurn && !this.helm) this.yawT += this.edgeTurn * dt;
    const lookK = 1 - Math.exp(-26 * dt);
    this.yaw += (this.yawT - this.yaw) * lookK;
    this.pitch += (this.pitchT - this.pitch) * lookK;
    if (!this.helm) {
      this.yawT += ((this.keys.ArrowLeft ? 1 : 0) - (this.keys.ArrowRight ? 1 : 0)) * 2.2 * dt;
      this.pitchT = Math.max(-1.46, Math.min(1.46, this.pitchT + ((this.keys.ArrowUp ? 1 : 0) - (this.keys.ArrowDown ? 1 : 0)) * 1.6 * dt));
    }

    let rt = 0;
    if (this.helm) {
      if (this.keys.ArrowUp) {
        if (this.gangwayDown) {
          this.say('⚠ আগে বোর্ডিং সিঁড়ি তুলুন (G)');
          this.thr = 0;
        } else if (this.anchored) {
          this.say('⚠ আগে অ্যাঙ্কর তুলুন (K)');
          this.thr = 0;
        } else {
          this.autoDocking = null;
          if (!this.engineOn) this.engineOn = true;
          this.thr = Math.min(1, this.thr + dt * 0.95);
          this.throttleAnimTimer = Math.max(this.throttleAnimTimer, 0.25);
        }
      }
      if (this.keys.ArrowDown) {
        if (this.gangwayDown) {
          this.say('⚠ আগে বোর্ডিং সিঁড়ি তুলুন (G)');
          this.thr = 0;
        } else if (this.anchored) {
          this.say('⚠ আগে অ্যাঙ্কর তুলুন (K)');
          this.thr = 0;
        } else {
          this.autoDocking = null;
          if (!this.engineOn) this.engineOn = true;
          this.thr = Math.max(-0.75, this.thr - dt * 0.95);
        }
      }
      if (this.keys.Space) {
        this.autoDocking = null;
        this.thr = 0;
      }
      if (this.keys.ArrowLeft || this.keys.ArrowRight) {
        const steerInput = (this.keys.ArrowRight ? 1 : 0) - (this.keys.ArrowLeft ? 1 : 0);
        this.tm.rud = Math.max(-1, Math.min(1, this.tm.rud + steerInput * dt * 1.45));
      }
      rt = this.tm.rud;
    } else {
      rt = this.tm.rud;
    }

    this.apSlowing = false;
    if (this.apOn) {
      if (this.gangwayDown) {
        this.apOn = false;
        this.say('⚠ আগে বোর্ডিং সিঁড়ি তুলুন (G)');
      } else if (this.anchored) {
        this.apOn = false;
        this.say('⚠ আগে অ্যাঙ্কর তুলুন (K)');
      } else if (this.helm && (this.keys.ArrowLeft || this.keys.ArrowRight || Math.abs(this.tm.rud) > 0.05)) {
        this.apOn = false;
      } else {
        if (!this.engineOn) this.engineOn = true;
        const sx = this.pShip.ship.position.x;
        const sz = this.pShip.ship.position.z;
        const tp = PORTS[this.targetPortId];
        const dzToTarget = tp.z - sz;
        const dirSign = dzToTarget <= 0 ? -1 : 1;
        const distPort = Math.hypot(tp.side * 28 - sx, dzToTarget);
        if (distPort < 185) {
          this.startSlowDocking(tp);
        } else {
          const lookD = Math.max(70, Math.min(145, 55 + Math.abs(this.speedObj.speed) * 2.8));
          const zA = sz + dirSign * lookD;
          // Right-hand river lane rule: Northbound (-Z) -> East (+21), Southbound (+Z) -> West (-21)
          const rightLaneSign = -dirSign;
          let laneOff = rightLaneSign * 21.0;
          for (const pt of PORTS) {
            if (Math.abs(zA - pt.z) < 190 && pt.side === rightLaneSign) {
              laneOff = rightLaneSign * 10.5;
              break;
            }
          }

          // Forward radar scan: reduce autopilot speed automatically & steer safely if any ship is ahead
          const fwdX = -Math.sin(this.psi);
          const fwdZ = -Math.cos(this.psi);
          const rgtX = Math.cos(this.psi);
          const rgtZ = -Math.sin(this.psi);
          let safeThrLimit = 1.0;
          let avoidLatBias = 0;

          for (const ai of this.fleet) {
            const dx = ai.x - sx;
            const dz = ai.z - sz;
            const lon = dx * fwdX + dz * fwdZ;
            const lat = dx * rgtX + dz * rgtZ;
            const clearLat = ai.halfW + 17.5;
            if (lon > -8 && lon < 275 && Math.abs(lat) < clearLat) {
              this.apSlowing = true;
              if (lon < 92) {
                safeThrLimit = Math.min(safeThrLimit, this.speedObj.speed > 2.0 ? -0.18 : 0.02);
                avoidLatBias += lat >= 0 ? -10 : 10;
              } else if (lon < 175) {
                safeThrLimit = Math.min(safeThrLimit, 0.12 + ((lon - 92) / 83) * 0.24);
                avoidLatBias += lat >= 0 ? -6 : 6;
              } else {
                safeThrLimit = Math.min(safeThrLimit, 0.36 + ((lon - 175) / 100) * 0.30);
              }
            }
          }

          const targetX = Math.max(westEdge(zA) + 14, Math.min(eastEdge(zA) - 14, cen(zA) + laneOff + avoidLatBias));
          const cNow = cen(sz) + laneOff;
          const cte = sx - cNow;
          const bend = Math.abs(cen(sz + dirSign * 160) - cen(zA) - (cen(zA) - cen(sz)));
          const cruiseThr = distPort < 280 ? 0.36 : Math.max(0.46, Math.min(0.76, 0.76 - bend * 0.012));
          const targetThr = Math.min(cruiseThr, safeThrLimit);
          this.thr += (targetThr - this.thr) * Math.min(1, dt * (this.apSlowing ? 2.4 : 1.2));

          const desiredPsi = Math.atan2(-(targetX - sx), -(zA - sz));
          const err = Math.atan2(Math.sin(desiredPsi - this.psi), Math.cos(desiredPsi - this.psi));
          const yawRate = (this.psi - this.prevPsi) / Math.max(dt, 0.001);
          rt = Math.max(-1, Math.min(1, -err * 2.4 + cte * 0.01 * dirSign + yawRate * 1.2));
        }
      }
    }
    this.prevPsi = this.psi;

    if (this.pendingGearTimer > 0) {
      this.pendingGearTimer -= dt;
      if (this.pendingGearTimer <= 0) {
        this.pendingGearTimer = 0;
        if (this.engineGear !== this.targetGear) {
          this.engineGear = this.targetGear;
          this.audio.playGearSwitchClick(this.muted, this.engOrderDir > 0);
        }
      }
    }
    if (this.engOrderTimer > 0) {
      this.engOrderTimer = Math.max(0, this.engOrderTimer - dt);
    }
    if (this.keys.KeyH) {
      this.hornAnimTimer = Math.max(this.hornAnimTimer, 0.2);
    } else if (this.hornAnimTimer > 0) {
      this.hornAnimTimer = Math.max(0, this.hornAnimTimer - dt);
    }
    if (this.throttleAnimTimer > 0) {
      this.throttleAnimTimer = Math.max(0, this.throttleAnimTimer - dt);
    }
    if (this.vhfTimer > 0) {
      this.vhfTimer = Math.max(0, this.vhfTimer - dt);
    }
    if (this.vhfMsgTimer > 0) {
      this.vhfMsgTimer = Math.max(0, this.vhfMsgTimer - dt);
    }

    let lateralWash = 0;
    if (this.autoDocking) {
      const pt = this.autoDocking.port;
      const tx = pt.side * 28.0;
      const tz = pt.z;
      const tPsi = pt.side > 0 ? 0 : Math.PI;
      const stageX = pt.side * 11.0;
      const sx = this.pShip.ship.position.x;
      const sz = this.pShip.ship.position.z;
      const distBerth = Math.hypot(tx - sx, tz - sz);

      if (this.autoDocking.phase === 'approach') {
        const distStage = Math.hypot(stageX - sx, tz - sz);
        const desiredPsi = Math.atan2(-(stageX - sx), -(tz - sz));
        const err = Math.atan2(Math.sin(desiredPsi - this.psi), Math.cos(desiredPsi - this.psi));
        this.speedObj.speed += (Math.min(4.8, Math.max(1.6, distStage * 0.045)) - this.speedObj.speed) * Math.min(1, dt * 0.9);
        this.thr = Math.max(0.05, Math.min(0.25, this.speedObj.speed / MAXV));
        this.rud += (Math.max(-0.85, Math.min(0.85, -err * 1.6)) - this.rud) * Math.min(1, dt * 1.8);
        this.psi -= this.rud * 0.0075 * Math.max(1.5, this.speedObj.speed) * dt;
        this.pShip.ship.position.x -= Math.sin(this.psi) * this.speedObj.speed * dt;
        this.pShip.ship.position.z -= Math.cos(this.psi) * this.speedObj.speed * dt;
        if (distStage < 20 || distBerth < 24) this.autoDocking.phase = 'align';
      } else if (this.autoDocking.phase === 'align') {
        this.thr += (0 - this.thr) * Math.min(1, dt * 2.5);
        this.speedObj.speed += (0 - this.speedObj.speed) * Math.min(1, dt * 1.4);
        this.rud += (0 - this.rud) * Math.min(1, dt * 2.0);
        this.pShip.ship.position.x -= Math.sin(this.psi) * this.speedObj.speed * dt;
        this.pShip.ship.position.z -= Math.cos(this.psi) * this.speedObj.speed * dt;
        const dPsi = Math.atan2(Math.sin(tPsi - this.psi), Math.cos(tPsi - this.psi));
        const maxTurn = 0.17 * dt;
        this.psi += Math.max(-maxTurn, Math.min(maxTurn, dPsi * 1.1));
        const dz = tz - this.pShip.ship.position.z;
        this.pShip.ship.position.z += Math.max(-1.6 * dt, Math.min(1.6 * dt, dz * 0.4));
        if (Math.abs(dPsi) < 0.045 && Math.abs(this.speedObj.speed) < 0.85 && Math.abs(dz) < 8.0) {
          this.autoDocking.phase = 'berth';
          this.say(`⚓ ${pt.name}: সাইড-থ্রাস্টার দিয়ে ধীরে ধীরে ঘাটে ভেড়ানো হচ্ছে...`);
        }
      } else if (this.autoDocking.phase === 'berth') {
        this.thr = 0;
        this.speedObj.speed *= Math.pow(0.2, dt);
        this.rud += (0 - this.rud) * Math.min(1, dt * 2.5);
        const dx = tx - this.pShip.ship.position.x;
        const dz = tz - this.pShip.ship.position.z;
        const dPsi = Math.atan2(Math.sin(tPsi - this.psi), Math.cos(tPsi - this.psi));
        this.pShip.ship.position.x += Math.max(-1.15 * dt, Math.min(1.15 * dt, dx * 0.35));
        this.pShip.ship.position.z += Math.max(-1.1 * dt, Math.min(1.1 * dt, dz * 0.35));
        this.psi += Math.max(-0.12 * dt, Math.min(0.12 * dt, dPsi * 0.8));
        lateralWash = Math.min(1, Math.abs(dx) * 0.12);
        if (Math.hypot(dx, dz) < 0.22 && Math.abs(dPsi) < 0.02) {
          this.pShip.ship.position.x = tx;
          this.pShip.ship.position.z = tz;
          this.psi = tPsi;
          this.speedObj.speed = 0;
          this.thr = 0;
          this.rud = 0;
          this.autoDocking = null;
          this.anchored = true;
          this.physics.lockAnchor(true, tx, tz, tPsi);
          this.anchorSplashT = 1.0;
          this.audio.playAnchorSound(this.muted, true);
          this.onEarn?.({ type: 'berth', taka: 1200, coins: 0, diamonds: 1, xp: 50, portId: pt.id, isNight: this.dayMode > 0 });
        }
      }
    } else {
      if (this.apOn && this.engineGear < 3) {
        this.engineGear = 3;
        this.targetGear = 3;
      }

      this.rud += (rt - this.rud) * Math.min(1, dt * 4.8);
      const gearMult = GEAR_MULTS[this.engineGear] ?? 0.58;
      const gearRpmBase = 0.14 + this.engineGear * 0.08;
      this.rpm +=
        ((this.engineOn ? gearRpmBase + (1 - gearRpmBase) * Math.abs(this.thr) * Math.max(0.25, gearMult) : 0) - this.rpm) *
        Math.min(1, dt * 1.8);
      const effectiveThr = this.gangwayDown || this.anchored ? 0 : this.thr;
      const revBoost = effectiveThr < -0.02 ? 1.15 : 1.0;
      const targetSpd = this.engineOn ? effectiveThr * this.maxShipSpeed * gearMult * revBoost : 0;
      const accelRate = effectiveThr < -0.02 || Math.abs(targetSpd) < Math.abs(this.speedObj.speed) ? 1.05 : 0.82;
      this.speedObj.speed += (targetSpd - this.speedObj.speed) * Math.min(1, dt * accelRate);
      if (this.anchored) this.speedObj.speed = 0;

      // Hydrodynamic rudder + bow/stern thruster turn assist for smooth mid-river 180-deg turning & reversing
      const absSpd = Math.abs(this.speedObj.speed);
      const dirSign = this.speedObj.speed < -0.2 ? -1 : 1;
      const canManeuver = !this.anchored && !this.gangwayDown && (this.engineOn || absSpd > 0.35);
      const rudderFlow = Math.min(1.0, absSpd / 11.5);
      const propWash = this.engineOn && this.engineGear > 0 ? 0.34 + 0.36 * Math.abs(effectiveThr) : 0;
      const thrusterAssist = this.engineOn && Math.abs(this.rud) > 0.14 && absSpd < 6.5 ? (1 - absSpd / 6.5) * 0.145 : 0;
      const targetYawRate = canManeuver
        ? -this.rud * (0.28 * rudderFlow * dirSign + 0.16 * propWash * dirSign + thrusterAssist)
        : 0;
      this.yawRate += (targetYawRate - this.yawRate) * Math.min(1, dt * 2.4);
      if (!this.anchored) {
        this.psi += this.yawRate * dt;
        this.pShip.ship.position.x -= Math.sin(this.psi) * this.speedObj.speed * dt;
        this.pShip.ship.position.z -= Math.cos(this.psi) * this.speedObj.speed * dt;
      }
      if (thrusterAssist > 0.04) {
        lateralWash = Math.max(lateralWash, Math.min(0.85, Math.abs(this.rud) * 0.72));
      }
    }

    // Step Cannon-es + Rapier3D physics engine & enforce strict anchor hold lock
    this.physics.stepShipAndFleet(this.pShip.ship, this.psi, this.speedObj, this.fleet, dt);

    // Update dockside mooring ropes snapped cleanly to real quay bollards (step 24m) when anchored at port
    const mooredPort = this.anchored ? this.getDockedPort() : null;
    if (mooredPort) {
      const qx = mooredPort.side * 37.8;
      const shipDirSign = mooredPort.side > 0 ? 1 : -1;
      const snapBollardZ = (localZOff: number) => {
        const approxWorldZ = this.pShip.ship.position.z + localZOff * shipDirSign;
        const rel = approxWorldZ - mooredPort.z;
        const snappedRel = Math.max(-120, Math.min(120, Math.round(rel / 24) * 24));
        return mooredPort.z + snappedRel;
      };
      this.pShip.updateMooringRopes(true, [
        [qx, 4.46, snapBollardZ(-10)],
        [qx, 4.46, snapBollardZ(2)],
        [qx, 4.46, snapBollardZ(28)],
      ]);
    } else {
      this.pShip.updateMooringRopes(false, []);
    }

    if (lateralWash > 0.04) {
      const sSide = this.autoDocking ? this.autoDocking.port.side : this.rud >= 0 ? -1 : 1;
      this.pShip.thrusterFoamBow.visible = this.pShip.thrusterFoamStern.visible = true;
      this.pShip.thrusterFoamBow.position.x = -sSide * 8.6;
      this.pShip.thrusterFoamStern.position.x = -sSide * 8.6;
      const scPulse = 0.8 + ((this.T * 2.5) % 1.2);
      this.pShip.thrusterFoamBow.scale.setScalar(scPulse);
      this.pShip.thrusterFoamStern.scale.setScalar(scPulse);
      this.pShip.thrusterFoamMat.opacity = lateralWash * 0.55 * (1 - ((this.T * 2.5) % 1) * 0.6);
    } else {
      this.pShip.thrusterFoamBow.visible = this.pShip.thrusterFoamStern.visible = false;
      this.pShip.thrusterFoamMat.opacity = 0;
    }

    // Riverbank grounding check (scaled for upgraded ship size)
    const sy0 = Math.sin(this.psi);
    const cs0 = Math.cos(this.psi);
    for (const [lx0, lz0] of HULL_PTS) {
      const lx = lx0 * this.shipScale;
      const lz = lz0 * this.shipScale;
      const wx = this.pShip.ship.position.x + lx * cs0 + lz * sy0;
      const wz = this.pShip.ship.position.z - lx * sy0 + lz * cs0;
      const ptAt = activePortAt(wz);
      const minX = ptAt && ptAt.side < 0 ? -36.0 : westEdge(wz) + 1.4;
      const maxX = ptAt && ptAt.side > 0 ? 36.0 : eastEdge(wz) - 1.4;
      const bankDamp = Math.min(0.65, 0.18 + (this.hullArmorMult - 1) * 0.45);
      if (wx < minX) {
        this.pShip.ship.position.x += minX - wx;
        if (!(ptAt && ptAt.side < 0)) {
          this.speedObj.speed *= Math.pow(bankDamp, dt);
        } else if (Math.abs(this.speedObj.speed) > 1.2) this.speedObj.speed *= Math.pow(0.45, dt);
      } else if (wx > maxX) {
        this.pShip.ship.position.x -= wx - maxX;
        if (!(ptAt && ptAt.side > 0)) {
          this.speedObj.speed *= Math.pow(bankDamp, dt);
        } else if (Math.abs(this.speedObj.speed) > 1.2) this.speedObj.speed *= Math.pow(0.45, dt);
      }
    }

    // Wave heave/pitch/roll (scaled to ship dimensions & bounded against transient spikes)
    const sy = Math.sin(this.psi);
    const cs = Math.cos(this.psi);
    const sSc = this.shipScale;
    const hs = (lx: number, lz: number) =>
      waveFn(this.pShip.ship.position.x + lx * cs + lz * sy, this.pShip.ship.position.z - lx * sy + lz * cs);
    const hb = hs(0, -42 * sSc);
    const ht = hs(0, 32 * sSc);
    const hp = hs(-8 * sSc, 0);
    const hr = hs(8 * sSc, 0);
    const hc = hs(0, 0);
    const targetY = Math.max(-2.2, Math.min(2.2, (hb + ht + hp + hr + hc * 2) / 6 - 0.15));
    const k = Math.min(1, dt * 3);
    if (Number.isFinite(targetY)) {
      this.pShip.ship.position.y += (targetY - this.pShip.ship.position.y) * Math.min(1, dt * 4);
    }
    this.pShip.ship.rotation.x += (Math.atan2(hb - ht, 74 * sSc) * 0.9 - this.pShip.ship.rotation.x) * k;
    this.pShip.ship.rotation.z +=
      (Math.atan2(hr - hp, 16 * sSc) * 0.9 + this.rud * this.speedObj.speed * 0.0038 - this.pShip.ship.rotation.z) * k;
    this.pShip.ship.rotation.y = this.psi;

    this.trailT -= dt;
    if (this.trailT < 0) {
      this.trailT = 2.5;
      const stepDist = Math.hypot(this.pShip.ship.position.x - this.lastShipPos.x, this.pShip.ship.position.z - this.lastShipPos.y);
      if (stepDist > 5) {
        this.sailedDistAccum += stepDist;
        this.lastShipPos.set(this.pShip.ship.position.x, this.pShip.ship.position.z);
        if (this.sailedDistAccum >= 500) {
          this.sailedDistAccum -= 500;
          const distTaka = Math.round(220 * (0.85 + 0.15 * this.fuelCapMult));
          this.onEarn?.({ type: 'distance', taka: distTaka, coins: 0, diamonds: 0, xp: 12, distanceMeters: 500 });
        }
      }
      if (
        this.shipTrail.length === 0 ||
        Math.hypot(
          this.pShip.ship.position.x - this.shipTrail[this.shipTrail.length - 1][0],
          this.pShip.ship.position.z - this.shipTrail[this.shipTrail.length - 1][1]
        ) > 35
      ) {
        this.shipTrail.push([this.pShip.ship.position.x, this.pShip.ship.position.z]);
        if (this.shipTrail.length > 160) this.shipTrail.shift();
      }
    }

    let isWalking = false;
    let isSprinting = false;
    let moveMag = 0;
    if (!this.helm) {
      isSprinting = Boolean(this.keys.ShiftLeft || this.keys.ShiftRight || this.tm.autoSprint || this.tm.sprintToggle);
      const sp2 = (isSprinting ? 8.8 : 4.3) * this.charSpeedMult;
      const kx = (this.keys.KeyD ? 1 : 0) - (this.keys.KeyA ? 1 : 0);
      const kz = (this.keys.KeyS ? 1 : 0) - (this.keys.KeyW ? 1 : 0);
      let mx = kx + this.tm.jx;
      let mz = kz + this.tm.jy;
      const l = Math.hypot(mx, mz);
      if (l > 0.01) {
        if (this.sitting) {
          this.sitting = false;
        }
        isWalking = true;
        // Preserve fine analog joystick intensity while clamping max magnitude <= 1.0
        if (l > 1) {
          mx /= l;
          mz /= l;
        }
        moveMag = Math.min(1, l);
        const c = Math.cos(this.yaw);
        const s = Math.sin(this.yaw);
        this.movePlayer((mx * c + mz * s) * sp2 * dt, (-mx * s + mz * c) * sp2 * dt);
      }
    }
    if (!this.sitting) {
      const gy = this.onPort ? this.groundPortY(this.p.x, this.p.z) : this.groundShipY(this.p.x, this.p.z, this.p.y);
      this.p.y += (gy - this.p.y) * (1 - Math.exp(-24 * dt));
    }
    this.pShip.ship.updateMatrix();
    this.pShip.ship.matrixWorld.copy(this.pShip.ship.matrix);

    if (this.onPort) {
      this.captain.playerModel.position.set(this.p.x, this.p.y, this.p.z);
      this.captain.playerModel.rotation.set(0, this.yaw, 0);
    } else {
      const wp = this.pShip.ship.localToWorld(this.tmp.set(this.p.x, this.p.y, this.p.z));
      this.captain.playerModel.position.copy(wp);
      this.captain.playerModel.rotation.set(0, this.psi + this.yaw, 0);
    }
    if (this.sitting) {
      this.captain.torso.position.y = 0.88;
      this.captain.torso.rotation.x = 0.04;
      this.captain.head.rotation.set(0, 0, 0);
      this.captain.legL.rotation.set(1.35, 0, 0);
      this.captain.legR.rotation.set(1.35, 0, 0);
      this.captain.kneeL.rotation.x = -1.25;
      this.captain.kneeR.rotation.x = -1.25;
      this.captain.armL.rotation.set(0.35, 0, 0.08);
      this.captain.armR.rotation.set(0.35, 0, -0.08);
      this.captain.forearmL.rotation.x = 0.32;
      this.captain.forearmR.rotation.x = 0.32;
    } else if (isWalking) {
      const cadence = (isSprinting ? 14.5 : 9.8) * this.charSpeedMult * Math.max(0.45, moveMag);
      this.walkAnim += dt * cadence;
      const strideAmp = (isSprinting ? 0.68 : 0.48) * Math.max(0.4, moveMag);
      const sw = Math.sin(this.walkAnim);
      this.captain.torso.position.y = 0.90 + Math.abs(Math.cos(this.walkAnim)) * (isSprinting ? 0.036 : 0.018);
      this.captain.torso.rotation.x = isSprinting ? -0.14 : -0.04;
      this.captain.head.rotation.set(isSprinting ? 0.08 : 0.02, 0, 0);
      this.captain.legL.rotation.set(sw * strideAmp, 0, 0);
      this.captain.legR.rotation.set(-sw * strideAmp, 0, 0);
      this.captain.kneeL.rotation.x = -Math.max(0.05, -sw * (isSprinting ? 0.85 : 0.45) + 0.16);
      this.captain.kneeR.rotation.x = -Math.max(0.05, sw * (isSprinting ? 0.85 : 0.45) + 0.16);
      this.captain.armL.rotation.set(-sw * strideAmp * 0.82, 0, 0.06);
      this.captain.armR.rotation.set(sw * strideAmp * 0.82, 0, -0.06);
      this.captain.forearmL.rotation.x = isSprinting ? 0.82 : 0.28;
      this.captain.forearmR.rotation.x = isSprinting ? 0.82 : 0.28;
    } else {
      this.captain.torso.position.y = 0.90;
      this.captain.torso.rotation.x = 0;
      this.captain.head.rotation.set(0, 0, 0);
      this.captain.legL.rotation.set(0, 0, 0);
      this.captain.legR.rotation.set(0, 0, 0);
      this.captain.kneeL.rotation.x = 0;
      this.captain.kneeR.rotation.x = 0;
      this.captain.armL.rotation.set(0.04, 0, 0.06);
      this.captain.armR.rotation.set(0.04, 0, -0.06);
      this.captain.forearmL.rotation.x = 0.18;
      this.captain.forearmR.rotation.x = 0.18;
    }

    const targetFov = this.binocularOn && this.camMode !== 2 && !this.mapOpen ? 27 : 58;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 8);
      this.camera.updateProjectionMatrix();
    }

    if (this.camMode === 2) {
      this.tgt.set(0, 25, 82);
      this.pShip.ship.localToWorld(this.tgt);
      this.camera.position.lerp(this.tgt, Math.min(1, dt * 3.2));
      this.tmp.set(0, 8, -24);
      this.pShip.ship.localToWorld(this.tmp);
      this.camera.lookAt(this.tmp);
    } else if (this.camMode === 1 && !this.helm) {
      const inv = this.onPort ? 1 : 1 / this.shipScale;
      const insideCabin = !this.onPort && Math.abs(this.p.x) < 5.4 && this.p.z > 11 && this.p.z < 27 && this.p.y < 14.2;
      const dCam = (insideCabin ? 1.45 : 3.2) * inv;
      const cY = Math.cos(this.yaw);
      const sY = Math.sin(this.yaw);
      this.camera.position.set(
        this.p.x + sY * dCam + cY * (insideCabin ? 0.25 : 0.55) * inv,
        this.p.y + ((this.sitting ? 1.65 : insideCabin ? 2.05 : 2.35) - Math.sin(this.pitch) * (insideCabin ? 0.5 : 1.4)) * inv,
        this.p.z + cY * dCam - sY * (insideCabin ? 0.25 : 0.55) * inv
      );
      this.camera.rotation.set(this.pitch, this.yaw, 0);
    } else {
      const inv = this.onPort ? 1 : 1 / this.shipScale;
      this.jmp.v -= 12 * dt;
      this.jmp.o = Math.max(0, this.jmp.o + this.jmp.v * dt);
      if (this.jmp.o === 0) this.jmp.v = Math.max(0, this.jmp.v);
      const bob = isWalking && !this.helm && !this.sitting && this.jmp.o === 0 ? Math.sin(this.T * 9) * 0.032 : 0;
      const eyeOffset = (this.sitting ? 1.24 : 1.92) * inv;
      this.camera.position.set(
        this.helm ? HELM.x : this.p.x,
        (this.helm ? HELM.lv + 0.3 : this.p.y) + eyeOffset + (this.jmp.o + bob) * inv,
        this.helm ? HELM.z : this.p.z
      );
      this.camera.rotation.set(this.pitch, this.yaw, 0);
    }
    this.camera.updateWorldMatrix(true, false);
    this.camera.getWorldPosition(this.tmp);

    this.waterSky.dome.position.copy(this.tmp);
    const gs = 960 / 224;
    this.waterSky.water.position.set(Math.round(this.tmp.x / gs) * gs, 0, Math.round(this.tmp.z / gs) * gs);
    const U = this.waterSky.wmat.uniforms;
    U.uCam.value.copy(this.tmp);
    U.uShip.value.copy(this.pShip.ship.position);
    U.uYaw.value = this.psi;
    U.uSea.value = this.sea;
    U.uSp.value = Math.min(1, Math.abs(this.speedObj.speed) / 10) * (this.engineOn ? 0.85 : 1);

    const snapX = Math.round(this.tmp.x / 4) * 4;
    const snapZ = Math.round(this.tmp.z / 4) * 4;
    this.sun.target.position.set(snapX, 0, snapZ);
    this.sun.position.set(snapX, 0, snapZ).addScaledVector(this.sunDir, 130);

    this.env.updateTerrain(
      this.tmp.x * 0.35 + this.pShip.ship.position.x * 0.65,
      this.tmp.z * 0.35 + this.pShip.ship.position.z * 0.65
    );
    this.env.updateFoliageAndCity(this.pShip.ship.position.z);
    this.env.updateDynamicEnv(this.T, this.pShip.ship.position.x, this.pShip.ship.position.z, this.nightV, this.sea, waveFn);

    for (const b of this.pShip.BTN) {
      if (b.userData.y === undefined) continue;
      const a = b.userData.a;
      const on =
        a === 'eng'
          ? this.engineOn
          : a === 'ap'
          ? this.apOn
          : a === 'cctv'
          ? this.cctvOn
          : a === 'day'
          ? this.dayMode > 0
          : a === 'gang'
          ? this.gangwayDown
          : a === 'map'
          ? this.mapOpen
          : a === 'dock'
          ? this.anchored || !!this.autoDocking
          : false;
      (b.material as THREE.MeshStandardMaterial).emissiveIntensity = on ? 1.35 : 0.22;
      b.userData.t = Math.max(0, b.userData.t - dt);
      b.position.y = b.userData.y - (b.userData.t > 0 ? 0.035 : 0);
    }

    this.pShip.wheel.rotation.z = -this.rud * 3.8;
    this.pShip.lever.rotation.x = -this.thr * 0.8;
    this.pShip.gearSwitchLever.rotation.x += ((this.engineGear - 2.5) * -0.3 - this.pShip.gearSwitchLever.rotation.x) * Math.min(1, dt * 10);
    this.pShip.telegraphLever.rotation.x += ((this.targetGear - 2.5) * -0.32 - this.pShip.telegraphLever.rotation.x) * Math.min(1, dt * 9);
    const ledLit = [0x35d49a, 0x38bdf8, 0xfacc15, 0xf97316, 0xf43f5e];
    for (let gIdx = 0; gIdx < this.pShip.gearLedMats.length; gIdx++) {
      this.pShip.gearLedMats[gIdx].color.setHex(gIdx < this.engineGear ? ledLit[gIdx] : 0x1a222b);
    }
    this.pShip.shaftG.rotation.z += this.rpm * dt * 14;
    this.pShip.propeller.rotation.z += dt * (4 + this.rpm * 40) * Math.sign(this.thr || 1);
    this.pShip.radarG.rotation.y += dt * 2.6;
    this.pShip.helmOfficer.root.visible = !this.helm;
    const spdAbs = Math.abs(this.speedObj.speed);
    const bridgeControlActive =
      !this.anchored ||
      this.apOn ||
      !!this.autoDocking ||
      Math.abs(this.rud) > 0.04 ||
      Math.abs(this.thr) > 0.03;
    animateCrewActors(
      this.pShip.crewActors,
      this.T,
      dt,
      -this.rud * 3.8,
      this.pShip.ship.rotation.x,
      this.pShip.ship.rotation.z,
      this.engOrderTimer,
      this.engOrderDir,
      this.hornAnimTimer,
      this.throttleAnimTimer,
      this.vhfTimer,
      spdAbs,
      bridgeControlActive
    );
    const revFactor = this.speedObj.speed < -0.2 || (this.engineOn && this.thr < -0.04) ? 1 : 0;
    const wakeSpdNorm = Math.min(
      1,
      Math.max(spdAbs / 14, this.engineOn && this.engineGear > 0 && Math.abs(this.thr) > 0.05 ? 0.22 : 0)
    );
    this.pShip.sternWakeMesh.visible = wakeSpdNorm > 0.025;
    this.pShip.sternWakeUniforms.uTime.value = this.T;
    this.pShip.sternWakeUniforms.uSpeed.value = wakeSpdNorm;
    this.pShip.sternWakeUniforms.uRudder.value = this.rud;
    this.pShip.sternWakeUniforms.uRev.value = revFactor;
    this.pShip.sternWakeUniforms.uDusk.value = this.duskV;
    this.pShip.sternWakeUniforms.uNight.value = this.nightV;

    this.pShip.propFoam.visible = this.engineOn && (spdAbs > 0.45 || Math.abs(this.thr) > 0.08);
    (this.pShip.propFoam.material as THREE.PointsMaterial).opacity =
      Math.min(0.68, Math.max(0.18, spdAbs / 12) * (0.55 + 0.35 * this.rpm));
    const fPos = this.pShip.foamPos;
    const dirFlow = revFactor > 0.5 ? -0.45 : 1.0;
    for (let i = 0; i < 180; i++) {
      const n = i * 3;
      const prog = Math.max(0, (fPos[n + 2] - 35.4) / 22);
      fPos[n + 2] += dt * (2.6 + spdAbs * 1.25) * dirFlow;
      fPos[n] += (-this.rud * prog * 1.8 + (Math.random() - 0.5) * (0.9 + spdAbs * 0.2)) * dt;
      fPos[n + 1] = 0.08 + Math.abs(Math.sin(this.T * 6.5 + i)) * 0.22;
      if (fPos[n + 2] > 58 || fPos[n + 2] < 32.5) {
        fPos[n] = (Math.random() - 0.5) * (1.5 + spdAbs * 0.14);
        fPos[n + 1] = 0.09 + Math.random() * 0.18;
        fPos[n + 2] = revFactor > 0.5 ? 36.2 + Math.random() * 6 : 35.4 + Math.random() * 2.4;
      }
    }
    this.pShip.foamGeo.attributes.position.needsUpdate = true;

    this.pShip.flagGroup.rotation.y = -0.35 + 0.14 * Math.sin(this.T * 1.3);
    const fp = this.pShip.flagGeo.attributes.position;
    const windAmp = 0.42 + 0.25 * Math.min(1, Math.abs(this.speedObj.speed) / 14);
    const windSpd = 5.2 + Math.abs(this.speedObj.speed) * 0.22;
    for (let i = 0; i < fp.count; i++) {
      const x = this.pShip.flagBase[i * 3];
      const y = this.pShip.flagBase[i * 3 + 1];
      const u = (x + 2.0) / 4.0;
      fp.setZ(i, u * u * (windAmp * Math.sin(this.T * windSpd - u * 7.2 + y * 2.1) + 0.16 * Math.sin(this.T * (windSpd * 1.6) - u * 13)));
    }
    fp.needsUpdate = true;
    this.pShip.flagGeo.computeVertexNormals();

    const moving = Math.min(1, Math.abs(this.speedObj.speed) / 10);
    const fxVisible = moving > 0.02;
    for (const fx of this.shoreFX) {
      fx.mesh.visible = fxVisible;
      if (!fxVisible) continue;
      const z = this.pShip.ship.position.z + 30 + fx.j * 7;
      const x0 = this.pShip.ship.position.x + fx.side * 8;
      const x1 = fx.side > 0 ? eastEdge(z) : westEdge(z);
      const x = x0 + (x1 - x0) * ((fx.j + 1) / 6);
      fx.mesh.position.set(x, waveFn(x, z) + 0.14, z);
      fx.mesh.scale.set((1.4 + fx.j * 0.6) * moving, 2.0 + fx.j * 0.9, 1);
      fx.mat.opacity = moving * 0.24 * (0.6 + 0.4 * Math.sin(this.T * 4 + fx.j));
    }
    for (const r of this.shoreRings) {
      r.mesh.visible = fxVisible;
      if (!fxVisible) continue;
      const z = this.pShip.ship.position.z + 36 + r.j * 14;
      const x = r.side > 0 ? eastEdge(z) - 0.6 : westEdge(z) + 0.6;
      r.mesh.position.set(x, waveFn(x, z) + 0.14, z);
      r.mesh.scale.setScalar((1.5 + r.j * 0.85) * (0.85 + 0.45 * Math.sin(this.T * 3.5 + r.j * 1.7)));
      r.mat.opacity = moving * 0.22 * (0.5 + 0.5 * Math.sin(this.T * 3 + r.j));
    }

    this.pShip.stM.color.set(this.engineOn ? 0x30ff60 : 0xff2020);
    this.pShip.bowL.visible = true;
    this.pShip.smoke.visible = this.engineOn;
    (this.pShip.smoke.material as THREE.PointsMaterial).opacity = 0.16 + 0.32 * this.rpm;
    const sPos = this.pShip.smokePos;
    for (let i = 0; i < 36; i++) {
      sPos[i * 3 + 1] += dt * (3 + this.rpm * 3);
      sPos[i * 3 + 2] += dt * (1.8 + this.speedObj.speed * 0.12);
      sPos[i * 3] += (Math.random() - 0.5) * dt;
      if (sPos[i * 3 + 1] > 31.5) {
        sPos[i * 3] = (Math.random() - 0.5) * 0.9;
        sPos[i * 3 + 1] = 19.5;
        sPos[i * 3 + 2] = 23 + Math.random() * 0.9;
      }
    }
    this.pShip.smokeGeo.attributes.position.needsUpdate = true;

    const inEngineRoom = !this.onPort && this.p.y < 6.2 && Math.abs(this.p.x) < 5.2 && this.p.z > 13.0 && this.p.z < 26.8;
    const inUpperCabin = !this.onPort && this.p.y >= 6.8 && this.p.y < 14.2 && Math.abs(this.p.x) < 5.2 && this.p.z > 11.2 && this.p.z < 27.0;
    const engineProximity = this.onPort
      ? 0.55
      : this.camMode === 2
      ? 0.9
      : inEngineRoom
      ? 1.45
      : inUpperCabin
      ? 0.74
      : this.p.z > 20
      ? 1.16
      : 0.98;
    this.audio.update(
      this.muted,
      this.engineOn,
      this.rpm,
      !!this.keys.KeyH,
      this.engineGear,
      Math.abs(this.speedObj.speed),
      engineProximity,
      this.sea
    );

    this.hudT -= dt;
    if (this.hudT < 0) {
      this.hudT = 0.2;
      const kn = this.speedObj.speed * 1.944;
      const hdg = Math.round((((-this.psi * 180) / Math.PI) % 360 + 360) % 360);
      const lat = (22.3072 - this.pShip.ship.position.z * 0.000009).toFixed(4) + '°N';
      const lon = (91.7975 + this.pShip.ship.position.x * 0.0000098).toFixed(4) + '°E';
      this.radarAndGPS(kn, hdg, lat, lon);
      this.pushHudState();
    }

    const renderCctvCam = (idx: number) => {
      const c = CS[idx];
      const cm = this.pShip.cams[idx];
      this.cctvPosTmp.set(c[0][0], c[0][1], c[0][2]);
      this.cctvTgtTmp.set(c[1][0], c[1][1], c[1][2]);
      this.pShip.ship.localToWorld(this.cctvPosTmp);
      this.pShip.ship.localToWorld(this.cctvTgtTmp);
      cm.position.copy(this.cctvPosTmp);
      cm.lookAt(this.cctvTgtTmp);
      this.cctvCamSave.copy(U.uCam.value);
      U.uCam.value.copy(this.cctvPosTmp);
      const prevAuto = this.renderer.shadowMap.autoUpdate;
      this.renderer.shadowMap.autoUpdate = false;
      this.renderer.setRenderTarget(this.pShip.rts[idx]);
      this.renderer.render(this.scene, cm);
      this.renderer.setRenderTarget(null);
      this.renderer.shadowMap.autoUpdate = prevAuto;
      U.uCam.value.copy(this.cctvCamSave);
    };

    const inBridgeRoom = !this.onPort && this.p.y > 10.2 && this.p.y < 15.2 && this.p.z > 10.5 && this.p.z < 27.6;
    this.cctvTimer += dt;
    if (this.cctvTimer >= 0.065 && (this.cctvOn || (inBridgeRoom && this.camMode !== 2))) {
      this.cctvTimer = 0;
      renderCctvCam(this.fN++ & 3);
    }

    this.renderer.render(this.scene, this.camera);

    if (this.cctvOn && this.cctvRect && this.cctvRect.width > 0 && this.cctvRect.height > 0) {
      const r = this.cctvRect;
      const y = window.innerHeight - r.bottom;
      this.renderer.setScissorTest(true);
      this.renderer.setViewport(r.left, y, r.width, r.height);
      this.renderer.setScissor(r.left, y, r.width, r.height);
      this.renderer.clearDepth();
      this.renderer.render(this.tvScene, this.tvCam);
      this.renderer.setScissorTest(false);
      this.renderer.setViewport(0, 0, window.innerWidth, window.innerHeight);
    }
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    window.removeEventListener('resize', this.onResize);
    document.removeEventListener('fullscreenchange', this.onFsResize);
    document.removeEventListener('webkitfullscreenchange', this.onFsResize);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('mousemove', this.onMouseMove);
    window.removeEventListener('mouseleave', this.onMouseLeave);

    const dom = this.renderer.domElement;
    dom.removeEventListener('mousedown', this.onMouseDown);
    dom.removeEventListener('touchstart', this.onTouchStart);
    dom.removeEventListener('touchmove', this.onTouchMove);
    dom.removeEventListener('touchend', this.onTouchEnd);
    dom.removeEventListener('touchcancel', this.onTouchEnd);
    dom.removeEventListener('wheel', this.onMapWheel);
    dom.removeEventListener('contextmenu', this.onContextMenu);
    dom.removeEventListener('pointerdown', this.onMapPointerDown);
    window.removeEventListener('pointermove', this.onMapPointerMove);
    window.removeEventListener('pointerup', this.onMapPointerUp);
    window.removeEventListener('pointercancel', this.onMapPointerUp);
    dom.removeEventListener('webglcontextlost', this.onContextLost);
    dom.removeEventListener('webglcontextrestored', this.onContextRestored);

    this.resetCraneJob();
    this.physics.dispose();
    this.pShip.disposeMooringRopes();
    this.audio.dispose();
    this.envMapRT?.dispose();
    this.renderer.dispose();
    if (dom.parentNode === this.host) this.host.removeChild(dom);
  }
}
