import * as THREE from './three.module.min.js';
import * as SkeletonUtils from './SkeletonUtils.js';

// ============================================================================
// CAOS REALISTIC RIGGED CHARACTER SYSTEM — OND-S
// Uses genuine 17-bone animated humanoid GLBs (vinish.dev), realistic Mint.gg
// clothed models, and Grab3D 4K PBR rigged showcase models.
// Zero blocky capsules and zero floating face spheres.
// ============================================================================

export function pickSurvivorModelId(appearance, highDetailShowcase = false) {
  const gender = appearance?.gender || 'male';
  const top = (appearance?.topOutfit || '').toLowerCase();

  if (highDetailShowcase) {
    if (gender === 'female') {
      if (top.includes('tactica') || top.includes('militar')) return 'hd_female_soldier';
      if (top.includes('mecan') || top.includes('chaleco')) return 'hd_female_mechanic';
      return 'hd_woman_sweater';
    }
    if (top.includes('tactica') || top.includes('explor')) return 'hd_jungle_explorer';
    if (top.includes('mecan')) return 'hd_mechanic';
    return 'hd_hiker';
  }

  // Real-time animated gameplay models (17-bone rigged + Idle/Walk/Run)
  if (gender === 'female') {
    if (top.includes('medico')) return 'rig_doctor';
    if (top.includes('tactica') || top.includes('militar') || top.includes('explor')) return 'rig_runner_woman';
    if (top.includes('urbana') || top.includes('chaqueta')) return 'rig_casual_woman';
    return 'rig_business_woman';
  }
  if (top.includes('tactica') || top.includes('militar')) return 'rig_soldier';
  if (top.includes('mecan') || top.includes('obrero')) return 'rig_worker';
  if (top.includes('urbana')) return 'rig_business_man';
  return 'rig_casual_man';
}

export async function createRealisticCharacterActor(loadModelFn, appearance = {}, highDetailShowcase = false) {
  const root = new THREE.Group();
  const primaryId = pickSurvivorModelId(appearance, highDetailShowcase);
  const fallbackId = appearance?.gender === 'female' ? 'rig_casual_woman' : 'rig_casual_man';

  let entry = await loadModelFn(primaryId);
  if (!entry) entry = await loadModelFn(fallbackId);
  if (!entry) {
    // Minimal fallback only if local files not yet synced
    const g = new THREE.CapsuleGeometry(0.28, 1.15, 6, 12);
    const m = new THREE.MeshStandardMaterial({ color: 0x6c757d, roughness: 0.7 });
    const mesh = new THREE.Mesh(g, m);
    mesh.position.y = 0.88;
    mesh.castShadow = true;
    root.add(mesh);
    return {
      root,
      setMotionState() {},
      attachWeapon() {},
      update() {},
    };
  }

  const clone = SkeletonUtils.clone(entry.scene);

  // Measure real bounding box to normalize height cleanly to appearance.heightMeters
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

  // Subtle PBR tinting for skin tone, hair & jacket colors without replacing real normal maps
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

  // Setup AnimationMixer with Idle / Walk / Run crossfading
  let mixer = null;
  const actions = {};
  let activeAction = null;

  if (entry.animations && entry.animations.length > 0) {
    mixer = new THREE.AnimationMixer(clone);
    for (const clip of entry.animations) {
      const key = clip.name.toLowerCase();
      if (key.includes('idle') && !actions.idle) actions.idle = mixer.clipAction(clip);
      else if (key.includes('walk') && !actions.walk) actions.walk = mixer.clipAction(clip);
      else if (key.includes('run') && !actions.run) actions.run = mixer.clipAction(clip);
      else if (!actions.idle) actions.idle = mixer.clipAction(clip);
    }
    if (actions.idle) {
      actions.idle.play();
      activeAction = actions.idle;
    }
  }

  // Locate right hand bone for holding weapons cleanly
  const handBone =
    clone.getObjectByName('Hand_R') ||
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
    setMotionState(speedMps, sprinting) {
      if (!mixer) return;
      let next = actions.idle || activeAction;
      if (speedMps > 4.2 && actions.run) next = actions.run;
      else if (speedMps > 0.35 && actions.walk) next = actions.walk;
      if (next && next !== activeAction) {
        if (activeAction) activeAction.fadeOut(0.18);
        next.reset().fadeIn(0.18).play();
        activeAction = next;
      }
      if (activeAction === actions.walk) {
        activeAction.timeScale = Math.max(0.7, Math.min(1.6, speedMps / 2.6));
      } else if (activeAction === actions.run) {
        activeAction.timeScale = Math.max(0.85, Math.min(1.5, speedMps / 5.5));
      }
    },
    async attachWeapon(weaponId) {
      if (weaponId === currentWeaponId) return;
      currentWeaponId = weaponId || '';
      while (weaponAnchor.children.length > 0) {
        weaponAnchor.remove(weaponAnchor.children[0]);
      }
      if (!weaponId) return;
      const wEntry = await loadModelFn(weaponId);
      if (!wEntry) return;
      const wClone = wEntry.scene.clone(true);
      const wb = new THREE.Box3().setFromObject(wClone);
      const wMax = Math.max(0.1, wb.max.x - wb.min.x, wb.max.z - wb.min.z, wb.max.y - wb.min.y);
      const targetLen = weaponId.includes('pistol') || weaponId.includes('revolver') || weaponId.includes('knife') ? 0.28 : 0.72;
      wClone.scale.setScalar((targetLen / wMax) / (handBone ? normScale : 1.0));
      weaponAnchor.add(wClone);
    },
    update(dt) {
      if (mixer) mixer.update(dt);
    },
  };
}
