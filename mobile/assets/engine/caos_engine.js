import * as THREE from './three.module.min.js';
import { GLTFLoader } from './GLTFLoader.js';
import { RGBELoader } from './jsm/loaders/RGBELoader.js';
import { RoomEnvironment } from './jsm/environments/RoomEnvironment.js';
import { EffectComposer } from './jsm/postprocessing/EffectComposer.js';
import { RenderPass } from './jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from './jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from './jsm/postprocessing/OutputPass.js';

import { createAtmosphericSky, createOceanWater, createRealisticFireBundle, CaosVfxSystem } from './shaders/caos_shaders.js';
import { getTerrainHeight, getRegionInfo, buildIslandTerrainMesh } from './shaders/island_terrain.js';
import { CaosAudioEngine } from './audio_engine.js';
import { createRealisticCharacterActor } from './character_rig.js';
import { CaosIslandWorld } from './world_island.js';

// ============================================================================
// CAOS MASTER 3D ENGINE — OND-S (Memory-Safe, Mobile-Optimized 60fps & OOM-Free)
// ============================================================================

function sendToFlutter(payload) {
  const msg = JSON.stringify(payload);
  try {
    if (window.flutter_inappwebview && window.flutter_inappwebview.callHandler) {
      window.flutter_inappwebview.callHandler('CaosChannel', msg);
    } else if (window.CaosChannel && window.CaosChannel.postMessage) {
      window.CaosChannel.postMessage(msg);
    } else if (window.parent && window.parent !== window) {
      window.parent.postMessage({ caosEngine: payload }, '*');
    }
  } catch (_) {}
}

const isMobileClient = typeof navigator !== 'undefined' && (navigator.maxTouchPoints > 0 || window.innerWidth < 1200);

const canvas = document.getElementById('viewport');
const crosshairEl = document.getElementById('crosshair');
const hitmarkerEl = document.getElementById('hitmarker');
const dmgVignetteEl = document.getElementById('damage-vignette');
const worldPromptEl = document.getElementById('world-prompt');
const loadingOverlayEl = document.getElementById('loading-overlay');
const loadingTextEl = document.getElementById('loading-text');

const renderer = new THREE.WebGLRenderer({ canvas, antialias: !isMobileClient, powerPreference: 'high-performance' });
renderer.setPixelRatio(isMobileClient ? Math.min(window.devicePixelRatio || 1, 1.1) : Math.min(window.devicePixelRatio || 1, 1.5));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x6e8599, 0.00052);
const camera = new THREE.PerspectiveCamera(65, window.innerWidth / window.innerHeight, 0.14, isMobileClient ? 3600 : 6200);

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloomPass = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.22, 0.4, 0.92);
bloomPass.enabled = !isMobileClient;
composer.addPass(bloomPass);
composer.addPass(new OutputPass());

// Lightweight IBL Environment (uses RoomEnvironment by default on mobile to avoid PMREM VRAM spikes)
const pmrem = new THREE.PMREMGenerator(renderer);
let currentEnvTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environment = currentEnvTex;
scene.environmentIntensity = 0.72;

const rgbeLoader = new RGBELoader();
let activeHdriPhase = '';
function switchHdriPhase(phase) {
  if (isMobileClient || phase === activeHdriPhase) return;
  activeHdriPhase = phase;
  const map = {
    dawn: '/resources/hdri/aarfontein_dawn.hdr',
    day: '/resources/hdri/kloofendal_48d_partly_cloudy_puresky.hdr',
    sunset: '/resources/hdri/belfast_sunset_puresky.hdr',
    night: '/resources/hdri/dikhololo_night.hdr',
    storm: '/resources/hdri/approaching_storm.hdr',
  };
  const url = map[phase] || map.day;
  rgbeLoader.load(url, (hdr) => {
    const newEnv = pmrem.fromEquirectangular(hdr).texture;
    hdr.dispose();
    if (currentEnvTex) currentEnvTex.dispose();
    currentEnvTex = newEnv;
    scene.environment = newEnv;
  }, undefined, () => {});
}

const hemiLight = new THREE.HemisphereLight(0xa3c2e0, 0x3b352a, 0.82);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight(0xfff1d6, 2.3);
sunLight.position.set(160, 220, 110);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(isMobileClient ? 1024 : 2048, isMobileClient ? 1024 : 2048);
sunLight.shadow.camera.near = 2;
sunLight.shadow.camera.far = 520;
const dCam = isMobileClient ? 85 : 130;
sunLight.shadow.camera.left = -dCam;
sunLight.shadow.camera.right = dCam;
sunLight.shadow.camera.top = dCam;
sunLight.shadow.camera.bottom = -dCam;
sunLight.shadow.bias = -0.0005;
scene.add(sunLight);
scene.add(sunLight.target);

const muzzleLight = new THREE.PointLight(0xffaa44, 0, 16);
scene.add(muzzleLight);

const skyBundle = createAtmosphericSky();
skyBundle.mesh.renderOrder = -1000;
scene.add(skyBundle.mesh);
renderer.setClearColor(0x6e8599, 1);
const oceanBundle = createOceanWater(isMobileClient);
scene.add(oceanBundle.mesh);

const RAIN_COUNT = isMobileClient ? 900 : 2000;
const rainGeo = new THREE.BufferGeometry();
const rainPos = new Float32Array(RAIN_COUNT * 6);
for (let i = 0; i < RAIN_COUNT; i++) {
  const rx = (Math.random() - 0.5) * 90, ry = Math.random() * 44, rz = (Math.random() - 0.5) * 90;
  rainPos[i * 6] = rx; rainPos[i * 6 + 1] = ry; rainPos[i * 6 + 2] = rz;
  rainPos[i * 6 + 3] = rx - 0.16; rainPos[i * 6 + 4] = ry - 1.35; rainPos[i * 6 + 5] = rz - 0.08;
}
rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
const rainMat = new THREE.LineBasicMaterial({ color: 0xc2d8ea, transparent: true, opacity: 0.0, depthWrite: false });
const rainLines = new THREE.LineSegments(rainGeo, rainMat);
rainLines.frustumCulled = false;
scene.add(rainLines);

const brZoneMesh = new THREE.Mesh(
  new THREE.CylinderGeometry(1, 1, 260, 48, 1, true),
  new THREE.MeshBasicMaterial({ color: 0xd93829, transparent: true, opacity: 0.24, side: THREE.DoubleSide, depthWrite: false })
);
brZoneMesh.visible = false;
scene.add(brZoneMesh);

