import * as THREE from './three.module.min.js';
import * as SkeletonUtils from './SkeletonUtils.js';

// ============================================================================
// CAOS REALISTIC RIGGED CHARACTER & WILDLIFE SYSTEM — OND-S
// Supports all 14 skeletal animation states & relaxed Idle posture (no T-pose)
// Uses lightweight 870KB rigs on mobile/low-RAM to prevent WebView OOM crashes.
// ============================================================================

export function pickSurvivorModelId(appearance, highDetailShowcase = false) {
  const gender = appearance?.gender || 'male';
  const top = (appearance?.topOutfit || '').toLowerCase();
  const isMobile = typeof navigator !== 'undefined' && (navigator.maxTouchPoints > 0 || (typeof window !== 'undefined' && window.innerWidth < 1200));

  // Only load 14MB+ showcase GLBs on desktop high-spec when explicitly showcasing;
  // on mobile/tablets/emulators use the crisp 870KB rigged models that already include Idle/Walk/Run!
  if (highDetailShowcase && !isMobile) {
    if (gender === 'female') {
      if (top.includes('tactico') || top.includes('militar')) return 'hd_female_soldier';
      if (top.includes('mecan') || top.includes('chaleco')) return 'hd_female_mechanic';
      return 'hd_woman_sweater';
    }
    if (top.includes('tactico') || top.includes('explor')) return 'hd_jungle_explorer';
    if (top.includes('mecan')) return 'hd_mechanic';
    return 'hd_hiker';
  }

  if (gender === 'female') {
    if (top.includes('medico')) return 'rig_doctor';
    if (top.includes('tactico') || top.includes('militar') || top.includes('explor')) return 'rig_runner_woman';
    if (top.includes('urbana') || top.includes('chaqueta')) return 'rig_casual_woman';
    return 'rig_business_woman';
  }
  if (top.includes('tactico') || top.includes('militar')) return 'rig_soldier';
  if (top.includes('mecan') || top.includes('obrero')) return 'rig_worker';
  if (top.includes('urbana')) return 'rig_business_man';
  return 'rig_casual_man';
}

