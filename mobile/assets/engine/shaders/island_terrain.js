import * as THREE from '../three.module.min.js';

// ============================================================================
// CAOS ISLAND TERRAIN & MEMORY-SAFE ON-DEMAND PBR MATERIAL LIBRARY — OND-S
// Ensures perfectly flat downtown blocks (3.60m) so NO building or sidewalk
// ever floats above sloped triangles, and lazy-loads PBR textures safely!
// ============================================================================

export function isOnAsphaltRoad(x, z) {
  const inCityX = x >= -240 && x <= 240;
  const inCityZ = z >= -240 && z <= 240;
  if (inCityX && inCityZ) {
    const gridA = Math.abs(((x + 300) % 60) - 30) < 5.5;
    const gridB = Math.abs(((z + 300) % 60) - 30) < 5.5;
    if (gridA || gridB) return true;
  }
  const r = Math.hypot(x, z);
  if (r > 750 && r < 766 && z > -780 && z < 780) return true;
  if (Math.abs(x) < 6.8 && z > -920 && z < 980) return true;
  if (Math.abs(z) < 6.8 && x > -950 && x < 980) return true;
  return false;
}

export function getTerrainHeight(x, z) {
  // Downtown Nueva Santa Fe plateau: millimeter-aligned asphalt roads (3.63m) & sidewalks/plaza (3.72m)!
  const cityMaskX = 1.0 - THREE.MathUtils.smoothstep(Math.abs(x), 210, 320);
  const cityMaskZ = 1.0 - THREE.MathUtils.smoothstep(Math.abs(z), 210, 320);
  const cityFlatMask = cityMaskX * cityMaskZ;
  if (cityFlatMask >= 0.999) {
    if (Math.abs(x) <= 150 && Math.abs(z) <= 150) {
      const inPlaza = Math.abs(x) <= 24 && Math.abs(z) <= 24;
      if (inPlaza) return 3.72;
      const onRoad =
        Math.abs(x) < 5.3 || Math.abs(z) < 5.3 ||
        Math.abs(Math.abs(x) - 60) < 4.8 || Math.abs(Math.abs(x) - 120) < 4.8 ||
        Math.abs(Math.abs(z) - 60) < 4.8 || Math.abs(Math.abs(z) - 120) < 4.8;
      return onRoad ? 3.63 : 3.72;
    }
    return 3.6;
  }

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

  h = THREE.MathUtils.lerp(h, 3.6, cityFlatMask);

  if (isOnAsphaltRoad(x, z)) {
    const roadTarget = Math.max(3.6, h * 0.92);
    h = THREE.MathUtils.lerp(h, roadTarget, 0.55);
  }

  return THREE.MathUtils.lerp(-15.0, h, coastT);
}

export function getRegionInfo(x, z) {
  const dist = Math.hypot(x, z);
  if (dist > 1180) return { id: 'mar_caribe', name: 'Aguas Costeras del Caribe', tempC: 25.0 };
  if (Math.abs(x) <= 280 && Math.abs(z) <= 280) return { id: 'ciudad_capital', name: 'Nueva Santa Fe (Capital Costera)', tempC: 26.5 };
  if (z < -340) return { id: 'montana_andina', name: 'Paso Andino La Cumbre (Base Militar)', tempC: 11.5 };
  if (x < -300 && z > 240) return { id: 'desierto_paraguana', name: 'Dunas de Paraguaná (Península Árida)', tempC: 37.5 };
  if (x < -300) return { id: 'barrio_lomas', name: 'Lomas del Mirador (Barrios en Ladera)', tempC: 23.0 };
  if (x > 420 && z > 220) return { id: 'playa_puerto', name: 'Puerto Bolívar (Bahía y Muelle)', tempC: 30.0 };
  return { id: 'sabana_llanos', name: 'Sabana y Selva del Orinoco', tempC: 28.5 };
}

