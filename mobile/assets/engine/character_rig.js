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

export async function createRealisticCharacterActor(loadModelFn, appearance = {}, highDetailShowcase = false) {
  const root = new THREE.Group();
  const primaryId = pickSurvivorModelId(appearance, highDetailShowcase);
  const fallbackId = appearance?.gender === 'female' ? 'rig_casual_woman' : 'rig_casual_man';

  let entry = await loadModelFn(primaryId);
  if (!entry) entry = await loadModelFn(fallbackId);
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

  clone.traverse((child) => {
    if (!child.isMesh) return;
    child.castShadow = true;
    child.receiveShadow = true;
    const mats = Array.isArray(child.material) ? child.material : [child.material];
    const clonedMats = mats.map((m) => {
      if (!m) return m;
      const cm = m.clone();
      const mn = (cm.name || child.name || '').toLowerCase();
      if (skinColor && (mn.includes('skin') || mn.includes('face') || mn.includes('head') || mn.includes('flesh'))) {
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

  let mixer = new THREE.AnimationMixer(clone);
  const actions = {};
  let activeAction = null;
  let oneShotUntil = 0;

  if (entry.animations && entry.animations.length > 0) {
    for (const clip of entry.animations) {
      const key = clip.name.toLowerCase();
      if (key.includes('idle') && !actions.idle) actions.idle = mixer.clipAction(clip);
      else if (key.includes('walk') && !actions.walk) actions.walk = mixer.clipAction(clip);
      else if (key.includes('run') && !actions.run) actions.run = mixer.clipAction(clip);
    }
  }

  // Always inject supplemental clips (including natural Idle breathing if model only shipped Walk/Run)
  const extraClips = buildSupplementalBoneClips(clone);
  for (const [k, clip] of Object.entries(extraClips)) {
    if (clip && !actions[k]) actions[k] = mixer.clipAction(clip);
  }

  if (actions.idle) {
    actions.idle.play();
    activeAction = actions.idle;
  }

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
      if (!mixer || performance.now() < oneShotUntil) return;
      let next = actions.idle || activeAction;
      if (opts.dead && actions.die) next = actions.die;
      else if (opts.swimming && actions.swim) next = actions.swim;
      else if (opts.driving && actions.drive) next = actions.drive;
      else if (!opts.grounded && actions.fall) next = actions.fall;
      else if (opts.crouching && actions.crouch) next = actions.crouch;
      else if (speedMps > 4.2 && actions.run) next = actions.run;
      else if (speedMps > 0.35 && actions.walk) next = actions.walk;

      if (next && next !== activeAction) {
        if (activeAction) activeAction.fadeOut(0.16);
        next.reset().fadeIn(0.16).play();
        activeAction = next;
      }
      if (activeAction === actions.walk) {
        activeAction.timeScale = Math.max(0.7, Math.min(1.6, speedMps / 2.6));
      } else if (activeAction === actions.run) {
        activeAction.timeScale = Math.max(0.85, Math.min(1.5, speedMps / 5.5));
      }
    },
    playAction(actionName, durationMs = 450) {
      const act = actions[actionName];
      if (!mixer || !act) return;
      oneShotUntil = performance.now() + durationMs;
      if (activeAction && activeAction !== act) activeAction.fadeOut(0.08);
      act.reset().setLoop(THREE.LoopOnce, 1).fadeIn(0.08).play();
      act.clampWhenFinished = (actionName === 'die');
      activeAction = act;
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
      if (mixer) mixer.update(dt);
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
