import * as THREE from '../three.module.min.js';

// ============================================================================
// CAOS GLSL SHADERS & VFX SPRITE MANAGER — OND-S
// Mobile-optimized Sky, Gerstner Ocean, Soft Feathered Volumetric Fire & Smoke
// (zero ugly grey spheres!), and capped memory-safe VFX particles.
// ============================================================================

function createRadialSoftTexture(innerRgba, midRgba, outerRgba, size = 64) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size / 2);
  g.addColorStop(0.0, innerRgba);
  g.addColorStop(0.45, midRgba);
  g.addColorStop(1.0, outerRgba);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  t.needsUpdate = true;
  return t;
}

let sharedSoftSmokeTex = null;
let sharedSoftEmberTex = null;

export function createAtmosphericSky() {
  // Must stay below the mobile camera far plane (3600); the engine re-centres it on the camera each frame.
  const geo = new THREE.SphereGeometry(1800, 36, 24);
  const uniforms = {
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0.4, 0.7, 0.3).normalize() },
    uDayFactor: { value: 1.0 },
    uTwilight: { value: 0.0 },
    uRain: { value: 0.0 },
    uLightning: { value: 0.0 },
  };

  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    uniforms,
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform float uDayFactor;
      uniform float uTwilight;
      uniform float uRain;
      uniform float uLightning;
      varying vec3 vWorldDir;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
                   mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
      }

      float fbm(vec2 p) {
        float v = 0.0, a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p *= 2.04;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 dir = normalize(vWorldDir);
        float up = clamp(dir.y, -0.2, 1.0);
        float horizon = pow(1.0 - max(up, 0.0), 3.4);

        vec3 dayZenith = vec3(0.11, 0.29, 0.58);
        vec3 dayHorizon = vec3(0.56, 0.69, 0.82);
        vec3 duskZenith = vec3(0.10, 0.11, 0.22);
        vec3 duskHorizon = vec3(0.92, 0.41, 0.16);
        vec3 nightZenith = vec3(0.012, 0.018, 0.036);
        vec3 nightHorizon = vec3(0.04, 0.055, 0.088);

        vec3 baseZenith = mix(nightZenith, dayZenith, uDayFactor);
        vec3 baseHorizon = mix(nightHorizon, dayHorizon, uDayFactor);
        baseZenith = mix(baseZenith, duskZenith, uTwilight * 0.85);
        baseHorizon = mix(baseHorizon, duskHorizon, uTwilight * 0.92);

        vec3 stormCol = mix(vec3(0.045, 0.055, 0.07), vec3(0.19, 0.22, 0.26), uDayFactor);
        baseZenith = mix(baseZenith, stormCol * 0.72, uRain * 0.88);
        baseHorizon = mix(baseHorizon, stormCol * 1.15, uRain * 0.82);

        vec3 sky = mix(baseZenith, baseHorizon, horizon);

        float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
        float sunHalo = pow(sunDot, 12.0) * (0.35 + 0.55 * uTwilight) * (1.0 - uRain * 0.85);
        float sunDisc = smoothstep(0.9991, 0.99975, sunDot) * (1.0 - uRain * 0.95);
        vec3 sunColor = mix(vec3(1.0, 0.56, 0.24), vec3(1.0, 0.95, 0.85), uDayFactor);
        sky += sunColor * (sunHalo * 0.75 + sunDisc * 3.8) * smoothstep(-0.08, 0.15, uSunDir.y);

        vec3 moonDir = normalize(-uSunDir + vec3(0.25, 0.35, 0.15));
        float moonDot = max(dot(dir, moonDir), 0.0);
        float moonDisc = smoothstep(0.9992, 0.9997, moonDot) * (1.0 - uDayFactor) * (1.0 - uRain * 0.9);
        float moonGlow = pow(moonDot, 40.0) * (1.0 - uDayFactor) * 0.32 * (1.0 - uRain * 0.8);
        sky += vec3(0.75, 0.84, 0.96) * (moonDisc * 1.8 + moonGlow);

        if (dir.y > 0.03 && uDayFactor < 0.45 && uRain < 0.75) {
          vec2 starUv = dir.xz / (dir.y + 0.28) * 140.0;
          float s = hash21(floor(starUv));
          float twinkle = 0.65 + 0.35 * sin(uTime * 2.2 + s * 60.0);
          float star = smoothstep(0.9965, 0.9995, s) * twinkle * (1.0 - uDayFactor * 2.2) * (1.0 - uRain);
          sky += vec3(0.85, 0.90, 1.0) * star * 1.4;
        }

        if (dir.y > 0.015) {
          vec2 cloudUv = dir.xz / (dir.y + 0.16) * 1.35 + vec2(uTime * 0.008, uTime * 0.004);
          float c = fbm(cloudUv);
          float cov = mix(0.56, 0.28, uRain);
          float cloudDensity = smoothstep(cov, cov + 0.34, c) * smoothstep(0.015, 0.18, dir.y);
          vec3 cloudBright = mix(vec3(0.14, 0.16, 0.22), vec3(0.95, 0.93, 0.90), uDayFactor);
          cloudBright = mix(cloudBright, vec3(1.0, 0.54, 0.30), uTwilight * 0.65);
          cloudBright = mix(cloudBright, vec3(0.24, 0.27, 0.32), uRain * 0.85);
          cloudBright += vec3(0.78, 0.86, 1.0) * uLightning * 1.9;
          sky = mix(sky, cloudBright, cloudDensity * (0.72 + 0.24 * uRain));
        }

        sky += vec3(0.55, 0.68, 0.92) * uLightning * 0.65;
        gl_FragColor = vec4(sky, 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  return { mesh, uniforms };
}

export function createOceanWater(isMobile = false) {
  const segs = isMobile ? 64 : 128;
  const geo = new THREE.PlaneGeometry(11000, 11000, segs, segs);
  geo.rotateX(-Math.PI / 2);

  const uniforms = {
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0.4, 0.7, 0.3).normalize() },
    uDayFactor: { value: 1.0 },
    uTwilight: { value: 0.0 },
    uRain: { value: 0.0 },
    uLightning: { value: 0.0 },
    uFogColor: { value: new THREE.Color(0x6e8599) },
    uFogDensity: { value: 0.00055 },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: false,
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uRain;
      varying vec3 vWorldPos;
      varying vec3 vNormal;
      varying float vWaveCrest;

      vec3 gerstner(vec2 pos, float t, float amp, float freq, vec2 dir, out vec3 tangent, out vec3 binormal) {
        float phase = dot(dir, pos) * freq + t;
        float s = sin(phase);
        float c = cos(phase);
        float steep = 0.55;
        vec3 disp = vec3(dir.x * (steep * amp) * c, amp * s, dir.y * (steep * amp) * c);
        tangent = vec3(1.0 - dir.x * dir.x * steep * amp * freq * s, dir.x * amp * freq * c, -dir.x * dir.y * steep * amp * freq * s);
        binormal = vec3(-dir.x * dir.y * steep * amp * freq * s, dir.y * amp * freq * c, 1.0 - dir.y * dir.y * steep * amp * freq * s);
        return disp;
      }

      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        float stormAmp = 1.0 + uRain * 0.9;
        vec3 t1, b1, t2, b2;
        vec3 d1 = gerstner(wp.xz, uTime * 1.45, 0.42 * stormAmp, 0.055, normalize(vec2(0.82, 0.57)), t1, b1);
        vec3 d2 = gerstner(wp.xz, uTime * 1.95, 0.24 * stormAmp, 0.11, normalize(vec2(-0.45, 0.89)), t2, b2);

        wp.xyz += d1 + d2;
        vec3 T = normalize(t1 + t2 - vec3(1.0, 0.0, 1.0));
        vec3 B = normalize(b1 + b2 - vec3(1.0, 0.0, 1.0));
        vNormal = normalize(cross(B, T));
        vWaveCrest = clamp((d1.y + d2.y) * 1.4, 0.0, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform float uDayFactor;
      uniform float uTwilight;
      uniform float uRain;
      uniform float uLightning;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      varying vec3 vWorldPos;
      varying vec3 vNormal;
      varying float vWaveCrest;

      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0,0.0)), f.x),
                   mix(hash(i + vec2(0.0,1.0)), hash(i + vec2(1.0,1.0)), f.x), f.y);
      }

      void main() {
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec2 uv1 = vWorldPos.xz * 0.28 + vec2(uTime * 0.35, -uTime * 0.22);
        vec2 uv2 = vWorldPos.xz * 0.63 + vec2(-uTime * 0.45, uTime * 0.41);
        float r1 = noise(uv1) - 0.5;
        float r2 = noise(uv2) - 0.5;
        vec3 N = normalize(vNormal + vec3(r1 * 0.14 + r2 * 0.09, 0.0, r2 * 0.14 - r1 * 0.09));

        float fresnel = clamp(0.05 + 0.92 * pow(1.0 - max(dot(N, V), 0.0), 4.0), 0.0, 1.0);
        float distCenter = length(vWorldPos.xz);
        float shallowMask = 1.0 - smoothstep(1050.0, 1650.0, distCenter);

        vec3 deepWater = mix(vec3(0.01, 0.025, 0.05), vec3(0.015, 0.09, 0.17), uDayFactor);
        vec3 shallowWater = mix(vec3(0.02, 0.05, 0.07), vec3(0.05, 0.26, 0.30), uDayFactor);
        vec3 waterBase = mix(deepWater, shallowWater, shallowMask * 0.65);
        waterBase = mix(waterBase, vec3(0.06, 0.09, 0.11), uRain * 0.45);

        vec3 skyRefl = mix(vec3(0.04, 0.06, 0.11), vec3(0.45, 0.64, 0.84), uDayFactor);
        skyRefl = mix(skyRefl, vec3(0.88, 0.44, 0.22), uTwilight * 0.72);
        skyRefl = mix(skyRefl, vec3(0.20, 0.23, 0.27), uRain * 0.85);
        skyRefl += vec3(0.65, 0.78, 1.0) * uLightning;

        vec3 col = mix(waterBase, skyRefl, fresnel);

        vec3 L = normalize(uSunDir);
        vec3 H = normalize(L + V);
        float spec = pow(max(dot(N, H), 0.0), 220.0) * (1.0 - uRain * 0.82);
        vec3 specCol = mix(vec3(0.75, 0.85, 1.0), vec3(1.0, 0.92, 0.76), uDayFactor);
        specCol = mix(specCol, vec3(1.0, 0.56, 0.25), uTwilight * 0.7);
        col += specCol * spec * (0.45 + 1.45 * uDayFactor);

        float foamNoise = noise(vWorldPos.xz * 0.22 + uTime * 0.6);
        float crestFoam = smoothstep(0.55, 0.95, vWaveCrest + foamNoise * 0.35) * (0.25 + 0.55 * uRain);
        float shoreRing = smoothstep(1480.0, 1340.0, distCenter) * smoothstep(950.0, 1280.0, distCenter);
        float surfBand = smoothstep(0.58, 0.92, sin(distCenter * 0.18 - uTime * 2.2) * 0.5 + 0.5 + foamNoise * 0.3) * shoreRing * 0.48;
        col = mix(col, vec3(0.84, 0.89, 0.93) * (0.25 + 0.75 * uDayFactor), clamp(crestFoam + surfBand, 0.0, 0.8));

        float dist = length(cameraPosition - vWorldPos);
        float fogFactor = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
        col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = 0;
  mesh.receiveShadow = true;
  return { mesh, uniforms };
}