/// Memory-safe lazy PBR material accessor: avoids loading 50+ 2K JPG textures into GPU RAM upfront!
export function buildPbrMaterialLibrary(texLoader) {
  const cache = {};
  const loadTex = (path, repX = 4, repY = 4) => {
    const t = texLoader.load(`/resources/textures/${path}`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repX, repY);
    t.colorSpace = path.includes('diff') ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    return t;
  };
  const get = (key, opts = {}) => {
    if (cache[key]) return cache[key];
    const m = new THREE.MeshStandardMaterial({
      map: loadTex(`${key}_diff.jpg`, opts.repX ?? 4, opts.repY ?? 4),
      normalMap: opts.withNormal ? loadTex(`${key}_nor.jpg`, opts.repX ?? 4, opts.repY ?? 4) : null,
      roughness: opts.rough ?? 0.85,
      metalness: opts.metal ?? 0.04,
      color: opts.tint ?? 0xffffff,
    });
    cache[key] = m;
    return m;
  };

  return {
    get asphalt() { return get('asphalt', { repX: 2, repY: 28, rough: 0.78, withNormal: true, tint: 0xd0d4da }); },
    get concrete() { return get('concrete', { repX: 6, repY: 6, rough: 0.88, tint: 0xbec2c8 }); },
    get cement() { return get('cement', { repX: 4, repY: 4, rough: 0.90, tint: 0xb0b5bc }); },
    get wood() { return get('wood', { repX: 2, repY: 2, rough: 0.82 }); },
    get brick() { return get('brick', { repX: 3, repY: 3, rough: 0.88 }); },
    get metal() { return get('metal', { repX: 2, repY: 2, rough: 0.35, metal: 0.85 }); },
    get stone() { return get('stone', { repX: 3, repY: 3, rough: 0.86 }); },
  };
}

export const TERRAIN_SIZE = 3400;
export function terrainSegments(isMobile) {
  return isMobile ? 136 : 200;
}

// Height of the triangulated terrain mesh (not the analytic field), so draped geometry sits exactly on it.
// Mirrors PlaneGeometry's index order after rotateX(-PI/2): cell corners a(0,0) b(0,1) c(1,1) d(1,0), faces abd + bcd.
export function getRenderedTerrainHeight(x, z, segs) {
  const step = TERRAIN_SIZE / segs;
  const fx = (x + TERRAIN_SIZE / 2) / step;
  const fz = (z + TERRAIN_SIZE / 2) / step;
  const ix = Math.max(0, Math.min(segs - 1, Math.floor(fx)));
  const iz = Math.max(0, Math.min(segs - 1, Math.floor(fz)));
  const u = Math.max(0, Math.min(1, fx - ix));
  const v = Math.max(0, Math.min(1, fz - iz));
  const x0 = ix * step - TERRAIN_SIZE / 2, z0 = iz * step - TERRAIN_SIZE / 2;
  const ha = getTerrainHeight(x0, z0);
  const hb = getTerrainHeight(x0, z0 + step);
  const hc = getTerrainHeight(x0 + step, z0 + step);
  const hd = getTerrainHeight(x0 + step, z0);
  if (u + v <= 1) return ha + (hd - ha) * u + (hb - ha) * v;
  return hc + (hb - hc) * (1 - u) + (hd - hc) * (1 - v);
}

export async function buildIslandTerrainMesh(textureLoader, texUrls, isMobile = false) {
  const size = TERRAIN_SIZE;
  const segs = terrainSegments(isMobile);
  const geo = new THREE.PlaneGeometry(size, size, segs, segs);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const cSand = new THREE.Color(0xcab68d);
  const cGrass = new THREE.Color(0x41592e);
  const cRock = new THREE.Color(0x55524d);
  const cCityPark = new THREE.Color(0x3a4a2b);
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
    else if (Math.abs(x) <= 230 && Math.abs(z) <= 230) tmp.copy(cCityPark);
    else if (slope > 0.42 || y > 48) tmp.copy(cRock);
    else if (x < -300 && z > 240) tmp.copy(cDesert);
    else tmp.copy(cGrass).lerp(cRock, THREE.MathUtils.clamp((y - 26) / 40, 0, 0.65));

    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const loadTex = (url, repeat = 95) => {
    try {
      const t = textureLoader.load(url);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(repeat, repeat);
      return t;
    } catch (_) {
      return null;
    }
  };

  const grassMap = texUrls.grassDiff ? loadTex(texUrls.grassDiff, 95) : null;
  const grassNor = (!isMobile && texUrls.grassNor) ? loadTex(texUrls.grassNor, 95) : null;

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: grassMap,
    normalMap: grassNor,
    normalScale: new THREE.Vector2(0.75, 0.75),
    roughness: 0.90,
    metalness: 0.03,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  return { mesh, material: mat };
}
