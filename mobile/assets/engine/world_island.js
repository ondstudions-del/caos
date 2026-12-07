import * as THREE from './three.module.min.js';
import { getTerrainHeight, buildPbrMaterialLibrary } from './shaders/island_terrain.js';
import { createRealisticFireBundle } from './shaders/caos_shaders.js';
import { createWildlifeActor } from './character_rig.js';

// ============================================================================
// CAOS ISLAND WORLD BUILDER (InstancedMesh + Proximity Streaming + Zero OOM)
// - Real 3D Asphalt Roads, Raised Sidewalks, Lane Stripes & Crosswalks
// - Dense City Plaza, Colonial Buildings, Houses, Apartments & Parked Vehicles
// - Instanced Palm/Forest Canopies & Streetlamps (< 5 draw calls total!)
// - On-Demand Proximity Region Streaming (never loads 38MB rocks or all GLBs)
// ============================================================================

export class CaosIslandWorld {
  constructor(scene, loadModelFn, texLoader, { isMobile = false } = {}) {
    this.scene = scene;
    this.loadModel = loadModelFn;
    this.isMobile = isMobile;
    this.pbr = texLoader ? buildPbrMaterialLibrary(texLoader) : null;
    this.colliders = [];
    this.interactables = [];
    this.fireBundles = [];
    this.bobbingBoats = [];
    this.wildlifeActors = [];
    this.lodNodes = [];
    this.maxDrawDist = isMobile ? 550 : 1000;
    this.nightLampMeshes = [];
    this.nightPointLights = [];
    this.vehicleNodes = new Map();
    this.loadedRegions = new Set();
    this._streamingLock = false;
  }

  setLodDistance(dist) {
    this.maxDrawDist = dist;
  }

  async placeAsset(modelId, x, z, rotY = 0, {
    targetHeight = null, targetSpan = null, sinkY = 0.2,
    addCollider = false, colliderScale = 0.85, yOverride = null, useLod = false, lodDist = 170
  } = {}) {
    const entry = await this.loadModel(modelId);
    if (!entry) return null;

    const clone = entry.scene.clone(true);
    clone.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(clone);
    const size = new THREE.Vector3();
    box.getSize(size);

    let s = 1.0;
    if (targetHeight && size.y > 0.05) s = targetHeight / size.y;
    else if (targetSpan && Math.max(size.x, size.z) > 0.05) s = targetSpan / Math.max(size.x, size.z);
    clone.scale.multiplyScalar(s);
    clone.updateMatrixWorld(true);

    const b2 = new THREE.Box3().setFromObject(clone);
    const center = new THREE.Vector3();
    b2.getCenter(center);
    const bSize = new THREE.Vector3();
    b2.getSize(bSize);

    const groundY = yOverride !== null ? yOverride : getTerrainHeight(x, z);
    const holder = new THREE.Group();
    clone.position.set(-center.x, -b2.min.y - sinkY, -center.z);
    holder.position.set(x, groundY, z);
    holder.rotation.y = rotY;

    clone.traverse((c) => {
      if (c.isMesh) {
        c.castShadow = !this.isMobile;
        c.receiveShadow = true;
      }
    });

    if (useLod && bSize.y > 2.5) {
      const lod = new THREE.LOD();
      lod.addLevel(clone, 0);
      const proxyMat = this.pbr ? this.pbr.concrete : new THREE.MeshStandardMaterial({ color: 0x4b4f54, roughness: 0.9 });
      const proxy = new THREE.Mesh(
        new THREE.BoxGeometry(Math.max(1, bSize.x * 0.9), Math.max(1, bSize.y * 0.94), Math.max(1, bSize.z * 0.9)),
        proxyMat
      );
      proxy.position.set(0, bSize.y * 0.47 - sinkY, 0);
      lod.addLevel(proxy, lodDist);
      lod.addLevel(new THREE.Object3D(), Math.max(lodDist + 180, this.maxDrawDist));
      holder.add(lod);
      this.lodNodes.push(lod);
    } else {
      holder.add(clone);
    }

    this.scene.add(holder);

    if (addCollider) {
      holder.updateMatrixWorld(true);
      const fb = new THREE.Box3().setFromObject(clone);
      const halfX = ((fb.max.x - fb.min.x) * 0.5) * colliderScale;
      const halfZ = ((fb.max.z - fb.min.z) * 0.5) * colliderScale;
      this.colliders.push({ minX: x - halfX, maxX: x + halfX, minZ: z - halfZ, maxZ: z + halfZ });
    }

    return holder;
  }

