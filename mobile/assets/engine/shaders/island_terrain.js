import * as THREE from '../three.module.min.js';

// ============================================================================
// CAOS ISLAND TERRAIN & 14-MATERIAL PBR TEXTURE LIBRARY — OND-S
// 3,200 m x 3,200 m Island surrounded by Caribbean ocean + full PBR maps
// (Albedo, Normal, Roughness, Metallic, AO, Displacement) served locally.
// ============================================================================

export function isOnAsphaltRoad(x, z) {
  const inCityX = x >= -290 && x <= 290;
  const inCityZ = z >= -260 && z <= 260;
  if (inCityX && inCityZ) {
    const gridA = Math.abs(((x + 360) % 72) - 36) < 6.0;
    const gridB = Math.abs(((z + 360) % 72) - 36) < 6.0;
    if (gridA || gridB) return true;
  }
  const r = Math.hypot(x, z);
  if (r > 750 && r < 766 && z > -780 && z < 780) return true;
  if (Math.abs(x) < 6.8 && z > -920 && z < 980) return true;
  if (Math.abs(z) < 6.8 && x > -950 && x < 980) return true;
  return false;
}

export function getTerrainHeight(x, z) {
  const dist = Math.hypot(x, z);
  const angle = Math.atan2(z, x);

  const coastWarp =
    140 * Math.sin(angle * 3.0 + 0.6) +
    85 * Math.cos(angle * 5.0 - 1.1) +
    45 * Math.sin(angle * 8.0);
  const islandRadius = 1240 + coastWarp;

  if (dist > islandRadius + 120) return -16.0;

  const coastT = THREE.MathUtils.smoothstep(islandRadius - dist, -90, 220);

  const rolling =
    11.5 * Math.sin(x * 0.0042) * Math.cos(z * 0.0045) +
    5.8 * Math.sin(x * 0.011 + 1.3) * Math.sin(z * 0.010 - 0.5) +
    2.1 * Math.cos(x * 0.026 + z * 0.021);

  let h = 4.2 + Math.max(0, rolling + 4.5);

  if (z < -320) {
    const northStrength = THREE.MathUtils.smoothstep(-z, 320, 980);
    const peaks =
      68.0 * Math.abs(Math.sin(x * 0.0038 + 0.4) * Math.cos(z * 0.0041)) +
      26.0 * Math.sin(x * 0.012 - z * 0.009);
    h += northStrength * Math.max(0, peaks);
  }

  if (x < -280 && Math.abs(z) < 420) {
    const hillStr = THREE.MathUtils.smoothstep(-x, 280, 760) * (1.0 - THREE.MathUtils.smoothstep(Math.abs(z), 220, 440));
    h += hillStr * 24.0;
  }

  const riverCenterZ = 180 + Math.sin(x * 0.005) * 90;
  if (x > 310 && x < 1260 && Math.abs(z - riverCenterZ) < 38) {
    const rDep = 1.0 - Math.abs(z - riverCenterZ) / 38;
    h -= rDep * 7.5;
  }

  const cityMaskX = 1.0 - THREE.MathUtils.smoothstep(Math.abs(x), 260, 360);
  const cityMaskZ = 1.0 - THREE.MathUtils.smoothstep(Math.abs(z), 240, 340);
  h = THREE.MathUtils.lerp(h, 3.6, cityMaskX * cityMaskZ);

  if (isOnAsphaltRoad(x, z)) {
    const roadTarget = Math.max(3.6, h * 0.92);
    h = THREE.MathUtils.lerp(h, roadTarget, 0.55);
  }

  return THREE.MathUtils.lerp(-15.0, h, coastT);
}

export function getRegionInfo(x, z) {
  const dist = Math.hypot(x, z);
  if (dist > 1180) return { id: 'mar_caribe', name: 'Aguas Costeras del Caribe', tempC: 25.0 };
  if (Math.abs(x) <= 320 && Math.abs(z) <= 300) return { id: 'ciudad_capital', name: 'Nueva Santa Fe (Capital Costera)', tempC: 26.5 };
  if (z < -340) return { id: 'montana_andina', name: 'Paso Andino La Cumbre (Base Militar)', tempC: 11.5 };
  if (x < -300 && z > 240) return { id: 'desierto_paraguana', name: 'Dunas de Paraguaná (Península Árida)', tempC: 37.5 };
  if (x < -300) return { id: 'barrio_lomas', name: 'Lomas del Mirador (Barrios en Ladera)', tempC: 23.0 };
  if (x > 420 && z > 220) return { id: 'playa_puerto', name: 'Puerto Bolívar (Bahía y Muelle)', tempC: 30.0 };
  return { id: 'sabana_llanos', name: 'Sabana y Selva del Orinoco', tempC: 28.5 };
}