export function createRealisticFireBundle(scale = 1.0) {
  const group = new THREE.Group();
  const uniforms = { uTime: { value: Math.random() * 100.0 } };

  if (!sharedSoftSmokeTex) {
    sharedSoftSmokeTex = createRadialSoftTexture('rgba(38,38,42,0.34)', 'rgba(30,30,34,0.14)', 'rgba(20,20,24,0.0)');
  }
  if (!sharedSoftEmberTex) {
    sharedSoftEmberTex = createRadialSoftTexture('rgba(255,245,190,1.0)', 'rgba(255,140,35,0.65)', 'rgba(255,60,0,0.0)');
  }

  const flameMat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 p = position;
        p.x += sin(uTime * 6.5 + p.y * 4.2) * 0.09 * uv.y;
        p.z += cos(uTime * 5.2 + p.y * 3.8) * 0.07 * uv.y;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
                   mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      float fbm(vec2 p) {
        float v = 0.0, a = 0.5;
        for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.1; a *= 0.5; }
        return v;
      }
      void main() {
        float radial = 1.0 - abs(vUv.x - 0.5) * 2.0;
        float heightFade = pow(1.0 - vUv.y, 1.25);
        float turb = fbm(vec2(vUv.x * 3.2, vUv.y * 2.4 - uTime * 2.8));
        float mask = radial * heightFade * (0.45 + 1.15 * turb);
        float alpha = smoothstep(0.24, 0.72, mask) * smoothstep(0.0, 0.14, vUv.y);
        vec3 core = vec3(1.0, 0.96, 0.72);
        vec3 mid = vec3(1.0, 0.44, 0.06);
        vec3 tip = vec3(0.75, 0.11, 0.02);
        vec3 col = mix(tip, mid, smoothstep(0.22, 0.52, mask));
        col = mix(col, core, smoothstep(0.55, 0.85, mask));
        gl_FragColor = vec4(col * 1.65, alpha * 0.92);
      }
    `,
  });

  const planeGeo = new THREE.PlaneGeometry(0.85 * scale, 1.35 * scale, 6, 10);
  planeGeo.translate(0, 0.68 * scale, 0);
  for (let i = 0; i < 3; i++) {
    const m = new THREE.Mesh(planeGeo, flameMat);
    m.rotation.y = (i * Math.PI) / 3;
    group.add(m);
  }

  // Soft round ember particles (no square blocks!)
  const sparkCount = 18;
  const sparkPos = new Float32Array(sparkCount * 3);
  const sparkSeeds = new Float32Array(sparkCount);
  for (let i = 0; i < sparkCount; i++) {
    sparkPos[i * 3] = (Math.random() - 0.5) * 0.35 * scale;
    sparkPos[i * 3 + 1] = Math.random() * 1.6 * scale;
    sparkPos[i * 3 + 2] = (Math.random() - 0.5) * 0.35 * scale;
    sparkSeeds[i] = Math.random();
  }
  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));
  const sparkMat = new THREE.PointsMaterial({
    map: sharedSoftEmberTex,
    color: 0xffaa44,
    size: 0.12 * scale,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  group.add(new THREE.Points(sparkGeo, sparkMat));

  // Soft feathered billboard smoke wisps (NO opaque sphere blobs!)
  const smokeSprites = [];
  for (let i = 0; i < 5; i++) {
    const spMat = new THREE.SpriteMaterial({
      map: sharedSoftSmokeTex,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
    });
    const sp = new THREE.Sprite(spMat);
    const t = i / 5;
    sp.position.y = (0.95 + t * 2.1) * scale;
    sp.scale.setScalar((0.55 + t * 0.85) * scale);
    group.add(sp);
    smokeSprites.push({ sp, t, phase: i * 1.3 });
  }

  const fireLight = new THREE.PointLight(0xff7722, 3.2 * scale, 16 * scale, 1.6);
  fireLight.position.set(0, 0.7 * scale, 0);
  group.add(fireLight);

  return {
    group,
    update(dt, time) {
      uniforms.uTime.value = time;
      fireLight.intensity = (2.8 + Math.sin(time * 12.0) * 0.55) * scale;
      const arr = sparkGeo.attributes.position.array;
      for (let i = 0; i < sparkCount; i++) {
        arr[i * 3 + 1] += dt * (0.8 + sparkSeeds[i] * 0.9) * scale;
        arr[i * 3] += Math.sin(time * 4.0 + i) * 0.15 * dt * scale;
        if (arr[i * 3 + 1] > 1.9 * scale) {
          arr[i * 3 + 1] = 0.12 * scale;
          arr[i * 3] = (Math.random() - 0.5) * 0.34 * scale;
          arr[i * 3 + 2] = (Math.random() - 0.5) * 0.34 * scale;
        }
      }
      sparkGeo.attributes.position.needsUpdate = true;
      for (const s of smokeSprites) {
        s.t = (s.t + dt * 0.28) % 1.0;
        s.sp.position.y = (0.9 + s.t * 2.2) * scale;
        s.sp.position.x = Math.sin(time * 1.3 + s.phase) * (0.14 + s.t * 0.25) * scale;
        s.sp.scale.setScalar((0.55 + s.t * 1.15) * scale);
        s.sp.material.opacity = Math.sin(s.t * Math.PI) * 0.36;
      }
    },
  };
}

export class CaosVfxSystem {
  constructor(scene, texLoader) {
    this.scene = scene;
    this.bursts = [];
    this.smokeTex = texLoader.load('/resources/effects/vfx_smoke_sheet.png');
    this.fireTex = texLoader.load('/resources/effects/vfx_fire_sprite.png');
    this.expTex = texLoader.load('/resources/effects/vfx_explosion_sheet.png');

    const snowCount = 360;
    const snowPos = new Float32Array(snowCount * 3);
    for (let i = 0; i < snowCount; i++) {
      snowPos[i * 3] = (Math.random() - 0.5) * 60;
      snowPos[i * 3 + 1] = Math.random() * 28;
      snowPos[i * 3 + 2] = (Math.random() - 0.5) * 60;
    }
    this.snowGeo = new THREE.BufferGeometry();
    this.snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
    this.snowPoints = new THREE.Points(
      this.snowGeo,
      new THREE.PointsMaterial({ color: 0xeef5ff, size: 0.2, transparent: true, opacity: 0.72, depthWrite: false })
    );
    this.snowPoints.visible = false;
    this.snowPoints.frustumCulled = false;
    scene.add(this.snowPoints);
  }

  spawnBurst({ x, y, z, color = 0xc2b280, count = 5, size = 0.75, speed = 2.0, life = 0.65, additive = false, tex = null }) {
    if (this.bursts.length > 42) return;
    for (let i = 0; i < count; i++) {
      const mat = new THREE.SpriteMaterial({
        map: tex || this.smokeTex,
        color,
        transparent: true,
        opacity: 0.65,
        depthWrite: false,
        blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      });
      const sp = new THREE.Sprite(mat);
      sp.position.set(x + (Math.random() - 0.5) * 0.4, y + 0.15, z + (Math.random() - 0.5) * 0.4);
      sp.scale.setScalar(size * (0.7 + Math.random() * 0.5));
      this.scene.add(sp);
      this.bursts.push({
        sp,
        vx: (Math.random() - 0.5) * speed,
        vy: 0.5 + Math.random() * speed * 0.7,
        vz: (Math.random() - 0.5) * speed,
        age: 0,
        life,
        baseScale: sp.scale.x,
      });
    }
  }

  triggerDustOrSplash(x, y, z, inWater) {
    if (inWater) {
      this.spawnBurst({ x, y: 0.15, z, color: 0xdff5ff, count: 3, size: 0.55, speed: 1.4, life: 0.4 });
    } else {
      this.spawnBurst({ x, y, z, color: 0x9c8b70, count: 2, size: 0.65, speed: 0.9, life: 0.45 });
    }
  }

  triggerExplosion(x, y, z) {
    this.spawnBurst({ x, y: y + 0.5, z, color: 0xff9933, count: 10, size: 2.4, speed: 5.8, life: 0.8, additive: true, tex: this.expTex });
    this.spawnBurst({ x, y: y + 0.8, z, color: 0x333336, count: 8, size: 3.0, speed: 3.0, life: 1.3, additive: false, tex: this.smokeTex });
  }

  triggerElectricSparks(x, y, z) {
    this.spawnBurst({ x, y, z, color: 0x77ccff, count: 6, size: 0.5, speed: 3.8, life: 0.3, additive: true, tex: this.fireTex });
  }

  update(dt, px, py, pz) {
    this.snowPoints.visible = py > 38.0;
    if (this.snowPoints.visible) {
      const arr = this.snowGeo.attributes.position.array;
      for (let i = 0; i < arr.length; i += 3) {
        arr[i + 1] -= dt * 3.8;
        arr[i] += Math.sin(performance.now() * 0.001 + i) * dt * 0.6;
        if (arr[i + 1] < py - 12) arr[i + 1] = py + 22;
      }
      this.snowGeo.attributes.position.needsUpdate = true;
      this.snowPoints.position.set(px, 0, pz);
    }

    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const b = this.bursts[i];
      b.age += dt;
      if (b.age >= b.life) {
        this.scene.remove(b.sp);
        b.sp.material.dispose();
        this.bursts.splice(i, 1);
        continue;
      }
      const t = b.age / b.life;
      b.sp.position.x += b.vx * dt;
      b.sp.position.y += b.vy * dt;
      b.sp.position.z += b.vz * dt;
      b.sp.scale.setScalar(b.baseScale * (1.0 + t * 1.3));
      b.sp.material.opacity = (1.0 - t) * 0.65;
    }
  }
}
