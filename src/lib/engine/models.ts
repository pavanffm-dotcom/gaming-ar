import * as THREE from 'three';
import type { AttachmentId, WeaponId } from '../weapons';
import { BEAM_COLORS, type BeamColorId } from '../weapons';

export function createBrushedMetalTexture(baseHex = '#2a333f'): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, size, size);
    for (let y = 0; y < size; y++) {
      const shade = 200 + Math.floor(Math.sin(y * 1.7) * 18 + (Math.random() - 0.5) * 24);
      ctx.fillStyle = `rgba(${shade},${shade + 5},${shade + 12},0.07)`;
      ctx.fillRect(0, y, size, 1);
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 1;
    ctx.strokeRect(4, 4, size - 8, size - 8);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createArenaFloorTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#0e141c';
    ctx.fillRect(0, 0, size, size);

    ctx.strokeStyle = 'rgba(56, 189, 248, 0.16)';
    ctx.lineWidth = 2;
    const step = 64;
    for (let i = 0; i <= size; i += step) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, size);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(size, i);
      ctx.stroke();
    }

    ctx.strokeStyle = 'rgba(56, 189, 248, 0.32)';
    ctx.lineWidth = 3;
    ctx.strokeRect(0, 0, size, size);

    ctx.fillStyle = 'rgba(148, 163, 184, 0.16)';
    for (let x = 32; x < size; x += 64) {
      for (let y = 32; y < size; y += 64) {
        ctx.fillRect(x - 1, y - 1, 2, 2);
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 16);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export interface BlasterModelResult {
  group: THREE.Group;
  muzzlePoint: THREE.Object3D;
  emissiveMaterials: THREE.MeshStandardMaterial[];
  muzzleFlash: THREE.Mesh;
  dispose: () => void;
}

export function buildBlasterModel(
  weaponId: WeaponId,
  beamColorId: BeamColorId,
  attachments: AttachmentId[],
  sharedMetalMap?: THREE.Texture
): BlasterModelResult {
  const beam = BEAM_COLORS[beamColorId];
  const group = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const emissiveMaterials: THREE.MeshStandardMaterial[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const hullMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#252e3a',
      map: sharedMetalMap || null,
      roughness: 0.42,
      metalness: 0.72,
    })
  );
  const darkPolymerMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#131820',
      roughness: 0.82,
      metalness: 0.15,
    })
  );
  const alloyMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#64748b',
      roughness: 0.24,
      metalness: 0.9,
    })
  );
  const accentGlowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: beam.hex,
      emissive: beam.hex,
      emissiveIntensity: 2.1,
      roughness: 0.2,
      metalness: 0.1,
    })
  );
  emissiveMaterials.push(accentGlowMat);

  const hasBarrel = attachments.includes('overcharged_barrel');
  const hasVent = attachments.includes('cooling_vent');
  const hasExtCap = attachments.includes('extended_cap');

  const muzzlePoint = new THREE.Object3D();

  if (weaponId === 'pistol') {
    // Primary receiver
    const receiver = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.11, 0.12, 0.36)), hullMat);
    receiver.position.set(0, 0.04, -0.05);
    group.add(receiver);

    // Top brushed slide
    const slide = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.095, 0.055, 0.32)), alloyMat);
    slide.position.set(0, 0.11, -0.06);
    group.add(slide);

    // Ergonomic angled grip
    const grip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.085, 0.2, 0.11)), darkPolymerMat);
    grip.position.set(0, -0.1, 0.08);
    grip.rotation.x = 0.26;
    group.add(grip);

    // Barrel bore
    const barrel = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.028, 0.032, 0.18, 12)),
      alloyMat
    );
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.055, -0.28);
    group.add(barrel);

    // Side emissive rails
    for (const side of [-1, 1]) {
      const strip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.014, 0.022, 0.25)), accentGlowMat);
      strip.position.set(side * 0.058, 0.055, -0.08);
      group.add(strip);
    }

    // Rear reflex optic hood
    const sight = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.07, 0.045, 0.06)), darkPolymerMat);
    sight.position.set(0, 0.155, 0.05);
    group.add(sight);

    const sightDot = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.016, 0.016, 0.01)), accentGlowMat);
    sightDot.position.set(0, 0.155, 0.02);
    group.add(sightDot);

    if (hasBarrel) {
      const coil = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.042, 0.036, 0.16, 8)),
        hullMat
      );
      coil.rotation.x = Math.PI / 2;
      coil.position.set(0, 0.055, -0.39);
      group.add(coil);

      const ring = new THREE.Mesh(
        trackGeo(new THREE.TorusGeometry(0.04, 0.008, 8, 16)),
        accentGlowMat
      );
      ring.position.set(0, 0.055, -0.46);
      group.add(ring);
    }

    if (hasVent) {
      for (let i = 0; i < 3; i++) {
        const fin = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.125, 0.02, 0.018)), alloyMat);
        fin.position.set(0, 0.095, -0.14 - i * 0.045);
        group.add(fin);
      }
    }

    if (hasExtCap) {
      const cell = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.065, 0.06, 0.16)), darkPolymerMat);
      cell.position.set(0, -0.04, -0.16);
      group.add(cell);
      const cellGlow = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.05, 0.016, 0.12)), accentGlowMat);
      cellGlow.position.set(0, -0.072, -0.16);
      group.add(cellGlow);
    }

    muzzlePoint.position.set(0, 0.055, hasBarrel ? -0.5 : -0.39);
  } else if (weaponId === 'rifle') {
    // Main chassis
    const body = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.125, 0.14, 0.56)), hullMat);
    body.position.set(0, 0.03, -0.12);
    group.add(body);

    // Upper picatinny rail
    const rail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.07, 0.035, 0.48)), alloyMat);
    rail.position.set(0, 0.115, -0.11);
    group.add(rail);

    // Buttstock
    const stock = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.085, 0.13, 0.24)), darkPolymerMat);
    stock.position.set(0, 0.0, 0.26);
    group.add(stock);

    // Pistol grip & angled foregrip
    const grip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.075, 0.18, 0.095)), darkPolymerMat);
    grip.position.set(0, -0.11, 0.08);
    grip.rotation.x = 0.28;
    group.add(grip);

    const foregrip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.065, 0.11, 0.075)), darkPolymerMat);
    foregrip.position.set(0, -0.085, -0.25);
    foregrip.rotation.x = -0.2;
    group.add(foregrip);

    // Magazine capacitor
    const mag = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.072, hasExtCap ? 0.22 : 0.15, 0.1)), hullMat);
    mag.position.set(0, hasExtCap ? -0.14 : -0.105, -0.07);
    mag.rotation.x = 0.12;
    group.add(mag);

    // Twin barrel shroud
    const barrel = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.025, 0.03, 0.28, 12)),
      alloyMat
    );
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.045, -0.52);
    group.add(barrel);

    // Optic frame
    const opticBase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.08, 0.07, 0.12)), darkPolymerMat);
    opticBase.position.set(0, 0.165, -0.02);
    group.add(opticBase);

    const lens = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.056, 0.042, 0.012)),
      trackMat(
        new THREE.MeshStandardMaterial({
          color: beam.hex,
          emissive: beam.hex,
          emissiveIntensity: 1.4,
          transparent: true,
          opacity: 0.45,
          roughness: 0.1,
          metalness: 0.1,
        })
      )
    );
    lens.position.set(0, 0.172, -0.065);
    group.add(lens);
    emissiveMaterials.push(lens.material as THREE.MeshStandardMaterial);

    // Side emissive energy tubes
    for (const side of [-1, 1]) {
      const strip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.016, 0.028, 0.42)), accentGlowMat);
      strip.position.set(side * 0.068, 0.04, -0.14);
      group.add(strip);
    }

    if (hasBarrel) {
      const shroud = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.044, 0.036, 0.22, 8)),
        hullMat
      );
      shroud.rotation.x = Math.PI / 2;
      shroud.position.set(0, 0.045, -0.64);
      group.add(shroud);
      const glowRing = new THREE.Mesh(
        trackGeo(new THREE.TorusGeometry(0.042, 0.008, 8, 16)),
        accentGlowMat
      );
      glowRing.position.set(0, 0.045, -0.73);
      group.add(glowRing);
    }

    if (hasVent) {
      for (let i = 0; i < 4; i++) {
        const fin = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.155, 0.026, 0.022)), alloyMat);
        fin.position.set(0, 0.085, -0.22 - i * 0.06);
        group.add(fin);
      }
    }

    muzzlePoint.position.set(0, 0.045, hasBarrel ? -0.78 : -0.68);
  } else {
    // Plasma Launcher — heavy silhouette with twin containment coils
    const chassis = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.2, 0.19, 0.56)), hullMat);
    chassis.position.set(0, 0.03, -0.12);
    group.add(chassis);

    // Wide cylindrical containment chamber
    const chamber = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.095, 0.095, 0.44, 16)),
      alloyMat
    );
    chamber.rotation.x = Math.PI / 2;
    chamber.position.set(0, 0.055, -0.26);
    group.add(chamber);

    // Exposed glowing plasma core rings
    for (let i = 0; i < 3; i++) {
      const coil = new THREE.Mesh(
        trackGeo(new THREE.TorusGeometry(0.112, 0.016, 10, 20)),
        accentGlowMat
      );
      coil.position.set(0, 0.055, -0.18 - i * 0.12);
      group.add(coil);
    }

    // Emitter bell muzzle
    const bell = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.128, 0.088, 0.15, 16)),
      darkPolymerMat
    );
    bell.rotation.x = Math.PI / 2;
    bell.position.set(0, 0.055, -0.52);
    group.add(bell);

    // Heavy grip + shoulder brace
    const grip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.09, 0.2, 0.11)), darkPolymerMat);
    grip.position.set(0, -0.12, 0.08);
    grip.rotation.x = 0.24;
    group.add(grip);

    const topRail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.075, 0.04, 0.38)), darkPolymerMat);
    topRail.position.set(0, 0.155, -0.06);
    group.add(topRail);

    const brace = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.14, 0.16, 0.2)), darkPolymerMat);
    brace.position.set(0, 0.02, 0.22);
    group.add(brace);

    if (hasBarrel) {
      const extBell = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.145, 0.12, 0.14, 10)),
        hullMat
      );
      extBell.rotation.x = Math.PI / 2;
      extBell.position.set(0, 0.055, -0.64);
      group.add(extBell);
    }

    if (hasVent) {
      for (const side of [-1, 1]) {
        const wing = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.06, 0.13, 0.3)), alloyMat);
        wing.position.set(side * 0.135, 0.045, -0.16);
        group.add(wing);
      }
    }

    if (hasExtCap) {
      const tank = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.055, 0.055, 0.28, 12)),
        accentGlowMat
      );
      tank.rotation.x = Math.PI / 2;
      tank.position.set(0, -0.105, -0.2);
      group.add(tank);
    }

    muzzlePoint.position.set(0, 0.055, hasBarrel ? -0.73 : -0.62);
  }

  group.add(muzzlePoint);

  // Muzzle flash star sphere at emitter tip
  const flashMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: beam.coreHex,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const muzzleFlash = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(weaponId === 'plasma' ? 0.18 : 0.095, 0)), flashMat);
  muzzleFlash.position.copy(muzzlePoint.position);
  muzzleFlash.visible = false;
  group.add(muzzleFlash);

  const dispose = () => {
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
  };

  return { group, muzzlePoint, emissiveMaterials, muzzleFlash, dispose };
}

