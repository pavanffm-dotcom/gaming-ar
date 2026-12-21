'use client';

import type { NormalizedBox } from './engine/pvpRules';

type CocoModel = {
  detect: (
    img: HTMLVideoElement | HTMLCanvasElement,
    maxNumBoxes?: number,
    minScore?: number
  ) => Promise<Array<{ bbox: [number, number, number, number]; class: string; score: number }>>;
};

export type DetectorStatus = 'idle' | 'loading' | 'ready' | 'failed';

let modelPromise: Promise<CocoModel | null> | null = null;
let loadedModel: CocoModel | null = null;
let loadFailed = false;
let detectorStatus: DetectorStatus = 'idle';

export function getPersonDetectorStatus(): DetectorStatus {
  return detectorStatus;
}

export async function preloadPersonDetector(): Promise<boolean> {
  if (loadedModel) {
    detectorStatus = 'ready';
    return true;
  }
  if (loadFailed) {
    detectorStatus = 'failed';
    return false;
  }
  if (!modelPromise) {
    detectorStatus = 'loading';
    modelPromise = (async () => {
      try {
        const tf = await import('@tensorflow/tfjs');
        await tf.ready();
        const coco = await import('@tensorflow-models/coco-ssd');
        const model = await coco.load({ base: 'lite_mobilenet_v2' });
        loadedModel = model as CocoModel;
        detectorStatus = 'ready';
        return loadedModel;
      } catch {
        loadFailed = true;
        detectorStatus = 'failed';
        return null;
      }
    })();
  }
  const result = await modelPromise;
  return result !== null;
}

export async function detectPersonInVideoFrame(
  video: HTMLVideoElement,
  sampleCanvas: HTMLCanvasElement
): Promise<NormalizedBox[]> {
  if (!loadedModel) return [];
  if (!video || video.readyState < 2 || video.videoWidth <= 0 || video.videoHeight <= 0) {
    return [];
  }

  const w = sampleCanvas.width;
  const h = sampleCanvas.height;
  const ctx = sampleCanvas.getContext('2d');
  if (!ctx) return [];

  try {
    ctx.drawImage(video, 0, 0, w, h);
    const predictions = await loadedModel.detect(sampleCanvas, 12, 0.3);
    return predictions.map((p) => {
      const [x, y, bw, bh] = p.bbox;
      return {
        x: Math.max(0, Math.min(1, x / w)),
        y: Math.max(0, Math.min(1, y / h)),
        width: Math.max(0, Math.min(1, bw / w)),
        height: Math.max(0, Math.min(1, bh / h)),
        score: p.score,
        label: p.class,
      };
    });
  } catch {
    return [];
  }
}
