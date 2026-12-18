import * as THREE from 'three';
import { World, WATER_LEVEL } from './world.js';
import { Player } from './player.js';
import { EnemyManager } from './enemies.js';
import { Inventory, ITEMS, RECIPES } from './items.js';
import { QuestManager, QUESTS } from './quests.js';
import { UI } from './ui.js';
import { heightAt, SPAWN } from './heightmap.js';

const SAVE_KEY = 'beyond_the_horizon_save_v1';

class Game {
  constructor() {
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    document.getElementById('app').appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 600);

    this.world = new World(this.scene);
    this.player = new Player(this.scene, this.world);
    this.enemies = new EnemyManager(this.scene, this.world, this.player);
    this.inventory = new Inventory();
    this.ui = new UI(this);
    this.quests = new QuestManager(this);

    this.state = 'menu';
    this.inventoryOpen = false;
    this.keys = new Set();
    this.blockHeld = false;
    this.jumpQueued = false;
    this.camYaw = 0;
    this.camPitch = 0.35;
    this.camDist = 5.5;
    this.elapsed = 0;
    this.lastSavePos = null;
    this.nearInteractable = null;

    this.setupInput();
    this.setupCallbacks();

    this.ui.showScreen('main-menu');
    this.ui.setHudVisible(false);
    this.ui.updateQuest(QUESTS[0], 0);

