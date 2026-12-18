import * as THREE from 'three';
import { heightAt, WATER_LEVEL, WORLD_HALF, SPAWN } from './heightmap.js';

const GRAVITY = 22;
const JUMP_VELOCITY = 7.5;
const WALK_SPEED = 5;
const SPRINT_SPEED = 9;
const SWIM_SPEED = 4;
const BLOCK_SPEED = 2;

function angleDiff(a, b) {
  return ((a - b + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
}

export class Player {
  constructor(scene, world) {
    this.scene = scene;
    this.world = world;
    this.pos = new THREE.Vector3(SPAWN.x, heightAt(SPAWN.x, SPAWN.z), SPAWN.z);
    this.vel = new THREE.Vector3();
    this.facing = Math.PI;
    this.radius = 0.45;

    this.maxHealth = 100;
    this.health = 100;
    this.maxStamina = 100;
    this.stamina = 100;
    this.staminaDelay = 0;

    this.grounded = true;
    this.swimming = false;
    this.blocking = false;
    this.dodgeTime = 0;
    this.dodgeDir = new THREE.Vector3();
    this.invuln = 0;
    this.attackTime = 0;
    this.attackCooldown = 0;
    this.walkPhase = 0;
    this.bladeLevel = 0;

    this.onDeath = null;
    this.onDamaged = null;

    this.buildModel();
  }

  get damage() {
    return 25 + this.bladeLevel * 10;
  }

  buildModel() {
    const tunic = new THREE.MeshStandardMaterial({ color: 0x2c4a54, roughness: 0.9 });
    const pants = new THREE.MeshStandardMaterial({ color: 0x3a3a42, roughness: 1 });
    const skin = new THREE.MeshStandardMaterial({ color: 0xc89e7a, roughness: 0.8 });
    const boots = new THREE.MeshStandardMaterial({ color: 0x2a2520, roughness: 1 });
    const bladeMat = new THREE.MeshStandardMaterial({ color: 0xb0b0b8, metalness: 0.8, roughness: 0.3 });
    const hiltMat = new THREE.MeshStandardMaterial({ color: 0x5a4632, roughness: 1 });

    this.mesh = new THREE.Group();

    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.6, 4, 8), tunic);
    body.position.y = 1.15;
    this.mesh.add(body);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.21, 16, 12), skin);
    head.position.y = 1.75;
    this.mesh.add(head);

    const makeLimb = (w, h, d, mat, x, y) => {
      const pivot = new THREE.Group();
      pivot.position.set(x, y, 0);
      const limb = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      limb.position.y = -h / 2;
      limb.castShadow = true;
      pivot.add(limb);
      this.mesh.add(pivot);
      return pivot;
    };

    this.armL = makeLimb(0.12, 0.55, 0.12, tunic, -0.42, 1.45);
    this.armR = makeLimb(0.12, 0.55, 0.12, tunic, 0.42, 1.45);
    this.legL = makeLimb(0.15, 0.8, 0.15, pants, -0.16, 0.85);
    this.legR = makeLimb(0.15, 0.8, 0.15, pants, 0.16, 0.85);

    const sword = new THREE.Group();
    sword.position.set(0, -0.55, 0.05);
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.9, 0.12), bladeMat);
    blade.position.y = -0.5;
    blade.castShadow = true;
    sword.add(blade);
    const hilt = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.18, 0.08), hiltMat);
    hilt.position.y = -0.02;
    sword.add(hilt);
    this.armR.add(sword);

    this.mesh.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    this.mesh.position.copy(this.pos);
    this.scene.add(this.mesh);
  }

  reset(x, z) {
    this.pos.set(x, heightAt(x, z), z);
    this.vel.set(0, 0, 0);
    this.mesh.position.copy(this.pos);
  }

  heal(n) {
    this.health = Math.min(this.maxHealth, this.health + n);
  }

  tryAttack() {
    if (this.attackCooldown > 0 || this.stamina < 8 || this.blocking || this.swimming) return false;
    this.attackTime = 0.35;
    this.attackCooldown = 0.55;
    this.stamina -= 8;
    this.staminaDelay = 0.5;
    return true;
  }

  tryDodge(moveDir) {
    if (this.dodgeTime > 0 || this.stamina < 25 || this.swimming) return false;
    this.stamina -= 25;
    this.staminaDelay = 0.8;
    this.dodgeTime = 0.28;
    this.invuln = 0.45;
    if (moveDir && moveDir.lengthSq() > 0.01) {
      this.dodgeDir.copy(moveDir).normalize();
    } else {
      this.dodgeDir.set(-Math.sin(this.facing), 0, -Math.cos(this.facing));
    }
    return true;
  }

  takeDamage(amount, sourcePos) {
    if (this.invuln > 0 || this.dodgeTime > 0) return false;
    if (this.blocking && sourcePos) {
      const srcYaw = Math.atan2(sourcePos.x - this.pos.x, sourcePos.z - this.pos.z);
      if (Math.abs(angleDiff(srcYaw, this.facing)) < Math.PI / 2) {
        amount *= 0.15;
        this.stamina = Math.max(0, this.stamina - 15);
        this.staminaDelay = 0.8;
      }
    }
    amount = Math.max(1, Math.round(amount));
    this.health = Math.max(0, this.health - amount);
    this.invuln = 0.4;
    if (this.onDamaged) this.onDamaged(amount);
    if (this.health <= 0 && this.onDeath) this.onDeath();
    return true;
  }

  update(dt, input, camYaw) {
    this.attackCooldown = Math.max(0, this.attackCooldown - dt);
    this.invuln = Math.max(0, this.invuln - dt);
    if (this.staminaDelay > 0) this.staminaDelay -= dt;

    // Bewegungsrichtung relativ zur Kamera
    const sinYaw = Math.sin(camYaw);
    const cosYaw = Math.cos(camYaw);
    const moveDir = new THREE.Vector3(
      -sinYaw * input.z + cosYaw * input.x,
      0,
      -cosYaw * input.z - sinYaw * input.x
    );
    if (moveDir.lengthSq() > 1) moveDir.normalize();
    const moving = moveDir.lengthSq() > 0.01;

    this.blocking = input.block && !this.swimming && this.stamina > 0 && this.attackTime <= 0;

    const wantsSprint = input.sprint && moving && !this.blocking && !this.swimming && this.stamina > 1;
    if (wantsSprint) {
      this.stamina = Math.max(0, this.stamina - 12 * dt);
      this.staminaDelay = 0.8;
    } else if (this.staminaDelay <= 0) {
      this.stamina = Math.min(this.maxStamina, this.stamina + 18 * dt);
    }

    let speed = WALK_SPEED;
    if (this.swimming) speed = SWIM_SPEED;
    else if (this.blocking) speed = BLOCK_SPEED;
    else if (wantsSprint) speed = SPRINT_SPEED;

    // Horizontale Bewegung
    if (this.dodgeTime > 0) {
      this.dodgeTime -= dt;
      this.vel.x = this.dodgeDir.x * 12;
      this.vel.z = this.dodgeDir.z * 12;
    } else {
      const accel = this.grounded || this.swimming ? 14 : 4;
      const t = Math.min(1, accel * dt);
      this.vel.x += (moveDir.x * speed - this.vel.x) * t;
      this.vel.z += (moveDir.z * speed - this.vel.z) * t;
    }

    // Vertikale Bewegung
    const groundY = heightAt(this.pos.x, this.pos.z);
    const deepWater = groundY < WATER_LEVEL - 0.4;
    this.swimming = deepWater && this.pos.y < WATER_LEVEL - 0.2;

    if (this.swimming) {
      const floatY = WATER_LEVEL - 1.1;
      this.vel.y += (floatY - this.pos.y) * 8 * dt;
      this.vel.y *= Math.max(0, 1 - 4 * dt);
      if (input.jumpHeld) this.vel.y = 3.5;
      if (input.diveHeld) this.vel.y = -3;
      this.vel.y = THREE.MathUtils.clamp(this.vel.y, -4, 4);
    } else {
      this.vel.y -= GRAVITY * dt;
      if (input.jump && this.grounded) {
        this.vel.y = JUMP_VELOCITY;
        this.grounded = false;
        this.stamina = Math.max(0, this.stamina - 8);
        this.staminaDelay = 0.5;
      }
    }

    this.pos.x += this.vel.x * dt;
    this.pos.z += this.vel.z * dt;
    this.pos.y += this.vel.y * dt;
    const bound = WORLD_HALF - 5;
    this.pos.x = THREE.MathUtils.clamp(this.pos.x, -bound, bound);
    this.pos.z = THREE.MathUtils.clamp(this.pos.z, -bound, bound);

    this.world.resolveCollisions(this.pos, this.radius);

    const g2 = heightAt(this.pos.x, this.pos.z);
    if (this.pos.y <= g2) {
      this.pos.y = g2;
      if (this.vel.y < 0) this.vel.y = 0;
      this.grounded = true;
    } else {
      this.grounded = false;
    }
    this.swimming = g2 < WATER_LEVEL - 0.4 && this.pos.y < WATER_LEVEL - 0.2;

    this.updateModel(dt, moving);
  }

  updateModel(dt, moving) {
    this.mesh.position.copy(this.pos);

    const horizSpeed = Math.hypot(this.vel.x, this.vel.z);
    if (moving && horizSpeed > 0.3 && this.dodgeTime <= 0) {
      const target = Math.atan2(this.vel.x, this.vel.z);
      this.facing += angleDiff(target, this.facing) * Math.min(1, dt * 10);
    }
    this.mesh.rotation.y = this.facing;

    this.walkPhase += horizSpeed * dt * 1.6;
    const amt = Math.min(horizSpeed / WALK_SPEED, 1.5);
    this.legL.rotation.x = Math.sin(this.walkPhase) * 0.65 * amt;
    this.legR.rotation.x = -Math.sin(this.walkPhase) * 0.65 * amt;
    this.armL.rotation.x = -Math.sin(this.walkPhase) * 0.45 * amt;
    this.armR.rotation.x = Math.sin(this.walkPhase) * 0.45 * amt;

    if (this.swimming) {
      this.legL.rotation.x = Math.sin(this.walkPhase * 2) * 0.5;
      this.legR.rotation.x = -Math.sin(this.walkPhase * 2) * 0.5;
      this.armL.rotation.x = -1.2 + Math.sin(this.walkPhase * 2) * 0.4;
      this.armR.rotation.x = -1.2 - Math.sin(this.walkPhase * 2) * 0.4;
    }
    if (this.blocking) {
      this.armL.rotation.x = -1.1;
      this.armR.rotation.x = -1.4;
    }
    if (this.attackTime > 0) {
      this.attackTime = Math.max(0, this.attackTime - dt);
      const p = 1 - this.attackTime / 0.35;
      this.armR.rotation.x = -0.4 - Math.sin(p * Math.PI) * 2.2;
    }
  }

  serialize() {
    return {
      x: this.pos.x, y: this.pos.y, z: this.pos.z,
      health: this.health, stamina: this.stamina, facing: this.facing,
      bladeLevel: this.bladeLevel,
    };
  }

  load(data) {
    this.pos.set(data.x, data.y, data.z);
    this.vel.set(0, 0, 0);
    this.health = data.health;
    this.stamina = data.stamina;
    this.facing = data.facing || 0;
    this.bladeLevel = data.bladeLevel || 0;
    this.mesh.position.copy(this.pos);
  }
}
