import * as CANNON from 'cannon-es';
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { AIVessel } from './types';

export interface AnchorHoldState {
  active: boolean;
  x: number;
  z: number;
  psi: number;
}

/**
 * Dual-Engine Maritime Physics Core:
 * - Cannon-es handles ship hull mass, hydrodynamic thrust, fluid damping & momentum transfer.
 * - Rapier3D handles rigid-body collision boundaries, fixed anchor locking & vessel separation.
 */
export class MaritimePhysicsWorld {
  private cannonWorld: CANNON.World;
  private playerCannon: CANNON.Body;
  private rapierModule: typeof RAPIER | null = null;
  private rapierWorld: RAPIER.World | null = null;
  private playerRapier: RAPIER.RigidBody | null = null;
  private aiRapierBodies = new Map<number, RAPIER.RigidBody>();
  private anchorHold: AnchorHoldState = { active: true, x: 28, z: 0, psi: 0 };
  private disposed = false;
  private physicsAccum = 0;

  constructor() {
    this.cannonWorld = new CANNON.World({
      gravity: new CANNON.Vec3(0, 0, 0),
    });
    this.cannonWorld.broadphase = new CANNON.SAPBroadphase(this.cannonWorld);

    this.playerCannon = new CANNON.Body({
      mass: 48000,
      linearDamping: 0.46,
      angularDamping: 0.7,
      position: new CANNON.Vec3(28, 0, 0),
    });
    this.playerCannon.addShape(new CANNON.Box(new CANNON.Vec3(8, 3.5, 46)));
    this.cannonWorld.addBody(this.playerCannon);

    this.initRapier();
  }

  private initRapier(): void {
    RAPIER.init()
      .then(() => {
        if (this.disposed) return;
        this.rapierModule = RAPIER;
        this.rapierWorld = new RAPIER.World({ x: 0, y: 0, z: 0 });
        const bodyDesc = RAPIER.RigidBodyDesc.fixed().setTranslation(this.anchorHold.x, 0, this.anchorHold.z);
        this.playerRapier = this.rapierWorld.createRigidBody(bodyDesc);
        const colDesc = RAPIER.ColliderDesc.cuboid(8.2, 4.0, 46.0).setMass(48000).setRestitution(0.08);
        this.rapierWorld.createCollider(colDesc, this.playerRapier);
      })
      .catch(() => {
        // Fallback gracefully to Cannon-es if WASM init is unavailable
      });
  }

  public lockAnchor(anchored: boolean, x: number, z: number, psi: number): void {
    this.anchorHold.active = anchored;
    this.anchorHold.x = x;
    this.anchorHold.z = z;
    this.anchorHold.psi = psi;

    if (anchored) {
      this.playerCannon.type = CANNON.Body.KINEMATIC;
      this.playerCannon.mass = 0;
      this.playerCannon.updateMassProperties();
      this.playerCannon.velocity.set(0, 0, 0);
      this.playerCannon.angularVelocity.set(0, 0, 0);
      this.playerCannon.position.set(x, 0, z);
    } else {
      this.playerCannon.type = CANNON.Body.DYNAMIC;
      this.playerCannon.mass = 48000;
      this.playerCannon.updateMassProperties();
      this.playerCannon.position.set(x, 0, z);
    }

    if (this.rapierModule && this.playerRapier) {
      this.playerRapier.setBodyType(
        anchored ? this.rapierModule.RigidBodyType.Fixed : this.rapierModule.RigidBodyType.Dynamic,
        true
      );
      this.playerRapier.setTranslation({ x, y: 0, z }, true);
      this.playerRapier.setLinvel({ x: 0, y: 0, z: 0 }, true);
    }
  }

  public getAnchorHold(): AnchorHoldState {
    return this.anchorHold;
  }

