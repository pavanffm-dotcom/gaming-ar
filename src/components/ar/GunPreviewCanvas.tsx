'use client';

import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { detectSoftwareWebGL } from '@/src/lib/engine/arenaEngine';
import { buildBlasterModel, createBrushedMetalTexture, type BlasterModelResult } from '@/src/lib/engine/models';
import { WEAPON_CATALOG, type AttachmentId, type BeamColorId, type WeaponId } from '@/src/lib/weapons';

interface GunPreviewCanvasProps {
  weaponId: WeaponId;
  beamColor: BeamColorId;
  attachments: AttachmentId[];
  compact?: boolean;
}

export default function GunPreviewCanvas({
  weaponId,
  beamColor,
  attachments,
  compact = false,
}: GunPreviewCanvasProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const blasterRef = useRef<BlasterModelResult | null>(null);
  const metalTexRef = useRef<THREE.CanvasTexture | null>(null);
  const renderOnceRef = useRef<(() => void) | null>(null);
  const yawRef = useRef(-1.26);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSw = detectSoftwareWebGL();
    const width = Math.max(1, container.clientWidth || 480);
    const height = Math.max(1, container.clientHeight || 300);

    const scene = new THREE.Scene();
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 20);
    const updateCameraFit = (w: number, h: number) => {
      const aspect = w / Math.max(1, h);
      camera.aspect = aspect;
      const dist = aspect < 1.1 ? Math.min(5.2, 2.75 / Math.max(0.55, aspect)) : 2.15;
      camera.position.set(0, 0.18, dist);
      camera.lookAt(0, 0, 0);
      camera.updateProjectionMatrix();
    };
    updateCameraFit(width, height);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSw,
      alpha: true,
      powerPreference: 'low-power',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.28;
    renderer.setPixelRatio(isSw ? 1 : Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(width, height);
    renderer.setClearColor(0x000000, 0);
    container.appendChild(renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    const hemi = new THREE.HemisphereLight('#f1f5f9', '#334155', 1.6);
    scene.add(hemi);
    const key = new THREE.DirectionalLight('#fff8ed', 2.8);
    key.position.set(3.5, 4.4, 4.8);
    scene.add(key);
    const rim = new THREE.DirectionalLight('#bae6fd', 2.1);
    rim.position.set(-4.8, 2.0, -3.2);
    scene.add(rim);
    const fill = new THREE.DirectionalLight('#cbd5e1', 1.45);
    fill.position.set(-1.5, 0.4, 5.2);
    scene.add(fill);

    // Subtle armory turntable rings
    const ringGeo = new THREE.RingGeometry(0.62, 0.65, 64);
    const ringMat = new THREE.MeshBasicMaterial({
      color: '#38bdf8',
      transparent: true,
      opacity: 0.36,
      side: THREE.DoubleSide,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = -0.34;
    scene.add(ring);

    const innerRingGeo = new THREE.RingGeometry(0.42, 0.435, 48);
    const innerRingMat = new THREE.MeshBasicMaterial({
      color: '#64748b',
      transparent: true,
      opacity: 0.25,
      side: THREE.DoubleSide,
    });
    const innerRing = new THREE.Mesh(innerRingGeo, innerRingMat);
    innerRing.rotation.x = -Math.PI / 2;
    innerRing.position.y = -0.345;
    scene.add(innerRing);

    const metalTex = createBrushedMetalTexture('#334050');
    metalTexRef.current = metalTex;

    let dragging = false;
    let lastX = 0;
    let disposed = false;
    let rafId = 0;
    let timeoutId = 0;
    let spinRafId = 0;
    let busy = false;
    let dirty = false;

    const doDraw = () => {
      if (disposed) return;
      if (blasterRef.current) {
        blasterRef.current.group.rotation.y = yawRef.current;
        blasterRef.current.group.rotation.x = 0.05;
      }
      renderer.render(scene, camera);
    };

    const requestRender = () => {
      if (disposed) return;
      if (busy) {
        dirty = true;
        return;
      }
      busy = true;
      rafId = window.requestAnimationFrame(() => {
        if (disposed) return;
        dirty = false;
        doDraw();
        if (isSw) {
          const gl = renderer.getContext() as WebGL2RenderingContext;
          const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
          gl.flush();
          const poll = () => {
            if (disposed) return;
            const st = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
            if (sync && st === gl.UNSIGNALED) {
              timeoutId = window.setTimeout(poll, 5);
            } else {
              if (sync) gl.deleteSync(sync);
              timeoutId = window.setTimeout(() => {
                busy = false;
                if (dirty) requestRender();
              }, 80);
            }
          };
          timeoutId = window.setTimeout(poll, 5);
        } else {
          busy = false;
          if (dirty) requestRender();
        }
      });
    };
    renderOnceRef.current = requestRender;

    // Gentle turntable rotation on hardware GPUs (stays responsive on software WebGL)
    let lastSpinTs = performance.now();
    const spinTick = (ts: number) => {
      if (disposed || isSw) return;
      const dt = Math.min(0.05, (ts - lastSpinTs) / 1000);
      lastSpinTs = ts;
      if (!dragging) {
        yawRef.current += dt * 0.28;
        doDraw();
      }
      spinRafId = window.requestAnimationFrame(spinTick);
    };
    if (!isSw) {
      spinRafId = window.requestAnimationFrame(spinTick);
    }

    const onDown = (e: PointerEvent) => {
      dragging = true;
      lastX = e.clientX;
    };
    const onMove = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      lastX = e.clientX;
      yawRef.current += dx * 0.012;
      requestRender();
    };
    const onUp = () => {
      dragging = false;
    };

    const dom = renderer.domElement;
    dom.style.cursor = 'grab';
    dom.style.touchAction = 'none';
    dom.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);

    const ro = new ResizeObserver(() => {
      if (disposed) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      updateCameraFit(w, h);
      renderer.setSize(w, h);
      requestRender();
    });
    ro.observe(container);

    const mountWeapon = (wId: WeaponId, color: BeamColorId, mods: AttachmentId[]) => {
      const built = buildBlasterModel(wId, color, mods, metalTex);
      const box = new THREE.Box3().setFromObject(built.group);
      const center = box.getCenter(new THREE.Vector3());
      built.group.position.sub(center);
      const wrapper = new THREE.Group();
      wrapper.add(built.group);
      // Scale wrapper uniformly so every weapon fits the showcase cleanly
      wrapper.scale.setScalar(WEAPON_CATALOG[wId].previewScale);
      scene.add(wrapper);
      blasterRef.current = {
        ...built,
        group: wrapper,
        dispose: () => {
          scene.remove(wrapper);
          built.dispose();
        },
      };
    };

    mountWeapon(weaponId, beamColor, attachments);
    requestRender();

    return () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      window.cancelAnimationFrame(spinRafId);
      window.clearTimeout(timeoutId);
      dom.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      ro.disconnect();
      blasterRef.current?.dispose();
      blasterRef.current = null;
      ringGeo.dispose();
      ringMat.dispose();
      innerRingGeo.dispose();
      innerRingMat.dispose();
      metalTex.dispose();
      envTex.dispose();
      renderer.dispose();
      if (dom.parentElement === container) {
        container.removeChild(dom);
      }
    };
    // Mount WebGL canvas once
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene || !metalTexRef.current) return;
    if (blasterRef.current) {
      blasterRef.current.dispose();
    }
    const built = buildBlasterModel(weaponId, beamColor, attachments, metalTexRef.current);
    const box = new THREE.Box3().setFromObject(built.group);
    const center = box.getCenter(new THREE.Vector3());
    built.group.position.sub(center);
    const wrapper = new THREE.Group();
    wrapper.add(built.group);
    wrapper.scale.setScalar(WEAPON_CATALOG[weaponId].previewScale);
    scene.add(wrapper);
    blasterRef.current = {
      ...built,
      group: wrapper,
      dispose: () => {
        scene.remove(wrapper);
        built.dispose();
      },
    };
    renderOnceRef.current?.();
  }, [weaponId, beamColor, attachments]);

  return (
    <div
      ref={mountRef}
      data-testid="gunsmith-preview-canvas"
      className={`w-full h-full ${compact ? 'min-h-[130px] sm:min-h-[160px]' : 'min-h-[220px] sm:min-h-[300px]'}`}
    />
  );
}
