import * as THREE from 'three';
import { heightAt } from './heightmap.js';

const WOLF_SPAWNS = [
  { x: 70, z: 30 }, { x: -50, z: 150 }, { x: 130, z: 170 }, { x: -130, z: 60 },
  { x: 210, z: 60 }, { x: -210, z: 170 }, { x: 90, z: -70 }, { x: -90, z: -130 },
];
const ALPHA_SPAWN = { x: -210, z: -230 };

class Wolf {
  constructor(scene, world, x, z, alpha = false) {
    this.scene = scene;
    this.world = world;
    this.alpha = alpha;
    this.maxHealth = alpha ? 150 : 50;
    this.health = this.maxHealth;
    this.damage = alpha ? 18 : 10;
    this.speed = alpha ? 6.5 : 5.5;
    this.scale = alpha ? 1.5 : 1;
    this.dead = false;
    this.attackCooldown = 0;
    this.walkPhase = 0;
    this.aggro = false;

    const dry = world.findDry(x, z);
    this.spawn = new THREE.Vector3(dry.x, 0, dry.z);
    this.pos = new THREE.Vector3(dry.x, heightAt(dry.x, dry.z), dry.z);
    this.wanderTarget = this.pos.clone();
    this.wanderTimer = 0;

    this.buildModel();
    this.buildHealthBar();
  }

  buildModel() {
    const fur = new THREE.MeshStandardMaterial({
      color: this.alpha ? 0x26262c : 0x3a3a42,
      roughness: 1,
    });
    const dark = new THREE.MeshStandardMaterial({ color: 0x1c1c20, roughness: 1 });

    this.mesh = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 1.1), fur);
    body.position.y = 0.65;
    this.mesh.add(body);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.36, 0.42), fur);
    head.position.set(0, 0.85, 0.68);
    this.mesh.add(head);
    const snout = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 0.25), dark);
    snout.position.set(0, 0.78, 0.95);
    this.mesh.add(snout);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.55), fur);
    tail.position.set(0, 0.8, -0.75);
    tail.rotation.x = -0.5;
    this.mesh.add(tail);

    this.legs = [];
    for (const [lx, lz] of [[-0.18, 0.38], [0.18, 0.38], [-0.18, -0.38], [0.18, -0.38]]) {
      const pivot = new THREE.Group();
      pivot.position.set(lx, 0.45, lz);
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.45, 0.12), dark);
      leg.position.y = -0.22;
      pivot.add(leg);
      this.mesh.add(pivot);
      this.legs.push(pivot);
    }

    this.mesh.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    this.mesh.scale.setScalar(this.scale);
    this.mesh.position.copy(this.pos);
    this.scene.add(this.mesh);
  }

  buildHealthBar() {
    this.bar = new THREE.Group();
    const back = new THREE.Mesh(
      new THREE.PlaneGeometry(1.1, 0.12),
      new THREE.MeshBasicMaterial({ color: 0x200000, depthTest: false, transparent: true })
    );
    this.barFill = new THREE.Mesh(
      new THREE.PlaneGeometry(1.06, 0.08),
      new THREE.MeshBasicMaterial({ color: this.alpha ? 0xff8822 : 0xcc3333, depthTest: false, transparent: true })
    );
    this.barFill.position.z = 0.001;
    this.bar.add(back);
    this.bar.add(this.barFill);
    this.bar.position.y = (this.alpha ? 1.9 : 1.4);
    this.bar.visible = false;
    this.mesh.add(this.bar);
  }

  takeDamage(amount) {
    if (this.dead) return;
    this.health -= amount;
    this.aggro = true;
    this.bar.visible = true;
    const f = Math.max(0, this.health / this.maxHealth);
    this.barFill.scale.x = f;
    this.barFill.position.x = -(1.06 * (1 - f)) / 2;
    if (this.health <= 0) this.die();
  }

  die() {
    this.dead = true;
    this.scene.remove(this.mesh);
    if (this.onDeath) this.onDeath(this);
  }

  update(dt, player, camera) {
    if (this.dead) return;
    this.attackCooldown = Math.max(0, this.attackCooldown - dt);

    const dx = player.pos.x - this.pos.x;
    const dz = player.pos.z - this.pos.z;
    const dist = Math.hypot(dx, dz);
    const playerAlive = player.health > 0;

    let moveX = 0;
    let moveZ = 0;
    let speed = 0;

    if (playerAlive && dist < 24) this.aggro = true;
    if (dist > 45) this.aggro = false;

    if (this.aggro && playerAlive) {
      if (dist > 2.1 * this.scale) {
        moveX = dx / dist;
        moveZ = dz / dist;
        speed = this.speed;
      } else if (this.attackCooldown <= 0) {
        player.takeDamage(this.damage, this.pos);
        this.attackCooldown = this.alpha ? 1.1 : 1.4;
      }
      this.facing = Math.atan2(dx, dz);
    } else {
      // Herumstreifen um den Spawn
      this.wanderTimer -= dt;
      if (this.wanderTimer <= 0) {
        this.wanderTimer = 3 + Math.random() * 4;
        const a = Math.random() * Math.PI * 2;
        const r = 5 + Math.random() * 12;
        this.wanderTarget.set(this.spawn.x + Math.cos(a) * r, 0, this.spawn.z + Math.sin(a) * r);
      }
      const wx = this.wanderTarget.x - this.pos.x;
      const wz = this.wanderTarget.z - this.pos.z;
      const wd = Math.hypot(wx, wz);
      if (wd > 1) {
        moveX = wx / wd;
        moveZ = wz / wd;
        speed = 1.4;
        this.facing = Math.atan2(moveX, moveZ);
      }
    }

    this.pos.x += moveX * speed * dt;
    this.pos.z += moveZ * speed * dt;
    this.pos.y = heightAt(this.pos.x, this.pos.z);
    this.mesh.position.copy(this.pos);
    this.mesh.rotation.y = this.facing || 0;

    if (speed > 0) {
      this.walkPhase += speed * dt * 3;
      this.legs.forEach((leg, i) => {
        leg.rotation.x = Math.sin(this.walkPhase + (i % 2 === 0 ? 0 : Math.PI)) * 0.5;
      });
    }

    if (this.bar.visible) this.bar.quaternion.copy(camera.quaternion);
  }

  dispose() {
    this.scene.remove(this.mesh);
  }
}