export interface EnemyVisualRefs {
  group: THREE.Group;
  bodyHitMeshes: THREE.Mesh[];
  weakPointMeshes: THREE.Mesh[];
  shieldMesh?: THREE.Mesh;
  spinRings: THREE.Object3D[];
  flashMaterials: THREE.MeshStandardMaterial[];
  baseEmissive: Map<THREE.MeshStandardMaterial, { hex: number; intensity: number }>;
  dispose: () => void;
}

export function buildScoutDrone(): EnemyVisualRefs {
  const group = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const bodyHitMeshes: THREE.Mesh[] = [];
  const weakPointMeshes: THREE.Mesh[] = [];
  const flashMaterials: THREE.MeshStandardMaterial[] = [];
  const baseEmissive = new Map<THREE.MeshStandardMaterial, { hex: number; intensity: number }>();

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.MeshStandardMaterial>(m: T): T => {
    materials.push(m);
    flashMaterials.push(m);
    baseEmissive.set(m, { hex: m.emissive.getHex(), intensity: m.emissiveIntensity });
    return m;
  };

  const armorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#2c3543',
      roughness: 0.45,
      metalness: 0.78,
    })
  );
  const trimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#64748b',
      roughness: 0.28,
      metalness: 0.88,
    })
  );
  const eyeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#fb7185',
      emissive: '#ef4444',
      emissiveIntensity: 2.3,
      roughness: 0.15,
      metalness: 0.1,
    })
  );

  // Core hull
  const hull = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.56, 1)), armorMat);
  hull.scale.set(1.08, 0.78, 1.15);
  group.add(hull);
  bodyHitMeshes.push(hull);

  // Top crown plate
  const crown = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.32, 0.46, 0.18, 6)), trimMat);
  crown.position.set(0, 0.36, -0.04);
  group.add(crown);
  bodyHitMeshes.push(crown);

  // Swept side wings
  for (const side of [-1, 1]) {
    const wing = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.82, 0.1, 0.4)), armorMat);
    wing.position.set(side * 0.74, 0.04, 0.08);
    wing.rotation.z = side * -0.18;
    wing.rotation.y = side * -0.22;
    group.add(wing);
    bodyHitMeshes.push(wing);

    const tip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.14, 0.14, 0.46)), trimMat);
    tip.position.set(side * 1.14, -0.03, 0.16);
    group.add(tip);
    bodyHitMeshes.push(tip);
  }

  // Glowing front optic eye (weak point!)
  const eye = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.24, 14, 12)), eyeMat);
  eye.position.set(0, 0.02, 0.56);
  group.add(eye);
  weakPointMeshes.push(eye);

  // Thruster ring underneath
  const ring = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.34, 0.055, 8, 16)), trimMat);
  ring.rotation.x = Math.PI / 2;
  ring.position.set(0, -0.44, 0);
  group.add(ring);

  return {
    group,
    bodyHitMeshes,
    weakPointMeshes,
    spinRings: [ring],
    flashMaterials,
    baseEmissive,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}

