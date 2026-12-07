import * as THREE from './three.module.min.js';
import { getTerrainHeight, buildPbrMaterialLibrary } from './shaders/island_terrain.js';
import { createRealisticFireBundle } from './shaders/caos_shaders.js';
import { createWildlifeActor } from './character_rig.js';

// ============================================================================
// CAOS ISLAND WORLD BUILDER (LOD + Progressive Region Streaming + Wildlife)
// Builds Nueva Santa Fe, Lomas del Mirador, Paso Andino Military Airfield,
// Puerto Bolivar Harbor & Boats, Bridge, Aviation, Wildlife & PolyHaven Props.
// ============================================================================

export class CaosIslandWorld {
  constructor(scene, loadModelFn, texLoader) {
    this.scene = scene;
    this.loadModel = loadModelFn;
    this.pbr = texLoader ? buildPbrMaterialLibrary(texLoader) : null;
    this.colliders = [];
    this.interactables = [];
    this.fireBundles = [];
    this.bobbingBoats = [];
    this.wildlifeActors = [];
    this.lodNodes = [];
    this.maxDrawDist = 1100;
    this.nightLampMeshes = [];
    this.nightPointLights = [];
    this.vehicleNodes = new Map();
    this.shelterGroup = new THREE.Group();
    this.scene.add(this.shelterGroup);
  }

  setLodDistance(dist) {
    this.maxDrawDist = dist;
  }

