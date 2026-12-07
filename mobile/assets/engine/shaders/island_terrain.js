import * as THREE from '../three.module.min.js';

// ============================================================================
// CAOS ISLAND TERRAIN GENERATOR — OND-S
// 3,200 m x 3,200 m Tropical/Andean Island surrounded by deep Caribbean ocean
// Includes flat coastal capital basin, hillside barrios, beaches, river,
// northern Andean peaks, southwestern desert headland, and road network.
// ============================================================================

export function isOnAsphaltRoad(x, z) {
  // Downtown grid avenues around Nueva Santa Fe (-280..280)
  const inCityX = x >= -290 && x <= 290;
  const inCityZ = z >= -260 && z <= 260;
  if (inCityX && inCityZ) {
    const gridA = Math.abs(((x + 360) % 72) - 36) < 6.0;
    const gridB = Math.abs(((z + 360) % 72) - 36) < 6.0;
    if (gridA || gridB) return true;
  }
  // Coastal Ring Highway circling the island around r ~ 760..920
  const r = Math.hypot(x, z);
  if (r > 750 && r < 766 && z > -780 && z < 780) return true;
  // North-South & East-West arterial highways connecting all 6 regions
  if (Math.abs(x) < 6.8 && z > -920 && z < 980) return true;
  if (Math.abs(z) < 6.8 && x > -950 && x < 980) return true;
  return false;
}

export function getTerrainHeight(x, z) {
  const dist = Math.hypot(x, z);
  const angle = Math.atan2(z, x);

  // Organic coastline radius ~ 1,180m to 1,380m
  const coastWarp =
    140 * Math.sin(angle * 3.0 + 0.6) +
    85 * Math.cos(angle * 5.0 - 1.1) +
    45 * Math.sin(angle * 8.0);
  const islandRadius = 1240 + coastWarp;

  // Outside island -> smoothly drops below ocean level (y = 0)
  if (dist > islandRadius + 120) {
    return -16.0;
  }

  // Smooth coastline slope from sandy beach (0..3m) into inland elevation
  const coastT = THREE.MathUtils.smoothstep(islandRadius - dist, -90, 220);

  // Rolling natural terrain noise
  const rolling =
    11.5 * Math.sin(x * 0.0042) * Math.cos(z * 0.0045) +
    5.8 * Math.sin(x * 0.011 + 1.3) * Math.sin(z * 0.010 - 0.5) +
    2.1 * Math.cos(x * 0.026 + z * 0.021);

  // Base inland height
  let h = 4.2 + Math.max(0, rolling + 4.5);

  // Northern Andean Mountains (z < -340): dramatic steep peaks up to 115m
  if (z < -320) {
    const northStrength = THREE.MathUtils.smoothstep(-z, 320, 980);
    const peaks =
      68.0 * Math.abs(Math.sin(x * 0.0038 + 0.4) * Math.cos(z * 0.0041)) +
      26.0 * Math.sin(x * 0.012 - z * 0.009);
    h += northStrength * Math.max(0, peaks);
  }

  // Western Lomas del Mirador Hillside Barrios (x < -280, -320 < z < 320)
  if (x < -280 && Math.abs(z) < 420) {
    const hillStr = THREE.MathUtils.smoothstep(-x, 280, 760) * (1.0 - THREE.MathUtils.smoothstep(Math.abs(z), 220, 440));
    h += hillStr * 24.0;
  }

  // Southeastern River / Lagoon channel flowing out toward Puerto Bolivar bay
  const riverCenterZ = 180 + Math.sin(x * 0.005) * 90;
  if (x > 310 && x < 1260 && Math.abs(z - riverCenterZ) < 38) {
    const rDep = 1.0 - Math.abs(z - riverCenterZ) / 38;
    h -= rDep * 7.5;
  }

  // Flatten Nueva Santa Fe Downtown Capital Basin (-310..310, -280..280) -> y = 3.6m
  const cityMaskX = 1.0 - THREE.MathUtils.smoothstep(Math.abs(x), 260, 360);
  const cityMaskZ = 1.0 - THREE.MathUtils.smoothstep(Math.abs(z), 240, 340);
  const cityFlat = cityMaskX * cityMaskZ;
  h = THREE.MathUtils.lerp(h, 3.6, cityFlat);

  // Flatten road corridors slightly so cars drive smoothly
  if (isOnAsphaltRoad(x, z)) {
    const roadTarget = Math.max(3.6, h * 0.92);
    h = THREE.MathUtils.lerp(h, roadTarget, 0.55);
  }

  // Multiply by coastline mask (drops cleanly below y=0 sea level at beaches)
  return THREE.MathUtils.lerp(-15.0, h, coastT);
}

export function getRegionInfo(x, z) {
  const dist = Math.hypot(x, z);
  if (dist > 1180) {
    return { id: 'mar_caribe', name: 'Aguas Costeras del Caribe', tempC: 25.0 };
  }
  if (Math.abs(x) <= 320 && Math.abs(z) <= 300) {
    return { id: 'ciudad_capital', name: 'Nueva Santa Fe (Capital Costera)', tempC: 26.5 };
  }
  if (z < -340) {
    return { id: 'montana_andina', name: 'Paso Andino La Cumbre (Base Militar)', tempC: 12.0 };
  }
  if (x < -300 && z > 240) {
    return { id: 'desierto_paraguana', name: 'Dunas de Paraguaná (Península Árida)', tempC: 37.5 };
  }
  if (x < -300) {
    return { id: 'barrio_lomas', name: 'Lomas del Mirador (Barrios en Ladera)', tempC: 23.0 };
  }
  if (x > 420 && z > 220) {
    return { id: 'playa_puerto', name: 'Puerto Bolívar (Bahía y Muelle)', tempC: 30.0 };
  }
  return { id: 'sabana_llanos', name: 'Sabana y Selva del Orinoco', tempC: 28.5 };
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

    // Estimate slope for cliff coloring
    const hx = getTerrainHeight(x + 6, z);
    const hz = getTerrainHeight(x, z + 6);
    const slope = Math.hypot(hx - y, hz - y) / 6.0;

    if (y < 2.6) {
      tmp.copy(cSand);
    } else if (isOnAsphaltRoad(x, z)) {
      tmp.copy(cAsphalt);
    } else if (Math.abs(x) <= 300 && Math.abs(z) <= 280) {
      tmp.setHex(0x383a3c); // Urban concrete & cracked pavement base
    } else if (slope > 0.42 || y > 48) {
      tmp.copy(cRock);
    } else if (x < -300 && z > 240) {
      tmp.copy(cDesert);
    } else {
      tmp.copy(cGrass).lerp(cRock, THREE.MathUtils.clamp((y - 26) / 40, 0, 0.65));
    }

    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  // Load real PolyHaven 1K/2K PBR diffuse & normal maps if locally cached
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

  const grassMap = texUrls.grassDiff ? loadTex(texUrls.grassDiff, 110) : null;
  const grassNor = texUrls.grassNor ? loadTex(texUrls.grassNor, 110) : null;

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: grassMap,
    normalMap: grassNor,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughness: 0.88,
    metalness: 0.04,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  return { mesh, material: mat };
}
