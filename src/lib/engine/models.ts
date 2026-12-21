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

// Procedural PBR texture: neutral-bright bead-blasted gunmetal detail map (multiplied cleanly by material.color)
function createGunmetalTexture(baseHex = '#e4e7ec'): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, size, size);
    // Fine bead-blasted grain + faint horizontal milling brush
    for (let y = 0; y < size; y++) {
      const brush = Math.sin(y * 1.15) * 6 + (Math.random() - 0.5) * 14;
      const v = Math.max(160, Math.min(255, Math.round(220 + brush)));
      ctx.fillStyle = `rgb(${v},${v},${Math.min(255, v + 2)})`;
      ctx.fillRect(0, y, size, 1);
    }
    // Micro-wear flecks
    for (let i = 0; i < 420; i++) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      const bright = Math.random() > 0.48;
      ctx.fillStyle = bright ? 'rgba(255,255,255,0.22)' : 'rgba(40,46,56,0.16)';
      ctx.fillRect(x, y, Math.random() * 2 + 1, 1);
    }
    // Subtle machined seam lines
    ctx.strokeStyle = 'rgba(25,30,38,0.28)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(10, 10, size - 20, size - 20);
    ctx.beginPath();
    ctx.moveTo(0, size * 0.5);
    ctx.lineTo(size, size * 0.5);
    ctx.stroke();
    // Subtle brushed highlight edge wear
    ctx.strokeStyle = 'rgba(255,255,255,0.26)';
    ctx.lineWidth = 1;
    ctx.strokeRect(12, 12, size - 24, size - 24);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Procedural PBR texture: neutral-bright diamond-checkered stippled tactical polymer grip