    this.clock = new THREE.Clock();
    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
  }

  setupCallbacks() {
    this.player.onDamaged = () => this.ui.damageFlash();
    this.player.onDeath = () => {
      if (this.state !== 'playing') return;
      this.state = 'dead';
      this.ui.showScreen('death-screen');
      document.exitPointerLock();
    };
    this.enemies.onKill = (wolf) => {
      const pelts = wolf.alpha ? 2 : 1;
      const meat = wolf.alpha ? 2 : 1;
      this.inventory.add('pelt', pelts);
      this.inventory.add('meat', meat);
      this.ui.toast(`+${pelts} Wolfspelz, +${meat} Wildbret`);
      this.quests.notify('wolf_kill');
    };
  }

  setupInput() {
    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });

    window.addEventListener('keydown', (e) => {
      if (['Tab', 'Space'].includes(e.code)) e.preventDefault();
      if (e.repeat) return;
      this.keys.add(e.code);

      if (e.code === 'Tab') {
        if (this.state === 'playing' || this.inventoryOpen) this.toggleInventory();
        return;
      }
      if (e.code === 'Escape' && this.inventoryOpen) {
        this.toggleInventory();
        return;
      }
      if (this.state !== 'playing' || this.inventoryOpen) return;

      if (e.code === 'Space') this.jumpQueued = true;
      if (e.code === 'KeyE') this.interact();
      if (e.code === 'KeyQ') {
        const dir = this.currentMoveDir();
        this.player.tryDodge(dir);
      }
      if (e.code === 'KeyF') this.useItem('potion');
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));

    document.addEventListener('mousemove', (e) => {
      if (document.pointerLockElement !== this.renderer.domElement) return;
      this.camYaw -= e.movementX * 0.0022;
      this.camPitch = THREE.MathUtils.clamp(this.camPitch - e.movementY * 0.0022, -0.15, 1.2);
    });

    this.renderer.domElement.addEventListener('mousedown', (e) => {
      if (this.state !== 'playing' || this.inventoryOpen) return;
      if (document.pointerLockElement !== this.renderer.domElement) {
        this.requestLock();
        return;
      }
      if (e.button === 0) this.doAttack();
      if (e.button === 2) this.blockHeld = true;
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 2) this.blockHeld = false;
    });
    window.addEventListener('contextmenu', (e) => e.preventDefault());

    document.addEventListener('pointerlockchange', () => {
      const locked = document.pointerLockElement === this.renderer.domElement;
      if (!locked && this.state === 'playing' && !this.inventoryOpen) this.pause();
    });
  }

  requestLock() {
    this.renderer.domElement.requestPointerLock();
  }

  currentMoveDir() {
    const x = (this.keys.has('KeyD') ? 1 : 0) - (this.keys.has('KeyA') ? 1 : 0);
    const z = (this.keys.has('KeyW') ? 1 : 0) - (this.keys.has('KeyS') ? 1 : 0);
    const sinYaw = Math.sin(this.camYaw);
    const cosYaw = Math.cos(this.camYaw);
    const dir = new THREE.Vector3(-sinYaw * z + cosYaw * x, 0, -cosYaw * z - sinYaw * x);
    if (dir.lengthSq() > 1) dir.normalize();
    return dir;
  }

  // ---------- Spielzustände ----------

  newGame() {
    this.inventory = new Inventory();
    this.quests = new QuestManager(this);
    this.player.bladeLevel = 0;
    this.player.health = this.player.maxHealth;
    this.player.stamina = this.player.maxStamina;
    this.player.reset(SPAWN.x, SPAWN.z);
    this.enemies.reset();
    this.world.timeOfDay = 0.35;
    this.lastSavePos = null;
    this.ui.updateQuest(QUESTS[0], 0);
    this.startPlaying();
    this.ui.toast('Willkommen in Beyond the Horizon');
  }

  continueGame() {
    if (!this.loadGame()) {
      this.ui.toast('Kein Speicherstand gefunden');
      return;
    }
    this.startPlaying();
  }

  startPlaying() {
    this.state = 'playing';
    this.inventoryOpen = false;
    this.ui.showInventory(false);
    this.ui.showScreen(null);
    this.ui.setHudVisible(true);
    this.requestLock();
  }

  pause() {
    this.state = 'paused';
    this.ui.showScreen('pause-menu');
  }

  resume() {
    this.state = 'playing';
    this.ui.showScreen(null);
    this.requestLock();
  }

  quitToMenu() {
    this.state = 'menu';
    this.ui.showScreen('main-menu');
    this.ui.setHudVisible(false);
    this.ui.refreshContinueButton();
  }

  respawn() {
    const spot = this.lastSavePos || { x: SPAWN.x, z: SPAWN.z };
    this.player.reset(spot.x, spot.z);
    this.player.health = 50;
    this.player.stamina = this.player.maxStamina;
    for (const w of this.enemies.wolves) w.aggro = false;
    this.startPlaying();
  }

  keepPlaying() {
    this.startPlaying();
  }

  onVictory() {
    this.state = 'victory';
    this.ui.showScreen('victory-screen');
    document.exitPointerLock();
  }

  // ---------- Inventar & Crafting ----------

  toggleInventory() {
    this.inventoryOpen = !this.inventoryOpen;
    if (this.inventoryOpen) {
      this.ui.renderInventory();
      this.ui.showInventory(true);
      document.exitPointerLock();
    } else {
      this.ui.showInventory(false);
      if (this.state === 'playing') this.requestLock();
    }
  }

  useItem(id) {
    if (this.state !== 'playing') return;
    const heal = this.inventory.use(id);
    if (heal) {
      this.player.heal(heal);
      this.ui.toast(`+${heal} Leben (${ITEMS[id].name})`);
    } else {
      this.ui.toast(`Kein ${ITEMS[id] ? ITEMS[id].name : 'Gegenstand'} verfügbar`);
    }
    if (this.inventoryOpen) this.ui.renderInventory();
  }

  craft(recipeId) {
    const recipe = RECIPES.find((r) => r.id === recipeId);
    if (!recipe) return;
    const result = this.inventory.craft(recipe);
    this.ui.toast(result.message, result.ok ? 'quest' : '');
    if (result.ok && recipe.unique) this.player.bladeLevel = 1;
    this.ui.renderInventory();
  }

  // ---------- Interaktion ----------

  findNearInteractable() {
    let best = null;
    let bestDist = Infinity;
    for (const it of this.world.interactables) {
      if (it.depleted) continue;
      const d = Math.hypot(it.x - this.player.pos.x, it.z - this.player.pos.z);
      if (d > it.radius) continue;
      if (Math.abs(it.y - this.player.pos.y) > 4) continue;
      if (d < bestDist) {
        best = it;
        bestDist = d;
      }
    }
    return best;
  }

  interact() {
    const near = this.nearInteractable;
    if (!near) return;
    if (near.kind === 'tree' || near.kind === 'rock' || near.kind === 'herb') {
      const item = this.world.harvest(near);
      this.inventory.add(item, 1);
      this.ui.toast(`+1 ${ITEMS[item].name}`);
      if (item === 'wood') this.quests.notify('wood');
      if (near.depleted) this.ui.hidePrompt();
    } else if (near.kind === 'save') {
      this.lastSavePos = { x: near.x, z: near.z };
      this.player.heal(9999);
      this.player.stamina = this.player.maxStamina;
      this.saveGame();
      this.ui.toast('Rast genommen: Leben vollständig, Spiel gespeichert');
    } else if (near.kind === 'artifact') {
      this.quests.stage = QUESTS.length;
      this.ui.updateQuest(null, 0);
      this.onVictory();
    }
  }

  doAttack() {
    if (!this.player.tryAttack()) return;
    this.enemies.hitArc(this.player.pos, this.player.facing, 2.6, this.player.damage);
  }

  // ---------- Speichern / Laden ----------

  hasSave() {
    return localStorage.getItem(SAVE_KEY) !== null;
  }

  saveGame() {
    const data = {
      player: this.player.serialize(),
      inventory: this.inventory.serialize(),
      quests: this.quests.serialize(),
      world: this.world.serialize(),
      lastSavePos: this.lastSavePos,
    };
    localStorage.setItem(SAVE_KEY, JSON.stringify(data));
  }

  loadGame() {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return false;
    try {
      const data = JSON.parse(raw);
      this.inventory.load(data.inventory);
      this.player.load(data.player);
      this.player.bladeLevel = this.inventory.upgrades.blade || 0;
      this.quests.load(data.quests);
      this.world.load(data.world || {});
      this.lastSavePos = data.lastSavePos || null;
      return true;
    } catch {
      return false;
    }
  }

  // ---------- Kamera & Loop ----------

  updateCamera(dt) {
    if (this.state === 'menu') {
      this.camYaw += dt * 0.05;
      const target = new THREE.Vector3(SPAWN.x, heightAt(SPAWN.x, SPAWN.z) + 2, SPAWN.z);
      const dist = 14;
      this.camera.position.set(
        target.x + Math.sin(this.camYaw) * dist,
        target.y + 6,
        target.z + Math.cos(this.camYaw) * dist
      );
      this.camera.lookAt(target);
      return;
    }

    const target = this.player.pos.clone();
    target.y += 1.5;
    const cosPitch = Math.cos(this.camPitch);
    const desired = new THREE.Vector3(
      target.x + Math.sin(this.camYaw) * cosPitch * this.camDist,
      target.y + Math.sin(this.camPitch) * this.camDist,
      target.z + Math.cos(this.camYaw) * cosPitch * this.camDist
    );
    const minY = heightAt(desired.x, desired.z) + 0.4;
    if (desired.y < minY) desired.y = minY;
    this.camera.position.copy(desired);
    this.camera.lookAt(target);

    const underwater = desired.y < WATER_LEVEL && heightAt(desired.x, desired.z) < WATER_LEVEL;
    this.ui.setUnderwater(underwater);
  }

  loop() {
    requestAnimationFrame(this.loop);
    const dt = Math.min(this.clock.getDelta(), 0.05);
    this.elapsed += dt;

    const simulating = this.state === 'playing' && !this.inventoryOpen;

    if (simulating) {
      const input = {
        x: (this.keys.has('KeyD') ? 1 : 0) - (this.keys.has('KeyA') ? 1 : 0),
        z: (this.keys.has('KeyW') ? 1 : 0) - (this.keys.has('KeyS') ? 1 : 0),
        sprint: this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'),
        jump: this.jumpQueued,
        jumpHeld: this.keys.has('Space'),
        diveHeld: this.keys.has('ControlLeft') || this.keys.has('ControlRight'),
        block: this.blockHeld,
      };
      this.jumpQueued = false;
      this.player.update(dt, input, this.camYaw);
      this.enemies.update(dt, this.camera);
      this.nearInteractable = this.findNearInteractable();
      if (this.nearInteractable) this.ui.showPrompt(this.nearInteractable.label);
      else this.ui.hidePrompt();
      this.ui.updateVitals(this.player.health, this.player.maxHealth, this.player.stamina, this.player.maxStamina);
    }

    this.world.update(dt, this.camera, this.player.pos, this.elapsed);
    this.updateCamera(dt);
    this.renderer.render(this.scene, this.camera);
  }
}

new Game();