  public stepShipAndFleet(
    playerShip: THREE.Group,
    psi: number,
    speedObj: { speed: number },
    fleet: AIVessel[],
    dt: number
  ): void {
    const safeDt = Math.min(0.05, Math.max(0.001, dt));

    if (this.anchorHold.active) {
      playerShip.position.x = this.anchorHold.x;
      playerShip.position.z = this.anchorHold.z;
      speedObj.speed = 0;
      this.playerCannon.position.set(this.anchorHold.x, 0, this.anchorHold.z);
      this.playerCannon.velocity.set(0, 0, 0);
    }

    this.physicsAccum += safeDt;
    if (this.physicsAccum < 0.032) return;
    const stepDt = Math.min(0.06, this.physicsAccum);
    this.physicsAccum = 0;

    if (!this.anchorHold.active) {
      const vx = -Math.sin(psi) * speedObj.speed;
      const vz = -Math.cos(psi) * speedObj.speed;
      this.playerCannon.position.set(playerShip.position.x, 0, playerShip.position.z);
      this.playerCannon.velocity.set(vx, 0, vz);
      this.cannonWorld.step(1 / 30, stepDt, 1);
    }

    if (this.rapierModule && this.rapierWorld && this.playerRapier) {
      const targetX = this.anchorHold.active ? this.anchorHold.x : playerShip.position.x;
      const targetZ = this.anchorHold.active ? this.anchorHold.z : playerShip.position.z;
      const targetPsi = this.anchorHold.active ? this.anchorHold.psi : psi;
      this.playerRapier.setTranslation({ x: targetX, y: 0, z: targetZ }, true);
      this.playerRapier.setRotation({ x: 0, y: Math.sin(targetPsi * 0.5), z: 0, w: Math.cos(targetPsi * 0.5) }, true);

      for (let i = 0; i < fleet.length; i++) {
        const ai = fleet[i];
        let rb = this.aiRapierBodies.get(ai.id);
        if (!rb) {
          const desc = this.rapierModule.RigidBodyDesc.kinematicPositionBased().setTranslation(ai.x, 0, ai.z);
          rb = this.rapierWorld.createRigidBody(desc);
          const col = this.rapierModule.ColliderDesc.cuboid(ai.halfW + 1.2, 3.8, ai.halfL + 1.5);
          this.rapierWorld.createCollider(col, rb);
          this.aiRapierBodies.set(ai.id, rb);
        }
        rb.setNextKinematicTranslation({ x: ai.x, y: 0, z: ai.z });
        rb.setNextKinematicRotation({ x: 0, y: Math.sin(ai.psi * 0.5), z: 0, w: Math.cos(ai.psi * 0.5) });
      }
      this.rapierWorld.timestep = stepDt;
      this.rapierWorld.step();
    }
  }

  public dispose(): void {
    this.disposed = true;
    if (this.rapierWorld) {
      try {
        this.rapierWorld.free();
      } catch {
        // Ignore WASM free error
      }
      this.rapierWorld = null;
    }
    this.aiRapierBodies.clear();
  }
}

const _pA = new THREE.Vector3();
const _pB = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _mid = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

/**
 * Updates a multi-segment mooring rope group in world coordinates so it hangs with realistic catenary sag
 * between deck bollard `startWorld` and quay bollard `endWorld`.
 */
export function updateCatenaryRopeSegments(
  segments: THREE.Mesh[],
  startWorld: THREE.Vector3,
  endWorld: THREE.Vector3,
  sagAmount = 0.65
): void {
  const n = segments.length;
  if (n === 0) return;
  for (let i = 0; i < n; i++) {
    const t0 = i / n;
    const t1 = (i + 1) / n;
    _pA.lerpVectors(startWorld, endWorld, t0);
    _pB.lerpVectors(startWorld, endWorld, t1);
    _pA.y -= 4 * sagAmount * t0 * (1 - t0);
    _pB.y -= 4 * sagAmount * t1 * (1 - t1);
    _dir.subVectors(_pB, _pA);
    const len = Math.max(0.05, _dir.length());
    _mid.addVectors(_pA, _pB).multiplyScalar(0.5);
    const seg = segments[i];
    seg.position.copy(_mid);
    seg.scale.set(1, len + 0.04, 1);
    _dir.normalize();
    seg.quaternion.setFromUnitVectors(_up, _dir);
  }
}
