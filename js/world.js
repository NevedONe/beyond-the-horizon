import * as THREE from 'three';
import { heightAt, slopeAt, WATER_LEVEL, WORLD_SIZE, WORLD_HALF, SPAWN } from './heightmap.js';
import { smoothstep } from './noise.js';

const DAY_LENGTH = 600; // Sekunden für einen vollen Tag
const TREE_CELL = 8;

const SKY_VERT = `
  varying vec3 vWorldPosition;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPosition = wp.xyz;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;
const SKY_FRAG = `
  uniform vec3 topColor;
  uniform vec3 bottomColor;
  uniform float offset;
  uniform float exponent;
  varying vec3 vWorldPosition;
  void main() {
    float h = normalize(vWorldPosition + offset).y;
    gl_FragColor = vec4(mix(bottomColor, topColor, max(pow(max(h, 0.0), exponent), 0.0)), 1.0);
  }`;

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class World {
  constructor(scene) {
    this.scene = scene;
    this.rand = mulberry32(42);
    this.timeOfDay = 0.35; // ~8:24 Uhr
    this.rainFactor = 0;
    this.raining = false;
    this.weatherTimer = 90;
    this.interactables = [];
    this.treeGrid = new Map();

    this.buildLights();
    this.buildSky();
    this.buildTerrain();
    this.buildWater();
    this.buildVegetation();
    this.buildSavePoints();
    this.buildArtifact();
    this.buildRain();
  }

  heightAt(x, z) { return heightAt(x, z); }

  findDry(x, z) {
    if (heightAt(x, z) > 1.5) return { x, z };
    for (let r = 4; r < 60; r += 4) {
      for (let a = 0; a < Math.PI * 2; a += Math.PI / 8) {
        const nx = x + Math.cos(a) * r;
        const nz = z + Math.sin(a) * r;
        if (heightAt(nx, nz) > 1.5) return { x: nx, z: nz };
      }
    }
    return { x: SPAWN.x, z: SPAWN.z };
  }

  // ---------- Licht, Himmel, Tag-Nacht ----------

  buildLights() {
    this.hemi = new THREE.HemisphereLight(0xbcd6e8, 0x3a4a2a, 0.6);
    this.scene.add(this.hemi);

    this.sun = new THREE.DirectionalLight(0xfff2dd, 2.2);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.camera.left = -60;
    this.sun.shadow.camera.right = 60;
    this.sun.shadow.camera.top = 60;
    this.sun.shadow.camera.bottom = -60;
    this.sun.shadow.camera.far = 400;
    this.sun.shadow.bias = -0.0004;
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);

    this.scene.fog = new THREE.Fog(0xbcd6e8, 60, 450);
  }

  buildSky() {
    this.skyUniforms = {
      topColor: { value: new THREE.Color(0x2f6fb2) },
      bottomColor: { value: new THREE.Color(0xbcd6e8) },
      offset: { value: 30 },
      exponent: { value: 0.7 },
    };
    this.sky = new THREE.Mesh(
      new THREE.SphereGeometry(480, 32, 16),
      new THREE.ShaderMaterial({
        uniforms: this.skyUniforms,
        vertexShader: SKY_VERT,
        fragmentShader: SKY_FRAG,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
      })
    );
    this.scene.add(this.sky);

    const starCount = 900;
    const positions = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const a = this.rand() * Math.PI * 2;
      const y = this.rand() * 0.9 + 0.05;
      const r = Math.sqrt(1 - y * y);
      positions[i * 3] = Math.cos(a) * r * 450;
      positions[i * 3 + 1] = y * 450;
      positions[i * 3 + 2] = Math.sin(a) * r * 450;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.stars = new THREE.Points(
      starGeo,
      new THREE.PointsMaterial({ color: 0xffffff, size: 2, sizeAttenuation: false, transparent: true, opacity: 0, fog: false })
    );
    this.scene.add(this.stars);
  }

  updateSky(dt, playerPos) {
    this.timeOfDay = (this.timeOfDay + dt / DAY_LENGTH) % 1;
    const angle = (this.timeOfDay - 0.25) * Math.PI * 2;
    const sunDir = new THREE.Vector3(Math.cos(angle), Math.sin(angle), 0.35).normalize();
    const elevation = sunDir.y;

    const dayFactor = smoothstep(-0.08, 0.25, elevation);
    const sunsetFactor = Math.max(0, 1 - Math.abs(elevation) / 0.22) * smoothstep(-0.2, -0.02, elevation);

    const nightTop = new THREE.Color(0x01040c);
    const nightBottom = new THREE.Color(0x0b1626);
    const dayTop = new THREE.Color(0x2f6fb2);
    const dayBottom = new THREE.Color(0xbcd6e8);
    const sunsetColor = new THREE.Color(0xe8925a);

    const top = nightTop.clone().lerp(dayTop, dayFactor);
    const bottom = nightBottom.clone().lerp(dayBottom, dayFactor);
    bottom.lerp(sunsetColor, sunsetFactor * 0.85);
    top.lerp(sunsetColor, sunsetFactor * 0.25);

    this.skyUniforms.topColor.value.copy(top);
    this.skyUniforms.bottomColor.value.copy(bottom);
    this.scene.fog.color.copy(bottom);
    this.hemi.color.copy(bottom);
    this.hemi.intensity = 0.12 + 0.5 * dayFactor;
    this.stars.material.opacity = 1 - dayFactor;

    const lightDir = elevation > -0.05 ? sunDir : sunDir.clone().negate();
    this.sun.position.copy(playerPos).addScaledVector(lightDir, 150);
    this.sun.target.position.copy(playerPos);
    if (elevation > -0.05) {
      this.sun.intensity = 0.05 + 2.2 * dayFactor;
      this.sun.color.set(0xfff2dd).lerp(new THREE.Color(0xff9a5a), sunsetFactor);
    } else {
      this.sun.intensity = 0.14;
      this.sun.color.set(0x8fa8c8);
    }

    this.weatherTimer -= dt;
    if (this.weatherTimer <= 0) {
      this.raining = !this.raining;
      this.weatherTimer = this.raining ? 60 + this.rand() * 60 : 120 + this.rand() * 120;
    }
    this.rainFactor += ((this.raining ? 1 : 0) - this.rainFactor) * Math.min(1, dt * 0.4);
    this.scene.fog.near = THREE.MathUtils.lerp(60, 15, this.rainFactor);
    this.scene.fog.far = THREE.MathUtils.lerp(450, 160, this.rainFactor);
  }

  // ---------- Terrain ----------

  buildTerrain() {
    const segments = 256;
    const geo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, segments, segments);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const sand = new THREE.Color(0xc2b280);
    const grass = new THREE.Color(0x4a6b3a);
    const rock = new THREE.Color(0x6e6a63);
    const snow = new THREE.Color(0xe8ecf0);
    const riverbed = new THREE.Color(0x8a7f66);
    const c = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const h = heightAt(x, z);
      pos.setY(i, h);
      const slope = slopeAt(x, z);

      if (h < WATER_LEVEL) {
        c.copy(riverbed).lerp(sand, smoothstep(-12, 0, h) * 0.5);
      } else {
        c.copy(sand).lerp(grass, smoothstep(1.2, 3.0, h));
        c.multiplyScalar(0.85 + 0.3 * this.rand());
        c.lerp(rock, smoothstep(0.45, 0.9, slope));
        c.lerp(snow, smoothstep(55, 72, h));
      }
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const mesh = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 })
    );
    mesh.receiveShadow = true;
    this.scene.add(mesh);
    this.terrain = mesh;
  }

  buildWater() {
    const geo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshPhongMaterial({
      color: 0x1d4e68,
      transparent: true,
      opacity: 0.85,
      shininess: 120,
      specular: 0x99ccee,
    });
    this.water = new THREE.Mesh(geo, mat);
    this.water.position.y = WATER_LEVEL;
    this.scene.add(this.water);
  }

  // ---------- Vegetation & Sammeln ----------

  addTreeCollider(x, z, r, ref) {
    const key = `${Math.floor(x / TREE_CELL)},${Math.floor(z / TREE_CELL)}`;
    if (!this.treeGrid.has(key)) this.treeGrid.set(key, []);
    const entry = { x, z, r, active: true, ref };
    this.treeGrid.get(key).push(entry);
    return entry;
  }

  resolveCollisions(pos, radius) {
    const cx = Math.floor(pos.x / TREE_CELL);
    const cz = Math.floor(pos.z / TREE_CELL);
    for (let ix = cx - 1; ix <= cx + 1; ix++) {
      for (let iz = cz - 1; iz <= cz + 1; iz++) {
        const cell = this.treeGrid.get(`${ix},${iz}`);
        if (!cell) continue;
        for (const t of cell) {
          if (!t.active) continue;
          const dx = pos.x - t.x;
          const dz = pos.z - t.z;
          const minDist = t.r + radius;
          const d2 = dx * dx + dz * dz;
          if (d2 < minDist * minDist && d2 > 0.0001) {
            const d = Math.sqrt(d2);
            pos.x = t.x + (dx / d) * minDist;
            pos.z = t.z + (dz / d) * minDist;
          }
        }
      }
    }
  }

  buildVegetation() {
    const dummy = new THREE.Object3D();

    // Bäume
    const treeCount = 650;
    const trunkGeo = new THREE.CylinderGeometry(0.22, 0.38, 3, 6);
    trunkGeo.translate(0, 1.5, 0);
    const foliageGeo = new THREE.ConeGeometry(1.9, 5.5, 7);
    foliageGeo.translate(0, 5, 0);
    const trunks = new THREE.InstancedMesh(
      trunkGeo,
      new THREE.MeshStandardMaterial({ color: 0x5a4632, roughness: 1 }),
      treeCount
    );
    const foliage = new THREE.InstancedMesh(
      foliageGeo,
      new THREE.MeshStandardMaterial({ color: 0x2f5a33, roughness: 1 }),
      treeCount
    );
    trunks.castShadow = true;
    foliage.castShadow = true;
    trunks.receiveShadow = true;

    let index = 0;
    let attempts = 0;
    while (index < treeCount && attempts < treeCount * 30) {
      attempts++;
      const x = (this.rand() * 2 - 1) * (WORLD_HALF - 30);
      const z = (this.rand() * 2 - 1) * (WORLD_HALF - 30);
      const h = heightAt(x, z);
      if (h < 2 || h > 38) continue;
      if (slopeAt(x, z) > 0.5) continue;
      if (Math.hypot(x - SPAWN.x, z - SPAWN.z) < 8) continue;
      let tooClose = false;
      for (const cell of this.treeGrid.values()) {
        for (const t of cell) {
          if (Math.abs(t.x - x) < 4 && Math.abs(t.z - z) < 4) { tooClose = true; break; }
        }
        if (tooClose) break;
      }
      if (tooClose) continue;

      const scale = 0.8 + this.rand() * 0.8;
      dummy.position.set(x, h, z);
      dummy.rotation.set(0, this.rand() * Math.PI, 0);
      dummy.scale.set(scale, scale * (0.9 + this.rand() * 0.4), scale);
      dummy.updateMatrix();
      trunks.setMatrixAt(index, dummy.matrix);
      foliage.setMatrixAt(index, dummy.matrix);
      foliage.setColorAt(index, new THREE.Color(0x2f5a33).multiplyScalar(0.8 + this.rand() * 0.4));

      const ref = { index, x, z };
      const collider = this.addTreeCollider(x, z, 0.45 * scale, ref);
      this.interactables.push({
        kind: 'tree', x, z, y: h, radius: 2.6,
        data: { remaining: 3, ref, collider },
        label: '[E] Baumstamm sammeln (Holz)',
      });
      index++;
    }
    trunks.count = index;
    foliage.count = index;
    if (foliage.instanceColor) foliage.instanceColor.needsUpdate = true;
    this.scene.add(trunks);
    this.scene.add(foliage);
    this.trunks = trunks;
    this.foliage = foliage;

    // Steine
    const rockCount = 160;
    const rocks = new THREE.InstancedMesh(
      new THREE.DodecahedronGeometry(0.8, 0),
      new THREE.MeshStandardMaterial({ color: 0x77736c, roughness: 0.9, flatShading: true }),
      rockCount
    );
    rocks.castShadow = true;
    rocks.receiveShadow = true;
    let rockIndex = 0;
    attempts = 0;
    while (rockIndex < rockCount && attempts < rockCount * 30) {
      attempts++;
      const x = (this.rand() * 2 - 1) * (WORLD_HALF - 30);
      const z = (this.rand() * 2 - 1) * (WORLD_HALF - 30);
      const h = heightAt(x, z);
      if (h < 0.5) continue;
      const scale = 0.5 + this.rand() * 1.3;
      dummy.position.set(x, h + scale * 0.3, z);
      dummy.rotation.set(this.rand(), this.rand() * Math.PI, this.rand());
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();
      rocks.setMatrixAt(rockIndex, dummy.matrix);
      this.interactables.push({
        kind: 'rock', x, z, y: h, radius: 2.4,
        data: { mesh: rocks, index: rockIndex, remaining: 2 },
        label: '[E] Stein sammeln',
      });
      rockIndex++;
    }
    rocks.count = rockIndex;
    this.scene.add(rocks);
    this.rocks = rocks;

    // Heilkräuter
    const herbCount = 90;
    const herbs = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(0.35, 0),
      new THREE.MeshStandardMaterial({ color: 0x6fa050, roughness: 0.8, emissive: 0x1a2e10 }),
      herbCount
    );
    let herbIndex = 0;
    attempts = 0;
    while (herbIndex < herbCount && attempts < herbCount * 30) {
      attempts++;
      const x = (this.rand() * 2 - 1) * (WORLD_HALF - 30);
      const z = (this.rand() * 2 - 1) * (WORLD_HALF - 30);
      const h = heightAt(x, z);
      if (h < 2 || h > 30) continue;
      dummy.position.set(x, h + 0.25, z);
      dummy.rotation.set(0, this.rand() * Math.PI, 0);
      dummy.scale.setScalar(0.8 + this.rand() * 0.6);
      dummy.updateMatrix();
      herbs.setMatrixAt(herbIndex, dummy.matrix);
      this.interactables.push({
        kind: 'herb', x, z, y: h, radius: 2.2,
        data: { mesh: herbs, index: herbIndex, remaining: 1 },
        label: '[E] Heilkraut pflücken',
      });
      herbIndex++;
    }
    herbs.count = herbIndex;
    this.scene.add(herbs);
    this.herbs = herbs;
  }

  hideInstance(mesh, index) {
    mesh.setMatrixAt(index, new THREE.Matrix4().makeScale(0, 0, 0));
    mesh.instanceMatrix.needsUpdate = true;
  }

  // Liefert die gesammelte Item-ID oder null, wenn erschöpft.
  harvest(interactable) {
    const d = interactable.data;
    if (interactable.kind === 'tree') {
      d.remaining -= 1;
      if (d.remaining <= 0) {
        this.hideInstance(this.trunks, d.ref.index);
        this.hideInstance(this.foliage, d.ref.index);
        d.collider.active = false;
        interactable.depleted = true;
      }
      return 'wood';
    }
    d.remaining -= 1;
    if (d.remaining <= 0) {
      this.hideInstance(d.mesh, d.index);
      interactable.depleted = true;
    }
    return interactable.kind === 'rock' ? 'stone' : 'herb';
  }

  // ---------- Speicherpunkte & Artefakt ----------

  buildSavePoints() {
    const spots = [
      { x: SPAWN.x + 5, z: SPAWN.z + 3 },
      { x: 400, z: 220 },
    ];
    for (const spot of spots) {
      const y = heightAt(spot.x, spot.z);
      const group = new THREE.Group();
      const stone = new THREE.Mesh(
        new THREE.BoxGeometry(0.9, 2.6, 0.9),
        new THREE.MeshStandardMaterial({ color: 0x4a4a52, roughness: 0.9 })
      );
      stone.position.y = 1.3;
      stone.castShadow = true;
      group.add(stone);
      const glow = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.35, 0),
        new THREE.MeshStandardMaterial({ color: 0x66ccff, emissive: 0x2288cc, emissiveIntensity: 2 })
      );
      glow.position.y = 3;
      group.add(glow);
      const light = new THREE.PointLight(0x66ccff, 1.2, 12);
      light.position.y = 3;
      group.add(light);
      group.position.set(spot.x, y, spot.z);
      this.scene.add(group);
      this.interactables.push({
        kind: 'save', x: spot.x, z: spot.z, y, radius: 3,
        label: '[E] Rasten, erholen & speichern', glow,
      });
    }
  }

  buildArtifact() {
    const x = -260;
    const z = -310;
    const y = heightAt(x, z);
    const group = new THREE.Group();
    group.add(new THREE.Mesh(
      new THREE.OctahedronGeometry(0.7, 0),
      new THREE.MeshStandardMaterial({ color: 0xffd76a, emissive: 0xcc8822, emissiveIntensity: 2.5, roughness: 0.2 })
    ));
    group.add(new THREE.PointLight(0xffcc66, 2.5, 25));
    const pedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(1.2, 1.6, 1, 6),
      new THREE.MeshStandardMaterial({ color: 0x55504a, roughness: 1 })
    );
    pedestal.position.y = -1.4;
    group.add(pedestal);
    group.position.set(x, y + 1.6, z);
    this.scene.add(group);
    this.artifact = group;
    this.artifactBaseY = y + 1.6;
    this.interactables.push({
      kind: 'artifact', x, z, y, radius: 3.5,
      label: '[E] Das Artefakt berühren',
    });
  }

  // ---------- Regen ----------

  buildRain() {
    this.rainCount = 1200;
    this.rainPositions = new Float32Array(this.rainCount * 6);
    for (let i = 0; i < this.rainCount; i++) {
      const x = (this.rand() * 2 - 1) * 25;
      const y = this.rand() * 30;
      const z = (this.rand() * 2 - 1) * 25;
      const o = i * 6;
      this.rainPositions[o] = x;
      this.rainPositions[o + 1] = y;
      this.rainPositions[o + 2] = z;
      this.rainPositions[o + 3] = x + 0.1;
      this.rainPositions[o + 4] = y + 0.7;
      this.rainPositions[o + 5] = z;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.rainPositions, 3));
    this.rain = new THREE.LineSegments(
      geo,
      new THREE.LineBasicMaterial({ color: 0x9db4c8, transparent: true, opacity: 0 })
    );
    this.rain.frustumCulled = false;
    this.scene.add(this.rain);
  }

  updateRain(dt, camera) {
    if (this.rainFactor < 0.02) {
      this.rain.material.opacity = 0;
      return;
    }
    this.rain.material.opacity = this.rainFactor * 0.55;
    const p = this.rainPositions;
    for (let i = 0; i < this.rainCount; i++) {
      const o = i * 6;
      let x = p[o];
      let y = p[o + 1];
      let z = p[o + 2];
      y -= 22 * dt;
      if (y < camera.position.y - 12) {
        x = camera.position.x + (this.rand() * 2 - 1) * 25;
        z = camera.position.z + (this.rand() * 2 - 1) * 25;
        y = camera.position.y + 18;
      }
      p[o] = x; p[o + 1] = y; p[o + 2] = z;
      p[o + 3] = x + 0.1; p[o + 4] = y + 0.7; p[o + 5] = z;
    }
    this.rain.geometry.attributes.position.needsUpdate = true;
  }

  update(dt, camera, playerPos, elapsed) {
    this.updateSky(dt, playerPos);
    this.updateRain(dt, camera);
    if (this.artifact) {
      this.artifact.rotation.y += dt * 0.8;
      this.artifact.position.y = this.artifactBaseY + Math.sin(elapsed * 1.5) * 0.15;
    }
    for (const it of this.interactables) {
      if (it.kind === 'save' && it.glow) it.glow.rotation.y += dt;
    }
  }

  serialize() {
    return { timeOfDay: this.timeOfDay };
  }

  load(data) {
    if (typeof data.timeOfDay === 'number') this.timeOfDay = data.timeOfDay;
  }
}

export { WATER_LEVEL, WORLD_HALF };
