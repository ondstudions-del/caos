import * as THREE from './three.module.min.js';
import { getTerrainHeight } from './shaders/island_terrain.js';
import { createRealisticFireBundle } from './shaders/caos_shaders.js';

// ============================================================================
// CAOS ISLAND WORLD BUILDER — OND-S
// Builds Nueva Santa Fe Coastal City, Lomas del Mirador Barrio, Paso Andino
// Military Base, Puerto Bolivar Harbor & Boats, Sabana & Paraguana Desert.
// ============================================================================

export class CaosIslandWorld {
  constructor(scene, loadModelFn) {
    this.scene = scene;
    this.loadModel = loadModelFn;
    this.colliders = [];      // { x, z, radius } or { minX, maxX, minZ, maxZ }
    this.interactables = [];  // doors, lootables, beds, campfires, barricades
    this.fireBundles = [];
    this.bobbingBoats = [];
    this.nightLampMeshes = [];
    this.nightPointLights = [];
    this.vehicleNodes = new Map();
    this.shelterGroup = new THREE.Group();
    this.scene.add(this.shelterGroup);
  }

  async placeAsset(modelId, x, z, rotY = 0, { targetHeight = null, targetSpan = null, sinkY = 0.2, addCollider = false, colliderScale = 0.86, yOverride = null } = {}) {
    const entry = await this.loadModel(modelId);
    if (!entry) return null;

    const clone = entry.scene.clone(true);
    clone.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(clone);
    const size = new THREE.Vector3();
    box.getSize(size);

    let s = 1.0;
    if (targetHeight && size.y > 0.05) {
      s = targetHeight / size.y;
    } else if (targetSpan && Math.max(size.x, size.z) > 0.05) {
      s = targetSpan / Math.max(size.x, size.z);
    }
    clone.scale.multiplyScalar(s);
    clone.updateMatrixWorld(true);

    const b2 = new THREE.Box3().setFromObject(clone);
    const center = new THREE.Vector3();
    b2.getCenter(center);

    const groundY = yOverride !== null ? yOverride : getTerrainHeight(x, z);
    const holder = new THREE.Group();
    clone.position.set(-center.x, -b2.min.y - sinkY, -center.z);
    holder.position.set(x, groundY, z);
    holder.rotation.y = rotY;
    holder.add(clone);

    clone.traverse((c) => {
      if (c.isMesh) {
        c.castShadow = true;
        c.receiveShadow = true;
      }
    });

    this.scene.add(holder);

    if (addCollider) {
      holder.updateMatrixWorld(true);
      const fb = new THREE.Box3().setFromObject(holder);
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

    const poleMat = new THREE.MeshStandardMaterial({ color: 0x2a2e33, metalness: 0.7, roughness: 0.45 });
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, 6.2, 8), poleMat);
    pole.position.y = 3.1;
    pole.castShadow = true;
    grp.add(pole);