const gltfLoader = new GLTFLoader();
const texLoader = new THREE.TextureLoader();
const vfx = new CaosVfxSystem(scene, texLoader);
const glbCache = new Map();
const MAX_CACHED_GLBS = isMobileClient ? 38 : 90;
const audio = new CaosAudioEngine();

async function loadModelTemplate(modelId) {
  if (!modelId) return null;
  if (glbCache.has(modelId)) {
    const val = glbCache.get(modelId);
    glbCache.delete(modelId);
    glbCache.set(modelId, val);
    return val;
  }
  return new Promise((resolve) => {
    gltfLoader.load(`/resources/models/${modelId}.glb`, (gltf) => {
      const entry = { scene: gltf.scene, animations: gltf.animations || [] };
      if (glbCache.size >= MAX_CACHED_GLBS) {
        const oldestKey = glbCache.keys().next().value;
        glbCache.delete(oldestKey);
      }
      glbCache.set(modelId, entry);
      resolve(entry);
    }, undefined, () => resolve(null));
  });
}

const LOOT_TABLES = {
  civilian: [
    { id: 'item_ration', name: 'Ración Enlatada', category: 'food', weightKg: 0.6, qty: 1 },
    { id: 'item_canteen', name: 'Cantimplora de Agua (1L)', category: 'water', weightKg: 1.0, qty: 1 },
    { id: 'item_biscuit_tin', name: 'Galletas de Supervivencia', category: 'food', weightKg: 0.4, qty: 2 },
    { id: 'gear_expedition_pack', name: 'Mochila de Expedición (30 kg)', category: 'backpack', weightKg: 1.2, qty: 1 },
    { id: 'wpn_machete', name: 'Machete Llanero', category: 'weapon_melee', weightKg: 0.9, qty: 1, damage: 28 },
  ],
  police: [
    { id: 'wpn_service_pistol', name: 'Pistola Reglamentaria 9mm', category: 'weapon_secondary', weightKg: 1.1, qty: 1, ammo: 15, damage: 26 },
    { id: 'wpn_pump_shotgun', name: 'Escopeta de Corredera Cal. 12', category: 'weapon_primary', weightKg: 3.4, qty: 1, ammo: 8, damage: 55 },
    { id: 'gear_armour_vest', name: 'Chaleco Antibalas Policial', category: 'vest', weightKg: 3.0, qty: 1, armor: 35 },
  ],
  medical: [
    { id: 'item_first_aid', name: 'Botiquín Quirúrgico Completo', category: 'medical', weightKg: 1.1, qty: 1 },
    { id: 'item_bandage', name: 'Vendas Estériles', category: 'medical', weightKg: 0.25, qty: 2 },
    { id: 'item_tourniquet', name: 'Torniquete Táctico', category: 'medical', weightKg: 0.3, qty: 1 },
  ],
  military: [
    { id: 'wpn_assault_carbine', name: 'Carabina de Asalto 5.56', category: 'weapon_primary', weightKg: 3.6, qty: 1, ammo: 30, damage: 32 },
    { id: 'wpn_bolt_sniper', name: 'Rifle Francotirador 7.62', category: 'weapon_primary', weightKg: 4.5, qty: 1, ammo: 10, damage: 78 },
    { id: 'gear_ballistic_helmet', name: 'Casco Balístico Militar', category: 'helmet', weightKg: 1.5, qty: 1, armor: 30 },
    { id: 'gear_military_pack', name: 'Mochila Militar de Carga (45 kg)', category: 'backpack', weightKg: 1.8, qty: 1 },
  ],
  fuel: [
    { id: 'item_jerry_can', name: 'Pimpina / Bidón de Gasolina 20L', category: 'fuel', weightKg: 6.5, qty: 1, liters: 20.0 },
  ],
};

function rollLoot(pool) {
  const arr = LOOT_TABLES[pool] || LOOT_TABLES.civilian;
  const pick = arr[Math.floor(Math.random() * arr.length)];
  return { uid: `loot_${Date.now()}_${Math.floor(Math.random() * 9999)}`, ...pick };
}

const urlMode = new URLSearchParams(window.location.search).get('mode');
const state = {
  mode: urlMode || 'preview',
  worldBuilt: false,
  thirdPerson: true,
  ads: false,
  timeOfDayHours: 15.2,
  weather: 'despejado',
  blackout: false,
  rainLevel: 0.0,
  lightningFlash: 0.0,
  nextLightningAt: 10.0,
  inCombatUntil: 0,
  safeZone: null,
  resolutionScale: 1.0,
  appearance: {
    gender: 'male', skinTone: '#b67d56', hairColor: '#1c1714', outfitColor: '#3b4a3e',
    heightMeters: 1.76, bodyBuild: 'athletic', topOutfit: 'chaqueta_desgastada',
  },
  player: {
    x: -5, y: 3.6, z: 14, vy: 0, yaw: 0, pitch: -0.06, speed: 0, vx: 0, vz: 0, facing: Math.PI,
    sprinting: false, crouching: false, grounded: true, swimming: false,
    equippedWeaponId: '', equippedWeaponDamage: 24,
    drivingVehicleId: null, vehicleFuel: 0, actor: null,
  },
  joy: { dx: 0, dy: 0 },
  keys: new Set(),
  draggingLook: false, lastPtrX: 0, lastPtrY: 0,
  previewAngle: 0, previewStageGroup: new THREE.Group(),
  selfAccountId: null, lastModeKey: '', lastMeleeMs: 0,
  camLook: new THREE.Vector3(), camLookReady: false,
  terrainMat: null, islandWorld: null,
  remotePlayers: new Map(), vehiclesData: new Map(), lootDrops: new Map(),
  lastTelemetryMs: 0, lastStreamCheckMs: 0, stepAccum: 0,
};
scene.add(state.previewStageGroup);