function createPolymerGripTexture(baseHex = '#dcdfe4'): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = 'rgba(20,24,30,0.22)';
    ctx.lineWidth = 1.2;
    for (let i = -size; i < size * 2; i += 8) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + size, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(i + size, 0);
      ctx.lineTo(i, size);
      ctx.stroke();
    }
    for (let i = 0; i < 320; i++) {
      ctx.fillStyle = Math.random() > 0.5 ? 'rgba(0,0,0,0.16)' : 'rgba(255,255,255,0.18)';
      ctx.fillRect(Math.random() * size, Math.random() * size, 2, 2);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Procedural brushed roughness map (creates realistic matte vs slight oil-sheen patches)
function createMetalRoughnessMap(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#707070';
    ctx.fillRect(0, 0, size, size);
    for (let y = 0; y < size; y++) {
      const r = Math.max(55, Math.min(185, Math.round(108 + Math.sin(y * 0.7) * 20 + (Math.random() - 0.5) * 44)));
      ctx.fillStyle = `rgb(${r},${r},${r})`;
      ctx.fillRect(0, y, size, 1);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

// Helper to extrude crisp beveled weapon chassis profiles along the Z axis (length)
function makeBeveledProfile(
  points: [number, number][],
  width: number,
  bevel = 0.008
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
    curveSegments: 10,
  });
  // Rotate so shape X maps to -Z (forward barrel), shape Y stays Y (up), extrusion depth centers on X
  geo.translate(0, 0, -width / 2);
  geo.rotateY(Math.PI / 2);
  return geo;
}

// Build MIL-STD-1913 Picatinny rail teeth along Z axis
function addPicatinnyRail(
  parent: THREE.Group,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  mat: THREE.Material,
  y: number,
  zStart: number,
  zEnd: number,
  width = 0.036,
  slotPitch = 0.028
): void {
  const len = Math.abs(zEnd - zStart);
  const zMid = (zStart + zEnd) * 0.5;
  const base = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(width * 0.88, 0.009, len)), mat);
  base.position.set(0, y, zMid);
  parent.add(base);

  const count = Math.max(2, Math.floor(len / slotPitch));
  const toothGeo = trackGeo(new THREE.BoxGeometry(width, 0.008, slotPitch * 0.52));
  const step = len / count;
  const minZ = Math.min(zStart, zEnd);
  for (let i = 0; i < count; i++) {
    const tooth = new THREE.Mesh(toothGeo, mat);
    tooth.position.set(0, y + 0.007, minZ + step * (i + 0.5));
    parent.add(tooth);
  }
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
  const ownTextures: THREE.Texture[] = [];
  const emissiveMaterials: THREE.MeshStandardMaterial[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  // Mark unused legacy sharedMetalMap intentionally skipped so dark floor-grid metal doesn't darken gun albedos
  void sharedMetalMap;
  const gunmetalTex = createGunmetalTexture('#e6e9ee');
  const polymerTex = createPolymerGripTexture('#dee1e6');
  const roughTex = createMetalRoughnessMap();
  ownTextures.push(gunmetalTex, polymerTex, roughTex);

  // Authentic military-grade PBR materials (calibrated albedo + roughness/metalness contrast — no black crush!)
  const upperMetalMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#5c6675',
      map: gunmetalTex,
      roughnessMap: roughTex,
      roughness: 0.46,
      metalness: 0.58,
    })
  );
  const darkAnodizedMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#343b46',
      map: gunmetalTex,
      roughness: 0.42,
      metalness: 0.52,
    })
  );
  const machinedSteelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#9aa5b4',
      roughnessMap: roughTex,
      roughness: 0.26,
      metalness: 0.86,
    })
  );
  const bluedBarrelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#3c4552',
      roughness: 0.3,
      metalness: 0.78,
    })
  );
  const polymerMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#2c313a',
      map: polymerTex,
      roughness: 0.82,
      metalness: 0.08,
    })
  );
  const fdeTanMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#9e8969',
      map: polymerTex,
      roughness: 0.76,
      metalness: 0.08,
    })
  );
  const oliveDrabMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#59664d',
      map: polymerTex,
      roughness: 0.74,
      metalness: 0.1,
    })
  );
  const rubberMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#1f2329',
      roughness: 0.92,
      metalness: 0.04,
    })
  );
  const brassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#c9ad68',
      roughness: 0.3,
      metalness: 0.84,
    })
  );
  // Multi-coated optical anti-reflective glass (emerald/cyan edge tint like Trijicon/Vortex scopes)
  const opticCoatFrontMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: '#0e3c4c',
      roughness: 0.06,
      metalness: 0.35,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      transparent: true,
      opacity: 0.78,
    })
  );
  const opticDarkRearMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#070b10',
      roughness: 0.12,
      metalness: 0.2,
      emissive: '#06202b',
      emissiveIntensity: 0.25,
    })
  );
  // Subtle micro dot glow (NOT giant cartoon cyan side bars!)
  const dotGlowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#ff3b30',
      emissive: '#ff3b30',
      emissiveIntensity: 2.8,
      roughness: 0.1,
      metalness: 0.05,
    })
  );
  const tritiumMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#4ade80',
      emissive: '#22c55e',
      emissiveIntensity: 2.2,
      roughness: 0.12,
      metalness: 0.05,
    })
  );
  const coreGlowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: beam.hex,
      emissive: beam.hex,
      emissiveIntensity: 2.1,
      roughness: 0.18,
      metalness: 0.1,
    })
  );
  emissiveMaterials.push(coreGlowMat);

  const hasBarrel = attachments.includes('overcharged_barrel');
  const hasVent = attachments.includes('cooling_vent');
  const hasExtCap = attachments.includes('extended_cap');
  const muzzlePoint = new THREE.Object3D();

  // Shared helper: recessed trigger + curved guard
  const addTriggerAssembly = (y: number, z: number) => {
    const guard = new THREE.Mesh(
      trackGeo(
        makeBeveledProfile(
          [
            [-z - 0.055, y - 0.008],
            [-z + 0.055, y - 0.008],
            [-z + 0.04, y - 0.06],
            [-z - 0.04, y - 0.06],
          ],
          0.016,
          0.003
        )
      ),
      darkAnodizedMat
    );
    group.add(guard);
    const trigger = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.01, 0.044, 0.012)), machinedSteelMat);
    trigger.position.set(0, y - 0.025, z + 0.005);
    trigger.rotation.x = 0.25;
    group.add(trigger);
  };

  // Shared helper: precision cylindrical scope turret knob
  const addTurret = (x: number, y: number, z: number, rotZ: number, radius = 0.013, height = 0.02) => {
    const knob = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(radius, radius * 1.06, height, 14)), machinedSteelMat);
    knob.position.set(x, y, z);
    knob.rotation.z = rotZ;
    group.add(knob);
    const cap = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(radius * 0.92, radius * 0.92, height * 0.35, 14)), darkAnodizedMat);
    cap.position.set(
      x - Math.sin(rotZ) * height * 0.5,
      y + Math.cos(rotZ) * height * 0.5,
      z
    );
    cap.rotation.z = rotZ;
    group.add(cap);
  };

  if (weaponId === 'smg') {
    // STRIKER SMG — MP5K / SIG MPX inspired compact tactical submachine gun
    const upperGeo = trackGeo(
      makeBeveledProfile(
        [
          [-0.24, 0.01],
          [0.24, 0.01],
          [0.27, 0.035],
          [0.24, 0.11],
          [-0.21, 0.11],
          [-0.25, 0.06],
        ],
        0.074,
        0.008
      )
    );
    group.add(new THREE.Mesh(upperGeo, darkAnodizedMat));

    const lowerGeo = trackGeo(
      makeBeveledProfile(
        [
          [-0.2, -0.045],
          [0.22, -0.045],
          [0.24, 0.018],
          [-0.22, 0.018],
        ],
        0.066,
        0.007
      )
    );
    group.add(new THREE.Mesh(lowerGeo, polymerMat));

    // Vented M-LOK handguard shroud
    const handguard = new THREE.Mesh(
      trackGeo(
        makeBeveledProfile(
          [
            [-0.4, -0.03],
            [-0.2, -0.03],
            [-0.2, 0.105],
            [-0.38, 0.105],
            [-0.42, 0.055],
          ],
          0.068,
          0.007
        )
      ),
      upperMetalMat
    );
    // Flip Z convention for makeBeveledProfile (shape x -> -z)
    handguard.rotation.y = Math.PI;
    group.add(handguard);

    // Side ventilation slots
    for (const side of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        const slot = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.008, 0.016, 0.045)), rubberMat);
        slot.position.set(side * 0.039, 0.045, -0.25 - i * 0.065);
        group.add(slot);
      }
    }

    // Folding skeleton tactical stock
    for (const yBar of [0.065, -0.015]) {
      const bar = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.009, 0.009, 0.25, 10)), machinedSteelMat);
      bar.rotation.x = Math.PI / 2;
      bar.position.set(0, yBar, 0.36);
      group.add(bar);
    }
    const buttpad = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.058, 0.14, 0.035)),
      rubberMat
    );
    buttpad.position.set(0, 0.018, 0.485);
    group.add(buttpad);

    // Short heavy tactical barrel + 3-lug flash hider
    const barrel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.016, 0.019, 0.17, 16)), bluedBarrelMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.052, -0.45);
    group.add(barrel);
    const brake = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.024, 0.021, 0.075, 12)), darkAnodizedMat);
    brake.rotation.x = Math.PI / 2;
    brake.position.set(0, 0.052, -0.545);
    group.add(brake);

    // Curved 9mm ribbed magazine
    const mag = new THREE.Mesh(
      trackGeo(
        makeBeveledProfile(
          [
            [-0.1, -0.26],
            [-0.035, -0.26],
            [-0.06, -0.035],
            [-0.125, -0.035],
          ],
          0.038,
          0.005
        )
      ),
      darkAnodizedMat
    );
    mag.rotation.y = Math.PI;
    group.add(mag);

    // Stippled ergonomic pistol grip + trigger guard
    const grip = new THREE.Mesh(
      trackGeo(
        makeBeveledProfile(
          [
            [0.14, -0.2],
            [0.215, -0.2],
            [0.17, -0.03],
            [0.095, -0.03],
          ],
          0.048,
          0.006
        )
      ),
      polymerMat
    );
    grip.rotation.y = Math.PI;
    group.add(grip);
    addTriggerAssembly(-0.04, 0.08);

    // Vertical stubby foregrip
    const vfg = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.02, 0.022, 0.1, 12)), polymerMat);
    vfg.position.set(0, -0.075, -0.32);
    group.add(vfg);

    // Top Picatinny rail + MP5 charging handle + ejection port
    addPicatinnyRail(group, trackGeo, darkAnodizedMat, 0.118, -0.36, 0.18, 0.034, 0.026);
    const ePort = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.01, 0.026, 0.075)), machinedSteelMat);
    ePort.position.set(0.039, 0.068, -0.06);
    group.add(ePort);
    const chHandle = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.008, 0.008, 0.045, 10)), machinedSteelMat);
    chHandle.rotation.z = Math.PI / 2;
    chHandle.position.set(-0.052, 0.08, -0.3);
    group.add(chHandle);

    // Open-frame Reflex Red Dot Optic (chamfered left/right ears + slim hood over coated glass)
    const dotBase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.044, 0.022, 0.072)), darkAnodizedMat);
    dotBase.position.set(0, 0.142, 0.0);
    group.add(dotBase);
    for (const side of [-1, 1]) {
      const ear = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.008, 0.046, 0.05)), darkAnodizedMat);
      ear.position.set(side * 0.021, 0.174, 0.0);
      group.add(ear);
    }
    const dotTopBridge = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.05, 0.008, 0.05)), darkAnodizedMat);
    dotTopBridge.position.set(0, 0.197, 0.0);
    group.add(dotTopBridge);
    const dotLens = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.036, 0.038)), opticCoatFrontMat);
    dotLens.position.set(0, 0.174, -0.02);
    group.add(dotLens);
    const dotReticle = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.004, 10)), dotGlowMat);
    dotReticle.position.set(0, 0.174, 0.015);
    group.add(dotReticle);

    // Compact tactical light on side rail
    const tacLight = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.014, 0.014, 0.085, 12)), darkAnodizedMat);
    tacLight.rotation.x = Math.PI / 2;
    tacLight.position.set(0.048, 0.03, -0.35);
    group.add(tacLight);

    muzzlePoint.position.set(0, 0.052, -0.59);
  } else if (weaponId === 'pistol') {
    // PULSE PISTOL — Sig P320 / Glock 19 MOS Tactical with milled slide serrations, RMR dot & Streamlight TLR
    const slideGeo = trackGeo(
      makeBeveledProfile(
        [
          [-0.14, 0.042],
          [0.27, 0.042],
          [0.29, 0.068],
          [0.265, 0.118],
          [-0.125, 0.118],
          [-0.15, 0.088],
        ],
        0.054,
        0.006
      )
    );
    group.add(new THREE.Mesh(slideGeo, upperMetalMat));

    // Slide serrations (rear & front cocking grooves)
    for (const side of [-1, 1]) {
      for (const zBase of [0.06, -0.17]) {
        for (let i = 0; i < 4; i++) {
          const groove = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.006, 0.048, 0.007)), darkAnodizedMat);
          groove.position.set(side * 0.032, 0.08, zBase + i * 0.015);
          groove.rotation.x = 0.18;
          group.add(groove);
        }
      }
    }

    // Ejection port + exposed chamber barrel hood
    const chamber = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.034, 0.022, 0.068)), machinedSteelMat);
    chamber.position.set(0.014, 0.112, -0.04);
    group.add(chamber);

    // Polymer lower frame (FDE two-tone tactical finish like Sig M17 / Glock 19X!)
    const frameGeo = trackGeo(
      makeBeveledProfile(
        [
          [-0.12, -0.005],
          [0.25, -0.005],
          [0.27, 0.042],
          [-0.13, 0.042],
        ],
        0.05,
        0.005
      )
    );
    group.add(new THREE.Mesh(frameGeo, fdeTanMat));

    // Stippled ergonomic grip with magwell flare
    const gripGeo = trackGeo(
      makeBeveledProfile(
        [
          [-0.175, -0.22],
          [-0.08, -0.22],
          [-0.01, -0.005],
          [-0.105, -0.005],
        ],
        0.048,
        0.007
      )
    );
    group.add(new THREE.Mesh(gripGeo, fdeTanMat));
    const magBase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.056, 0.028, 0.085)), darkAnodizedMat);
    magBase.position.set(0, -0.225, 0.132);
    group.add(magBase);
    addTriggerAssembly(-0.01, 0.01);

    // Threaded barrel + tactical compensator
    const barrel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.016, 0.018, 0.14, 16)), bluedBarrelMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.075, -0.32);
    group.add(barrel);
    const comp = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.048, 0.058, 0.055)), darkAnodizedMat);
    comp.position.set(0, 0.075, -0.365);
    group.add(comp);

    // Under-rail Streamlight-style tactical flashlight
    const lightBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.044, 0.042, 0.135)), darkAnodizedMat);
    lightBody.position.set(0, -0.032, -0.17);
    group.add(lightBody);
    const lightBezel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.02, 0.02, 0.04, 14)), machinedSteelMat);
    lightBezel.rotation.x = Math.PI / 2;
    lightBezel.position.set(0, -0.032, -0.242);
    group.add(lightBezel);

    // Trijicon RMR micro slide red dot sight
    const rmrBase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.042, 0.014, 0.068)), darkAnodizedMat);
    rmrBase.position.set(0, 0.128, 0.04);
    group.add(rmrBase);
    for (const side of [-1, 1]) {
      const wing = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.008, 0.034, 0.04)), darkAnodizedMat);
      wing.position.set(side * 0.019, 0.148, 0.04);
      group.add(wing);
    }
    const rmrTop = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.046, 0.007, 0.04)), darkAnodizedMat);
    rmrTop.position.set(0, 0.165, 0.04);
    group.add(rmrTop);
    const rmrLens = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.03, 0.026)), opticCoatFrontMat);
    rmrLens.position.set(0, 0.149, 0.024);
    group.add(rmrLens);
    const rmrDot = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.003, 10)), dotGlowMat);
    rmrDot.position.set(0, 0.149, 0.056);
    group.add(rmrDot);

    // Suppressor-height tritium front & rear night sights
    const frontPost = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.01, 0.024, 0.012)), darkAnodizedMat);
    frontPost.position.set(0, 0.132, -0.24);
    group.add(frontPost);
    const fDot = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.0035, 8)), tritiumMat);
    fDot.position.set(0, 0.136, -0.233);
    group.add(fDot);
    for (const side of [-1, 1]) {
      const rDot = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.003, 8)), tritiumMat);
      rDot.position.set(side * 0.012, 0.134, 0.118);
      group.add(rDot);
    }

    muzzlePoint.position.set(0, 0.075, -0.4);
  } else if (weaponId === 'rifle') {
    // VIPER RIFLE — M4A1 / HK416 Tactical Carbine with M-LOK rail, PEQ-15, EOTech EXPS3 Holo Sight & Magpul stock
    // Upper receiver (anodized gunmetal)
    const upperGeo = trackGeo(
      makeBeveledProfile(
        [
          [-0.2, 0.025],
          [0.24, 0.025],
          [0.26, 0.05],
          [0.23, 0.115],
          [-0.2, 0.115],
        ],
        0.072,
        0.008
      )
    );
    group.add(new THREE.Mesh(upperGeo, darkAnodizedMat));

    // Lower receiver (magwell + fire selector)
    const lowerGeo = trackGeo(
      makeBeveledProfile(
        [
          [-0.19, -0.042],
          [0.22, -0.042],
          [0.24, 0.028],
          [-0.2, 0.028],
        ],
        0.068,
        0.007
      )
    );
    group.add(new THREE.Mesh(lowerGeo, upperMetalMat));

    // Free-float M-LOK aluminum handguard shroud
    const hgGeo = trackGeo(
      makeBeveledProfile(
        [
          [-0.58, -0.012],
          [-0.18, -0.012],
          [-0.18, 0.112],
          [-0.56, 0.112],
          [-0.59, 0.052],
        ],
        0.068,
        0.007
      )
    );
    const hg = new THREE.Mesh(hgGeo, upperMetalMat);
    hg.rotation.y = Math.PI;
    group.add(hg);

    // M-LOK side ventilation slots + Coyote Tan rail panels
    for (const side of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        const slot = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.008, 0.018, 0.052)), rubberMat);
        slot.position.set(side * 0.04, 0.048, -0.25 - i * 0.078);
        group.add(slot);
      }
      const railPanel = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.014, 0.024, 0.15)), fdeTanMat);
      railPanel.position.set(side * 0.043, 0.018, -0.42);
      group.add(railPanel);
    }

    // Buffer tube + adjustable Magpul CTR tactical stock
    const bufferTube = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.024, 0.024, 0.25, 16)), darkAnodizedMat);
    bufferTube.rotation.x = Math.PI / 2;
    bufferTube.position.set(0, 0.062, 0.34);
    group.add(bufferTube);
    const stockBody = new THREE.Mesh(
      trackGeo(
        makeBeveledProfile(
          [
            [-0.52, -0.075],
            [-0.27, 0.018],
            [-0.27, 0.1],
            [-0.52, 0.092],
          ],
          0.062,
          0.008
        )
      ),
      fdeTanMat
    );
    group.add(stockBody);
    const buttPad = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.066, 0.165, 0.028)), rubberMat);
    buttPad.position.set(0, 0.008, 0.53);
    group.add(buttPad);

    // Chrome-lined heavy barrel + A2 birdcage muzzle brake
    const barrel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.016, 0.019, 0.24, 16)), bluedBarrelMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.056, -0.68);
    group.add(barrel);
    const flashHider = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.023, 0.02, 0.088, 12)), darkAnodizedMat);
    flashHider.rotation.x = Math.PI / 2;
    flashHider.position.set(0, 0.056, -0.81);
    group.add(flashHider);
    // Gas block collar
    const gasBlock = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.032, 0.056, 0.036)), darkAnodizedMat);
    gasBlock.position.set(0, 0.072, -0.58);
    group.add(gasBlock);

    // Curved 5.56 PMAG ribbed magazine
    const magGeo = trackGeo(
      makeBeveledProfile(
        [
          [-0.08, -0.27],
          [0.01, -0.28],
          [-0.02, -0.025],
          [-0.1, -0.025],
        ],
        0.044,
        0.005
      )
    );
    const mag = new THREE.Mesh(magGeo, fdeTanMat);
    mag.rotation.y = Math.PI;
    group.add(mag);
    const magCap = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.048, 0.018, 0.095)), rubberMat);
    magCap.position.set(0, -0.278, -0.045);
    group.add(magCap);

    // Ergonomic textured pistol grip + trigger guard + angled foregrip
    const grip = new THREE.Mesh(
      trackGeo(
        makeBeveledProfile(
          [
            [0.145, -0.2],
            [0.22, -0.2],
            [0.17, -0.035],
            [0.1, -0.035],
          ],
          0.048,
          0.006
        )
      ),
      polymerMat
    );
    grip.rotation.y = Math.PI;
    group.add(grip);
    addTriggerAssembly(-0.04, 0.08);
    const afg = new THREE.Mesh(
      trackGeo(
        makeBeveledProfile(
          [
            [-0.45, -0.06],
            [-0.31, -0.015],
            [-0.31, -0.055],
            [-0.44, -0.088],
          ],
          0.048,
          0.005
        )
      ),
      polymerMat
    );
    afg.rotation.y = Math.PI;
    group.add(afg);

    // Full-length MIL-STD-1913 top Picatinny rail + brass ejection port + charging handle
    addPicatinnyRail(group, trackGeo, darkAnodizedMat, 0.12, -0.56, 0.21, 0.036, 0.026);
    const dustCover = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.009, 0.032, 0.11)), machinedSteelMat);
    dustCover.position.set(0.04, 0.072, -0.03);
    group.add(dustCover);
    const brassDefl = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.022, 0.026, 0.026)), brassMat);
    brassDefl.position.set(0.042, 0.072, 0.04);
    group.add(brassDefl);
    const chLatch = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.062, 0.016, 0.032)), machinedSteelMat);
    chLatch.position.set(0, 0.105, 0.22);
    group.add(chLatch);

    // EOTech EXPS3 Armored Holographic Optic + Flip-to-Side 2x Magnifier!
    const holoBase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.062, 0.026, 0.115)), darkAnodizedMat);
    holoBase.position.set(0, 0.145, -0.04);
    group.add(holoBase);
    for (const side of [-1, 1]) {
      const wall = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.009, 0.058, 0.095)), oliveDrabMat);
      wall.position.set(side * 0.028, 0.184, -0.04);
      group.add(wall);
    }
    const holoRoof = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.066, 0.01, 0.095)), oliveDrabMat);
    holoRoof.position.set(0, 0.214, -0.04);
    group.add(holoRoof);
    const holoGlass = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.048, 0.05)), opticCoatFrontMat);
    holoGlass.position.set(0, 0.184, -0.086);
    group.add(holoGlass);
    const holoDot = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.004, 10)), dotGlowMat);
    holoDot.position.set(0, 0.184, 0.004);
    group.add(holoDot);

    // Rear 2x Magnifier Tube behind the EOTech
    const magMount = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.038, 0.038, 0.05)), darkAnodizedMat);
    magMount.position.set(0, 0.148, 0.11);
    group.add(magMount);
    const magTube = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.026, 0.024, 0.1, 18)), darkAnodizedMat);
    magTube.rotation.x = Math.PI / 2;
    magTube.position.set(0, 0.184, 0.11);
    group.add(magTube);
    const magLensRear = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.021, 16)), opticDarkRearMat);
    magLensRear.position.set(0, 0.184, 0.161);
    group.add(magLensRear);

    // Front rail-mounted PEQ-15 tactical laser box
    const peq = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.056, 0.036, 0.105)), fdeTanMat);
    peq.position.set(0, 0.146, -0.45);
    group.add(peq);
    const peqEye = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.007, 0.007, 0.014, 10)), dotGlowMat);
    peqEye.rotation.x = Math.PI / 2;
    peqEye.position.set(0.015, 0.146, -0.505);
    group.add(peqEye);

    muzzlePoint.position.set(0, 0.056, -0.86);
  } else if (weaponId === 'sniper') {
    // RAIL SNIPER — AWM / Barrett MRAD .338 Tactical Marksman Rifle with 8x Mil-Dot Scope, Sunshade, Turrets & Folding Bipod!
    const chassisGeo = trackGeo(
      makeBeveledProfile(
        [
          [-0.28, -0.036],
          [0.28, -0.036],
          [0.32, 0.03],
          [0.26, 0.105],
          [-0.26, 0.108],
        ],
        0.076,
        0.009
      )
    );
    group.add(new THREE.Mesh(chassisGeo, oliveDrabMat));

    // Precision aluminum receiver top bridge
    const recTop = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.068, 0.068, 0.42)), darkAnodizedMat);
    recTop.position.set(0, 0.078, -0.02);
    group.add(recTop);

    // Bolt-action handle & chrome bolt body
    const boltBody = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.018, 0.018, 0.12, 14)), machinedSteelMat);
    boltBody.rotation.x = Math.PI / 2;
    boltBody.position.set(0.024, 0.078, 0.02);
    group.add(boltBody);
    const boltArm = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.007, 0.007, 0.065, 10)), machinedSteelMat);
    boltArm.rotation.z = -0.95;
    boltArm.position.set(0.056, 0.06, 0.04);
    group.add(boltArm);
    const boltKnob = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.015, 12, 10)), darkAnodizedMat);
    boltKnob.position.set(0.082, 0.042, 0.04);
    group.add(boltKnob);

    // Long sniper thumbhole stock + adjustable cheek rest + recoil pad
    const stockGeo = trackGeo(
      makeBeveledProfile(
        [
          [-0.64, -0.085],
          [-0.28, -0.025],
          [-0.28, 0.08],
          [-0.58, 0.075],
          [-0.64, 0.02],
        ],
        0.062,
        0.009
      )
    );
    group.add(new THREE.Mesh(stockGeo, oliveDrabMat));
    const cheekRest = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.064, 0.036, 0.19)), rubberMat);
    cheekRest.position.set(0, 0.1, 0.43);
    group.add(cheekRest);
    const buttPad = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.068, 0.155, 0.032)), rubberMat);
    buttPad.position.set(0, -0.012, 0.65);
    group.add(buttPad);

    // Heavy fluted floating sniper barrel + massive dual-baffle muzzle brake
    const shroud = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.062, 0.078, 0.36)), darkAnodizedMat);
    shroud.position.set(0, 0.062, -0.4);
    group.add(shroud);
    const barrel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.019, 0.024, 0.72, 18)), bluedBarrelMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.065, -0.78);
    group.add(barrel);
    // Massive Barrett-style fluted brake
    const brake = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.062, 0.044, 0.13)), darkAnodizedMat);
    brake.position.set(0, 0.065, -1.16);
    group.add(brake);
    for (const side of [-1, 1]) {
      const vent = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.008, 0.026, 0.036)), rubberMat);
      vent.position.set(side * 0.032, 0.065, -1.13);
      group.add(vent);
      const vent2 = vent.clone();
      vent2.position.z = -1.185;
      group.add(vent2);
    }

    // Folding Harris-style front bipod legs
    const bipodBase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.06, 0.035, 0.06)), darkAnodizedMat);
    bipodBase.position.set(0, 0.008, -0.54);
    group.add(bipodBase);
    for (const side of [-1, 1]) {
      const leg = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.009, 0.008, 0.24, 10)), machinedSteelMat);
      leg.position.set(side * 0.062, -0.09, -0.48);
      leg.rotation.z = side * 0.32;
      leg.rotation.x = -0.35;
      group.add(leg);
      const foot = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.016, 0.018, 0.018, 10)), rubberMat);
      foot.position.set(side * 0.098, -0.195, -0.435);
      group.add(foot);
    }

    // Top Picatinny rail + heavy 34mm dual-ring cantilever scope mount
    addPicatinnyRail(group, trackGeo, darkAnodizedMat, 0.118, -0.54, 0.16, 0.038, 0.028);
    for (const zRing of [-0.14, 0.05]) {
      const ringBase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.05, 0.056, 0.036)), machinedSteelMat);
      ringBase.position.set(0, 0.145, zRing);
      group.add(ringBase);
      const ring = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.034, 0.008, 10, 20)), darkAnodizedMat);
      ring.position.set(0, 0.185, zRing);
      group.add(ring);
    }

    // 8× Variable Marksman Scope (ocular eyepiece, 34mm tube, elevation/windage/parallax turrets, 56mm objective sunshade)
    const ocular = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.036, 0.028, 0.12, 20)), darkAnodizedMat);
    ocular.rotation.x = Math.PI / 2;
    ocular.position.set(0, 0.185, 0.16);
    group.add(ocular);
    const rubberEyecup = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.034, 0.006, 10, 20)), rubberMat);
    rubberEyecup.position.set(0, 0.185, 0.22);
    group.add(rubberEyecup);
    const rearGlass = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.029, 20)), opticDarkRearMat);
    rearGlass.position.set(0, 0.185, 0.222);
    group.add(rearGlass);

    const scopeTube = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.026, 0.026, 0.34, 20)), darkAnodizedMat);
    scopeTube.rotation.x = Math.PI / 2;
    scopeTube.position.set(0, 0.185, -0.05);
    group.add(scopeTube);

    const objBell = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.044, 0.027, 0.13, 22)), darkAnodizedMat);
    objBell.rotation.x = Math.PI / 2;
    objBell.position.set(0, 0.185, -0.27);
    group.add(objBell);
    const sunshade = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.045, 0.045, 0.09, 22, 1, true)), darkAnodizedMat);
    sunshade.rotation.x = Math.PI / 2;
    sunshade.position.set(0, 0.185, -0.375);
    group.add(sunshade);
    const frontLens = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.039, 22)), opticCoatFrontMat);
    frontLens.position.set(0, 0.185, -0.336);
    frontLens.rotation.y = Math.PI;
    group.add(frontLens);

    // Elevation, windage & parallax turrets
    addTurret(0, 0.222, -0.05, 0, 0.015, 0.024); // elevation top
    addTurret(0.036, 0.185, -0.05, -Math.PI / 2, 0.014, 0.02); // windage right
    addTurret(-0.034, 0.185, -0.05, Math.PI / 2, 0.012, 0.016); // parallax left

    // Precision rifle magazine & stippled grip
    const mag = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.048, 0.115, 0.13)), darkAnodizedMat);
    mag.position.set(0, -0.082, -0.1);
    group.add(mag);
    const grip = new THREE.Mesh(
      trackGeo(
        makeBeveledProfile(
          [
            [0.145, -0.21],
            [0.215, -0.21],
            [0.175, -0.03],
            [0.105, -0.03],
          ],
          0.05,
          0.006
        )
      ),
      polymerMat
    );
    grip.rotation.y = Math.PI;
    group.add(grip);
    addTriggerAssembly(-0.038, 0.085);

    muzzlePoint.position.set(0, 0.065, -1.24);
  } else {
    // NOVA PLASMA — Heavy Military-Industrial Directed Energy Launcher (XM25 / Rail-Cage styling + 3× Rangefinder Optic)
    const chassisGeo = trackGeo(
      makeBeveledProfile(
        [
          [-0.36, -0.05],
          [0.28, -0.05],
          [0.34, 0.03],
          [0.22, 0.13],
          [-0.3, 0.135],
          [-0.4, 0.05],
        ],
        0.13,
        0.011
      )
    );
    group.add(new THREE.Mesh(chassisGeo, upperMetalMat));

    // Heavy armored plasma containment barrel + machined steel heat cage
    const chamber = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.068, 0.072, 0.48, 20)),
      bluedBarrelMat
    );
    chamber.rotation.x = Math.PI / 2;
    chamber.position.set(0, 0.05, -0.38);
    group.add(chamber);

    // Contained energy coils recessed inside steel rings
    for (let i = 0; i < 4; i++) {
      const cage = new THREE.Mesh(
        trackGeo(new THREE.TorusGeometry(0.088, 0.014, 10, 20)),
        darkAnodizedMat
      );
      cage.position.set(0, 0.05, -0.2 - i * 0.11);
      group.add(cage);
      const glow = new THREE.Mesh(
        trackGeo(new THREE.TorusGeometry(0.073, 0.008, 8, 20)),
        coreGlowMat
      );
      glow.position.set(0, 0.05, -0.2 - i * 0.11);
      group.add(glow);
    }

    // Thick octagonal muzzle shroud
    const bell = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.095, 0.075, 0.14, 8)),
      darkAnodizedMat
    );
    bell.rotation.x = Math.PI / 2;
    bell.position.set(0, 0.05, -0.68);
    group.add(bell);
    const emitterCore = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.056, 16)), coreGlowMat);
    emitterCore.position.set(0, 0.05, -0.752);
    emitterCore.rotation.y = Math.PI;
    group.add(emitterCore);

    // Heavy shoulder stock + rubber buttpad
    const stock = new THREE.Mesh(
      trackGeo(
        makeBeveledProfile(
          [
            [-0.58, -0.075],
            [-0.32, -0.02],
            [-0.32, 0.105],
            [-0.58, 0.09],
          ],
          0.088,
          0.009
        )
      ),
      oliveDrabMat
    );
    group.add(stock);
    const butt = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.092, 0.17, 0.03)), rubberMat);
    butt.position.set(0, 0.01, 0.59);
    group.add(butt);

    // Ruggedized 3× ACOG / Thermal Rangefinder Optic on top rail
    addPicatinnyRail(group, trackGeo, darkAnodizedMat, 0.14, -0.34, 0.16, 0.04, 0.028);
    const scopeBox = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.074, 0.068, 0.19)), darkAnodizedMat);
    scopeBox.position.set(0, 0.195, -0.06);
    group.add(scopeBox);
    const scopeBell = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.034, 0.028, 0.07, 16)), machinedSteelMat);
    scopeBell.rotation.x = Math.PI / 2;
    scopeBell.position.set(0, 0.195, -0.175);
    group.add(scopeBell);
    const scopeGlass = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.028, 16)), opticCoatFrontMat);
    scopeGlass.position.set(0, 0.195, -0.211);
    scopeGlass.rotation.y = Math.PI;
    group.add(scopeGlass);
    const rearGlass = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.025, 16)), opticDarkRearMat);
    rearGlass.position.set(0, 0.195, 0.037);
    group.add(rearGlass);
    addTurret(0, 0.238, -0.06, 0, 0.013, 0.018);

    // Side cooling heat-sink plates + grip
    for (const side of [-1, 1]) {
      const guard = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.032, 0.088, 0.34)), darkAnodizedMat);
      guard.position.set(side * 0.095, 0.048, -0.28);
      group.add(guard);
    }
    const grip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.064, 0.18, 0.088)), polymerMat);
    grip.position.set(0, -0.125, 0.12);
    grip.rotation.x = 0.24;
    group.add(grip);
    addTriggerAssembly(-0.048, 0.08);

    muzzlePoint.position.set(0, 0.05, -0.77);
  }

  // Realistic visual attachments (Suppressor/Barrel Extension, Cooling Shroud, Extended Mag)
  if (hasBarrel) {
    const suppressor = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.032, 0.032, 0.22, 18)),
      darkAnodizedMat
    );
    suppressor.rotation.x = Math.PI / 2;
    suppressor.position.copy(muzzlePoint.position).add(new THREE.Vector3(0, 0, -0.1));
    group.add(suppressor);
    const collar = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.035, 0.035, 0.03, 18)),
      machinedSteelMat
    );
    collar.rotation.x = Math.PI / 2;
    collar.position.copy(muzzlePoint.position).add(new THREE.Vector3(0, 0, -0.01));
    group.add(collar);
    muzzlePoint.position.z -= 0.21;
  }

  if (hasVent) {
    for (let i = 0; i < 3; i++) {
      const fin = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.11, 0.016, 0.018)), machinedSteelMat);
      fin.position.set(0, 0.09, -0.22 - i * 0.05);
      group.add(fin);
    }
  }

  if (hasExtCap) {
    const pod = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.052, 0.042, 0.13)), darkAnodizedMat);
    pod.position.set(0, -0.068, -0.22);
    group.add(pod);
  }

  group.add(muzzlePoint);

  // Subtle realistic muzzle blast flash (warm amber-white spark instead of cartoon giant octahedron!)
  const flashMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: weaponId === 'plasma' ? beam.coreHex : '#ffd79a',
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const muzzleFlash = new THREE.Mesh(
    trackGeo(new THREE.OctahedronGeometry(weaponId === 'plasma' ? 0.14 : weaponId === 'sniper' ? 0.11 : 0.075, 1)),
    flashMat
  );
  muzzleFlash.position.copy(muzzlePoint.position);
  muzzleFlash.visible = false;
  group.add(muzzleFlash);

  const dispose = () => {
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
    ownTextures.forEach((t) => t.dispose());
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
