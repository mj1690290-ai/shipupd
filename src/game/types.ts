import type * as THREE from 'three';

export interface PortDef {
  id: number;
  name: string;
  en: string;
  z: number;
  side: 1 | -1;
  color: string;
}

export interface BridgeDef {
  id: number;
  z: number;
  curve: THREE.CatmullRomCurve3;
  curveLen?: number;
  group: THREE.Group;
  zW: number;
  zE: number;
}

export interface OpenableContainer {
  x: number;
  y: number;
  z: number;
  open: boolean;
  angle: number;
  mesh: THREE.Group;
  leftHinge: THREE.Group;
  rightHinge: THREE.Group;
}

export interface DeckSlot extends OpenableContainer {
  id: number;
  col: number;
  tier: number;
  hasContainer: boolean;
  locked: boolean;
  hex: number;
  cargoKind: number;
  originPortId: number;
  lockMat: THREE.MeshBasicMaterial;
  baseIdx: number;
  topIdx: number;
}

export interface StackStair {
  col: number;
  cx: number;
  cz: number;
  sx: number;
  bridgeX: number;
  group: THREE.Group;
}

export type VehicleKind = 'truck' | 'bus' | 'car';

export interface VehicleRig {
  tg: THREE.Group;
  wheels: THREE.Group[];
  cargoMount: THREE.Group;
  headLights: THREE.MeshBasicMaterial;
}

export interface MovingVehicle {
  kind: 'portLoop' | 'interPort';
  vKind: VehicleKind;
  tr: VehicleRig;
  pt?: PortDef;
  dir?: number;
  laneOff: number;
  z: number;
  zMin?: number;
  zMax?: number;
  speed: number;
  baseSpeed: number;
  bankSide: 1 | -1;
  fromPortId: number;
  toPortId: number;
  state: 'highway' | 'bridge' | 'dwell';
  bridge: BridgeDef | null;
  bridgeT: number;
  bridgeDir: number;
  dwellT: number;
  halfLen: number;
}

export type CrewTask = 'steer' | 'captain' | 'guard' | 'mop' | 'wipe' | 'tally' | 'observe' | 'patrol' | 'engineer';

export interface DeckDirtSpot {
  x: number;
  y: number;
  z: number;
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  cleanT: number;
}

export interface CrewActor {
  root: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  legL: THREE.Group;
  legR: THREE.Group;
  armL: THREE.Group;
  armR: THREE.Group;
  forearmL: THREE.Group;
  forearmR: THREE.Group;
  task: CrewTask;
  waypoints?: [number, number, number][];
  phase: number;
  speed: number;
  baseRotY: number;
  stationary?: boolean;
  wpIdx?: number;
  dwellTimer?: number;
  stridePhase?: number;
  curYaw?: number;
  dirtSpots?: DeckDirtSpot[];
  wheelPos?: [number, number, number];
  wheelRadius?: number;
  gripPhaseL?: number;
  gripPhaseR?: number;
  steerBlend?: number;
}

export interface WakeShaderUniforms {
  uTime: { value: number };
  uSpeed: { value: number };
  uRudder: { value: number };
  uRev: { value: number };
  uDusk: { value: number };
  uNight: { value: number };
}

export interface AIVessel {
  id: number;
  g: THREE.Group;
  propeller: THREE.Group;
  radar: THREE.Group;
  helmWheel?: THREE.Group;
  crewActors?: CrewActor[];
  containers: THREE.Group[];
  shipCraneArm?: THREE.Group;
  shipCraneHook?: THREE.Group;
  shipCraneCarry?: THREE.Group;
  dockRopes?: THREE.Group;
  wakeMesh?: THREE.Mesh;
  wakeUniforms?: WakeShaderUniforms;
  propSpray?: THREE.Points;
  propSprayPos?: Float32Array;
  smokePts: THREE.Points;
  smokePos: Float32Array;
  shipClass: 'cargo' | 'coaster' | 'passenger';
  isCargo: boolean;
  halfW: number;
  halfL: number;
  fromPortId: number;
  toPortId: number;
  z: number;
  x: number;
  psi: number;
  speed: number;
  maxSpeed: number;
  dwell: number;
  laneBias: number;
  overtakeOffset: number;
  dockState: 'sailing' | 'berthing' | 'craneOp' | 'departing';
  berthPortId: number;
  berthIdx: 0 | 1;
  berthZ: number;
  opMode: 'load' | 'unload';
  opTimer: number;
  opDuration: number;
  opSlotIdx: number;
  opCyclesLeft: number;
  opSwapped: boolean;
  flagGroup?: THREE.Group;
  flagGeo?: THREE.PlaneGeometry;
  flagBase?: Float32Array;
}

export interface PortCraneRig {
  port: PortDef;
  cg: THREE.Group;
  trolley: THREE.Group;
  cables: THREE.Mesh[];
  spreader: THREE.Group;
  carrySlot: THREE.Group;
  trolleyX: number;
  spreaderY: number;
  busy?: boolean;
}

export interface PortServiceTruck {
  tr: VehicleRig;
  idleFull: VehicleRig;
  x: number;
  z: number;
  homeZ: number;
  craneZ: number;
  outZ: number;
  hasBox: boolean;
}

export interface PortDistanceInfo {
  id: number;
  name: string;
  sideLabel: string;
  distText: string;
  color: string;
  selected: boolean;
}

export interface EarnEvent {
  type: 'unload' | 'delivery' | 'load' | 'berth' | 'distance';
  taka: number;
  coins: number;
  diamonds: number;
  xp: number;
  portId?: number;
  distanceMeters?: number;
  isNight?: boolean;
}

export interface GameHUDState {
  running: boolean;
  knots: number;
  heading: number;
  cardinal: string;
  throttle: number;
  rudder: number;
  gear: number;
  targetGear: number;
  gearLabel: string;
  anchored: boolean;
  mooringActive: boolean;
  autoDocking: boolean;
  deliveredCount: number;
  floorLabel: string;
  originPortId: number;
  originPortName: string;
  targetPortId: number;
  targetPortName: string;
  targetDistStr: string;
  routeConfirmed: boolean;
  currentPortName: string;
  containerCount: number;
  craneActive: boolean;
  docked: boolean;
  engineOn: boolean;
  gangwayDown: boolean;
  autopilotOn: boolean;
  apSlowing: boolean;
  camMode: number;
  cctvOn: boolean;
  dayMode: number;
  muted: boolean;
  helm: boolean;
  sitting: boolean;
  binocularOn: boolean;
  mapOpen: boolean;
  message: string;
  hint: string;
  contextActionLabel: string;
  contextActionActive: boolean;
  canSprint: boolean;
  sprintActive: boolean;
  sprintLocked: boolean;
  vhfMessage?: string;
  portsInfo: PortDistanceInfo[];
  contextLost: boolean;
}
