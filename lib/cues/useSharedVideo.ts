'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import AgoraRTC, {
  type IAgoraRTCClient,
  type ILocalAudioTrack,
} from 'agora-rtc-react';

type SharedVideo = {
  videoTrack: MediaStreamTrack | null;
  audioTrack: MediaStreamTrack | null;
  error: string | null;
  start: () => Promise<void>;
  stop: () => void;
};

type DisplayMediaOptions = DisplayMediaStreamOptions & {
  controller?: unknown;
  preferCurrentTab?: boolean;
  selfBrowserSurface?: 'include' | 'exclude';
  systemAudio?: 'include' | 'exclude';
};

type CaptureControllerCtor = new () => {
  setFocusBehavior?: (behavior: string) => void;
};

/**
 * Shares a tab (or screen) with its sound. Only the sound is published to the
 * Agora channel, so the agent can transcribe it. The picture stays in this
 * browser for the preview and face cues.
 */
export function useSharedVideo(
  client: IAgoraRTCClient,
  joined: boolean,
): SharedVideo {
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [error, setError] = useState<string | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const stop = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setStream(null);
  }, []);

  const start = useCallback(async () => {
    setError(null);
    if (!navigator.mediaDevices?.getDisplayMedia) {
      setError(
        'This browser cannot share a tab. Use Chrome or Edge on a computer.',
      );
      return;
    }
    try {
      const options: DisplayMediaOptions = {
        video: { displaySurface: 'browser', frameRate: 30 },
        audio: {
          // Keep the video's sound as it is: these are tuned for microphones.
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
        selfBrowserSurface: 'exclude',
        systemAudio: 'include',
      };
      // Stay on this page after picking a tab, so the video is watched here.
      const Controller = (
        window as unknown as { CaptureController?: CaptureControllerCtor }
      ).CaptureController;
      if (Controller) {
        const controller = new Controller();
        try {
          controller.setFocusBehavior?.('focus-capturing-application');
        } catch {}
        options.controller = controller;
      }

      const next = await navigator.mediaDevices.getDisplayMedia(options);
      if (next.getAudioTracks().length === 0) {
        next.getTracks().forEach((t) => t.stop());
        setError(
          'No sound was shared. Try again, choose a browser tab, and turn on “Also share tab audio”.',
        );
        return;
      }
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = next;
      // Fires when the user presses the browser's own “Stop sharing” control.
      next.getVideoTracks()[0]?.addEventListener('ended', () => {
        if (streamRef.current === next) stop();
      });
      setStream(next);
    } catch (e) {
      if (e instanceof DOMException && e.name === 'NotAllowedError') {
        setError(
          'Sharing was cancelled or blocked. Press Share Video to try again.',
        );
      } else {
        console.error('Screen share failed:', e);
        setError('Could not share that source. Try a browser tab instead.');
      }
    }
  }, [stop]);

  // Publish the shared sound for as long as this stream is active.
  useEffect(() => {
    const track = stream?.getAudioTracks()[0];
    if (!track || !joined) return;
    const agoraTrack: ILocalAudioTrack = AgoraRTC.createCustomAudioTrack({
      mediaStreamTrack: track,
      encoderConfig: 'speech_standard',
    });
    let cancelled = false;
    const publishing = client.publish(agoraTrack).catch((e) => {
      if (cancelled) return;
      console.error('Publishing the shared sound failed:', e);
      setError(
        'Quinn could not receive the sound. Stop sharing and try again.',
      );
    });
    return () => {
      cancelled = true;
      publishing
        .then(() => client.unpublish(agoraTrack))
        .catch(() => {})
        .finally(() => agoraTrack.close());
    };
  }, [stream, joined, client]);

  // Release the capture when the room closes.
  useEffect(
    () => () => streamRef.current?.getTracks().forEach((t) => t.stop()),
    [],
  );

  return {
    videoTrack: stream?.getVideoTracks()[0] ?? null,
    audioTrack: stream?.getAudioTracks()[0] ?? null,
    error,
    start,
    stop,
  };
}
