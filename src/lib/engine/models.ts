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
      const shade = 200 + Math.floor(Math.sin(y * 1.9) * 18 + (Math.random() - 0.5) * 26);
      ctx.fillStyle = `rgba(${shade},${shade + 6},${shade + 14},0.08)`;
      ctx.fillRect(0, y, size, 1);
    }
    // Panel seam lines for realism
    ctx.strokeStyle = 'rgba(0,0,0,0.22)';
    ctx.lineWidth = 2;
    ctx.strokeRect(4, 4, size - 8, size - 8);
    ctx.beginPath();
    ctx.moveTo(0, size * 0.5);
    ctx.lineTo(size, size * 0.5);
    ctx.stroke();
    // Corner rivets
    ctx.fillStyle = 'rgba(226,232,240,0.24)';
    for (const [rx, ry] of [
      [10, 10],
      [size - 10, 10],
      [10, size - 10],
      [size - 10, size - 10],
    ]) {
      ctx.beginPath();
      ctx.arc(rx, ry, 2, 0, Math.PI * 2);
      ctx.fill();
    }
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
    ctx.fillStyle = '#0c121a';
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

    ctx.strokeStyle = 'rgba(56, 189, 248, 0.34)';
    ctx.lineWidth = 3;
    ctx.strokeRect(0, 0, size, size);

    ctx.fillStyle = 'rgba(148, 163, 184, 0.2)';
    for (let x = 32; x < size; x += 64) {
      for (let y = 32; y < size; y += 64) {
        ctx.fillRect(x - 1.5, y - 1.5, 3, 3);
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

// Helper to extrude crisp beveled weapon chassis profiles along the Z axis (length)
function makeBeveledProfile(
  points: [number, number][],
  width: number,
  bevel = 0.012
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) {
    shape.lineTo(points[i][0], points[i][1]);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 8,
  });
  // Rotate so shape X maps to -Z (forward barrel), shape Y stays Y (up), extrusion depth centers on X
  geo.translate(0, 0, -width / 2);
  geo.rotateY(Math.PI / 2);
  return geo;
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

  const armorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#2e3846',
      map: sharedMetalMap || null,
      roughness: 0.38,
      metalness: 0.78,
    })
  );
  const darkPolymerMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#121821',
      roughness: 0.82,
      metalness: 0.14,
    })
  );
  const chromeAlloyMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#8fa0b5',
      roughness: 0.2,
      metalness: 0.94,
    })
  );
  const accentMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#475569',
      roughness: 0.35,
      metalness: 0.82,
    })
  );
  const accentGlowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: beam.hex,
      emissive: beam.hex,
      emissiveIntensity: 2.3,
      roughness: 0.15,
      metalness: 0.08,
    })
  );
  const opticGlassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: beam.hex,
      emissive: beam.hex,
      emissiveIntensity: 1.4,
      transparent: true,
      opacity: 0.42,
      roughness: 0.08,
      metalness: 0.1,
    })
  );
  emissiveMaterials.push(accentGlowMat, opticGlassMat);

  const hasBarrel = attachments.includes('overcharged_barrel');
  const hasVent = attachments.includes('cooling_vent');
  const hasExtCap = attachments.includes('extended_cap');
  const muzzlePoint = new THREE.Object3D();

  if (weaponId === 'smg') {
    // STRIKER SMG (20 DMG) — Compact angled bullpup chassis + drum capacitor
    const bodyGeo = trackGeo(
      makeBeveledProfile(
        [
          [-0.22, -0.02],
          [0.3, -0.02],
          [0.36, 0.03],
          [0.3, 0.11],
          [-0.14, 0.125],
          [-0.27, 0.05],
        ],
        0.105
      )
    );
    const body = new THREE.Mesh(bodyGeo, armorMat);
    group.add(body);

    // Compact rear cheek plate
    const stock = new THREE.Mesh(
      trackGeo(makeBeveledProfile([[-0.34, -0.08], [-0.18, -0.02], [-0.18, 0.1], [-0.34, 0.07]], 0.08, 0.008)),
      darkPolymerMat
    );
    group.add(stock);

    // Twin short rapid barrels
    for (const yOff of [0.065, 0.025]) {
      const brl = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.017, 0.02, 0.2, 12)),
        chromeAlloyMat
      );
      brl.rotation.x = Math.PI / 2;
      brl.position.set(0, yOff, -0.43);
      group.add(brl);
    }

    // Cylindrical drum magazine underneath
    const drum = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.078, 0.078, 0.13, 18)),
      darkPolymerMat
    );
    drum.rotation.z = Math.PI / 2;
    drum.position.set(0, -0.085, -0.1);
    group.add(drum);

    const drumGlow = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.068, 0.008, 8, 24)),
      accentGlowMat
    );
    drumGlow.rotation.y = Math.PI / 2;
    drumGlow.position.set(0.068, -0.085, -0.1);
    group.add(drumGlow);
    const drumGlowL = drumGlow.clone();
    drumGlowL.position.x = -0.068;
    group.add(drumGlowL);

    // Angled grip & mini reflex ring
    const grip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.065, 0.16, 0.085)), darkPolymerMat);
    grip.position.set(0, -0.1, 0.13);
    grip.rotation.x = 0.28;
    group.add(grip);

    const optic = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.036, 0.008, 8, 18)), accentMat);
    optic.position.set(0, 0.165, -0.03);
    group.add(optic);
    const opticDot = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.028, 16)), opticGlassMat);
    opticDot.position.set(0, 0.165, -0.03);
    group.add(opticDot);

    // Glowing side energy strips
    for (const side of [-1, 1]) {
      const strip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.012, 0.02, 0.34)), accentGlowMat);
      strip.position.set(side * 0.066, 0.055, -0.06);
      group.add(strip);
    }

    muzzlePoint.position.set(0, 0.05, -0.54);
  } else if (weaponId === 'pistol') {
    // PULSE PISTOL (30 DMG) — Sleek chamfered sci-fi sidearm + laser under-module
    const slideGeo = trackGeo(
      makeBeveledProfile(
        [
          [-0.14, 0.04],
          [0.29, 0.04],
          [0.33, 0.075],
          [0.28, 0.135],
          [-0.12, 0.135],
          [-0.16, 0.09],
        ],
        0.082,
        0.01
      )
    );
    const slide = new THREE.Mesh(slideGeo, chromeAlloyMat);
    group.add(slide);

    const frameGeo = trackGeo(
      makeBeveledProfile(
        [
          [-0.12, -0.015],
          [0.24, -0.015],
          [0.27, 0.045],
          [-0.13, 0.045],
        ],
        0.076,
        0.008
      )
    );
    const frame = new THREE.Mesh(frameGeo, armorMat);
    group.add(frame);

    const gripGeo = trackGeo(
      makeBeveledProfile(
        [
          [-0.18, -0.22],
          [-0.08, -0.22],
          [-0.01, -0.01],
          [-0.12, -0.01],
        ],
        0.068,
        0.009
      )
    );
    const grip = new THREE.Mesh(gripGeo, darkPolymerMat);
    group.add(grip);

    // Barrel + glowing compensator tip
    const barrel = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.022, 0.026, 0.14, 14)),
      darkPolymerMat
    );
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.075, -0.37);
    group.add(barrel);

    const compRing = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.026, 0.006, 8, 16)),
      accentGlowMat
    );
    compRing.position.set(0, 0.075, -0.435);
    group.add(compRing);

    // Under-barrel tactical module
    const moduleBox = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.056, 0.046, 0.16)),
      darkPolymerMat
    );
    moduleBox.position.set(0, -0.042, -0.15);
    group.add(moduleBox);

    const laserEye = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.01, 0.01, 0.02, 10)),
      accentGlowMat
    );
    laserEye.rotation.x = Math.PI / 2;
    laserEye.position.set(0, -0.042, -0.235);
    group.add(laserEye);

    for (const side of [-1, 1]) {
      const strip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.012, 0.018, 0.25)), accentGlowMat);
      strip.position.set(side * 0.052, 0.085, -0.09);
      group.add(strip);
    }

    // Rear night sight
    const sight = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.06, 0.036, 0.05)), darkPolymerMat);
    sight.position.set(0, 0.16, 0.08);
    group.add(sight);

    muzzlePoint.position.set(0, 0.075, -0.45);
  } else if (weaponId === 'rifle') {
    // VIPER RIFLE (35 DMG) — Sculpted tactical carbine with tube holo-sight & angled stock
    const bodyGeo = trackGeo(
      makeBeveledProfile(
        [
          [-0.22, -0.03],
          [0.36, -0.025],
          [0.44, 0.02],
          [0.38, 0.1],
          [-0.18, 0.115],
          [-0.26, 0.06],
        ],
        0.105,
        0.012
      )
    );
    const body = new THREE.Mesh(bodyGeo, armorMat);
    group.add(body);

    // Sculpted rear stock
    const stockGeo = trackGeo(
      makeBeveledProfile(
        [
          [-0.52, -0.085],
          [-0.23, -0.015],
          [-0.23, 0.095],
          [-0.52, 0.075],
        ],
        0.075,
        0.01
      )
    );
    const stock = new THREE.Mesh(stockGeo, darkPolymerMat);
    group.add(stock);

    // Fluted metallic barrel shroud + muzzle brake
    const barrel = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.024, 0.028, 0.34, 14)),
      chromeAlloyMat
    );
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.045, -0.56);
    group.add(barrel);

    const brake = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.036, 0.03, 0.085, 8)),
      darkPolymerMat
    );
    brake.rotation.x = Math.PI / 2;
    brake.position.set(0, 0.045, -0.73);
    group.add(brake);

    // Angled curved magazine
    const magGeo = trackGeo(
      makeBeveledProfile(
        [
          [0.02, -0.02],
          [0.13, -0.02],
          [0.18, -0.22],
          [0.08, -0.23],
        ],
        0.066,
        0.006
      )
    );
    const mag = new THREE.Mesh(magGeo, darkPolymerMat);
    group.add(mag);

    const grip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.068, 0.17, 0.09)), darkPolymerMat);
    grip.position.set(0, -0.1, 0.1);
    grip.rotation.x = 0.28;
    group.add(grip);

    const foregrip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.056, 0.11, 0.064)), darkPolymerMat);
    foregrip.position.set(0, -0.082, -0.28);
    foregrip.rotation.x = -0.2;
    group.add(foregrip);

    // Top tube holographic optic
    const riser = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.062, 0.038, 0.16)), accentMat);
    riser.position.set(0, 0.135, -0.01);
    group.add(riser);

    const scopeTube = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.038, 0.038, 0.17, 16)),
      darkPolymerMat
    );
    scopeTube.rotation.x = Math.PI / 2;
    scopeTube.position.set(0, 0.18, -0.01);
    group.add(scopeTube);

    const lens = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.031, 16)), opticGlassMat);
    lens.position.set(0, 0.18, -0.097);
    lens.rotation.y = Math.PI;
    group.add(lens);

    for (const side of [-1, 1]) {
      const railGlow = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.014, 0.022, 0.48)),
        accentGlowMat
      );
      railGlow.position.set(side * 0.068, 0.045, -0.14);
      group.add(railGlow);
    }

    muzzlePoint.position.set(0, 0.045, -0.79);
  } else if (weaponId === 'sniper') {
    // RAIL SNIPER (50 DMG) — Long split twin electromagnetic railgun with precision scope
    const chassisGeo = trackGeo(
      makeBeveledProfile(
        [
          [-0.24, -0.035],
          [0.34, -0.035],
          [0.42, 0.03],
          [0.32, 0.105],
          [-0.22, 0.11],
        ],
        0.105,
        0.01
      )
    );
    const chassis = new THREE.Mesh(chassisGeo, armorMat);
    group.add(chassis);

    // Long sniper cheek-rest stock
    const stockGeo = trackGeo(
      makeBeveledProfile(
        [
          [-0.64, -0.095],
          [-0.24, -0.02],
          [-0.24, 0.09],
          [-0.58, 0.08],
          [-0.64, 0.02],
        ],
        0.072,
        0.01
      )
    );
    const stock = new THREE.Mesh(stockGeo, darkPolymerMat);
    group.add(stock);

    // Iconic SPLIT twin magnetic rail barrels + glowing accelerator core down the middle
    for (const yOff of [0.088, 0.018]) {
      const rail = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.052, 0.034, 0.72)),
        chromeAlloyMat
      );
      rail.position.set(0, yOff, -0.7);
      group.add(rail);
    }
    const coreBeam = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.02, 0.022, 0.68)),
      accentGlowMat
    );
    coreBeam.position.set(0, 0.053, -0.68);
    group.add(coreBeam);

    // Accelerator clamps along the twin rails
    for (let i = 0; i < 4; i++) {
      const clamp = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.096, 0.115, 0.028)),
        darkPolymerMat
      );
      clamp.position.set(0, 0.053, -0.44 - i * 0.16);
      group.add(clamp);
    }

    // Long high-power optical scope
    const mountF = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.048, 0.05, 0.04)), accentMat);
    mountF.position.set(0, 0.138, -0.14);
    group.add(mountF);
    const mountR = mountF.clone();
    mountR.position.z = 0.06;
    group.add(mountR);

    const scopeBody = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.034, 0.034, 0.34, 16)),
      darkPolymerMat
    );
    scopeBody.rotation.x = Math.PI / 2;
    scopeBody.position.set(0, 0.185, -0.05);
    group.add(scopeBody);

    const bellF = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.048, 0.035, 0.1, 16)),
      chromeAlloyMat
    );
    bellF.rotation.x = Math.PI / 2;
    bellF.position.set(0, 0.185, -0.25);
    group.add(bellF);

    const scopeLens = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.04, 16)), opticGlassMat);
    scopeLens.position.set(0, 0.185, -0.302);
    scopeLens.rotation.y = Math.PI;
    group.add(scopeLens);

    // Battery pack & angled grip
    const grip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.064, 0.17, 0.088)), darkPolymerMat);
    grip.position.set(0, -0.11, 0.12);
    grip.rotation.x = 0.25;
    group.add(grip);

    const cell = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.082, 0.11, 0.14)), darkPolymerMat);
    cell.position.set(0, -0.075, -0.1);
    group.add(cell);

    muzzlePoint.position.set(0, 0.053, -1.08);
  } else {
    // NOVA PLASMA (65 DMG) — Heavy cylindrical plasma cannon with 4 containment coils & radiator fins
    const chassisGeo = trackGeo(
      makeBeveledProfile(
        [
          [-0.36, -0.06],
          [0.28, -0.055],
          [0.36, 0.03],
          [0.24, 0.145],
          [-0.3, 0.145],
          [-0.4, 0.05],
        ],
        0.16,
        0.016
      )
    );
    const chassis = new THREE.Mesh(chassisGeo, armorMat);
    group.add(chassis);

    // Wide cylindrical containment chamber
    const chamber = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.088, 0.088, 0.5, 20)),
      chromeAlloyMat
    );
    chamber.rotation.x = Math.PI / 2;
    chamber.position.set(0, 0.055, -0.36);
    group.add(chamber);

    // Exposed glowing plasma core rings
    for (let i = 0; i < 4; i++) {
      const coil = new THREE.Mesh(
        trackGeo(new THREE.TorusGeometry(0.112, 0.016, 10, 22)),
        accentGlowMat
      );
      coil.position.set(0, 0.055, -0.19 - i * 0.115);
      group.add(coil);
    }

    // Heavy emitter trumpet bell
    const bell = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.132, 0.09, 0.16, 18)),
      darkPolymerMat
    );
    bell.rotation.x = Math.PI / 2;
    bell.position.set(0, 0.055, -0.66);
    group.add(bell);

    // Glowing plasma core sphere sitting inside mouth
    const orb = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.068, 14, 12)), accentGlowMat);
    orb.position.set(0, 0.055, -0.69);
    group.add(orb);

    // Angled side radiator wings
    for (const side of [-1, 1]) {
      const wing = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.048, 0.11, 0.34)),
        darkPolymerMat
      );
      wing.position.set(side * 0.135, 0.055, -0.2);
      wing.rotation.z = side * 0.28;
      group.add(wing);
    }

    const grip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.085, 0.19, 0.1)), darkPolymerMat);
    grip.position.set(0, -0.13, 0.11);
    grip.rotation.x = 0.24;
    group.add(grip);

    muzzlePoint.position.set(0, 0.055, -0.78);
  }

  // Universal visual attachments
  if (hasBarrel) {
    const ext = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.04, 0.036, 0.14, 10)),
      chromeAlloyMat
    );
    ext.rotation.x = Math.PI / 2;
    ext.position.copy(muzzlePoint.position).add(new THREE.Vector3(0, 0, -0.04));
    group.add(ext);
    const glowTip = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.042, 0.008, 8, 16)),
      accentGlowMat
    );
    glowTip.position.copy(muzzlePoint.position).add(new THREE.Vector3(0, 0, -0.1));
    group.add(glowTip);
    muzzlePoint.position.z -= 0.12;
  }

  if (hasVent) {
    for (let i = 0; i < 3; i++) {
      const fin = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.145, 0.022, 0.02)), chromeAlloyMat);
      fin.position.set(0, 0.085, -0.2 - i * 0.055);
      group.add(fin);
    }
  }

  if (hasExtCap) {
    const pod = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.068, 0.052, 0.16)), accentGlowMat);
    pod.position.set(0, -0.065, -0.2);
    group.add(pod);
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
  const muzzleFlash = new THREE.Mesh(
    trackGeo(new THREE.OctahedronGeometry(weaponId === 'plasma' ? 0.18 : weaponId === 'sniper' ? 0.13 : 0.095, 0)),
    flashMat
  );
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
      color: '#d4dbe4',
      roughness: 0.36,
      metalness: 0.55,
    })
  );
  const frameMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#1b222c',
      roughness: 0.48,
      metalness: 0.72,
    })
  );
  const trimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#475569',
      roughness: 0.3,
      metalness: 0.85,
    })
  );
  const eyeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#ff3b4f',
      emissive: '#ef4444',
      emissiveIntensity: 2.8,
      roughness: 0.12,
      metalness: 0.1,
    })
  );
  const thrustMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#38bdf8',
      emissive: '#0ea5e9',
      emissiveIntensity: 1.9,
      roughness: 0.2,
    })
  );

  // Inner dark robot chassis core
  const chassis = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.92, 0.72, 0.82)), frameMat);
  group.add(chassis);
  bodyHitMeshes.push(chassis);

  // Bright upper white-titanium carapace so robot pops against dark or bright rooms
  const hull = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.62, 1)), armorMat);
  hull.scale.set(1.12, 0.76, 1.18);
  hull.position.set(0, 0.08, 0);
  group.add(hull);
  bodyHitMeshes.push(hull);

  // Tactical visor brow strip
  const visorBar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.76, 0.16, 0.14)), frameMat);
  visorBar.position.set(0, 0.08, 0.62);
  group.add(visorBar);
  bodyHitMeshes.push(visorBar);

  const crown = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.3, 0.44, 0.18, 6)), trimMat);
  crown.position.set(0, 0.48, -0.02);
  group.add(crown);
  bodyHitMeshes.push(crown);

  for (const side of [-1, 1]) {
    const wing = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.9, 0.12, 0.44)), armorMat);
    wing.position.set(side * 0.82, 0.04, 0.06);
    wing.rotation.z = side * -0.16;
    wing.rotation.y = side * -0.2;
    group.add(wing);
    bodyHitMeshes.push(wing);

    const tip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.16, 0.18, 0.52)), frameMat);
    tip.position.set(side * 1.24, -0.04, 0.16);
    group.add(tip);
    bodyHitMeshes.push(tip);

    // Glowing wingtip thruster beacon for clear tracking
    const beacon = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.12, 0.08, 0.24)), thrustMat);
    beacon.position.set(side * 1.24, -0.04, 0.36);
    group.add(beacon);
  }

  // Bright red optical weak-point core
  const eye = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.24, 14, 12)), eyeMat);
  eye.position.set(0, 0.08, 0.66);
  group.add(eye);
  weakPointMeshes.push(eye);

  const ring = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.38, 0.06, 8, 18)), thrustMat);
  ring.rotation.x = Math.PI / 2;
  ring.position.set(0, -0.48, 0);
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
      color: '#cbd5e1',
      roughness: 0.42,
      metalness: 0.58,
    })
  );
  const goldTrimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#334155',
      roughness: 0.28,
      metalness: 0.85,
    })
  );
  const coreMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#f59e0b',
      emissive: '#f59e0b',
      emissiveIntensity: 2.6,
      roughness: 0.15,
      metalness: 0.1,
    })
  );

  const torso = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.45, 1.0, 0.92)), hullMat);
  group.add(torso);
  bodyHitMeshes.push(torso);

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

  const turret = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.18, 0.24, 0.42, 10)), hullMat);
  turret.rotation.x = Math.PI / 2;
  turret.position.set(0, -0.45, 0.46);
  group.add(turret);
  bodyHitMeshes.push(turret);

  const core = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.34, 0)), coreMat);
  core.position.set(0, 0.64, 0.16);
  group.add(core);
  weakPointMeshes.push(core);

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
  });
  materials.push(shieldMat);
  const shieldMesh = new THREE.Mesh(shieldGeo, shieldMat);
  shieldMesh.renderOrder = 5;
  group.add(shieldMesh);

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

  const core = new THREE.Mesh(trackGeo(new THREE.IcosahedronGeometry(1.18, 1)), coreGlowMat);
  group.add(core);
  bodyHitMeshes.push(core);

  for (const dir of [-1, 1]) {
    const cap = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.95, 1.38, 0.55, 8)), armorMat);
    cap.position.set(0, dir * 1.18, 0);
    group.add(cap);
    bodyHitMeshes.push(cap);
  }

  const ring1 = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(2.0, 0.16, 10, 28)), steelMat);
  group.add(ring1);
  spinRings.push(ring1);
  bodyHitMeshes.push(ring1);

  const ring2 = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(2.45, 0.12, 10, 28)), armorMat);
  ring2.rotation.x = Math.PI / 2.2;
  group.add(ring2);
  spinRings.push(ring2);
  bodyHitMeshes.push(ring2);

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
