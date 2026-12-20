'use client';

import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { detectSoftwareWebGL } from '@/src/lib/engine/arenaEngine';
import { buildBlasterModel, createBrushedMetalTexture, type BlasterModelResult } from '@/src/lib/engine/models';
import type { AttachmentId, BeamColorId, WeaponId } from '@/src/lib/weapons';

interface GunPreviewCanvasProps {
  weaponId: WeaponId;
  beamColor: BeamColorId;
  attachments: AttachmentId[];
}

export default function GunPreviewCanvas({
  weaponId,
  beamColor,
  attachments,
}: GunPreviewCanvasProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const blasterRef = useRef<BlasterModelResult | null>(null);
  const metalTexRef = useRef<THREE.CanvasTexture | null>(null);
  const renderOnceRef = useRef<(() => void) | null>(null);
  const yawRef = useRef(-1.05);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSw = detectSoftwareWebGL();
    const width = Math.max(1, container.clientWidth || 480);
    const height = Math.max(1, container.clientHeight || 320);

    const scene = new THREE.Scene();
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 20);
    camera.position.set(0, 0.22, 1.85);
    camera.lookAt(0, 0, 0);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSw,
      alpha: true,
      powerPreference: 'low-power',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.3;
    renderer.setPixelRatio(isSw ? 1 : Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(width, height);
    renderer.setClearColor(0x000000, 0);
    container.appendChild(renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    const hemi = new THREE.HemisphereLight('#bfdbfe', '#0f172a', 1.25);
    scene.add(hemi);
    const key = new THREE.DirectionalLight('#fff7ed', 2.5);
    key.position.set(3, 4, 4);
    scene.add(key);
    const rim = new THREE.DirectionalLight('#38bdf8', 1.6);
    rim.position.set(-4, 2, -3);
    scene.add(rim);

    // Subtle ground halo ring
    const ringGeo = new THREE.RingGeometry(0.56, 0.585, 48);
    const ringMat = new THREE.MeshBasicMaterial({
      color: '#38bdf8',
      transparent: true,
      opacity: 0.3,
      side: THREE.DoubleSide,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = -0.34;
    scene.add(ring);

    const metalTex = createBrushedMetalTexture('#2a3441');
    metalTexRef.current = metalTex;

    let dragging = false;
    let lastX = 0;
    let disposed = false;
    let rafId = 0;
    let timeoutId = 0;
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
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    });
    ro.observe(container);

    // Mount initial weapon centered
    const built = buildBlasterModel(weaponId, beamColor, attachments, metalTex);
    built.group.position.set(0.08, -0.02, 0.0);
    built.group.scale.setScalar(weaponId === 'pistol' ? 1.55 : weaponId === 'rifle' ? 1.1 : 1.05);
    scene.add(built.group);
    blasterRef.current = built;
    requestRender();

    return () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(timeoutId);
      dom.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      ro.disconnect();
      blasterRef.current?.dispose();
      blasterRef.current = null;
      ringGeo.dispose();
      ringMat.dispose();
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
    if (!scene) return;
    if (blasterRef.current) {
      scene.remove(blasterRef.current.group);
      blasterRef.current.dispose();
    }
    const built = buildBlasterModel(weaponId, beamColor, attachments, metalTexRef.current || undefined);
    built.group.position.set(0.08, -0.02, 0.0);
    built.group.scale.setScalar(weaponId === 'pistol' ? 1.55 : weaponId === 'rifle' ? 1.1 : 1.05);
    scene.add(built.group);
    blasterRef.current = built;
    renderOnceRef.current?.();
  }, [weaponId, beamColor, attachments]);

  return (
    <div
      ref={mountRef}
      data-testid="gunsmith-preview-canvas"
      className="w-full h-full min-h-[260px] sm:min-h-[340px]"
    />
  );
}