  /// Renders dozens/hundreds of trees across the island using ONE InstancedMesh per sub-mesh of a GLB!
  async placeInstancedFlora(modelId, placements) {
    if (!placements.length) return;
    const entry = await this.loadModel(modelId);
    if (!entry) return;

    const template = entry.scene.clone(true);
    template.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(template);
    const baseHeight = Math.max(0.5, box.max.y - box.min.y);
    const center = new THREE.Vector3();
    box.getCenter(center);

    const meshParts = [];
    template.traverse((c) => {
      if (c.isMesh && c.geometry) {
        meshParts.push({
          geometry: c.geometry,
          material: c.material,
          localMatrix: c.matrixWorld.clone(),
        });
      }
    });
    if (!meshParts.length) return;

    const dummy = new THREE.Object3D();
    for (const part of meshParts) {
      const im = new THREE.InstancedMesh(part.geometry, part.material, placements.length);
      im.receiveShadow = true;
      im.castShadow = !this.isMobile;
      for (let i = 0; i < placements.length; i++) {
        const { x, z, rotY, height, sinkY = 0.25 } = placements[i];
        const s = height / baseHeight;
        const gy = getTerrainHeight(x, z);
        dummy.position.set(x - center.x * s, gy - box.min.y * s - sinkY, z - center.z * s);
        dummy.rotation.set(0, rotY, 0);
        dummy.scale.setScalar(s);
        dummy.updateMatrix();
        im.setMatrixAt(i, dummy.matrix);
      }
      im.instanceMatrix.needsUpdate = true;
      this.scene.add(im);
    }
  }