export function buildPbrMaterialLibrary(texLoader) {
  const mkTex = (path, rep = 2) => {
    const t = texLoader.load(`/resources/textures/${path}`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(rep, rep);
    return t;
  };
  const mkPbr = (key, { rep = 2, metal = 0.05, rough = 0.8, hasMetalMap = false, hasAo = true, transparent = false, opacity = 1.0 } = {}) => {
    return new THREE.MeshStandardMaterial({
      map: mkTex(`${key}_diff.jpg`, rep),
      normalMap: mkTex(`${key}_nor.jpg`, rep),
      roughnessMap: mkTex(`${key}_rough.jpg`, rep),
      aoMap: hasAo ? mkTex(`${key}_ao.jpg`, rep) : null,
      metalnessMap: hasMetalMap ? mkTex(`${key}_metalness.jpg`, rep) : null,
      metalness: hasMetalMap ? 0.85 : metal,
      roughness: rough,
      transparent,
      opacity,
    });
  };

  return {
    wood: mkPbr('wood', { rep: 2, metal: 0.02, rough: 0.82 }),
    metal: mkPbr('metal', { rep: 2, metal: 0.9, rough: 0.35, hasMetalMap: true, hasAo: false }),
    cement: mkPbr('cement', { rep: 2, metal: 0.04, rough: 0.9 }),
    concrete: mkPbr('concrete', { rep: 3, metal: 0.04, rough: 0.86 }),
    brick: mkPbr('brick', { rep: 3, metal: 0.02, rough: 0.88 }),
    sand: mkPbr('aerial_sand', { rep: 6, metal: 0.0, rough: 0.95, hasAo: false }),
    dirt: mkPbr('dirt', { rep: 4, metal: 0.0, rough: 0.94 }),
    grass: mkPbr('aerial_grass_rock', { rep: 8, metal: 0.0, rough: 0.88, hasAo: false }),
    water: mkPbr('water', { rep: 4, metal: 0.1, rough: 0.12, hasAo: false, transparent: true, opacity: 0.84 }),
    stone: mkPbr('stone', { rep: 3, metal: 0.04, rough: 0.85 }),
    glass: mkPbr('glass', { rep: 2, metal: 0.25, rough: 0.08, hasMetalMap: true, hasAo: false, transparent: true, opacity: 0.72 }),
    skin: mkPbr('skin', { rep: 1, metal: 0.0, rough: 0.65, hasAo: false }),
    cloth: mkPbr('cloth', { rep: 2, metal: 0.0, rough: 0.9 }),
    asphalt: mkPbr('asphalt', { rep: 4, metal: 0.04, rough: 0.72 }),
  };
}

export async function buildIslandTerrainMesh(textureLoader, texUrls) {
  const size = 3400;
  const segs = 210;
  const geo = new THREE.PlaneGeometry(size, size, segs, segs);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const cSand = new THREE.Color(0xcab68d);
  const cGrass = new THREE.Color(0x3a4c2a);
  const cRock = new THREE.Color(0x504e4b);
  const cAsphalt = new THREE.Color(0x272a2e);
  const cDesert = new THREE.Color(0xb88f5a);
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = getTerrainHeight(x, z);
    pos.setY(i, y);

    const hx = getTerrainHeight(x + 6, z);
    const hz = getTerrainHeight(x, z + 6);
    const slope = Math.hypot(hx - y, hz - y) / 6.0;

    if (y < 2.6) tmp.copy(cSand);
    else if (isOnAsphaltRoad(x, z)) tmp.copy(cAsphalt);
    else if (Math.abs(x) <= 300 && Math.abs(z) <= 280) tmp.setHex(0x383a3c);
    else if (slope > 0.42 || y > 48) tmp.copy(cRock);
    else if (x < -300 && z > 240) tmp.copy(cDesert);
    else tmp.copy(cGrass).lerp(cRock, THREE.MathUtils.clamp((y - 26) / 40, 0, 0.65));

    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  // Set uv2 for AO map support
  geo.setAttribute('uv2', geo.attributes.uv);

  const loadTex = (url, repeat = 110) => {
    try {
      const t = textureLoader.load(url);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(repeat, repeat);
      return t;
    } catch (_) {
      return null;
    }
  };

  const grassMap = texUrls.grassDiff ? loadTex(texUrls.grassDiff, 110) : null;
  const grassNor = texUrls.grassNor ? loadTex(texUrls.grassNor, 110) : null;
  const grassRough = texUrls.grassRough ? loadTex(texUrls.grassRough, 110) : null;
  const grassAo = texUrls.grassAo ? loadTex(texUrls.grassAo, 110) : null;

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: grassMap,
    normalMap: grassNor,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: grassRough,
    aoMap: grassAo,
    roughness: 0.88,
    metalness: 0.04,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  return { mesh, material: mat };
}