export function buildHeavyShieldDrone(): EnemyVisualRefs {
  const group = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const bodyHitMeshes: THREE.Mesh[] = [];
  const weakPointMeshes: THREE.Mesh[] = [];
  const flashMaterials: THREE.MeshStandardMaterial[] = [];
  const baseEmissive = new Map<THREE.MeshStandardMaterial, { hex: number; intensity: number }>();

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.MeshStandardMaterial>(m: T): T => {
    materials.push(m);
    flashMaterials.push(m);
    baseEmissive.set(m, { hex: m.emissive.getHex(), intensity: m.emissiveIntensity });
    return m;
  };

  const hullMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#1e293b',
      roughness: 0.52,
      metalness: 0.8,
    })
  );
  const goldTrimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#94a3b8',
      roughness: 0.22,
      metalness: 0.92,
    })
  );
  const coreMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#f59e0b',
      emissive: '#f59e0b',
      emissiveIntensity: 2.2,
      roughness: 0.15,
      metalness: 0.1,
    })
  );

  const torso = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.45, 1.0, 0.92)), hullMat);
  group.add(torso);
  bodyHitMeshes.push(torso);

  // Twin side armored turbine pods
  for (const side of [-1, 1]) {
    const pod = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.32, 0.36, 1.15, 10)), goldTrimMat);
    pod.position.set(side * 1.02, 0, -0.05);
    group.add(pod);
    bodyHitMeshes.push(pod);

    const vent = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.24, 0.22, 0.5)), hullMat);
    vent.position.set(side * 1.02, 0.6, 0.05);
    group.add(vent);
    bodyHitMeshes.push(vent);
  }

  // Lower plasma turret
  const turret = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.18, 0.24, 0.42, 10)), hullMat);
  turret.rotation.x = Math.PI / 2;
  turret.position.set(0, -0.45, 0.46);
  group.add(turret);
  bodyHitMeshes.push(turret);

  // Glowing reactor core (weak point above front shield seam)
  const core = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.34, 0)), coreMat);
  core.position.set(0, 0.64, 0.16);
  group.add(core);
  weakPointMeshes.push(core);

  // Protective energy dome shield
  const shieldGeo = trackGeo(new THREE.IcosahedronGeometry(1.52, 1));
  const shieldMat = new THREE.MeshStandardMaterial({
    color: '#38bdf8',
    emissive: '#0284c7',
    emissiveIntensity: 1.15,
    transparent: true,
    opacity: 0.26,
    roughness: 0.1,
    metalness: 0.2,
    depthWrite: false,
    wireframe: false,
  });
  materials.push(shieldMat);
  const shieldMesh = new THREE.Mesh(shieldGeo, shieldMat);
  shieldMesh.renderOrder = 5;
  group.add(shieldMesh);

  // Wireframe shield rim lattice
  const latticeMat = new THREE.MeshBasicMaterial({
    color: '#7dd3fc',
    wireframe: true,
    transparent: true,
    opacity: 0.35,
    depthWrite: false,
  });
  materials.push(latticeMat);
  const lattice = new THREE.Mesh(shieldGeo, latticeMat);
  lattice.scale.setScalar(1.01);
  shieldMesh.add(lattice);

  return {
    group,
    bodyHitMeshes,
    weakPointMeshes,
    shieldMesh,
    spinRings: [shieldMesh],
    flashMaterials,
    baseEmissive,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}