  async placeAsset(modelId, x, z, rotY = 0, {
    targetHeight = null, targetSpan = null, sinkY = 0.2,
    addCollider = false, colliderScale = 0.86, yOverride = null, useLod = false, lodDist = 140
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
        c.castShadow = true;
        c.receiveShadow = true;
      }
    });

    if (useLod && bSize.y > 2.0) {
      // Real THREE.LOD: level 0 = full PBR GLB, level 1 = lightweight concrete/brick proxy, level 2 = culled beyond draw distance
      const lod = new THREE.LOD();
      lod.addLevel(clone, 0);
      const proxyMat = this.pbr ? this.pbr.concrete : new THREE.MeshStandardMaterial({ color: 0x4b4f54, roughness: 0.9 });
      const proxy = new THREE.Mesh(
        new THREE.BoxGeometry(Math.max(1, bSize.x * 0.92), Math.max(1, bSize.y * 0.95), Math.max(1, bSize.z * 0.92)),
        proxyMat
      );
      proxy.position.set(0, bSize.y * 0.48 - sinkY, 0);
      lod.addLevel(proxy, lodDist);
      lod.addLevel(new THREE.Object3D(), Math.max(lodDist + 160, this.maxDrawDist));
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
      this.colliders.push({
        minX: x - halfX,
        maxX: x + halfX,
        minZ: z - halfZ,
        maxZ: z + halfZ,
      });
    }

    return holder;
  }

  createStreetLamp(x, z, rotY = 0) {
    const y = getTerrainHeight(x, z);
    const grp = new THREE.Group();
    grp.position.set(x, y, z);
    grp.rotation.y = rotY;

    const poleMat = this.pbr ? this.pbr.metal : new THREE.MeshStandardMaterial({ color: 0x2a2e33, metalness: 0.7, roughness: 0.45 });
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, 6.2, 8), poleMat);
    pole.position.y = 3.1;
    pole.castShadow = true;
    grp.add(pole);

    const arm = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.12, 0.12), poleMat);
    arm.position.set(0.65, 6.1, 0);
    grp.add(arm);

    const bulbMat = new THREE.MeshStandardMaterial({
      color: 0xffd599, emissive: 0xffaa44, emissiveIntensity: 0.0, roughness: 0.2,
    });
    const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.14, 0.26), bulbMat);
    bulb.position.set(1.18, 6.02, 0);
    grp.add(bulb);
    this.nightLampMeshes.push(bulbMat);

    if (this.nightPointLights.length < 14) {
      const pt = new THREE.PointLight(0xffaa44, 0, 26, 1.7);
      pt.position.set(1.18, 5.7, 0);
      grp.add(pt);
      this.nightPointLights.push(pt);
    }

    this.scene.add(grp);
  }

  async addCampfire(id, x, z, scale = 1.0) {
    const y = getTerrainHeight(x, z);
    await this.placeAsset('prop_campfire', x, z, Math.random() * Math.PI, { targetSpan: 1.45 * scale, sinkY: 0.04 });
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
    await this.placeAsset(modelId, x, z, rotY, { targetHeight, sinkY: 0.04 });
    this.interactables.push({
      id, kind: 'loot', label, x, y, z, radius: 2.6, looted: false, lootPool,
    });
  }

  buildPbrArchitecturalHighlights() {
    if (!this.pbr) return;
    // Build a realistic PBR Shelter Kiosk near Plaza Nueva Santa Fe showcasing wood/brick/glass/metal PBR maps
    const px = -24, pz = 14, py = getTerrainHeight(-24, 14);
    const kiosk = new THREE.Group();
    kiosk.position.set(px, py, pz);

    const floor = new THREE.Mesh(new THREE.BoxGeometry(6.5, 0.28, 5.5), this.pbr.cement);
    floor.position.y = 0.14;
    floor.receiveShadow = true;
    kiosk.add(floor);

    const wallBack = new THREE.Mesh(new THREE.BoxGeometry(6.4, 3.0, 0.3), this.pbr.brick);
    wallBack.position.set(0, 1.65, -2.6);
    wallBack.castShadow = true;
    kiosk.add(wallBack);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.2, 5.8), this.pbr.wood);
    roof.position.y = 3.25;
    roof.castShadow = true;
    kiosk.add(roof);

    const glassWindow = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.6, 0.08), this.pbr.glass);
    glassWindow.position.set(1.2, 1.7, 2.5);
    kiosk.add(glassWindow);

    this.scene.add(kiosk);
  }

  async buildFullIsland() {
    // PHASE 1 (IMMEDIATE SPAWN DISTRICT): Nueva Santa Fe Core + Streetlamps + Spawn Props
    const coreCity = [
      ['city_havana_colonial', -36, -38, 0, 14.5, true],
      ['city_bank_main', 38, -36, Math.PI, 15.0, true],
      ['city_shopping_arcade', -38, 36, Math.PI * 0.5, 13.5, true],
      ['mint_domed_government_capitol', 0, -108, 0, 22.0, true],
      ['city_plaza_fountain', 0, 2, 0, 4.2, false],
      ['city_hospital_main', 108, -36, -Math.PI * 0.5, 18.0, true],
      ['mint_abandoned_hospital_building', 108, 38, 0, 19.5, true],
      ['city_hospital_ward', 142, 4, Math.PI, 5.2, false],
      ['mil_prison_block', -108, -38, 0, 13.5, true],
      ['mint_abandoned_school_building', -108, 38, Math.PI * 0.5, 14.0, true],
      ['city_burned_bus', -10, -28, 0.3, 3.4, true],
      ['city_burned_cars', 16, 18, 1.2, 2.0, true],
      ['city_street_barricade', -28, 0, Math.PI * 0.5, 2.2, true],
      ['city_street_barricade', 28, -2, Math.PI * 0.5, 2.2, true],
    ];

    const coreUnique = [...new Set(coreCity.map((c) => c[0]).concat([
      'prop_campfire', 'ph_military_crate', 'ph_barrel_01', 'ph_barrel_stove', 'ph_lantern',
      'ph_wooden_table', 'ph_armchair', 'ph_old_bed', 'ph_bookshelf', 'ph_wooden_bench',
      'prop_wardrobe', 'prop_filing_cabinet', 'poi_hospital_bed', 'poi_bank_deposit_boxes',
      'item_jerry_can', 'gear_military_pack', 'item_canteen', 'prop_bed_timber', 'bld_interior_door',
    ]))];
    for (let i = 0; i < coreUnique.length; i += 8) {
      await Promise.all(coreUnique.slice(i, i + 8).map((id) => this.loadModel(id)));
    }

    this.buildPbrArchitecturalHighlights();

    for (const [id, x, z, ry, h, col] of coreCity) {
      await this.placeAsset(id, x, z, ry, { targetHeight: h, sinkY: 0.35, addCollider: col, useLod: true, lodDist: 210 });
    }

    for (let sx = -144; sx <= 144; sx += 72) {
      for (let sz = -144; sz <= 144; sz += 72) {
        this.createStreetLamp(sx + 8, sz + 8, Math.PI * 0.75);
      }
    }

    // Place PolyHaven CC0 Furniture & Survival Props in Core Plaza & Shelters
    await this.placeAsset('ph_wooden_bench', -8, 12, 0.2, { targetHeight: 0.95, sinkY: 0.04 });
    await this.placeAsset('ph_wooden_bench', 8, 12, -0.2, { targetHeight: 0.95, sinkY: 0.04 });
    await this.placeAsset('ph_barrel_stove', -19, 10, 0, { targetHeight: 1.35, sinkY: 0.04 });
    await this.placeAsset('ph_lantern', -21, 14.5, 0, { targetHeight: 0.45, sinkY: 0.02 });
    await this.placeAsset('ph_wooden_table', -25, 13, 0, { targetHeight: 0.8, sinkY: 0.04 });
    await this.placeAsset('ph_armchair', -25, 15.2, Math.PI, { targetHeight: 1.0, sinkY: 0.04 });
    await this.placeAsset('ph_bookshelf', -27, 13, Math.PI * 0.5, { targetHeight: 2.0, sinkY: 0.04 });
    await this.placeAsset('ph_old_bed', -22, 12, 1.5, { targetHeight: 0.95, sinkY: 0.05 });

    // Campfires & Interactive Loot/Doors
    await this.addCampfire('fire_plaza', -10, 14, 1.15);
    await this.addLootableProp('loot_plaza_crate', 'ph_military_crate', 'Caja Militar de Suministros (Saquear)', -20, 24, 0.4, 0.95, 'civilian');
    await this.addLootableProp('loot_police_armory', 'prop_filing_cabinet', 'Archivador de Comisaría (Armas/Munición)', -92, -26, 0.0, 1.6, 'police');
    await this.addLootableProp('loot_hosp_meds', 'poi_hospital_bed', 'Camilla Médica (Botiquines/Antibióticos)', 136, 12, 0.5, 1.2, 'medical');
    await this.addLootableProp('loot_bank_vault', 'poi_bank_deposit_boxes', 'Cajas del Banco (Recursos/Provisiones)', 30, -24, 0.0, 2.1, 'civilian');
    await this.addLootableProp('loot_gas_fuel', 'item_jerry_can', 'Bidón de Gasolina 20L (Recoger)', -172, -92, 0.3, 0.65, 'fuel');
    await this.addLootableProp('loot_mil_rack', 'gear_military_pack', 'Mochila Militar y Equipo (Saquear)', -42, -605, 0.8, 0.9, 'military');
    await this.addLootableProp('loot_harbor_crate', 'ph_barrel_01', 'Barril del Muelle (Agua/Raciones)', 630, 525, 0.0, 1.05, 'civilian');
    this.interactables.push({ id: 'bed_plaza_shelter', kind: 'bed', label: 'Cama de Refugio (Dormir/Recuperar Energía)', x: -22, y: getTerrainHeight(-22, 12), z: 12, radius: 2.5 });

    const doors = [
      ['door_shelter_1', -26, 16, 0],
      ['door_hosp_1', 128, 2, Math.PI * 0.5],
      ['door_police_1', -96, -18, 0],
    ];
    for (const [did, dx, dz, dry] of doors) {
      const dm = await this.placeAsset('bld_interior_door', dx, dz, dry, { targetHeight: 2.35, sinkY: 0.04 });
      if (dm) {
        this.interactables.push({
          id: did, kind: 'door', label: 'Abrir / Cerrar Puerta', x: dx, y: getTerrainHeight(dx, dz), z: dz,
          radius: 2.6, open: false, baseRotY: dry, mesh: dm,
        });
      }
    }

    // PHASE 2 (PROGRESSIVE STREAMING OF OUTER DISTRICTS, AVIATION, BRIDGE & WILDLIFE)
    // Runs asynchronously right after core city loads so entry is instant & memory ramps smoothly!
    this._streamOuterIslandRegions();
  }

  async _streamOuterIslandRegions() {
    const outerStructs = [
      // Outer Downtown
      ['city_bank_corner', -108, -108, 0, 13.0, true],
      ['mint_brick_fire_station', 108, -108, Math.PI, 13.0, true],
      ['city_apartment_block', -36, 108, 0, 19.0, true],
      ['city_ruined_apartment', 36, 108, Math.PI, 18.0, true],
      ['mint_brick_apartment_building', 180, -36, -Math.PI * 0.5, 21.0, true],
      ['mint_soviet_panel_apartment_block', 180, 36, Math.PI, 24.0, true],
      ['mint_city_block_corner_building', -180, -36, 0, 18.5, true],
      ['mint_downtown_storefront_row', -180, 36, Math.PI * 0.5, 11.5, true],
      ['mint_apartment_tower_block', 36, -180, 0, 27.0, true],
      ['city_havana_townhouse', -36, -180, Math.PI, 11.0, true],
      ['city_shopfront_row', 108, 108, 0, 10.5, true],
      ['city_general_store', -108, 108, Math.PI, 9.5, true],
      ['mint_abandoned_factory_building', 180, -108, 0, 16.0, true],
      ['mint_abandoned_warehouse_building', 180, 108, Math.PI * 0.5, 13.5, true],
      ['mint_abandoned_gas_station', -180, -108, 0, 8.5, true],
      ['mint_abandoned_apartment_building', -180, 108, Math.PI, 16.0, true],
      ['city_bus_shelter', -22, 62, 0, 3.2, false],
      ['city_bus_shelter', 52, -62, Math.PI, 3.2, false],
      // Lomas del Mirador
      ['house_colonial', -390, -40, 0.2, 9.2, true],
      ['house_duplex', -450, 35, -0.4, 8.8, true],
      ['house_brownstone', -410, 110, 1.5, 12.0, true],
      ['mint_abandoned_house', -510, -70, 0.8, 8.5, true],
      ['city_havana_townhouse', -530, 70, 2.1, 10.5, true],
      ['house_colonial', -590, -10, 0.1, 9.0, true],
      ['mint_abandoned_house', -620, 120, -1.2, 8.2, true],
      // Paso Andino Military Airfield + Waterfall + Aviation!
      ['mil_checkpoint', 0, -480, 0, 7.5, true],
      ['mil_barracks', -55, -620, 0.2, 11.0, true],
      ['mil_hangar', 65, -640, -Math.PI * 0.5, 13.5, true],
      ['mil_control_tower', 110, -700, 0, 20.0, true],
      ['mil_helipad', -10, -710, 0, 3.2, false],
      ['veh_attack_helicopter', -10, -710, 0.4, 4.2, true],
      ['veh_air_ambulance_helicopter', 138, -58, -0.6, 4.0, true],
      ['veh_cargo_plane', 25, -695, 0.2, 7.5, true],
      ['mil_motor_pool', -85, -720, 0.5, 9.0, true],
      ['mil_guard_tower', -110, -560, 0, 12.5, true],
      ['mil_guard_tower', 110, -560, 0, 12.5, true],
      ['nat_island_waterfall', 220, -720, -0.6, 36.0, false],
      ['jungle_stilt_hut', 180, -490, 0.4, 7.5, true],
      // Puerto Bolívar Harbor, Seaplane, Bridge & Coast
      ['bld_stone_arch_bridge', 540, 180, Math.PI * 0.5, 9.5, false],
      ['coast_apartment_block', 560, 280, -0.4, 17.0, true],
      ['house_beach', 640, 360, -0.7, 8.4, true],
      ['mint_beach_house_on_stilts', 720, 440, -0.5, 8.2, true],
      ['coast_beach_kiosk', 690, 320, 0.3, 4.5, false],
      ['coast_lifeguard_tower', 780, 520, -0.8, 6.2, false],
      ['city_harbour_lighthouse', 960, 580, -1.1, 22.0, true],
      ['port_container_stack', 840, 440, 0.2, 7.2, true],
      ['port_crane', 890, 490, -0.5, 22.0, true],
      ['coast_boat_jetty', 990, 660, -0.6, 4.8, false],
      ['coast_bungalows', 860, 740, -0.4, 7.4, false],
      ['coast_beach_camp', 610, 540, 0.6, 5.2, false],
      // Sabana & Dunas de Paraguaná
      ['house_farmhouse', 480, -160, 0.3, 9.0, true],
      ['mint_abandoned_mansion', 560, -280, 1.2, 14.5, true],
      ['mint_abandoned_cabin', 420, -40, -0.4, 6.8, true],
      ['jungle_river_dock', 540, 165, 0.2, 5.2, false],
      ['desert_compound', -580, 490, 0.5, 11.0, true],
      ['desert_radio_mast', -660, 560, 0, 28.0, true],
      ['mint_abandoned_gas_station', -420, 380, 0.8, 8.4, true],
      ['poi_border_checkpoint', -520, 620, 0.1, 7.0, true],
    ];

    const uOuter = [...new Set(outerStructs.map((s) => s[0]).concat([
      'mint_coastal_rescue_boat', 'mint_center_console_fishing_boat', 'mint_aluminum_jon_boat',
      'veh_amphibious_seaplane', 'mint_coconut_palm_tree', 'mint_royal_palm_tree', 'mint_palm_tree_cluster',
      'mint_jungle_rainforest_tree', 'mint_banyan_tree', 'mint_mahogany_tree', 'mint_mangrove_tree',
      'nat_cliff_face', 'ph_coast_rocks', 'animal_horse', 'animal_deer', 'animal_wolf', 'animal_bear', 'animal_cow', 'animal_andean_condor',
    ]))];
    for (let i = 0; i < uOuter.length; i += 6) {
      await Promise.all(uOuter.slice(i, i + 6).map((id) => this.loadModel(id)));
    }
    for (const [id, x, z, ry, h, col] of outerStructs) {
      await this.placeAsset(id, x, z, ry, { targetHeight: h, sinkY: 0.35, addCollider: col, useLod: true, lodDist: 230 });
    }

    // Harbor boats & amphibious seaplane floating on Gerstner waves
    const boatSpawns = [
      ['mint_coastal_rescue_boat', 1150, 660, 0.8, 4.2],
      ['mint_center_console_fishing_boat', 1190, 520, 2.2, 3.6],
      ['mint_aluminum_jon_boat', 940, 860, 1.4, 1.8],
      ['veh_amphibious_seaplane', 1090, 560, -0.5, 4.2],
      ['mint_coastal_rescue_boat', -1120, 680, -0.7, 4.2],
      ['mint_center_console_fishing_boat', 220, 1290, 0.3, 3.6],
    ];
    for (const [bid, bx, bz, bry, bh] of boatSpawns) {
      const bm = await this.placeAsset(bid, bx, bz, bry, { targetHeight: bh, sinkY: 0.55, yOverride: 0.15 });
      if (bm) this.bobbingBoats.push({ mesh: bm, baseY: bm.position.y, phase: Math.random() * Math.PI * 2 });
    }

    // Coastal palms, rainforest trees, PolyHaven coastal rocks & cliffs
    const palmIds = ['mint_coconut_palm_tree', 'mint_royal_palm_tree', 'mint_palm_tree_cluster'];
    const jungleIds = ['mint_jungle_rainforest_tree', 'mint_banyan_tree', 'mint_mahogany_tree', 'mint_mangrove_tree'];
    for (let i = 0; i < 64; i++) {
      const ang = (i / 64) * Math.PI * 2 + (i % 3) * 0.04;
      const rad = 960 + ((i * 73) % 210);
      const px = Math.cos(ang) * rad, pz = Math.sin(ang) * rad;
      const py = getTerrainHeight(px, pz);
      if (py > 1.6 && py < 18) {
        await this.placeAsset(palmIds[i % palmIds.length], px, pz, ang, { targetHeight: 11 + (i % 5) * 1.8, sinkY: 0.45, useLod: true, lodDist: 170 });
      }
    }
    for (let i = 0; i < 86; i++) {
      const ang = i * 2.39996;
      const rad = 330 + Math.sqrt(i / 86) * 760;
      const tx = Math.cos(ang) * rad, tz = Math.sin(ang) * rad;
      if ((Math.abs(tx) < 280 && Math.abs(tz) < 260) || (tx < -420 && tz > 340)) continue;
      const ty = getTerrainHeight(tx, tz);
      if (ty > 3.2 && ty < 58) {
        await this.placeAsset(jungleIds[i % jungleIds.length], tx, tz, ang, { targetHeight: 13 + (i % 6) * 2.1, sinkY: 0.5, useLod: true, lodDist: 185 });
      }
    }
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2;
      const cx = Math.cos(ang) * 1240, cz = Math.sin(ang) * 1240;
      if (getTerrainHeight(cx, cz) > -2) {
        await this.placeAsset(i % 2 === 0 ? 'nat_cliff_face' : 'ph_coast_rocks', cx, cz, ang + Math.PI, { targetHeight: i % 2 === 0 ? 14.0 : 5.5, sinkY: 1.2 });
      }
    }

    // Outer region campfires
    for (const [fid, fx, fz, fs] of [['fire_hospital', 124, 14, 1.0], ['fire_lomas', -430, 18, 1.0], ['fire_military', -14, -520, 1.2], ['fire_harbor', 625, 520, 1.1], ['fire_desert', -560, 470, 1.0]]) {
      await this.addCampfire(fid, fx, fz, fs);
    }

    // Wildlife across Sabana, Forest & Andean Peaks (100% real CC0/CC-BY 3D models!)
    const faunaSpawns = [
      ['animal_horse', 460, -110, 1.65, 16, false],
      ['animal_cow', 510, -145, 1.45, 10, false],
      ['animal_deer', 390, -240, 1.35, 18, false],
      ['animal_deer', -395, -180, 1.35, 16, false],
      ['animal_wolf', -460, -290, 0.95, 22, false],
      ['animal_wolf', 360, 90, 0.95, 22, false],
      ['animal_bear', 120, -490, 1.55, 14, false],
      ['animal_andean_condor', 0, -560, 1.2, 65, true],
      ['animal_andean_condor', 680, 420, 1.2, 55, true],
    ];
    for (const [aid, ax, az, ah, patrolR, flying] of faunaSpawns) {
      const actor = await createWildlifeActor(this.loadModel, aid, ah);
      if (actor) {
        actor.root.position.set(ax, flying ? getTerrainHeight(ax, az) + 28 : getTerrainHeight(ax, az), az);
        this.scene.add(actor.root);
        this.wildlifeActors.push({
          ...actor, baseX: ax, baseZ: az, patrolR, flying, phase: Math.random() * Math.PI * 2, speed: flying ? 0.35 : 0.18,
        });
      }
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
        suv_4x4: 'mint_armored_black_suv',
        pickup: 'mint_1980s_square_body_pickup',
        city_car: 'veh_classic_car',
        police: 'mint_black_and_white_police_car',
        motorcycle: 'veh_motorcycle_adv',
        bicycle: 'veh_bicycle',
        ambulance: 'mint_box_ambulance_truck',
        military: 'mint_army_cargo_truck',
      };
      const mid = modelMap[v.type] || 'veh_suv_4x4';
      const targetH = v.type === 'bicycle' ? 1.1 : v.type === 'motorcycle' ? 1.25 : v.type === 'military' ? 2.9 : 1.95;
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