function buildSupplementalBoneClips(rootObj) {
  const findBone = (names) => {
    for (const n of names) {
      const b = rootObj.getObjectByName(n);
      if (b) return b.name;
    }
    return null;
  };

  const spine = findBone(['Spine', 'spine', 'mixamorigSpine', 'Chest']);
  const head = findBone(['Head', 'head', 'mixamorigHead']);
  const armR = findBone(['UpperArm_R', 'Arm_R', 'RightArm', 'mixamorigRightArm']);
  const armL = findBone(['UpperArm_L', 'Arm_L', 'LeftArm', 'mixamorigLeftArm']);
  const foreR = findBone(['Forearm_R', 'LowerArm_R', 'RightForeArm', 'mixamorigRightForeArm']);
  const foreL = findBone(['Forearm_L', 'LowerArm_L', 'LeftForeArm', 'mixamorigLeftForeArm']);
  const legR = findBone(['Thigh_R', 'Leg_R', 'UpperLeg_R', 'RightUpLeg', 'mixamorigRightUpLeg']);
  const legL = findBone(['Thigh_L', 'Leg_L', 'UpperLeg_L', 'LeftUpLeg', 'mixamorigLeftUpLeg']);

  const clips = {};
  // Euler values are deltas: every clip except Idle is played additively on top of the rig's own locomotion.
  const qTrack = (bone, times, eulers) => {
    if (!bone) return null;
    const vals = [];
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    for (const [rx, ry, rz] of eulers) {
      e.set(rx, ry, rz);
      q.setFromEuler(e);
      vals.push(q.x, q.y, q.z, q.w);
    }
    return new THREE.QuaternionKeyframeTrack(`${bone}.quaternion`, times, vals);
  };

  const mk = (name, dur, tracks) => {
    const valid = tracks.filter(Boolean);
    return valid.length ? new THREE.AnimationClip(name, dur, valid) : null;
  };

  // Relaxed survival breathing Idle (prevents A-pose/T-pose when a GLB only has Walk/Run!)
  clips.idle = mk('Idle', 2.4, [
    qTrack(spine, [0, 1.2, 2.4], [[0.03, 0, 0], [0.06, 0, 0], [0.03, 0, 0]]),
    qTrack(armR, [0, 1.2, 2.4], [[0.08, 0, -0.35], [0.11, 0, -0.32], [0.08, 0, -0.35]]),
    qTrack(armL, [0, 1.2, 2.4], [[0.08, 0, 0.35], [0.11, 0, 0.32], [0.08, 0, 0.35]]),
    qTrack(foreR, [0, 1.2, 2.4], [[-0.22, 0, 0], [-0.26, 0, 0], [-0.22, 0, 0]]),
    qTrack(foreL, [0, 1.2, 2.4], [[-0.22, 0, 0], [-0.26, 0, 0], [-0.22, 0, 0]]),
    qTrack(head, [0, 1.2, 2.4], [[0, -0.05, 0], [-0.03, 0.06, 0], [0, -0.05, 0]]),
  ]);
  clips.jump = mk('Jump', 0.65, [
    qTrack(legR, [0, 0.3, 0.65], [[0, 0, 0], [-0.45, 0, 0], [0, 0, 0]]),
    qTrack(legL, [0, 0.3, 0.65], [[0, 0, 0], [0.25, 0, 0], [0, 0, 0]]),
    qTrack(armR, [0, 0.3, 0.65], [[0, 0, 0], [-0.6, 0, 0.25], [0, 0, 0]]),
  ]);
  clips.crouch = mk('Crouch', 0.4, [
    qTrack(spine, [0, 0.4], [[0.35, 0, 0], [0.35, 0, 0]]),
    qTrack(legR, [0, 0.4], [[-0.65, 0, 0], [-0.65, 0, 0]]),
    qTrack(legL, [0, 0.4], [[-0.65, 0, 0], [-0.65, 0, 0]]),
  ]);
  clips.shoot = mk('Shoot', 0.25, [
    qTrack(armR, [0, 0.08, 0.25], [[-1.15, 0, 0], [-1.32, 0, 0], [-1.15, 0, 0]]),
    qTrack(spine, [0, 0.08, 0.25], [[0, 0, 0], [-0.08, 0, 0], [0, 0, 0]]),
  ]);
  clips.reload = mk('Reload', 1.0, [
    qTrack(armR, [0, 0.35, 0.7, 1.0], [[-0.8, 0, 0], [-1.05, 0.35, 0], [-0.95, 0.15, 0], [-0.8, 0, 0]]),
    qTrack(armL, [0, 0.35, 0.7, 1.0], [[-0.7, 0, 0], [-1.1, -0.35, 0], [-1.0, -0.2, 0], [-0.7, 0, 0]]),
    qTrack(head, [0, 0.5, 1.0], [[0, 0, 0], [0.22, 0, 0], [0, 0, 0]]),
  ]);
  clips.fight = mk('Fight', 0.45, [
    qTrack(armR, [0, 0.15, 0.45], [[0, 0, 0], [-1.45, 0.2, 0], [0, 0, 0]]),
    qTrack(spine, [0, 0.15, 0.45], [[0, 0, 0], [0.15, -0.35, 0], [0, 0, 0]]),
  ]);
  clips.swim = mk('Swim', 1.1, [
    qTrack(spine, [0, 1.1], [[1.25, 0, 0], [1.25, 0, 0]]),
    qTrack(armR, [0, 0.55, 1.1], [[-2.2, 0, 0.3], [0.2, 0, 0.3], [-2.2, 0, 0.3]]),
    qTrack(armL, [0, 0.55, 1.1], [[0.2, 0, -0.3], [-2.2, 0, -0.3], [0.2, 0, -0.3]]),
    qTrack(legR, [0, 0.55, 1.1], [[-0.25, 0, 0], [0.25, 0, 0], [-0.25, 0, 0]]),
  ]);
  clips.drive = mk('Drive', 0.8, [
    qTrack(spine, [0, 0.8], [[-0.1, 0, 0], [-0.1, 0, 0]]),
    qTrack(armR, [0, 0.8], [[-0.95, -0.2, 0], [-0.95, -0.2, 0]]),
    qTrack(armL, [0, 0.8], [[-0.95, 0.2, 0], [-0.95, 0.2, 0]]),
    qTrack(legR, [0, 0.8], [[-1.1, 0, 0], [-1.1, 0, 0]]),
    qTrack(legL, [0, 0.8], [[-1.1, 0, 0], [-1.1, 0, 0]]),
  ]);
  clips.fall = mk('Fall', 0.8, [
    qTrack(armR, [0, 0.4, 0.8], [[-2.4, 0, 0.5], [-2.0, 0, 0.7], [-2.4, 0, 0.5]]),
    qTrack(armL, [0, 0.4, 0.8], [[-2.0, 0, -0.5], [-2.4, 0, -0.7], [-2.0, 0, -0.5]]),
  ]);
  clips.die = mk('Die', 0.85, [
    qTrack(spine, [0, 0.85], [[0, 0, 0], [1.45, 0, 0.2]]),
    qTrack(head, [0, 0.85], [[0, 0, 0], [0.35, 0.2, 0]]),
  ]);
  clips.talk = mk('Talk', 1.2, [
    qTrack(head, [0, 0.4, 0.8, 1.2], [[0, 0, 0], [0.1, 0.12, 0], [-0.06, -0.1, 0], [0, 0, 0]]),
    qTrack(foreR, [0, 0.6, 1.2], [[-0.3, 0, 0], [-0.8, 0.15, 0], [-0.3, 0, 0]]),
  ]);
  clips.gesture = mk('Gesture', 1.2, [
    qTrack(armR, [0, 0.35, 0.7, 1.2], [[0, 0, 0], [-2.5, 0, 0.4], [-2.2, 0, 0.1], [0, 0, 0]]),
  ]);

  return clips;
}