  buildCityRoadNetwork() {
    const asphaltMat = this.pbr ? this.pbr.asphalt : new THREE.MeshStandardMaterial({ color: 0x26292e, roughness: 0.8 });
    const concreteMat = this.pbr ? this.pbr.concrete : new THREE.MeshStandardMaterial({ color: 0x7a7e85, roughness: 0.9 });
    const stripeMat = new THREE.MeshBasicMaterial({ color: 0xe8e3d5 });

    const roadGroup = new THREE.Group();
    // Asphalt top = 3.63m, Sidewalk/Plaza top = 3.72m (exact match with getTerrainHeight!)
    const blockCoords = [-90, -30, 30, 90];
    for (const bx of blockCoords) {
      for (const bz of blockCoords) {
        if (bx === 0 && bz === 0) continue;
        const pad = new THREE.Mesh(new THREE.BoxGeometry(49.5, 0.14, 49.5), concreteMat);
        pad.position.set(bx, 3.65, bz);
        pad.receiveShadow = true;
        roadGroup.add(pad);
      }
    }

    // Central Plaza Bolívar stone square around (0, 0) -> top = 3.72m
    const plazaPad = new THREE.Mesh(new THREE.BoxGeometry(48.0, 0.14, 48.0), concreteMat);
    plazaPad.position.set(0, 3.65, 0);
    plazaPad.receiveShadow = true;
    roadGroup.add(plazaPad);

    // Asphalt Avenues (top = 3.63m)
    const gridLines = [-120, -60, 60, 120];
    for (const g of gridLines) {
      const ew = new THREE.Mesh(new THREE.BoxGeometry(360, 0.06, 9.6), asphaltMat);
      ew.position.set(0, 3.60, g);
      ew.receiveShadow = true;
      roadGroup.add(ew);

      const ns = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.06, 360), asphaltMat);
      ns.position.set(g, 3.60, 0);
      ns.receiveShadow = true;
      roadGroup.add(ns);
    }

    // Main Central Avenues (X=0 & Z=0, top = 3.63m)
    const mainNS = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.06, 440), asphaltMat);
    mainNS.position.set(0, 3.60, 0);
    mainNS.receiveShadow = true;
    roadGroup.add(mainNS);

    const mainEW = new THREE.Mesh(new THREE.BoxGeometry(440, 0.06, 10.5), asphaltMat);
    mainEW.position.set(0, 3.60, 0);
    mainEW.receiveShadow = true;
    roadGroup.add(mainEW);

    // Painted White Lane Stripes (y = 3.645m, cleanly above asphalt 3.63m!)
    const stripePositions = [];
    for (const g of [-120, -60, 60, 120]) {
      for (let d = -165; d <= 165; d += 9) {
        if (Math.abs(Math.abs(d) - 60) < 6 || Math.abs(Math.abs(d) - 120) < 6) continue;
        stripePositions.push({ x: d, z: g, w: 3.6, h: 0.22 });
        stripePositions.push({ x: g, z: d, w: 0.22, h: 3.6 });
      }
    }
    if (stripePositions.length) {
      const unitGeo = new THREE.BoxGeometry(1, 0.015, 1);
      const stripes = new THREE.InstancedMesh(unitGeo, stripeMat, stripePositions.length);
      const dummy = new THREE.Object3D();
      for (let i = 0; i < stripePositions.length; i++) {
        const s = stripePositions[i];
        dummy.position.set(s.x, 3.645, s.z);
        dummy.scale.set(s.w, 1, s.h);
        dummy.updateMatrix();
        stripes.setMatrixAt(i, dummy.matrix);
      }
      stripes.instanceMatrix.needsUpdate = true;
      roadGroup.add(stripes);
    }

    this.scene.add(roadGroup);
  }

  createStreetLamp(x, z, rotY = 0) {
    const y = getTerrainHeight(x, z);
    const grp = new THREE.Group();
    grp.position.set(x, y, z);
    grp.rotation.y = rotY;

    const poleMat = this.pbr ? this.pbr.metal : new THREE.MeshStandardMaterial({ color: 0x2a2e33, metalness: 0.7, roughness: 0.45 });
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.14, 5.6, 6), poleMat);
    pole.position.y = 2.8;
    grp.add(pole);

    const arm = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.10, 0.10), poleMat);
    arm.position.set(0.6, 5.55, 0);
    grp.add(arm);

    const bulbMat = new THREE.MeshStandardMaterial({
      color: 0xffd599, emissive: 0xffaa44, emissiveIntensity: 0.0, roughness: 0.2,
    });
    const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.12, 0.22), bulbMat);
    bulb.position.set(1.1, 5.48, 0);
    grp.add(bulb);
    this.nightLampMeshes.push(bulbMat);

    if (this.nightPointLights.length < (this.isMobile ? 4 : 10)) {
      const pt = new THREE.PointLight(0xffaa44, 0, 24, 1.7);
      pt.position.set(1.1, 5.2, 0);
      grp.add(pt);
      this.nightPointLights.push(pt);
    }

    this.scene.add(grp);
  }

  async addCampfire(id, x, z, scale = 1.0) {
    const y = getTerrainHeight(x, z);
    await this.placeAsset('prop_campfire', x, z, Math.random() * Math.PI, { targetSpan: 1.35 * scale, sinkY: 0.02 });
    const fire = createRealisticFireBundle(scale);
    fire.group.position.set(x, y + 0.1, z);
    this.scene.add(fire.group);
    this.fireBundles.push({ x, y, z, ...fire });

    this.interactables.push({
      id, kind: 'campfire', label: 'Fogata (Calentarse / Cocinar / Descansar)',
      x, y, z, radius: 3.2,
    });
  }

  async addLootableProp(id, modelId, label, x, z, rotY, targetHeight, lootPool) {
    const y = getTerrainHeight(x, z);
    await this.placeAsset(modelId, x, z, rotY, { targetHeight, sinkY: 0.02 });
    this.interactables.push({
      id, kind: 'loot', label, x, y, z, radius: 2.6, looted: false, lootPool,
    });
  }

  /// Builds Nueva Santa Fe Downtown — dense, walkable, grounded buildings, houses, streets, trees & vehicles
  async buildCityCore({ isPreview = false } = {}) {
    if (this.loadedRegions.has('city_core')) return;
    this.loadedRegions.add('city_core');

    this.buildCityRoadNetwork();

    // All models below are fast lightweight GLBs (220 KB – 1.69 MB) so mobile NEVER hits OOM!
    const coreCity = [
      // Immediate Plaza Nueva Santa Fe perimeter (visible right behind/beside player in Menu & Spawn!)
      ['city_plaza_fountain', 0, 0, 0, 3.8, false],
      ['city_havana_colonial', -28, -28, 0, 12.5, true],
      ['city_bank_main', 28, -28, Math.PI, 13.5, true],
      ['city_shopping_arcade', -30, 30, Math.PI * 0.5, 11.5, true],
      ['city_apartment_block', 30, 30, -Math.PI * 0.5, 16.5, true],
      ['city_havana_townhouse', -22, -8, Math.PI * 0.5, 9.8, true],
      ['city_havana_townhouse', 22, -8, -Math.PI * 0.5, 9.8, true],
      ['city_burned_bus', 6, -15, 0.25, 3.2, true],
      ['city_burned_cars', 16, 12, 1.15, 1.85, true],
      ['veh_classic_car', -14, -14, -0.45, 1.55, false],
      ['veh_suv_4x4', 12, 22, 0.75, 1.75, false],
      ['city_street_barricade', -36, 0, Math.PI * 0.5, 2.0, true],
      ['city_street_barricade', 36, 0, Math.PI * 0.5, 2.0, true],

      // Second Ring: Houses, Apartments, Police Station, Hospital & Capitol
      ['city_ruined_apartment', -28, -88, 0, 16.0, true],
      ['city_apartment_block', 28, -88, Math.PI, 17.5, true],
      ['house_brownstone', -88, -28, Math.PI * 0.5, 11.5, true],
      ['house_brownstone', -88, 28, Math.PI * 0.5, 11.5, true],
      ['house_brownstone', 88, -28, -Math.PI * 0.5, 11.5, true],
      ['coast_bungalows', -88, 88, 0, 6.8, true],
      ['coast_apartment_block', 88, 88, Math.PI, 15.0, true],
      ['city_havana_townhouse', -28, 88, 0, 10.2, true],
      ['city_bank_corner', 28, 88, Math.PI, 12.0, true],
      ['city_havana_colonial', -88, -88, 0, 13.0, true],
      ['city_shopping_arcade', 88, -88, Math.PI, 12.0, true],
      ['mil_prison_block', -144, -26, 0, 12.0, true],
      ['city_hospital_reception', 142, -26, -Math.PI * 0.5, 11.5, true],
      ['city_hospital_ward', 146, 26, Math.PI, 5.2, true],
    ];

    if (!isPreview) {
      coreCity.push(
        ['mint_domed_government_capitol', 0, -146, 0, 21.0, true],
        ['house_brownstone', -144, 28, Math.PI * 0.5, 11.5, true],
        ['coast_bungalows', -144, 88, 0, 6.8, true],
        ['city_ruined_apartment', 88, 146, Math.PI, 16.5, true],
        ['city_apartment_block', -88, 146, 0, 18.0, true],
        ['city_bus_shelter', -16, 48, 0, 3.0, false],
        ['city_bus_shelter', 48, -16, Math.PI * 0.5, 3.0, false],
      );
    }

    const uniqueCoreIds = [...new Set(coreCity.map((c) => c[0]))];
    for (let i = 0; i < uniqueCoreIds.length; i += 6) {
      await Promise.all(uniqueCoreIds.slice(i, i + 6).map((id) => this.loadModel(id)));
    }

    for (const [id, x, z, ry, h, col] of coreCity) {
      await this.placeAsset(id, x, z, ry, {
        targetHeight: h,
        sinkY: 0.25,
        addCollider: col,
        useLod: !isPreview,
        lodDist: 170,
      });
    }

    // Streetlamps flanking the main avenues
    const lampCoords = [
      [-6, -24, 0], [6, -24, Math.PI],
      [-6, 24, 0], [6, 24, Math.PI],
      [-52, -52, 0.7], [52, -52, -0.7],
      [-52, 52, 2.3], [52, 52, -2.3],
      [-6, -84, 0], [6, -84, Math.PI],
      [-6, 84, 0], [6, 84, Math.PI],
    ];
    for (const [lx, lz, lry] of lampCoords) this.createStreetLamp(lx, lz, lry);

    // Urban Palm & Shade Trees lining Nueva Santa Fe plaza & avenues via InstancedMesh (2 draw calls!)
    const urbanPalms = [];
    const urbanShade = [];
    for (let d = -135; d <= 135; d += 27) {
      if (Math.abs(d) > 12) {
        urbanPalms.push({ x: -12, z: d, rotY: d * 0.5, height: 10.5 });
        urbanPalms.push({ x: 12, z: d, rotY: d * 0.7, height: 11.2 });
        urbanShade.push({ x: d, z: -48, rotY: d * 0.3, height: 8.5 });
        urbanShade.push({ x: d, z: 48, rotY: d * 0.9, height: 8.8 });
      }
    }
    // Cozy trees framing the plaza right near spawn
    urbanPalms.push(
      { x: -16, z: 18, rotY: 0.4, height: 9.8 },
      { x: 16, z: 18, rotY: 1.9, height: 10.2 },
      { x: -16, z: -18, rotY: 2.2, height: 10.4 },
      { x: 16, z: -18, rotY: 0.8, height: 9.6 }
    );
    await this.placeInstancedFlora('mint_royal_palm_tree', urbanPalms);
    await this.placeInstancedFlora('mint_banana_plant_tree', urbanShade);

    // Campfire & wooden benches right at Plaza Nueva Santa Fe
    await this.addCampfire('fire_plaza', -8, 12, 1.0);
    await this.placeAsset('ph_wooden_bench', -4, 15, 0.2, { targetHeight: 0.9, sinkY: 0.02 });
    await this.placeAsset('ph_wooden_bench', 5, 15, -0.2, { targetHeight: 0.9, sinkY: 0.02 });

    if (!isPreview) {
      await this.addLootableProp('loot_plaza_crate', 'ph_military_crate', 'Caja Militar de Suministros (Saquear)', -18, 22, 0.4, 0.9, 'civilian');
      await this.addLootableProp('loot_police_armory', 'prop_filing_cabinet', 'Archivador de Comisaría (Armas/Munición)', -130, -22, 0.0, 1.5, 'police');
      await this.addLootableProp('loot_hosp_meds', 'poi_hospital_bed', 'Camilla Médica (Botiquines/Antibióticos)', 135, 16, 0.5, 1.15, 'medical');
      await this.addLootableProp('loot_bank_vault', 'poi_bank_deposit_boxes', 'Cajas del Banco (Recursos/Provisiones)', 22, -20, 0.0, 2.0, 'civilian');
      await this.addLootableProp('loot_gas_fuel', 'item_jerry_can', 'Bidón de Gasolina 20L (Recoger)', -44, -22, 0.3, 0.65, 'fuel');
      this.interactables.push({ id: 'bed_plaza_shelter', kind: 'bed', label: 'Cama de Refugio (Dormir/Recuperar Energía)', x: -20, y: getTerrainHeight(-20, 12), z: 12, radius: 2.5 });

      const dm = await this.placeAsset('bld_interior_door', -22, 14, 0, { targetHeight: 2.3, sinkY: 0.02 });
      if (dm) {
        this.interactables.push({
          id: 'door_shelter_1', kind: 'door', label: 'Abrir / Cerrar Puerta', x: -22, y: getTerrainHeight(-22, 14), z: 14,
          radius: 2.6, open: false, baseRotY: 0, mesh: dm,
        });
      }
    }
  }

  /// Proximity-based streaming during gameplay: loads outer districts ONLY when the player approaches within 550m!
  async streamNearbyRegions(px, pz) {
    if (this._streamingLock) return;
    this._streamingLock = true;
    try {
      // 1) Sabana & Island Forest Canopy (instanced once when leaving city core)
      if (!this.loadedRegions.has('island_canopy') && Math.hypot(px, pz) > 130) {
        this.loadedRegions.add('island_canopy');
        const palms = [];
        const forest = [];
        for (let i = 0; i < 48; i++) {
          const ang = (i / 48) * Math.PI * 2;
          const rad = 960 + ((i * 73) % 190);
          const x = Math.cos(ang) * rad, z = Math.sin(ang) * rad;
          const y = getTerrainHeight(x, z);
          if (y > 1.6 && y < 18) palms.push({ x, z, rotY: ang, height: 11 + (i % 4) * 1.5 });
        }
        for (let i = 0; i < 68; i++) {
          const ang = i * 2.39996;
          const rad = 260 + Math.sqrt(i / 68) * 760;
          const x = Math.cos(ang) * rad, z = Math.sin(ang) * rad;
          if ((Math.abs(x) < 220 && Math.abs(z) < 220) || (x < -420 && z > 340)) continue;
          const y = getTerrainHeight(x, z);
          if (y > 3.2 && y < 56) forest.push({ x, z, rotY: ang, height: 12 + (i % 5) * 1.8 });
        }
        await this.placeInstancedFlora('mint_royal_palm_tree', palms);
        await this.placeInstancedFlora('mint_mahogany_tree', forest);
      }

      // 2) Lomas del Mirador (West Residential Hills)
      if (!this.loadedRegions.has('lomas') && px < -170) {
        this.loadedRegions.add('lomas');
        const lomas = [
          ['house_brownstone', -360, -35, 0.2, 11.5, true],
          ['coast_bungalows', -420, 35, -0.4, 7.2, true],
          ['city_havana_townhouse', -490, -60, 0.8, 10.2, true],
          ['coast_apartment_block', -450, 95, 1.5, 15.0, true],
          ['city_ruined_apartment', -540, 20, 2.0, 15.5, true],
        ];
        for (const [id, x, z, ry, h, col] of lomas) {
          await this.placeAsset(id, x, z, ry, { targetHeight: h, sinkY: 0.35, addCollider: col, useLod: true });
        }
        await this.addCampfire('fire_lomas', -410, 18, 1.0);
      }

      // 3) Paso Andino Military Base & Aviation (North)
      if (!this.loadedRegions.has('military') && pz < -220) {
        this.loadedRegions.add('military');
        const mil = [
          ['mil_checkpoint', 0, -480, 0, 7.5, true],
          ['mil_barracks', -55, -620, 0.2, 11.0, true],
          ['mil_hangar', 65, -640, -Math.PI * 0.5, 13.5, true],
          ['mil_control_tower', 110, -700, 0, 20.0, true],
          ['mil_helipad', -10, -710, 0, 3.2, false],
          ['veh_attack_helicopter', -10, -710, 0.4, 4.2, true],
          ['veh_cargo_plane', 25, -695, 0.2, 7.2, true],
          ['mil_guard_tower', -110, -560, 0, 12.5, true],
          ['mil_guard_tower', 110, -560, 0, 12.5, true],
          ['nat_island_waterfall', 220, -720, -0.6, 36.0, false],
        ];
        for (const [id, x, z, ry, h, col] of mil) {
          await this.placeAsset(id, x, z, ry, { targetHeight: h, sinkY: 0.35, addCollider: col, useLod: true });
        }
        await this.addLootableProp('loot_mil_rack', 'gear_military_pack', 'Mochila Militar y Equipo (Saquear)', -42, -605, 0.8, 0.9, 'military');
        await this.addCampfire('fire_military', -14, -520, 1.1);
      }

      // 4) Puerto Bolívar Harbor, Bridge & Boats (East)
      if (!this.loadedRegions.has('harbor') && px > 220) {
        this.loadedRegions.add('harbor');
        const port = [
          ['bld_stone_arch_bridge', 540, 180, Math.PI * 0.5, 9.5, false],
          ['coast_apartment_block', 560, 280, -0.4, 16.5, true],
          ['coast_bungalows', 640, 360, -0.7, 7.4, true],
          ['coast_beach_kiosk', 690, 320, 0.3, 4.5, false],
          ['coast_lifeguard_tower', 780, 520, -0.8, 6.2, false],
          ['city_harbour_lighthouse', 960, 580, -1.1, 22.0, true],
          ['port_container_stack', 840, 440, 0.2, 7.2, true],
          ['port_crane', 890, 490, -0.5, 22.0, true],
          ['coast_boat_jetty', 990, 660, -0.6, 4.8, false],
        ];
        for (const [id, x, z, ry, h, col] of port) {
          await this.placeAsset(id, x, z, ry, { targetHeight: h, sinkY: 0.35, addCollider: col, useLod: true });
        }
        const bm1 = await this.placeAsset('mint_coastal_rescue_boat', 1120, 650, 0.8, { targetHeight: 4.0, sinkY: 0.55, yOverride: 0.15 });
        if (bm1) this.bobbingBoats.push({ mesh: bm1, baseY: bm1.position.y, phase: 0.4 });
        const bm2 = await this.placeAsset('veh_amphibious_seaplane', 1070, 560, -0.5, { targetHeight: 4.0, sinkY: 0.55, yOverride: 0.15 });
        if (bm2) this.bobbingBoats.push({ mesh: bm2, baseY: bm2.position.y, phase: 1.7 });
        await this.addLootableProp('loot_harbor_crate', 'ph_barrel_01', 'Barril del Muelle (Agua/Raciones)', 630, 525, 0.0, 1.0, 'civilian');
      }

      // 5) Paraguaná Desert & Wildlife (South-West / Sabana)
      if (!this.loadedRegions.has('paraguana') && px < -220 && pz > 160) {
        this.loadedRegions.add('paraguana');
        for (const [id, x, z, ry, h, col] of [
          ['desert_compound', -580, 490, 0.5, 11.0, true],
          ['desert_radio_mast', -660, 560, 0, 28.0, true],
          ['poi_border_checkpoint', -520, 620, 0.1, 7.0, true],
        ]) {
          await this.placeAsset(id, x, z, ry, { targetHeight: h, sinkY: 0.35, addCollider: col, useLod: true });
        }
      }

      if (!this.loadedRegions.has('wildlife') && Math.hypot(px, pz) > 190) {
        this.loadedRegions.add('wildlife');
        const faunaSpawns = [
          ['animal_horse', 360, -110, 1.65, 16, false],
          ['animal_cow', 420, -145, 1.45, 10, false],
          ['animal_wolf', -380, -220, 0.95, 22, false],
          ['animal_bear', 120, -450, 1.55, 14, false],
          ['animal_andean_condor', 0, -520, 1.2, 65, true],
        ];
        for (const [aid, ax, az, ah, patrolR, flying] of faunaSpawns) {
          const actor = await createWildlifeActor(this.loadModel, aid, ah);
          if (actor) {
            actor.root.position.set(ax, flying ? getTerrainHeight(ax, az) + 28 : getTerrainHeight(ax, az), az);
            this.scene.add(actor.root);
            this.wildlifeActors.push({ ...actor, baseX: ax, baseZ: az, patrolR, flying, phase: Math.random() * 6.28, speed: flying ? 0.35 : 0.18 });
          }
        }
      }
    } finally {
      this._streamingLock = false;
    }
  }

  async syncVehicles(vehiclesList) {
    if (!Array.isArray(vehiclesList)) return;
    for (const v of vehiclesList) {
      if (this.vehicleNodes.has(v.id)) {
        const node = this.vehicleNodes.get(v.id);
        const vy = getTerrainHeight(v.x, v.z);
        node.position.set(v.x, vy + 0.05, v.z);
        node.rotation.y = v.yaw || 0;
        continue;
      }
      const modelMap = {
        suv_4x4: 'veh_suv_4x4',
        pickup: 'veh_pickup_truck',
        city_car: 'veh_classic_car',
        police: 'mint_black_and_white_police_car',
        motorcycle: 'veh_motorcycle_adv',
        bicycle: 'veh_bicycle',
        ambulance: 'veh_ambulance',
        military: 'veh_military_apc',
      };
      const mid = modelMap[v.type] || 'veh_suv_4x4';
      const targetH = v.type === 'bicycle' ? 1.1 : v.type === 'motorcycle' ? 1.25 : v.type === 'military' ? 2.6 : 1.85;
      const vm = await this.placeAsset(mid, v.x, v.z, v.yaw || 0, { targetHeight: targetH, sinkY: 0.04 });
      if (vm) this.vehicleNodes.set(v.id, vm);
    }
  }

  update(dt, time, dayFactor, blackout, camera) {
    for (const f of this.fireBundles) f.update(dt, time);
    for (const b of this.bobbingBoats) {
      b.mesh.position.y = b.baseY + Math.sin(time * 1.4 + b.phase) * 0.24;
      b.mesh.rotation.z = Math.sin(time * 1.1 + b.phase) * 0.045;
      b.mesh.rotation.x = Math.cos(time * 0.9 + b.phase) * 0.03;
    }
    for (const w of this.wildlifeActors) {
      if (w.mixer) w.mixer.update(dt);
      const ang = time * w.speed + w.phase;
      const nx = w.baseX + Math.cos(ang) * w.patrolR;
      const nz = w.baseZ + Math.sin(ang) * w.patrolR;
      const ny = w.flying ? Math.max(18, getTerrainHeight(nx, nz) + 26 + Math.sin(time * 1.3) * 3) : Math.max(0.2, getTerrainHeight(nx, nz));
      w.root.position.set(nx, ny, nz);
      w.root.rotation.y = -ang + Math.PI * 0.5;
    }
    if (camera) {
      for (const lod of this.lodNodes) lod.update(camera);
    }

    const lampOn = !blackout && dayFactor < 0.35;
    const emissiveStr = lampOn ? (1.0 - dayFactor * 2.2) * 2.2 : 0.0;
    const lightStr = lampOn ? (1.0 - dayFactor * 2.2) * 3.5 : 0.0;
    for (const m of this.nightLampMeshes) m.emissiveIntensity = emissiveStr;
    for (const l of this.nightPointLights) l.intensity = lightStr;
  }

  resolveCollision(x, z, radius = 0.48) {
    let rx = x, rz = z;
    for (const c of this.colliders) {
      if (rx > c.minX - radius && rx < c.maxX + radius && rz > c.minZ - radius && rz < c.maxZ + radius) {
        const dxL = Math.abs(rx - (c.minX - radius));
        const dxR = Math.abs((c.maxX + radius) - rx);
        const dzT = Math.abs(rz - (c.minZ - radius));
        const dzB = Math.abs((c.maxZ + radius) - rz);
        const m = Math.min(dxL, dxR, dzT, dzB);
        if (m === dxL) rx = c.minX - radius;
        else if (m === dxR) rx = c.maxX + radius;
        else if (m === dzT) rz = c.minZ - radius;
        else rz = c.maxZ + radius;
      }
    }
    const maxR = 1480;
    const d = Math.hypot(rx, rz);
    if (d > maxR) {
      rx = (rx / d) * maxR;
      rz = (rz / d) * maxR;
    }
    return { x: rx, z: rz };
  }
}