export function buildHydraBoss(): EnemyVisualRefs {
  const group = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const bodyHitMeshes: THREE.Mesh[] = [];
  const weakPointMeshes: THREE.Mesh[] = [];
  const spinRings: THREE.Object3D[] = [];
  const flashMaterials: THREE.MeshStandardMaterial[] = [];
  const baseEmissive = new Map<THREE.MeshStandardMaterial, { hex: number; intensity: number }>();

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.MeshStandardMaterial>(m: T): T => {
    materials.push(m);
    flashMaterials.push(m);
    baseEmissive.set(m, { hex: m.emissive.getHex(), intensity: m.emissiveIntensity });
    return m;
  };

  const armorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#1b222c',
      roughness: 0.45,
      metalness: 0.85,
    })
  );
  const steelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#64748b',
      roughness: 0.25,
      metalness: 0.92,
    })
  );
  const coreGlowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#f43f5e',
      emissive: '#e11d48',
      emissiveIntensity: 2.5,
      roughness: 0.15,
      metalness: 0.1,
    })
  );

  // Massive central core sphere
  const core = new THREE.Mesh(trackGeo(new THREE.IcosahedronGeometry(1.18, 1)), coreGlowMat);
  group.add(core);
  bodyHitMeshes.push(core);

  // Armored polar caps
  for (const dir of [-1, 1]) {
    const cap = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.95, 1.38, 0.55, 8)), armorMat);
    cap.position.set(0, dir * 1.18, 0);
    group.add(cap);
    bodyHitMeshes.push(cap);
  }

  // Two counter-rotating gyroscopic armor rings
  const ring1 = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(2.0, 0.16, 10, 28)), steelMat);
  group.add(ring1);
  spinRings.push(ring1);
  bodyHitMeshes.push(ring1);

  const ring2 = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(2.45, 0.12, 10, 28)), armorMat);
  ring2.rotation.x = Math.PI / 2.2;
  group.add(ring2);
  spinRings.push(ring2);
  bodyHitMeshes.push(ring2);

  // 3 destructible weak-point pylons around the equator
  for (let i = 0; i < 3; i++) {
    const angle = (i * Math.PI * 2) / 3;
    const pylon = new THREE.Group();
    const strut = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.32, 0.34, 1.4)), armorMat);
    strut.position.set(0, 0, 1.85);
    pylon.add(strut);
    bodyHitMeshes.push(strut);

    const wpMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#facc15',
        emissive: '#f59e0b',
        emissiveIntensity: 2.6,
        roughness: 0.15,
        metalness: 0.15,
      })
    );
    const wp = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.54, 0)), wpMat);
    wp.position.set(0, 0, 2.62);
    wp.userData.weakPointIndex = i;
    wp.userData.weakPointHp = 120;
    wp.userData.weakPointMaxHp = 120;
    pylon.add(wp);
    weakPointMeshes.push(wp);

    pylon.rotation.y = angle;
    group.add(pylon);
  }

  return {
    group,
    bodyHitMeshes,
    weakPointMeshes,
    spinRings,
    flashMaterials,
    baseEmissive,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