// The vinish.dev rigs share one 1024x512 face UV layout; feature centres below are in that pixel space.
function paintFaceTexture(srcTex, appearance, skinHex, highRes) {
  const W = highRes ? 1024 : 512, H = W / 2, s = W / 1024;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  if (!g) return null;
  const female = appearance.gender === 'female';
  const eyeScale = 0.85 + (Number(appearance.eyeSize ?? 0.5)) * 0.4;
  const noseW = 0.8 + (Number(appearance.noseProfile ?? 0.5)) * 0.5;
  const mouthHalf = 36 + (Number(appearance.mouthWidth ?? 0.5)) * 20;
  const eyeColor = appearance.eyeColor || '#3b2818';
  const browColor = new THREE.Color(appearance.hairColor || '#1c1714').multiplyScalar(0.85).getStyle();
  const skin = new THREE.Color(skinHex);
  const lipColor = skin.clone().lerp(new THREE.Color(female ? 0xb4545a : 0x9a5a50), female ? 0.55 : 0.38).getStyle();
  const P = (x, y) => [x * s, y * s];
  const radial = (x, y, r, rgba) => {
    const [cx, cy] = P(x, y);
    const gr = g.createRadialGradient(cx, cy, 0, cx, cy, r * s);
    gr.addColorStop(0, rgba);
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(cx - r * s, cy - r * s, r * 2 * s, r * 2 * s);
  };

  g.fillStyle = skin.getStyle();
  g.fillRect(0, 0, W, H);
  radial(512, 300, 150, 'rgba(255,240,225,0.08)');
  radial(512, 425, 120, 'rgba(40,20,10,0.10)');
  radial(440, 318, 42, female ? 'rgba(215,95,95,0.20)' : 'rgba(190,90,80,0.09)');
  radial(584, 318, 42, female ? 'rgba(215,95,95,0.20)' : 'rgba(190,90,80,0.09)');
  for (const ex of [455, 569]) radial(ex, 252, 38, 'rgba(70,35,25,0.16)');

  // Nose bridge and tip
  g.strokeStyle = 'rgba(80,40,25,0.16)';
  g.lineWidth = 5 * s;
  g.lineCap = 'round';
  for (const side of [-1, 1]) {
    g.beginPath();
    g.moveTo(...P(512 + side * 9, 268));
    g.quadraticCurveTo(...P(512 + side * 12 * noseW, 305), ...P(512 + side * 16 * noseW, 330));
    g.stroke();
  }
  radial(512, 318, 14, 'rgba(255,240,230,0.18)');
  g.fillStyle = 'rgba(60,28,22,0.78)';
  for (const side of [-1, 1]) {
    g.beginPath();
    g.ellipse(...P(512 + side * 10 * noseW, 338), 6 * s * noseW, 3.2 * s, side * 0.25, 0, Math.PI * 2);
    g.fill();
  }
  g.strokeStyle = 'rgba(70,35,25,0.35)';
  g.lineWidth = 2.4 * s;
  g.beginPath();
  g.moveTo(...P(512 - 19 * noseW, 333));
  g.quadraticCurveTo(...P(512, 350), ...P(512 + 19 * noseW, 333));
  g.stroke();

  // Eyes
  for (const [ex, dir] of [[455, -1], [569, 1]]) {
    const hw = 28 * eyeScale, hh = 11 * eyeScale;
    const [cx, cy] = P(ex, 253);
    const almond = () => {
      g.beginPath();
      g.moveTo(cx - hw * s, cy);
      g.quadraticCurveTo(cx, cy - hh * 2 * s, cx + hw * s, cy);
      g.quadraticCurveTo(cx, cy + hh * 1.5 * s, cx - hw * s, cy);
      g.closePath();
    };
    g.save();
    almond();
    g.fillStyle = '#efe9e2';
    g.fill();
    g.clip();
    const ir = 10.8 * eyeScale * s;
    const ig = g.createRadialGradient(cx, cy - 1 * s, ir * 0.2, cx, cy, ir);
    ig.addColorStop(0, new THREE.Color(eyeColor).lerp(new THREE.Color(0xffffff), 0.25).getStyle());
    ig.addColorStop(0.75, eyeColor);
    ig.addColorStop(1, new THREE.Color(eyeColor).multiplyScalar(0.45).getStyle());
    g.fillStyle = ig;
    g.beginPath(); g.arc(cx, cy - 1 * s, ir, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#080808';
    g.beginPath(); g.arc(cx, cy - 1 * s, ir * 0.42, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.9)';
    g.beginPath(); g.arc(cx + ir * 0.35, cy - ir * 0.45, ir * 0.2, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(40,20,10,0.25)';
    g.fillRect(cx - hw * s, cy - hh * 2 * s, hw * 2 * s, hh * 0.9 * s);
    g.restore();
    g.strokeStyle = '#1a120e';
    g.lineWidth = (female ? 3.6 : 2.8) * s;
    g.beginPath();
    g.moveTo(cx - hw * s, cy);
    g.quadraticCurveTo(cx, cy - hh * 2 * s, cx + hw * s, cy);
    g.stroke();
    if (female) {
      g.lineWidth = 2 * s;
      const outer = cx + dir * hw * s;
      g.beginPath(); g.moveTo(outer, cy - 1 * s); g.lineTo(outer + dir * 6 * s, cy - 6 * s); g.stroke();
    }
    g.strokeStyle = 'rgba(60,30,20,0.35)';
    g.lineWidth = 1.4 * s;
    g.beginPath();
    g.moveTo(cx - hw * 0.8 * s, cy + 2 * s);
    g.quadraticCurveTo(cx, cy + hh * 1.45 * s, cx + hw * 0.8 * s, cy + 2 * s);
    g.stroke();

    // Brow
    g.strokeStyle = browColor;
    g.lineCap = 'round';
    const inner = P(ex - dir * 30, 221), peak = P(ex + dir * 4, 203), outerB = P(ex + dir * 34, 214);
    for (const [w, a] of [[(female ? 5.5 : 9), 1.0], [(female ? 3 : 5.5), 0.6]]) {
      g.globalAlpha = a;
      g.lineWidth = w * s;
      g.beginPath();
      g.moveTo(...inner);
      g.quadraticCurveTo(...peak, ...outerB);
      g.stroke();
    }
    g.globalAlpha = 1;
  }

  // Mouth
  const [mx, my] = P(512, 376);
  const mh = mouthHalf * s;
  g.fillStyle = lipColor;
  g.beginPath();
  g.moveTo(mx - mh, my);
  g.quadraticCurveTo(mx - mh * 0.45, my - 13 * s, mx - 5 * s, my - 9 * s);
  g.quadraticCurveTo(mx, my - 6 * s, mx + 5 * s, my - 9 * s);
  g.quadraticCurveTo(mx + mh * 0.45, my - 13 * s, mx + mh, my);
  g.quadraticCurveTo(mx, my + (female ? 21 : 16) * s, mx - mh, my);
  g.closePath();
  g.fill();
  g.strokeStyle = 'rgba(55,20,18,0.85)';
  g.lineWidth = 2.2 * s;
  g.beginPath();
  g.moveTo(mx - mh, my);
  g.quadraticCurveTo(mx, my + 3 * s, mx + mh, my);
  g.stroke();
  radial(512, 383, 10, 'rgba(255,235,225,0.22)');
  radial(512, 398, 18, 'rgba(60,30,20,0.12)');

  const tex = new THREE.CanvasTexture(cv);
  tex.flipY = srcTex ? srcTex.flipY : false;
  if (srcTex) { tex.wrapS = srcTex.wrapS; tex.wrapT = srcTex.wrapT; }
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

export async function createRealisticCharacterActor(loadModelFn, appearance = {}, highDetailShowcase = false, opts = {}) {
  const root = new THREE.Group();
  const primaryId = pickSurvivorModelId(appearance, highDetailShowcase);
  const fallbackId = appearance?.gender === 'female' ? 'rig_casual_woman' : 'rig_casual_man';

  let entry = await loadModelFn(primaryId);
  let loadedId = primaryId;
  if (!entry) { entry = await loadModelFn(fallbackId); loadedId = fallbackId; }
  const sharedFaceLayout = loadedId.startsWith('rig_');
  if (!entry) {
    const g = new THREE.CapsuleGeometry(0.28, 1.15, 6, 12);
    const m = new THREE.MeshStandardMaterial({ color: 0x6c757d, roughness: 0.7 });
    const mesh = new THREE.Mesh(g, m);
    mesh.position.y = 0.88;
    mesh.castShadow = true;
    root.add(mesh);
    return { root, setMotionState() {}, playAction() {}, attachWeapon() {}, update() {} };
  }

  const clone = SkeletonUtils.clone(entry.scene);

  clone.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(clone);
  const currentHeight = Math.max(0.4, box.max.y - box.min.y);
  const targetHeight = Math.min(1.98, Math.max(1.52, Number(appearance.heightMeters) || 1.75));
  const normScale = targetHeight / currentHeight;

  const build = appearance.bodyBuild || 'athletic';
  const widthScale = build === 'slim' ? 0.90 : build === 'heavy' ? 1.15 : build === 'medium' ? 1.04 : 0.98;
  clone.scale.set(normScale * widthScale, normScale, normScale * widthScale);

  clone.updateMatrixWorld(true);
  const alignedBox = new THREE.Box3().setFromObject(clone);
  const alignedCenter = new THREE.Vector3();
  alignedBox.getCenter(alignedCenter);
  clone.position.x -= alignedCenter.x;
  clone.position.z -= alignedCenter.z;
  clone.position.y -= alignedBox.min.y;

  const skinColor = appearance.skinTone ? new THREE.Color(appearance.skinTone) : null;
  const outfitColor = appearance.outfitColor ? new THREE.Color(appearance.outfitColor) : null;
  const hairColor = appearance.hairColor ? new THREE.Color(appearance.hairColor) : null;

  let baseSkin = null;
  clone.traverse((child) => {
    if (baseSkin || !child.isMesh) return;
    for (const m of (Array.isArray(child.material) ? child.material : [child.material])) {
      if (m && (m.name || '').toLowerCase().startsWith('skin')) { baseSkin = m.color.clone(); break; }
    }
  });
  const finalSkin = baseSkin ? baseSkin.clone() : new THREE.Color(appearance.skinTone || '#b67d56');
  if (skinColor) finalSkin.lerp(skinColor, 0.7);

  clone.traverse((child) => {
    if (!child.isMesh) return;
    child.castShadow = true;
    child.receiveShadow = true;
    const mats = Array.isArray(child.material) ? child.material : [child.material];
    const clonedMats = mats.map((m) => {
      if (!m) return m;
      const cm = m.clone();
      const mn = (cm.name || child.name || '').toLowerCase();
      if (sharedFaceLayout && mn.startsWith('face') && cm.map) {
        const painted = paintFaceTexture(cm.map, appearance, `#${finalSkin.getHexString()}`, highDetailShowcase || !!opts.localPlayer);
        if (painted) {
          cm.map = painted;
          cm.color.setRGB(1, 1, 1);
          cm.roughness = 0.58;
        } else if (skinColor) {
          cm.color.lerp(skinColor, 0.35);
        }
      } else if (mn.startsWith('skin') || mn.includes('flesh')) {
        cm.color.copy(finalSkin);
      } else if (skinColor && (mn.includes('face') || mn.includes('head'))) {
        cm.color.lerp(skinColor, 0.35);
      } else if (hairColor && mn.includes('hair')) {
        cm.color.lerp(hairColor, 0.55);
      } else if (outfitColor && (mn.includes('shirt') || mn.includes('jacket') || mn.includes('coat') || mn.includes('top') || mn.includes('cloth'))) {
        cm.color.lerp(outfitColor, 0.28);
      }
      if (cm.roughness !== undefined) cm.roughness = Math.max(0.32, cm.roughness);
      return cm;
    });
    child.material = Array.isArray(child.material) ? clonedMats : clonedMats[0];
  });

  root.add(clone);

  const mixer = new THREE.AnimationMixer(clone);
  const base = {};
  if (entry.animations && entry.animations.length > 0) {
    for (const clip of entry.animations) {
      const key = clip.name.toLowerCase();
      if (key.includes('idle') && !base.idle) base.idle = mixer.clipAction(clip);
      else if (key.includes('walk') && !base.walk) base.walk = mixer.clipAction(clip);
      else if (key.includes('run') && !base.run) base.run = mixer.clipAction(clip);
    }
  }

  const extraClips = buildSupplementalBoneClips(clone);
  if (!base.idle && extraClips.idle) base.idle = mixer.clipAction(extraClips.idle);

  // Poses and one-shots are additive layers, so the rig's real locomotion keeps driving every other bone.
  const layers = {};
  for (const [k, clip] of Object.entries(extraClips)) {
    if (!clip || k === 'idle') continue;
    clip.blendMode = THREE.AdditiveAnimationBlendMode;
    layers[k] = mixer.clipAction(clip, undefined, THREE.AdditiveAnimationBlendMode);
  }
  const POSE_LAYERS = ['crouch', 'swim', 'drive', 'fall', 'die'];
  const poseWeight = {};
  const poseTarget = {};
  for (const k of POSE_LAYERS) {
    if (!layers[k]) continue;
    poseWeight[k] = 0;
    poseTarget[k] = 0;
    if (k === 'die') {
      layers[k].setLoop(THREE.LoopOnce, 1);
      layers[k].clampWhenFinished = true;
    } else {
      layers[k].setLoop(THREE.LoopRepeat, Infinity);
    }
    layers[k].setEffectiveWeight(0);
    layers[k].play();
  }

  let activeBase = base.idle || base.walk || null;
  if (activeBase) activeBase.play();

  const switchBase = (next) => {
    if (!next || next === activeBase) return;
    const prev = activeBase;
    const stillBlending = next.isRunning() && next.getEffectiveWeight() > 0.02;
    const locomotion = (a) => a === base.walk || a === base.run;
    next.enabled = true;
    next.setEffectiveTimeScale(1);
    next.setEffectiveWeight(1);
    if (prev && locomotion(prev) && locomotion(next)) {
      next.time = (prev.time / prev.getClip().duration) * next.getClip().duration;
    } else if (!stillBlending) {
      next.time = 0;
    }
    next.play();
    if (prev) prev.crossFadeTo(next, locomotion(prev) && locomotion(next) ? 0.32 : 0.26, false);
    else next.fadeIn(0.2);
    activeBase = next;
  };

  const handBone =
    clone.getObjectByName('Hand_R') ||
    clone.getObjectByName('RightHand') ||
    clone.getObjectByName('mixamorigRightHand') ||
    clone.getObjectByName('hand_r');
  const weaponAnchor = new THREE.Group();
  if (handBone) {
    weaponAnchor.position.set(0.02, 0.04, 0.03);
    weaponAnchor.rotation.set(Math.PI / 2, 0, 0);
    handBone.add(weaponAnchor);
  } else {
    weaponAnchor.position.set(0.28, targetHeight * 0.58, 0.22);
    root.add(weaponAnchor);
  }

  let currentWeaponId = '';

  return {
    root,
    heightMeters: targetHeight,
    setMotionState(speedMps, sprinting, opts = {}) {
      const spd = Math.max(0, speedMps || 0);
      const still = opts.driving || opts.swimming;
      let next = base.idle || activeBase;
      if (!still) {
        const onRun = activeBase === base.run, onWalk = activeBase === base.walk;
        if (base.run && (spd > 5.4 || (onRun && spd > 4.7))) next = base.run;
        else if (base.walk && (spd > 0.45 || ((onWalk || onRun) && spd > 0.22))) next = base.walk;
      }
      switchBase(next);
      if (activeBase === base.walk) activeBase.setEffectiveTimeScale(THREE.MathUtils.clamp(spd / 2.4, 0.55, 1.7));
      else if (activeBase === base.run) activeBase.setEffectiveTimeScale(THREE.MathUtils.clamp(spd / 6.2, 0.8, 1.45));

      for (const k of POSE_LAYERS) if (k in poseTarget) poseTarget[k] = 0;
      if (opts.dead && 'die' in poseTarget) poseTarget.die = 1;
      else if (opts.swimming && 'swim' in poseTarget) poseTarget.swim = 1;
      else if (opts.driving && 'drive' in poseTarget) poseTarget.drive = 1;
      else if (opts.grounded === false && 'fall' in poseTarget) poseTarget.fall = 0.7;
      else if (opts.crouching && 'crouch' in poseTarget) poseTarget.crouch = 1;
    },
    playAction(actionName, durationMs = 450) {
      const act = layers[actionName];
      if (!act || POSE_LAYERS.includes(actionName)) return;
      const clipDur = act.getClip().duration;
      act.reset();
      act.setLoop(THREE.LoopOnce, 1);
      act.clampWhenFinished = false;
      act.setEffectiveTimeScale(durationMs > 0 ? THREE.MathUtils.clamp((clipDur * 1000) / durationMs, 0.6, 1.6) : 1);
      act.setEffectiveWeight(1);
      act.fadeIn(0.07);
      act.play();
    },
    async attachWeapon(weaponId) {
      if (weaponId === currentWeaponId) return;
      currentWeaponId = weaponId || '';
      while (weaponAnchor.children.length > 0) {
        weaponAnchor.remove(weaponAnchor.children[0]);
      }
      if (!weaponId) return;
      const mapped =
        weaponId === 'wpn_service_pistol' ? 'wpn_vinish_pistol' :
        weaponId === 'wpn_assault_carbine' ? 'wpn_vinish_assault_rifle' :
        weaponId === 'wpn_bolt_sniper' ? 'wpn_vinish_sniper_rifle' :
        weaponId;
      let wEntry = await loadModelFn(mapped);
      if (!wEntry) wEntry = await loadModelFn(weaponId);
      if (!wEntry) return;
      const wClone = wEntry.scene.clone(true);
      const wb = new THREE.Box3().setFromObject(wClone);
      const wMax = Math.max(0.1, wb.max.x - wb.min.x, wb.max.z - wb.min.z, wb.max.y - wb.min.y);
      const targetLen = weaponId.includes('pistol') || weaponId.includes('revolver') || weaponId.includes('machete') ? 0.30 : 0.76;
      wClone.scale.setScalar((targetLen / wMax) / (handBone ? normScale : 1.0));
      weaponAnchor.add(wClone);
    },
    update(dt) {
      const k = 1 - Math.exp(-9 * dt);
      for (const name of Object.keys(poseWeight)) {
        poseWeight[name] += (poseTarget[name] - poseWeight[name]) * k;
        layers[name].setEffectiveWeight(poseWeight[name] < 0.002 ? 0 : poseWeight[name]);
      }
      mixer.update(dt);
    },
  };
}

export async function createWildlifeActor(loadModelFn, animalId, targetHeight = 1.35) {
  const entry = await loadModelFn(animalId);
  if (!entry) return null;
  const root = new THREE.Group();
  const clone = SkeletonUtils.clone(entry.scene);

  clone.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(clone);
  const h = Math.max(0.2, b.max.y - b.min.y);
  clone.scale.multiplyScalar(targetHeight / h);
  clone.updateMatrixWorld(true);
  const b2 = new THREE.Box3().setFromObject(clone);
  const c = new THREE.Vector3();
  b2.getCenter(c);
  clone.position.set(-c.x, -b2.min.y, -c.z);
  clone.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
  root.add(clone);

  let mixer = null;
  if (entry.animations && entry.animations.length > 0) {
    mixer = new THREE.AnimationMixer(clone);
    const walkClip = entry.animations.find((a) => a.name.toLowerCase().includes('walk') || a.name.toLowerCase().includes('gallop')) || entry.animations[0];
    mixer.clipAction(walkClip).play();
  }
  return { root, mixer };
}
