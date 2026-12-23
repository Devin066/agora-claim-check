'use client';

import { useEffect, useState, type RefObject } from 'react';
import type { FaceCues } from '@/lib/cues/face';

type CameraFeedProps = {
  videoRef: RefObject<HTMLVideoElement | null>;
  track: MediaStreamTrack | null;
  face: FaceCues;
  caption: string | null;
  captionSpeaker: string | null;
  cameraError: string | null;
  // Camera previews are mirrored and cropped; shared videos are shown as they are.
  shared?: boolean;
  emptyText?: string;
};

const FACE_STATUS_LABEL: Record<FaceCues['status'], string> = {
  loading: 'Loading Face Model',
  tracking: 'Face Tracking',
  'no-face': 'No Face Found',
  unavailable: 'Face Model Unavailable',
};

/**
 * Local preview of the camera or a shared video, for analysis only. The picture
 * is never published to the channel; the agent hears the source but never sees it.
 */
export function CameraFeed({
  videoRef,
  track,
  face,
  caption,
  captionSpeaker,
  cameraError,
  shared = false,
  emptyText = 'Waiting for the camera…',
}: CameraFeedProps) {
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.srcObject = track ? new MediaStream([track]) : null;
    if (track) video.play().catch(() => {});
  }, [track, videoRef]);

  // Give the overlay the video's own size so it is fitted the same way.
  const [[vw, vh], setSize] = useState<[number, number]>([640, 480]);

  return (
    <section
      className="relative flex min-h-[16rem] flex-1 overflow-hidden border border-border bg-[var(--ds-canvas-alt)]"
      aria-label={shared ? 'Shared video' : 'Camera feed'}
    >
      <video
        ref={videoRef}
        muted
        playsInline
        onLoadedMetadata={(e) =>
          setSize([
            e.currentTarget.videoWidth || 640,
            e.currentTarget.videoHeight || 480,
          ])
        }
        onResize={(e) =>
          setSize([
            e.currentTarget.videoWidth || 640,
            e.currentTarget.videoHeight || 480,
          ])
        }
        className={`absolute inset-0 h-full w-full ${shared ? 'object-contain' : '-scale-x-100 object-cover'}`}
      />

      {/* Sparse landmark overlay, mirrored to match the preview. */}
      {face.points.length > 0 && (
        <svg
          className={`pointer-events-none absolute inset-0 h-full w-full ${shared ? '' : '-scale-x-100'}`}
          viewBox={`0 0 ${vw} ${vh}`}
          preserveAspectRatio={shared ? 'xMidYMid meet' : 'xMidYMid slice'}
          aria-hidden
        >
          {face.points.map((p, i) => (
            <rect
              key={i}
              x={p.x * vw - 2}
              y={p.y * vh - 2}
              width={4}
              height={4}
              fill="var(--ds-signal)"
            />
          ))}
        </svg>
      )}

      {!track && (
        <div className="absolute inset-0 flex items-center justify-center px-6 text-center text-sm text-muted-foreground">
          {cameraError ?? emptyText}
        </div>
      )}

      {track && (
        <div className="absolute left-3 top-3 flex items-center gap-2 border border-border bg-[var(--ds-scrim)] px-2 py-1">
          <span
            className={`h-1 w-1 rounded-full ${
              face.status === 'tracking'
                ? 'bg-[var(--ds-success)]'
                : 'bg-[var(--ds-warning)]'
            }`}
            aria-hidden
          />
          <span className="ds-eyebrow text-foreground">
            {FACE_STATUS_LABEL[face.status]}
          </span>
        </div>
      )}

      {caption && (
        <div className="absolute inset-x-0 bottom-0 border-t border-border bg-[var(--ds-scrim)] px-4 py-3">
          <p className="ds-eyebrow mb-1">{captionSpeaker ?? 'Captions'}</p>
          <p className="line-clamp-2 text-[17px] font-medium leading-6 tracking-[-0.02em] text-foreground">
            {caption}
          </p>
        </div>
      )}
    </section>
  );
}