let terrainPromise = null;
async function ensureIslandTerrainAndWorld(isPreview = false) {
  if (!terrainPromise) {
    terrainPromise = (async () => {
      loadingOverlayEl.style.display = 'flex';
      loadingTextEl.textContent = 'Generando Nueva Santa Fe, calles y edificios...';
      const { mesh, material } = await buildIslandTerrainMesh(texLoader, {
        grassDiff: '/resources/textures/aerial_grass_rock_diff.jpg',
        grassNor: isMobileClient ? null : '/resources/textures/aerial_grass_rock_nor.jpg',
      }, isMobileClient);
      state.terrainMat = material;
      scene.add(mesh);

      state.islandWorld = new CaosIslandWorld(scene, loadModelTemplate, texLoader, { isMobile: isMobileClient });
      await state.islandWorld.buildCityCore({ isPreview });
      state.worldBuilt = true;
      loadingOverlayEl.style.display = 'none';
    })();
  }
  return terrainPromise;
}

let actorBuildSerial = 0;
async function rebuildPlayerCharacter() {
  const serial = ++actorBuildSerial;
  const actor = await createRealisticCharacterActor(loadModelTemplate, state.appearance, state.mode === 'preview', { localPlayer: true });
  if (serial !== actorBuildSerial) return;
  if (state.player.actor) state.player.actor.root.removeFromParent();
  for (const child of [...state.previewStageGroup.children]) state.previewStageGroup.remove(child);
  state.player.actor = actor;
  state.player.facing = state.player.yaw + Math.PI;
  actor.root.rotation.y = state.mode === 'preview' ? 0 : state.player.facing;
  if (state.mode === 'preview') {
    state.previewStageGroup.add(actor.root);
    actor.root.position.set(0, 0, 0);
  } else {
    scene.add(actor.root);
    if (state.player.equippedWeaponId) actor.attachWeapon(state.player.equippedWeaponId);
  }
}

const PREVIEW_ANCHOR = { x: -3, z: 8.5 };
async function setupPreviewOverlook() {
  const groundY = getTerrainHeight(PREVIEW_ANCHOR.x, PREVIEW_ANCHOR.z);
  state.previewStageGroup.position.set(PREVIEW_ANCHOR.x, groundY, PREVIEW_ANCHOR.z);
  await rebuildPlayerCharacter();
}

async function enterPlayableWorld(mode, pos) {
  state.mode = mode;
  state.previewStageGroup.visible = false;
  crosshairEl.style.display = 'block';
  await ensureIslandTerrainAndWorld(false);
  if (pos) {
    state.player.x = Number(pos.x) || -5;
    state.player.z = Number(pos.z) || 14;
    if (pos.yaw !== undefined) state.player.yaw = Number(pos.yaw) || 0;
  }
  state.player.y = Math.max(-0.3, getTerrainHeight(state.player.x, state.player.z));
  await rebuildPlayerCharacter();
  loadingOverlayEl.style.display = 'none';
}

function syncRemotePlayers(list) {
  if (!Array.isArray(list) || state.mode === 'preview') return;
  const activeIds = new Set();
  for (const p of list) {
    const id = p?.accountId;
    if (!id || id === state.selfAccountId || activeIds.has(id)) continue;
    const px = Number(p.x), pz = Number(p.z);
    if (!Number.isFinite(px) || !Number.isFinite(pz)) continue;
    activeIds.add(id);
    let rp = state.remotePlayers.get(id);
    if (!rp) {
      // Registered before the async load so overlapping syncs never spawn a second actor.
      rp = { actor: null, targetX: px, targetZ: pz, targetYaw: Number(p.yaw) || 0, x: px, z: pz, facing: (Number(p.yaw) || 0) + Math.PI };
      state.remotePlayers.set(id, rp);
      const pending = rp;
      createRealisticCharacterActor(loadModelTemplate, p.appearance || {}, false).then((actor) => {
        if (state.remotePlayers.get(id) !== pending || state.mode === 'preview') return;
        pending.actor = actor;
        scene.add(actor.root);
      });
    }
    rp.targetX = px; rp.targetZ = pz; rp.targetYaw = Number(p.yaw) || 0;
  }
  for (const [id, rp] of state.remotePlayers.entries()) {
    if (!activeIds.has(id)) {
      if (rp.actor) rp.actor.root.removeFromParent();
      state.remotePlayers.delete(id);
    }
  }
}

function syncLootDrops(drops) {
  if (!Array.isArray(drops)) return;
  const activeIds = new Set();
  for (const d of drops) {
    activeIds.add(d.id);
    if (!state.lootDrops.has(d.id)) {
      const grp = new THREE.Group();
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(0.95, 0.55, 0.65),
        new THREE.MeshStandardMaterial({ color: 0x5c4732, roughness: 0.85 })
      );
      box.position.y = 0.28;
      grp.add(box);
      const y = Math.max(0.0, getTerrainHeight(d.x, d.z));
      grp.position.set(d.x, y, d.z);
      scene.add(grp);
      state.lootDrops.set(d.id, { ...d, mesh: grp, y });
    }
  }
  for (const [id, ld] of state.lootDrops.entries()) {
    if (!activeIds.has(id)) { scene.remove(ld.mesh); state.lootDrops.delete(id); }
  }
}

function handlePrimaryFire() {
  audio.unlock();
  if (state.mode === 'preview') return;
  if (!state.player.equippedWeaponId) {
    handleUnarmedStrike();
    return;
  }
  state.inCombatUntil = performance.now() + 14000;
  const wId = state.player.equippedWeaponId;
  const isPistol = wId.includes('pistol') || wId.includes('revolver');
  const isShotgun = wId.includes('shotgun');
  audio.playOneShot(isShotgun ? 'shotgun' : isPistol ? 'pistol' : 'rifle', 0.85);
  if (state.player.actor) state.player.actor.playAction('shoot', 260);
  muzzleLight.position.set(state.player.x, state.player.y + 1.5, state.player.z);
  muzzleLight.intensity = 6.5;
  setTimeout(() => { muzzleLight.intensity = 0; }, 65);

  const forward = new THREE.Vector3(-Math.sin(state.player.yaw), Math.sin(state.player.pitch), -Math.cos(state.player.yaw)).normalize();
  const origin = new THREE.Vector3(state.player.x, state.player.y + 1.48, state.player.z);
  let hitAccountId = null, bestDist = 140;

  for (const [accId, rp] of state.remotePlayers.entries()) {
    const ry = Math.max(0, getTerrainHeight(rp.x, rp.z)) + 1.05;
    const toTarget = new THREE.Vector3(rp.x - origin.x, ry - origin.y, rp.z - origin.z);
    const dist = toTarget.length();
    if (dist < bestDist && toTarget.normalize().dot(forward) > 0.965) {
      bestDist = dist; hitAccountId = accId;
    }
  }
  if (hitAccountId) {
    hitmarkerEl.style.opacity = '1';
    setTimeout(() => { hitmarkerEl.style.opacity = '0'; }, 140);
    sendToFlutter({ type: 'combat_hit', targetAccountId: hitAccountId, damage: state.player.equippedWeaponDamage || 25 });
  }
}

