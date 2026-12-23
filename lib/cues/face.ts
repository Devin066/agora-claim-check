'use client';

import { useEffect, useRef, useState, type RefObject } from 'react';
import type { FaceLandmarker } from '@mediapipe/tasks-vision';

// Face cues measured locally from the camera preview. Frames never leave the
// browser. Like every cue on this screen, none of these can establish deception.

const VISION_VERSION = '1.4.0';
const WASM_BASE = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VISION_VERSION}/wasm`;
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

const SAMPLE_MS = 100;
const BLINK_THRESHOLD = 0.5;
const BLINK_WINDOW_MS = 60_000;

export type FaceStatus = 'loading' | 'tracking' | 'no-face' | 'unavailable';

export type FaceCues = {
  status: FaceStatus;
  headTiltDeg: number | null; // roll, from the line between the outer eye corners
  mouthOpen: number | null; // 0–1, jawOpen blendshape
  gazeAway: number | null; // 0–1, how far the eyes look off-centre
  blinksPerMin: number;
  // Normalised [0–1] points for drawing the overlay: eyes and mouth outline.
  points: { x: number; y: number }[];
};

const EMPTY: FaceCues = {
  status: 'loading',
  headTiltDeg: null,
  mouthOpen: null,
  gazeAway: null,
  blinksPerMin: 0,
  points: [],
};

// Landmark indices (MediaPipe face mesh) for a sparse overlay.
const OVERLAY_INDICES = [
  33,
  160,
  158,
  133,
  153,
  144, // left eye
  362,
  385,
  387,
  263,
  373,
  380, // right eye
  61,
  40,
  0,
  270,
  291,
  321,
  17,
  91, // mouth
  1, // nose tip
];

function blend(
  shapes: { categoryName: string; score: number }[],
  name: string,
): number {
  return shapes.find((s) => s.categoryName === name)?.score ?? 0;
}

// MediaPipe's WASM engine sends all its output, even "INFO:" notices, to the
// console.error it finds while loading, and Next.js then reports an error. Swap
// in a filter for the load only: the engine keeps it, the rest of the app does
// not. Counted because StrictMode can start two loads at once.
let engineLoads = 0;
let originalConsoleError: typeof console.error | null = null;

async function withEngineLogFilter<T>(load: () => Promise<T>): Promise<T> {
  if (engineLoads++ === 0) {
    const original = console.error;
    originalConsoleError = original;
    console.error = (...args: unknown[]) => {
      if (typeof args[0] === 'string' && args[0].startsWith('INFO:')) {
        console.info(...args);
      } else {
        original.apply(console, args);
      }
    };
  }
  try {
    return await load();
  } finally {
    if (--engineLoads === 0 && originalConsoleError) {
      console.error = originalConsoleError;
      originalConsoleError = null;
    }
  }
}

export function useFaceCues(
  videoRef: RefObject<HTMLVideoElement | null>,
  active: boolean,
): FaceCues {
  const [cues, setCues] = useState<FaceCues>(EMPTY);
  const blinkTimes = useRef<number[]>([]);
  const eyesClosed = useRef(false);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    let landmarker: FaceLandmarker | null = null;
    let timer: number | undefined;

    (async () => {
      try {
        const { FaceLandmarker, FilesetResolver } =
          await import('@mediapipe/tasks-vision');
        const fileset = await FilesetResolver.forVisionTasks(WASM_BASE);
        landmarker = await withEngineLogFilter(() =>
          FaceLandmarker.createFromOptions(fileset, {
            baseOptions: { modelAssetPath: MODEL_URL, delegate: 'GPU' },
            runningMode: 'VIDEO',
            numFaces: 1,
            outputFaceBlendshapes: true,
          }),
        );
      } catch (error) {
        console.warn('[face cues] could not load the face model:', error);
        if (!cancelled) setCues({ ...EMPTY, status: 'unavailable' });
        return;
      }
      if (cancelled) {
        landmarker.close();
        return;
      }

      timer = window.setInterval(() => {
        const video = videoRef.current;
        if (!landmarker || !video || video.readyState < 2) return;
        const now = performance.now();
        const result = landmarker.detectForVideo(video, now);
        const lm = result.faceLandmarks?.[0];
        const shapes = result.faceBlendshapes?.[0]?.categories ?? [];
        if (!lm) {
          setCues((c) => ({ ...c, status: 'no-face', points: [] }));
          return;
        }

        const left = lm[33];
        const right = lm[263];
        const tilt =
          (Math.atan2(right.y - left.y, right.x - left.x) * 180) / Math.PI;

        const blink =
          (blend(shapes, 'eyeBlinkLeft') + blend(shapes, 'eyeBlinkRight')) / 2;
        if (blink > BLINK_THRESHOLD && !eyesClosed.current) {
          eyesClosed.current = true;
          blinkTimes.current.push(now);
        } else if (blink < BLINK_THRESHOLD * 0.6) {
          eyesClosed.current = false;
        }
        blinkTimes.current = blinkTimes.current.filter(
          (t) => now - t < BLINK_WINDOW_MS,
        );

        const gaze = Math.max(
          blend(shapes, 'eyeLookOutLeft'),
          blend(shapes, 'eyeLookOutRight'),
          blend(shapes, 'eyeLookUpLeft'),
          blend(shapes, 'eyeLookDownLeft'),
        );

        setCues({
          status: 'tracking',
          headTiltDeg: tilt,
          mouthOpen: blend(shapes, 'jawOpen'),
          gazeAway: gaze,
          blinksPerMin: blinkTimes.current.length,
          points: OVERLAY_INDICES.map((i) => ({ x: lm[i].x, y: lm[i].y })),
        });
      }, SAMPLE_MS);
    })();

    return () => {
      cancelled = true;
      if (timer) window.clearInterval(timer);
      landmarker?.close();
    };
  }, [active, videoRef]);

  return cues;
}