    const arm = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.12, 0.12), poleMat);
    arm.position.set(0.65, 6.1, 0);
    grp.add(arm);

    const bulbMat = new THREE.MeshStandardMaterial({
      color: 0xffd599,
      emissive: 0xffaa44,
      emissiveIntensity: 0.0,
      roughness: 0.2,
    });
    const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.14, 0.26), bulbMat);
    bulb.position.set(1.18, 6.02, 0);
    grp.add(bulb);
    this.nightLampMeshes.push(bulbMat);

    // Keep shadowless PointLights selective for performance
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
      id,
      kind: 'campfire',
      label: 'Fogata (Calentarse / Cocinar / Descansar)',
      x,
      y,
      z,
      radius: 3.2,
    });
  }

  async addLootableProp(id, modelId, label, x, z, rotY, targetHeight, lootPool) {
    const y = getTerrainHeight(x, z);
    await this.placeAsset(modelId, x, z, rotY, { targetHeight, sinkY: 0.04 });
    this.interactables.push({
      id,
      kind: 'loot',
      label,
      x,
      y,
      z,
      radius: 2.6,
      looted: false,
      lootPool,
    });
  }

  async buildFullIsland() {
    // 1. NUEVA SANTA FE — COASTAL CAPITAL CITY (-250..250, -220..220)
    // Organized cleanly into city blocks separated by paved 72m avenues!
    const cityBuildings = [
      // Civic & Downtown Core (Central Block)
      ['city_havana_colonial', -36, -38, 0, 14.5, true],
      ['city_bank_main', 38, -36, Math.PI, 15.0, true],
      ['city_shopping_arcade', -38, 36, Math.PI * 0.5, 13.5, true],
      ['mint_domed_government_capitol', 0, -108, 0, 22.0, true],
      ['city_plaza_fountain', 0, 2, 0, 4.2, false],

      // Hospital District (East Downtown)
      ['city_hospital_main', 108, -36, -Math.PI * 0.5, 18.0, true],
      ['mint_abandoned_hospital_building', 108, 38, 0, 19.5, true],
      ['city_hospital_ward', 142, 4, Math.PI, 5.2, false],

      // Police / Prison & University District (North & West Downtown)
      ['mil_prison_block', -108, -38, 0, 13.5, true],
      ['mint_abandoned_school_building', -108, 38, Math.PI * 0.5, 14.0, true],
      ['city_bank_corner', -108, -108, 0, 13.0, true],
      ['mint_brick_fire_station', 108, -108, Math.PI, 13.0, true],

      // Dense Urban Apartment Blocks & Commercial Storefronts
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
    ];

    // City wreckage, barricades & abandoned buses along roads
    const cityStreetClutter = [
      ['city_burned_bus', -10, -28, 0.3, 3.4, true],
      ['city_burned_cars', 16, 18, 1.2, 2.0, true],
      ['city_street_barricade', -28, 0, Math.PI * 0.5, 2.2, true],
      ['city_street_barricade', 28, -2, Math.PI * 0.5, 2.2, true],
      ['city_bus_shelter', -22, 62, 0, 3.2, false],
      ['city_bus_shelter', 52, -62, Math.PI, 3.2, false],
    ];

    // Streetlamps along main downtown intersections
    for (let sx = -144; sx <= 144; sx += 72) {
      for (let sz = -144; sz <= 144; sz += 72) {
        this.createStreetLamp(sx + 8, sz + 8, Math.PI * 0.75);
      }
    }

    // 2. LOMAS DEL MIRADOR — HILLSIDE BARRIO COLONIAL HOUSES (-420..-680)
    const barrioHouses = [
      ['house_colonial', -390, -40, 0.2, 9.2, true],
      ['house_duplex', -450, 35, -0.4, 8.8, true],
      ['house_brownstone', -410, 110, 1.5, 12.0, true],
      ['mint_abandoned_house', -510, -70, 0.8, 8.5, true],
      ['city_havana_townhouse', -530, 70, 2.1, 10.5, true],
      ['house_colonial', -590, -10, 0.1, 9.0, true],
      ['mint_abandoned_house', -620, 120, -1.2, 8.2, true],
    ];

    // 3. PASO ANDINO LA CUMBRE — MILITARY BASE & WATERFALL (North z = -540..-860)
    const mountainMilitary = [
      ['mil_checkpoint', 0, -480, 0, 7.5, true],
      ['mil_barracks', -55, -620, 0.2, 11.0, true],
      ['mil_hangar', 65, -640, -Math.PI * 0.5, 13.5, true],
      ['mil_control_tower', 110, -700, 0, 20.0, true],
      ['mil_helipad', -10, -710, 0, 3.2, false],
      ['mil_motor_pool', -85, -720, 0.5, 9.0, true],
      ['mil_guard_tower', -110, -560, 0, 12.5, true],
      ['mil_guard_tower', 110, -560, 0, 12.5, true],
      ['nat_island_waterfall', 220, -720, -0.6, 36.0, false],
      ['jungle_stilt_hut', 180, -490, 0.4, 7.5, true],
    ];

    // 4. PUERTO BOLÍVAR — BEACHFRONT, HARBOR, LIGHTHOUSE & BOATS (East-South x = 580..1120, z = 240..780)
    const harborCoast = [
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
    ];

    // 5. SABANA DEL ORINOCO & DUNAS DE PARAGUANÁ
    const ruralAndDesert = [
      ['house_farmhouse', 480, -160, 0.3, 9.0, true],
      ['mint_abandoned_mansion', 560, -280, 1.2, 14.5, true],
      ['mint_abandoned_cabin', 420, -40, -0.4, 6.8, true],
      ['jungle_river_dock', 540, 165, 0.2, 5.2, false],
      ['desert_compound', -580, 490, 0.5, 11.0, true],
      ['desert_radio_mast', -660, 560, 0, 28.0, true],
      ['mint_abandoned_gas_station', -420, 380, 0.8, 8.4, true],
      ['poi_border_checkpoint', -520, 620, 0.1, 7.0, true],
    ];

    // Preload all unique architectural & natural GLBs in parallel batches for fast island startup
    const allStructs = [
      ...cityBuildings,
      ...cityStreetClutter,
      ...barrioHouses,
      ...mountainMilitary,
      ...harborCoast,
      ...ruralAndDesert,
    ];
    const uniqueIds = [...new Set([
      ...allStructs.map((s) => s[0]),
      'mint_coastal_rescue_boat', 'mint_center_console_fishing_boat', 'mint_aluminum_jon_boat',
      'mint_coconut_palm_tree', 'mint_royal_palm_tree', 'mint_palm_tree_cluster',
      'mint_jungle_rainforest_tree', 'mint_banyan_tree', 'mint_mahogany_tree', 'mint_mangrove_tree',
      'nat_cliff_face', 'prop_campfire', 'prop_wardrobe', 'prop_filing_cabinet',
      'poi_hospital_bed', 'poi_bank_deposit_boxes', 'item_jerry_can', 'gear_military_pack',
      'item_canteen', 'prop_bed_timber', 'bld_interior_door',
    ])];
    for (let i = 0; i < uniqueIds.length; i += 8) {
      await Promise.all(uniqueIds.slice(i, i + 8).map((id) => this.loadModel(id)));
    }
    for (const [id, x, z, ry, h, col] of allStructs) {
      await this.placeAsset(id, x, z, ry, { targetHeight: h, sinkY: 0.35, addCollider: col });
    }

    // 6. OCEAN BOATS BOBBING IN THE HARBOR & AROUND COASTLINE
    const boatSpawns = [
      ['mint_coastal_rescue_boat', 1150, 660, 0.8, 4.2],
      ['mint_center_console_fishing_boat', 1190, 520, 2.2, 3.6],
      ['mint_aluminum_jon_boat', 940, 860, 1.4, 1.8],
      ['mint_coastal_rescue_boat', -1120, 680, -0.7, 4.2],
      ['mint_center_console_fishing_boat', 220, 1290, 0.3, 3.6],
    ];
    for (const [bid, bx, bz, bry, bh] of boatSpawns) {
      const bm = await this.placeAsset(bid, bx, bz, bry, { targetHeight: bh, sinkY: 0.55, yOverride: 0.15 });
      if (bm) {
        this.bobbingBoats.push({ mesh: bm, baseY: bm.position.y, phase: Math.random() * Math.PI * 2 });
      }
    }

    // 7. NATURAL FOREST, COCONUT PALMS ALONG COAST & CLIFF FORMATIONS
    const palmIds = ['mint_coconut_palm_tree', 'mint_royal_palm_tree', 'mint_palm_tree_cluster'];
    const jungleIds = ['mint_jungle_rainforest_tree', 'mint_banyan_tree', 'mint_mahogany_tree', 'mint_mangrove_tree'];

    // Ring of realistic coconut palms along sandy coastal rim
    for (let i = 0; i < 64; i++) {
      const ang = (i / 64) * Math.PI * 2 + (i % 3) * 0.04;
      const rad = 960 + ((i * 73) % 210);
      const px = Math.cos(ang) * rad;
      const pz = Math.sin(ang) * rad;
      const py = getTerrainHeight(px, pz);
      if (py > 1.6 && py < 18) {
        const pid = palmIds[i % palmIds.length];
        await this.placeAsset(pid, px, pz, ang, { targetHeight: 11 + (i % 5) * 1.8, sinkY: 0.45 });
      }
    }

    // Lush rainforest / Andean trees across countryside, hills & riverbanks
    for (let i = 0; i < 86; i++) {
      const ang = (i * 2.39996); // Golden angle distribution across island
      const rad = 330 + Math.sqrt(i / 86) * 760;
      const tx = Math.cos(ang) * rad;
      const tz = Math.sin(ang) * rad;
      // Avoid placing trees inside city core or desert center
      if (Math.abs(tx) < 280 && Math.abs(tz) < 260) continue;
      if (tx < -420 && tz > 340) continue;
      const ty = getTerrainHeight(tx, tz);
      if (ty > 3.2 && ty < 58) {
        const jid = jungleIds[i % jungleIds.length];
        await this.placeAsset(jid, tx, tz, ang, { targetHeight: 13 + (i % 6) * 2.1, sinkY: 0.5 });
      }
    }

    // Coastal rocky cliffs
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2;
      const cx = Math.cos(ang) * 1240;
      const cz = Math.sin(ang) * 1240;
      if (getTerrainHeight(cx, cz) > -2) {
        await this.placeAsset('nat_cliff_face', cx, cz, ang + Math.PI, { targetHeight: 14.0, sinkY: 1.5 });
      }
    }

    // 8. REALISTIC CAMPFIRES WITH VOLUMETRIC SHADER FIRE + INTERACTIVE SHELTER PROPS & LOOT
    const campfires = [
      ['fire_plaza', -10, 14, 1.15],
      ['fire_hospital', 124, 14, 1.0],
      ['fire_lomas', -430, 18, 1.0],
      ['fire_military', -14, -520, 1.2],
      ['fire_harbor', 625, 520, 1.1],
      ['fire_desert', -560, 470, 1.0],
    ];
    for (const [fid, fx, fz, fs] of campfires) {
      await this.addCampfire(fid, fx, fz, fs);
    }

    // Interactive Doors, Beds & Lootable Crates/Cabinets around Spawn, Hospital, Police, Harbor & Base
    const lootSpots = [
      ['loot_plaza_crate', 'prop_wardrobe', 'Armario de Suministros (Saquear)', -20, 24, 0.4, 2.0, 'civilian'],
      ['loot_police_armory', 'prop_filing_cabinet', 'Archivador de Comisaría (Armas/Munición)', -92, -26, 0.0, 1.6, 'police'],
      ['loot_hosp_meds', 'poi_hospital_bed', 'Camilla Médica (Botiquines/Antibióticos)', 136, 12, 0.5, 1.2, 'medical'],
      ['loot_bank_vault', 'poi_bank_deposit_boxes', 'Cajas del Banco (Recursos/Provisiones)', 30, -24, 0.0, 2.1, 'civilian'],
      ['loot_gas_fuel', 'item_jerry_can', 'Bidón de Gasolina 20L (Recoger)', -172, -92, 0.3, 0.65, 'fuel'],
      ['loot_mil_rack', 'gear_military_pack', 'Mochila Militar y Equipo (Saquear)', -42, -605, 0.8, 0.9, 'military'],
      ['loot_harbor_crate', 'item_canteen', 'Provisiones del Muelle (Agua/Raciones)', 630, 525, 0.0, 0.55, 'civilian'],
      ['bed_plaza_shelter', 'prop_bed_timber', 'Cama de Refugio (Dormir/Recuperar Energía)', -22, 12, 1.5, 0.95, 'bed'],
    ];
    for (const [lid, mid, lbl, lx, lz, lry, lh, pool] of lootSpots) {
      if (pool === 'bed') {
        await this.placeAsset(mid, lx, lz, lry, { targetHeight: lh, sinkY: 0.05 });
        this.interactables.push({ id: lid, kind: 'bed', label: lbl, x: lx, y: getTerrainHeight(lx, lz), z: lz, radius: 2.5 });
      } else {
        await this.addLootableProp(lid, mid, lbl, lx, lz, lry, lh, pool);
      }
    }

    // Swinging Hinged Doors near player starting safe zone & hospital
    const doors = [
      ['door_shelter_1', -26, 16, 0],
      ['door_hosp_1', 128, 2, Math.PI * 0.5],
      ['door_police_1', -96, -18, 0],
    ];
    for (const [did, dx, dz, dry] of doors) {
      const dm = await this.placeAsset('bld_interior_door', dx, dz, dry, { targetHeight: 2.35, sinkY: 0.04 });
      if (dm) {
        this.interactables.push({
          id: did,
          kind: 'door',
          label: 'Abrir / Cerrar Puerta',
          x: dx,
          y: getTerrainHeight(dx, dz),
          z: dz,
          radius: 2.6,
          open: false,
          baseRotY: dry,
          mesh: dm,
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
      if (vm) {
        this.vehicleNodes.set(v.id, vm);
      }
    }
  }

  async syncShelters(structuresList) {
    while (this.shelterGroup.children.length > 0) {
      this.shelterGroup.remove(this.shelterGroup.children[0]);
    }
    if (!Array.isArray(structuresList)) return;
    for (const st of structuresList) {
      const mId =
        st.type === 'barricade' ? 'city_street_barricade' :
        st.type === 'door' ? 'bld_armoured_door' :
        st.type === 'bed' ? 'prop_bed_timber' :
        'prop_shelter_foundation';
      const entry = await this.loadModel(mId);
      if (!entry) continue;
      const clone = entry.scene.clone(true);
      const y = getTerrainHeight(st.x, st.z);
      clone.position.set(st.x, y, st.z);
      clone.rotation.y = st.yaw || 0;
      this.shelterGroup.add(clone);
    }
  }

  update(dt, time, dayFactor, blackout) {
    for (const f of this.fireBundles) {
      f.update(dt, time);
    }
    for (const b of this.bobbingBoats) {
      b.mesh.position.y = b.baseY + Math.sin(time * 1.4 + b.phase) * 0.24;
      b.mesh.rotation.z = Math.sin(time * 1.1 + b.phase) * 0.045;
      b.mesh.rotation.x = Math.cos(time * 0.9 + b.phase) * 0.03;
    }
    // Streetlamps illuminate when night falls unless city is in blackout
    const lampOn = !blackout && dayFactor < 0.35;
    const emissiveStr = lampOn ? (1.0 - dayFactor * 2.2) * 2.2 : 0.0;
    const lightStr = lampOn ? (1.0 - dayFactor * 2.2) * 3.5 : 0.0;
    for (const m of this.nightLampMeshes) m.emissiveIntensity = emissiveStr;
    for (const l of this.nightPointLights) l.intensity = lightStr;
  }

  resolveCollision(x, z, radius = 0.48) {
    let rx = x;
    let rz = z;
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
    // Keep within outer ocean swimming boundary
    const maxR = 1480;
    const d = Math.hypot(rx, rz);
    if (d > maxR) {
      rx = (rx / d) * maxR;
      rz = (rz / d) * maxR;
    }
    return { x: rx, z: rz };
  }
}