function handleUnarmedStrike() {
  const nowMs = performance.now();
  if (nowMs - state.lastMeleeMs < 520) return;
  state.lastMeleeMs = nowMs;
  if (state.player.actor) state.player.actor.playAction('fight', 480);
  const fwdX = -Math.sin(state.player.yaw), fwdZ = -Math.cos(state.player.yaw);
  let target = null, best = 1.9;
  for (const [accId, rp] of state.remotePlayers.entries()) {
    const dx = rp.x - state.player.x, dz = rp.z - state.player.z;
    const d = Math.hypot(dx, dz);
    if (d < best && d > 0.01 && (dx * fwdX + dz * fwdZ) / d > 0.55) { best = d; target = accId; }
  }
  if (!target) return;
  setTimeout(() => audio.playOneShot('punch', 0.42, 0.08), 150);
  hitmarkerEl.style.opacity = '1';
  setTimeout(() => { hitmarkerEl.style.opacity = '0'; }, 140);
  state.inCombatUntil = nowMs + 10000;
  sendToFlutter({ type: 'combat_hit', targetAccountId: target, damage: 8 });
}

function handleReload() {
  audio.unlock();
  if (!state.player.equippedWeaponId) return;
  const isRifle = !state.player.equippedWeaponId.includes('pistol');
  audio.playOneShot(isRifle ? 'reload_rifle' : 'reload', 0.78);
  if (state.player.actor) state.player.actor.playAction('reload', 950);
  sendToFlutter({ type: 'toast', message: 'Recargando cargador...' });
}

function handleInteract() {
  audio.unlock();
  if (!state.islandWorld) return;
  const px = state.player.x, pz = state.player.z;

  if (state.player.drivingVehicleId) {
    const vid = state.player.drivingVehicleId;
    state.player.drivingVehicleId = null;
    audio.playOneShot('skid', 0.55);
    sendToFlutter({ type: 'vehicle_exit', vehicleId: vid, x: px, y: state.player.y, z: pz, yaw: state.player.yaw });
    sendToFlutter({ type: 'toast', message: 'Bajaste del vehículo.' });
    return;
  }

  for (const [id, ld] of state.lootDrops.entries()) {
    if (Math.hypot(px - ld.x, pz - ld.z) < 2.8) {
      audio.playOneShot('ui_equip', 0.65);
      sendToFlutter({ type: 'pickup_drop', dropId: id });
      return;
    }
  }

  for (const [vid, vMesh] of state.islandWorld.vehicleNodes.entries()) {
    if (Math.hypot(px - vMesh.position.x, pz - vMesh.position.z) < 4.2) {
      const vData = state.vehiclesData.get(vid) || {};
      const fuel = Number(vData.fuel) || 0;
      if (vData.type !== 'bicycle' && fuel <= 0.1) {
        sendToFlutter({ type: 'vehicle_needs_fuel', vehicleId: vid, vehicleName: vData.name || 'Vehículo' });
      } else {
        state.player.drivingVehicleId = vid;
        state.player.vehicleFuel = fuel;
        audio.playOneShot('engine_start', 0.75);
        sendToFlutter({ type: 'toast', message: `Conduciendo ${vData.name || 'Vehículo'}` });
      }
      return;
    }
  }

  for (const item of state.islandWorld.interactables) {
    if (Math.hypot(px - item.x, pz - item.z) < item.radius) {
      if (item.kind === 'door') {
        item.open = !item.open;
        item.mesh.rotation.y = item.baseRotY + (item.open ? Math.PI * 0.48 : 0);
        audio.playOneShot('door', 0.65);
        return;
      }
      if (item.kind === 'loot' && !item.looted) {
        item.looted = true;
        audio.playOneShot('ui_equip', 0.72);
        sendToFlutter({ type: 'scavenge_found', containerId: item.id, item: rollLoot(item.lootPool) });
        return;
      }
      if (item.kind === 'bed' || item.kind === 'campfire') {
        sendToFlutter({ type: 'rest_triggered' });
        return;
      }
    }
  }
}

window.addEventListener('keydown', (e) => {
  audio.unlock();
  const k = e.key.toLowerCase();
  state.keys.add(k);
  if (k === 'v') state.thirdPerson = !state.thirdPerson;
  else if (k === 'e') handleInteract();
  else if (k === 'r') handleReload();
  else if (k === 'f' && state.mode !== 'preview') handleUnarmedStrike();
  else if (k === 'g' && state.player.actor) state.player.actor.playAction('gesture', 1100);
  else if (k === ' ' && state.player.grounded && state.mode !== 'preview') {
    state.player.vy = 6.2; state.player.grounded = false;
    if (state.player.actor) state.player.actor.playAction('jump', 600);
  } else if (k === 'c') state.player.crouching = !state.player.crouching;
});
window.addEventListener('keyup', (e) => state.keys.delete(e.key.toLowerCase()));