export class EnemyManager {
  constructor(scene, world, player) {
    this.scene = scene;
    this.world = world;
    this.player = player;
    this.wolves = [];
    this.onKill = null;

    for (const s of WOLF_SPAWNS) this.wolves.push(new Wolf(scene, world, s.x, s.z, false));
    this.alpha = new Wolf(scene, world, ALPHA_SPAWN.x, ALPHA_SPAWN.z, true);
    this.wolves.push(this.alpha);

    for (const w of this.wolves) {
      w.onDeath = (wolf) => {
        if (this.onKill) this.onKill(wolf);
      };
    }
  }

  update(dt, camera) {
    for (const w of this.wolves) w.update(dt, this.player, camera);
  }

  // Bogen-Angriff vor dem Spieler
  hitArc(origin, facing, range, damage) {
    const fx = Math.sin(facing);
    const fz = Math.cos(facing);
    let hits = 0;
    for (const w of this.wolves) {
      if (w.dead) continue;
      const dx = w.pos.x - origin.x;
      const dz = w.pos.z - origin.z;
      const dist = Math.hypot(dx, dz);
      if (dist > range + w.scale * 0.5) continue;
      const dot = (dx / (dist || 1)) * fx + (dz / (dist || 1)) * fz;
      if (dot < 0.35) continue;
      w.takeDamage(damage);
      hits++;
    }
    return hits;
  }

  reset() {
    for (const w of this.wolves) w.dispose();
    this.wolves = [];
    for (const s of WOLF_SPAWNS) this.wolves.push(new Wolf(this.scene, this.world, s.x, s.z, false));
    this.alpha = new Wolf(this.scene, this.world, ALPHA_SPAWN.x, ALPHA_SPAWN.z, true);
    this.wolves.push(this.alpha);
    for (const w of this.wolves) {
      w.onDeath = (wolf) => {
        if (this.onKill) this.onKill(wolf);
      };
    }
  }
}