canvas.addEventListener('pointerdown', (e) => {
  audio.unlock();
  if (state.mode !== 'preview' && e.button === 0) {
    if (document.pointerLockElement !== canvas && canvas.requestPointerLock) {
      try { canvas.requestPointerLock(); } catch (_) {}
    } else handlePrimaryFire();
  }
  if (e.button === 2 && state.mode !== 'preview') {
    state.ads = !state.ads;
    camera.fov = state.ads ? 46 : 65;
    camera.updateProjectionMatrix();
  }
  state.draggingLook = true; state.lastPtrX = e.clientX; state.lastPtrY = e.clientY;
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
window.addEventListener('pointerup', () => { state.draggingLook = false; });
window.addEventListener('pointermove', (e) => {
  if (document.pointerLockElement === canvas) {
    state.player.yaw -= e.movementX * 0.0024;
    state.player.pitch = THREE.MathUtils.clamp(state.player.pitch - e.movementY * 0.0022, -1.25, 1.15);
  } else if (state.draggingLook) {
    const dx = e.clientX - state.lastPtrX, dy = e.clientY - state.lastPtrY;
    state.lastPtrX = e.clientX; state.lastPtrY = e.clientY;
    if (state.mode === 'preview') state.previewAngle += dx * 0.01;
    else {
      state.player.yaw -= dx * 0.0042;
      state.player.pitch = THREE.MathUtils.clamp(state.player.pitch - dy * 0.0038, -1.25, 1.15);
    }
  }
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
});

window.caosCommand = async function (cmd) {
  if (!cmd || typeof cmd !== 'object') return;
  const act = cmd.action || cmd.type;

  switch (act) {
    case 'set_mode':
    case 'init_mode': {
      if (cmd.selfAccountId) state.selfAccountId = cmd.selfAccountId;
      const modeKey = `${cmd.mode || 'open_world'}|${JSON.stringify(cmd.spawn || cmd.position || null)}|${JSON.stringify(cmd.appearance || null)}`;
      if (modeKey === state.lastModeKey) break;
      state.lastModeKey = modeKey;
      if (cmd.appearance) state.appearance = { ...state.appearance, ...cmd.appearance };
      if (cmd.mode === 'preview') {
        state.mode = 'preview';
        state.previewStageGroup.visible = true;
        crosshairEl.style.display = 'none';
        await ensureIslandTerrainAndWorld(true);
        await setupPreviewOverlook();
      } else {
        await enterPlayableWorld(cmd.mode || 'open_world', cmd.spawn || cmd.position);
      }
      break;
    }

    case 'update_character':
    case 'update_appearance':
      if (cmd.appearance) {
        const merged = { ...state.appearance, ...cmd.appearance };
        const changed = JSON.stringify(merged) !== JSON.stringify(state.appearance);
        state.appearance = merged;
        if (changed || !state.player.actor) await rebuildPlayerCharacter();
      }
      if (cmd.equipped) {
        const w = cmd.equipped.primaryWeapon || cmd.equipped.secondaryWeapon || cmd.equipped.meleeWeapon;
        state.player.equippedWeaponId = w ? (w.id || '') : '';
        state.player.equippedWeaponDamage = w ? (Number(w.damage) || 24) : 15;
        if (state.player.actor) await state.player.actor.attachWeapon(state.player.equippedWeaponId);
        audio.playOneShot('ui_equip', 0.65);
      }
      break;

    case 'joystick':
      state.joy.dx = Number(cmd.x ?? cmd.dx) || 0;
      state.joy.dy = Number(cmd.y ?? cmd.dy) || 0;
      if (cmd.sprint !== undefined) state.player.sprinting = !!cmd.sprint;
      break;

    case 'look':
      state.player.yaw -= (Number(cmd.dx) || 0) * 0.006;
      state.player.pitch = THREE.MathUtils.clamp(state.player.pitch - (Number(cmd.dy) || 0) * 0.005, -1.25, 1.15);
      break;

    case 'action_btn':
      if (cmd.btn === 'camera') state.thirdPerson = !state.thirdPerson;
      else if (cmd.btn === 'ads') { state.ads = !state.ads; camera.fov = state.ads ? 46 : 65; camera.updateProjectionMatrix(); }
      else if (cmd.btn === 'crouch') state.player.crouching = !state.player.crouching;
      else if (cmd.btn === 'jump' && state.player.grounded) {
        state.player.vy = 6.2; state.player.grounded = false;
        if (state.player.actor) state.player.actor.playAction('jump', 600);
      } else if (cmd.btn === 'fire') handlePrimaryFire();
      else if (cmd.btn === 'reload') handleReload();
      else if (cmd.btn === 'interact') handleInteract();
      else if (cmd.btn === 'build_barricade' && state.islandWorld) {
        const mId = cmd.modelId || 'city_street_barricade';
        const fwdX = -Math.sin(state.player.yaw), fwdZ = -Math.cos(state.player.yaw);
        const bx = state.player.x + fwdX * 2.8, bz = state.player.z + fwdZ * 2.8;
        if (mId === 'prop_campfire') await state.islandWorld.addCampfire(`fire_${Date.now()}`, bx, bz, 1.0);
        else await state.islandWorld.placeAsset(mId, bx, bz, state.player.yaw, { targetHeight: 2.0, sinkY: 0.08, addCollider: true });
      }
      break;

    case 'world_sync_state':
    case 'world_sync':
      if (cmd.selfAccountId) state.selfAccountId = cmd.selfAccountId;
      if (cmd.world) {
        if (cmd.world.clock) {
          const parts = String(cmd.world.clock).split(':');
          if (parts.length === 2) state.timeOfDayHours = Number(parts[0]) + Number(parts[1]) / 60.0;
        }
        if (cmd.world.weather) state.weather = cmd.world.weather;
        state.blackout = (cmd.world.activeEvent?.id === 'apagon');
      }
      if (cmd.players) syncRemotePlayers(cmd.players);
      if (cmd.vehicles && state.islandWorld) {
        for (const v of cmd.vehicles) state.vehiclesData.set(v.id, v);
        state.islandWorld.syncVehicles(cmd.vehicles);
      }
      if (cmd.lootDrops) syncLootDrops(cmd.lootDrops);
      if (cmd.safeZone) {
        state.safeZone = cmd.safeZone;
        brZoneMesh.visible = state.mode === 'battle_royale';
        brZoneMesh.position.set(cmd.safeZone.x || cmd.safeZone.centerX || 0, 40, cmd.safeZone.z || cmd.safeZone.centerZ || 0);
        const r = Math.max(12, Number(cmd.safeZone.radius || cmd.safeZone.radiusMeters) || 1100);
        brZoneMesh.scale.set(r, 1, r);
      } else {
        state.safeZone = null; brZoneMesh.visible = false;
      }
      break;

    case 'take_damage_fx':
    case 'damage_flash':
      dmgVignetteEl.style.opacity = '1';
      audio.playOneShot(state.appearance.gender === 'female' ? 'voice_female' : 'voice_male', 0.72);
      setTimeout(() => { dmgVignetteEl.style.opacity = '0'; }, 240);
      break;

    case 'set_quality': {
      const resScale = Number(cmd.resolutionScale) || state.resolutionScale || 1.0;
      state.resolutionScale = resScale;
      const baseDpr = Math.min(window.devicePixelRatio || 1, isMobileClient ? 1.25 : 1.75);
      if (cmd.quality === 'low') {
        renderer.setPixelRatio(Math.max(0.6, resScale * 0.75));
        renderer.shadowMap.enabled = false;
        bloomPass.enabled = false;
        if (state.islandWorld) state.islandWorld.setLodDistance(420);
      } else if (cmd.quality === 'medium') {
        renderer.setPixelRatio(Math.max(0.7, baseDpr * resScale * 0.85));
        renderer.shadowMap.enabled = true;
        bloomPass.enabled = false;
        if (state.islandWorld) state.islandWorld.setLodDistance(650);
      } else if (cmd.quality === 'ultra') {
        renderer.setPixelRatio(Math.min(1.8, baseDpr * resScale));
        renderer.shadowMap.enabled = true;
        bloomPass.enabled = true;
        if (state.islandWorld) state.islandWorld.setLodDistance(1400);
      } else {
        renderer.setPixelRatio(Math.min(1.4, baseDpr * resScale));
        renderer.shadowMap.enabled = true;
        bloomPass.enabled = !isMobileClient;
        if (state.islandWorld) state.islandWorld.setLodDistance(900);
      }
      composer.setSize(window.innerWidth, window.innerHeight);
      break;
    }
  }
};

function lerpAngle(a, b, t) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  else if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

function renderFrame() {
  skyBundle.mesh.position.copy(camera.position);
  composer.render();
}

let prevTime = performance.now();
function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, (now - prevTime) / 1000);
  prevTime = now;
  const elapsed = now / 1000;

  const sunAngle = ((state.timeOfDayHours - 6.0) / 24.0) * Math.PI * 2;
  const sunY = Math.sin(sunAngle), sunX = Math.cos(sunAngle) * 0.88, sunZ = 0.36;
  const sunDir = new THREE.Vector3(sunX, sunY, sunZ).normalize();

  const dayFactor = THREE.MathUtils.clamp((sunY + 0.14) / 0.65, 0, 1);
  const twilight = THREE.MathUtils.clamp(1.0 - Math.abs(sunY) * 4.2, 0, 1);
  const wantRain = (state.weather === 'lluvia' || state.weather === 'tormenta') ? 1.0 : state.weather === 'niebla' ? 0.35 : 0.0;
  state.rainLevel = THREE.MathUtils.lerp(state.rainLevel, wantRain, dt * 1.4);

  const targetPhase =
    state.rainLevel > 0.65 ? 'storm' :
    dayFactor < 0.15 ? 'night' :
    (twilight > 0.45 && state.timeOfDayHours < 12) ? 'dawn' :
    (twilight > 0.45 && state.timeOfDayHours >= 12) ? 'sunset' : 'day';
  switchHdriPhase(targetPhase);

  if (state.weather === 'tormenta' && elapsed > state.nextLightningAt) {
    state.lightningFlash = 1.0;
    state.nextLightningAt = elapsed + 6.0 + Math.random() * 11.0;
    audio.playThunder();
    vfx.triggerElectricSparks(state.player.x + (Math.random() - 0.5) * 30, state.player.y + 18, state.player.z + (Math.random() - 0.5) * 30);
  }
  state.lightningFlash = Math.max(0, state.lightningFlash - dt * 3.8);

  skyBundle.uniforms.uTime.value = elapsed;
  skyBundle.uniforms.uSunDir.value.copy(sunDir);
  skyBundle.uniforms.uDayFactor.value = dayFactor;
  skyBundle.uniforms.uTwilight.value = twilight;
  skyBundle.uniforms.uRain.value = state.rainLevel;
  skyBundle.uniforms.uLightning.value = state.lightningFlash;

  const fogColor = new THREE.Color(0x0b1018).lerp(new THREE.Color(0x6d8396), dayFactor);
  if (twilight > 0.2) fogColor.lerp(new THREE.Color(0x9e5938), twilight * 0.45);
  if (state.rainLevel > 0.1) fogColor.lerp(new THREE.Color(0x30363d), state.rainLevel * 0.72);
  scene.fog.color.copy(fogColor);
  renderer.setClearColor(fogColor, 1);
  const fogDens = state.weather === 'niebla' ? 0.0038 : 0.00052 + state.rainLevel * 0.0014;
  scene.fog.density = fogDens;

  oceanBundle.uniforms.uTime.value = elapsed;
  oceanBundle.uniforms.uSunDir.value.copy(sunDir);
  oceanBundle.uniforms.uDayFactor.value = dayFactor;
  oceanBundle.uniforms.uTwilight.value = twilight;
  oceanBundle.uniforms.uRain.value = state.rainLevel;
  oceanBundle.uniforms.uLightning.value = state.lightningFlash;
  oceanBundle.uniforms.uFogColor.value.copy(fogColor);
  oceanBundle.uniforms.uFogDensity.value = fogDens;

  const effSun = sunY > -0.05 ? sunDir : new THREE.Vector3(-sunX, Math.abs(sunY) + 0.35, -sunZ).normalize();
  sunLight.position.set(state.player.x + effSun.x * 200, state.player.y + effSun.y * 200, state.player.z + effSun.z * 200);
  sunLight.target.position.set(state.player.x, state.player.y, state.player.z);
  sunLight.intensity = (0.35 + dayFactor * 2.25) * (1.0 - state.rainLevel * 0.55) + state.lightningFlash * 3.0;
  sunLight.color.setHex(0xfff1d6).lerp(new THREE.Color(0xff8c48), twilight * 0.65).lerp(new THREE.Color(0x8fa8d6), 1.0 - dayFactor);
  hemiLight.intensity = 0.32 + dayFactor * 0.65 + state.lightningFlash * 0.9;
  scene.environmentIntensity = 0.30 + dayFactor * 0.58;

  if (state.terrainMat) state.terrainMat.roughness = THREE.MathUtils.lerp(0.88, 0.24, state.rainLevel);

  rainMat.opacity = state.rainLevel * 0.55;
  rainLines.visible = state.rainLevel > 0.05;
  if (rainLines.visible) {
    const arr = rainGeo.attributes.position.array;
    const cx = camera.position.x, cy = camera.position.y, cz = camera.position.z;
    for (let i = 0; i < RAIN_COUNT; i++) {
      let y = arr[i * 6 + 1] - dt * (28 + state.rainLevel * 12);
      if (y < cy - 16) y = cy + 28 + Math.random() * 12;
      arr[i * 6 + 1] = y; arr[i * 6 + 4] = y - 1.35;
    }
    rainGeo.attributes.position.needsUpdate = true;
    rainLines.position.set(cx, 0, cz);
  }

  vfx.update(dt, state.player.x, state.player.y, state.player.z);
  if (state.islandWorld) state.islandWorld.update(dt, elapsed, dayFactor, state.blackout, camera);

  if (state.mode === 'preview') {
    if (state.player.actor) { state.player.actor.update(dt); state.player.actor.setMotionState(0, false); }
    state.previewAngle = THREE.MathUtils.clamp(state.previewAngle, -0.85, 0.85);
    const anchor = state.previewStageGroup.position;
    const orbit = state.previewAngle + Math.sin(elapsed * 0.16) * 0.1;
    const dist = 2.75;
    const camH = (state.player.actor?.heightMeters || 1.75) * 0.86;
    camera.position.set(
      anchor.x + Math.sin(orbit) * dist,
      anchor.y + camH,
      anchor.z + Math.cos(orbit) * dist
    );
    camera.lookAt(anchor.x, anchor.y + camH - 0.05, anchor.z);
    renderFrame();
    return;
  }

  let moveF = state.joy.dy, moveR = state.joy.dx;
  if (state.keys.has('w') || state.keys.has('arrowup')) moveF += 1;
  if (state.keys.has('s') || state.keys.has('arrowdown')) moveF -= 1;
  if (state.keys.has('d') || state.keys.has('arrowright')) moveR += 1;
  if (state.keys.has('a') || state.keys.has('arrowleft')) moveR -= 1;
  const mag = Math.hypot(moveF, moveR);
  if (mag > 1) { moveF /= mag; moveR /= mag; }

  const sprinting = state.player.sprinting || state.keys.has('shift');
  const terrainY = getTerrainHeight(state.player.x, state.player.z);
  state.player.swimming = (!state.player.drivingVehicleId && terrainY < -0.15);

  const maxSpd = state.player.drivingVehicleId ? 24.0 : state.player.swimming ? 3.2 : (sprinting ? 7.8 : state.player.crouching ? 2.4 : 4.6);
  const fwdX = -Math.sin(state.player.yaw), fwdZ = -Math.cos(state.player.yaw);
  const rightX = Math.cos(state.player.yaw), rightZ = -Math.sin(state.player.yaw);

  const wantVx = (fwdX * moveF + rightX * moveR) * maxSpd;
  const wantVz = (fwdZ * moveF + rightZ * moveR) * maxSpd;
  const accelRate = state.player.drivingVehicleId ? 2.2 : (Math.hypot(wantVx, wantVz) > 0.1 ? 9.0 : 11.0);
  const accelK = 1 - Math.exp(-accelRate * dt);
  state.player.vx += (wantVx - state.player.vx) * accelK;
  state.player.vz += (wantVz - state.player.vz) * accelK;
  const vx = state.player.vx, vz = state.player.vz;
  state.player.speed = Math.hypot(vx, vz);

  let nextX = state.player.x + vx * dt, nextZ = state.player.z + vz * dt;
  if (state.islandWorld) {
    const col = state.islandWorld.resolveCollision(nextX, nextZ, state.player.drivingVehicleId ? 1.4 : 0.45);
    nextX = col.x; nextZ = col.z;
  }
  state.player.x = nextX; state.player.z = nextZ;

  const floorY = Math.max(-0.5, getTerrainHeight(state.player.x, state.player.z));
  state.player.vy -= 18.5 * dt;
  state.player.y += state.player.vy * dt;
  if (state.player.y <= floorY) { state.player.y = floorY; state.player.vy = 0; state.player.grounded = true; }

  if (state.player.grounded && state.player.speed > 0.9 && !state.player.drivingVehicleId && !state.player.swimming) {
    state.stepAccum += state.player.speed * dt;
    const stride = state.player.speed > 6.2 ? 2.7 : state.player.crouching ? 1.3 : 1.95;
    if (state.stepAccum > stride) {
      state.stepAccum = 0;
      const stepVol = state.player.crouching ? 0.11 : state.player.speed > 6.2 ? 0.3 : 0.22;
      audio.playOneShot('footstep', stepVol, 0.07);
      if (sprinting) vfx.triggerDustOrSplash(state.player.x, state.player.y, state.player.z, false);
    }
  } else if (state.player.swimming && state.player.speed > 0.9) {
    state.stepAccum += state.player.speed * dt;
    if (state.stepAccum > 3.2) { state.stepAccum = 0; vfx.triggerDustOrSplash(state.player.x, state.player.y, state.player.z, true); }
  } else {
    state.stepAccum = Math.min(state.stepAccum, 1.2);
  }

  if (state.player.actor) {
    state.player.actor.root.visible = state.thirdPerson;
    state.player.actor.root.position.set(state.player.x, state.player.y, state.player.z);
    // Face the travel direction (so strafing turns the body), otherwise ease back to the camera heading.
    let wantFacing = state.player.yaw + Math.PI;
    if (state.player.speed > 0.6 && !state.ads && !state.player.drivingVehicleId) wantFacing = Math.atan2(vx, vz);
    const turnK = 1 - Math.exp(-(state.player.speed > 0.6 ? 10 : 6) * dt);
    state.player.facing = lerpAngle(state.player.facing, wantFacing, turnK);
    state.player.actor.root.rotation.y = state.player.facing;
    state.player.actor.setMotionState(state.player.speed, sprinting, {
      crouching: state.player.crouching,
      grounded: state.player.grounded,
      swimming: state.player.swimming,
      driving: !!state.player.drivingVehicleId,
    });
    state.player.actor.update(dt);
  }

  if (state.player.drivingVehicleId && state.islandWorld) {
    const vm = state.islandWorld.vehicleNodes.get(state.player.drivingVehicleId);
    if (vm) { vm.position.set(state.player.x, state.player.y + 0.05, state.player.z); vm.rotation.y = state.player.yaw + Math.PI; }
    if (state.player.speed > 0.5) {
      state.player.vehicleFuel = Math.max(0, state.player.vehicleFuel - dt * 0.07);
      if (state.player.speed > 12 && Math.random() < 0.25) vfx.triggerDustOrSplash(state.player.x, state.player.y, state.player.z, false);
      if (state.player.vehicleFuel <= 0.01) {
        const vid = state.player.drivingVehicleId;
        state.player.drivingVehicleId = null;
        sendToFlutter({ type: 'vehicle_exit', vehicleId: vid, x: state.player.x, y: state.player.y, z: state.player.z, yaw: state.player.yaw });
        sendToFlutter({ type: 'toast', message: 'El vehículo se quedó sin gasolina.' });
      }
    }
  }

  for (const rp of state.remotePlayers.values()) {
    const prevX = rp.x, prevZ = rp.z;
    const followK = 1 - Math.exp(-5 * dt);
    rp.x += (rp.targetX - rp.x) * followK;
    rp.z += (rp.targetZ - rp.z) * followK;
    const instSpd = Math.hypot(rp.x - prevX, rp.z - prevZ) / Math.max(0.001, dt);
    rp.speed = THREE.MathUtils.lerp(rp.speed || 0, instSpd, 1 - Math.exp(-6 * dt));
    rp.facing = lerpAngle(rp.facing ?? rp.targetYaw + Math.PI, rp.targetYaw + Math.PI, 1 - Math.exp(-8 * dt));
    if (!rp.actor) continue;
    const ry = Math.max(-0.4, getTerrainHeight(rp.x, rp.z));
    rp.actor.root.position.set(rp.x, ry, rp.z);
    rp.actor.root.rotation.y = rp.facing;
    rp.actor.setMotionState(rp.speed, rp.speed > 5.0, { grounded: true });
    rp.actor.update(dt);
  }

  // Stream outer districts strictly on proximity every 1.5s (prevents mobile OOM crash!)
  if (state.islandWorld && now - state.lastStreamCheckMs > 1500) {
    state.lastStreamCheckMs = now;
    state.islandWorld.streamNearbyRegions(state.player.x, state.player.z);
  }

  const eyeH = state.player.crouching ? 1.1 : 1.62;
  if (state.thirdPerson) {
    const camDist = state.player.drivingVehicleId ? 6.8 : 3.6;
    const targetCamX = state.player.x - fwdX * camDist + rightX * 0.48;
    const targetCamZ = state.player.z - fwdZ * camDist + rightZ * 0.48;
    const camGround = Math.max(0.4, getTerrainHeight(targetCamX, targetCamZ) + 0.65);
    const targetCamY = Math.max(camGround, state.player.y + eyeH + 0.75 - Math.sin(state.player.pitch) * camDist * 0.65);
    camera.position.lerp(new THREE.Vector3(targetCamX, targetCamY, targetCamZ), 1 - Math.exp(-10 * dt));
    const lookTarget = new THREE.Vector3(state.player.x + fwdX * 14, state.player.y + eyeH + Math.sin(state.player.pitch) * 14, state.player.z + fwdZ * 14);
    if (!state.camLookReady) { state.camLook.copy(lookTarget); state.camLookReady = true; }
    state.camLook.lerp(lookTarget, 1 - Math.exp(-14 * dt));
    camera.lookAt(state.camLook);
  } else {
    state.camLookReady = false;
    camera.position.set(state.player.x, state.player.y + eyeH, state.player.z);
    camera.lookAt(state.player.x + fwdX * 16, state.player.y + eyeH + Math.sin(state.player.pitch) * 16, state.player.z + fwdZ * 16);
  }

  let nearestFire = 999;
  if (state.islandWorld) {
    for (const f of state.islandWorld.fireBundles) {
      const d = Math.hypot(state.player.x - f.x, state.player.z - f.z);
      if (d < nearestFire) nearestFire = d;
    }
  }
  audio.updateAtmosphere({
    rainLevel: state.rainLevel,
    dayFactor,
    distToCoast: Math.max(0, 1240 - Math.hypot(state.player.x, state.player.z)),
    nearestFireDist: nearestFire,
    driving: !!state.player.drivingVehicleId,
    speedMps: state.player.speed,
    heightY: state.player.y,
    sprinting,
    inCombat: now < state.inCombatUntil,
    mode: state.mode,
  });

  if (now - state.lastTelemetryMs > 100) {
    state.lastTelemetryMs = now;
    let promptLabel = null;
    if (state.islandWorld) {
      for (const item of state.islandWorld.interactables) {
        if (item.kind === 'loot' && item.looted) continue;
        if (Math.hypot(state.player.x - item.x, state.player.z - item.z) < item.radius) { promptLabel = item.label; break; }
      }
      if (!promptLabel) {
        for (const [, vm] of state.islandWorld.vehicleNodes.entries()) {
          if (Math.hypot(state.player.x - vm.position.x, state.player.z - vm.position.z) < 4.2) {
            promptLabel = state.player.drivingVehicleId ? 'Bajar del vehículo (E)' : 'Subir al vehículo (E)';
            break;
          }
        }
      }
    }
    if (promptLabel) { worldPromptEl.textContent = `[E] ${promptLabel}`; worldPromptEl.style.display = 'block'; }
    else worldPromptEl.style.display = 'none';

    const sz = state.safeZone;
    const outsideSafeZone = sz ? Math.hypot(state.player.x - (sz.x || 0), state.player.z - (sz.z || 0)) > (sz.radius || 1100) : false;
    const reg = getRegionInfo(state.player.x, state.player.z);
    sendToFlutter({
      type: 'telemetry',
      x: Number(state.player.x.toFixed(2)), y: Number(state.player.y.toFixed(2)), z: Number(state.player.z.toFixed(2)),
      yaw: Number(state.player.yaw.toFixed(3)), speedMps: Number(state.player.speed.toFixed(2)), sprinting,
      regionId: reg.id, regionName: reg.name, ambientTempC: reg.tempC - (state.rainLevel * 4.5),
      drivingVehicleId: state.player.drivingVehicleId, vehicleFuel: state.player.vehicleFuel,
      interactLabel: promptLabel, outsideSafeZone,
    });
  }

  renderFrame();
}

(async () => {
  state.lastModeKey = state.mode === 'preview' ? 'preview|null|null' : '';
  if (state.mode === 'preview') {
    await ensureIslandTerrainAndWorld(true);
    await setupPreviewOverlook();
  } else {
    await enterPlayableWorld(state.mode, null);
  }
  sendToFlutter({ type: 'engine_ready', mode: state.mode });
  requestAnimationFrame(animate);
})();
