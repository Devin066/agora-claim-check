'use client';

import { useEffect, useRef, useState } from 'react';

// Voice cues measured locally from the user's own microphone track.
// Nothing here leaves the browser, and none of it can establish deception.

export const SPEECH_DBFS = -45; // above this the user counts as speaking
export const TIMELINE_SECONDS = 30;
export const TIMELINE_STEP_MS = 100;
const TIMELINE_POINTS = (TIMELINE_SECONDS * 1000) / TIMELINE_STEP_MS;
const MIN_PAUSE_S = 0.4; // shorter gaps are ordinary breathing between words
const MAX_PAUSE_S = 4; // longer gaps are the turn ending, not a pause
const BASELINE_SAMPLES = 60; // ~6s of voiced audio forms the personal baseline

export type TimelinePoint = { dbfs: number; quiet: boolean };

export type VoiceCues = {
  ready: boolean;
  dbfs: number; // current level
  pitchHz: number | null; // current pitch while voiced
  baselinePitchHz: number | null; // median pitch over the first voiced seconds
  lastPauseS: number | null;
  longestPauseS: number | null;
  pauseCount: number;
  speaking: boolean;
  timeline: TimelinePoint[]; // oldest first, one point per 100ms
};

const EMPTY: VoiceCues = {
  ready: false,
  dbfs: -100,
  pitchHz: null,
  baselinePitchHz: null,
  lastPauseS: null,
  longestPauseS: null,
  pauseCount: 0,
  speaking: false,
  timeline: [],
};

function rmsDbfs(buf: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
  const rms = Math.sqrt(sum / buf.length);
  return rms > 0 ? Math.max(-100, 20 * Math.log10(rms)) : -100;
}

// Autocorrelation pitch estimate over the human speaking range (70–400 Hz).
function detectPitch(buf: Float32Array, sampleRate: number): number | null {
  const minLag = Math.floor(sampleRate / 400);
  const maxLag = Math.floor(sampleRate / 70);
  let bestLag = -1;
  let best = 0;
  let energy = 0;
  for (let i = 0; i < buf.length; i++) energy += buf[i] * buf[i];
  if (energy === 0) return null;
  for (let lag = minLag; lag <= maxLag; lag++) {
    let corr = 0;
    for (let i = 0; i + lag < buf.length; i++) corr += buf[i] * buf[i + lag];
    corr /= energy;
    if (corr > best) {
      best = corr;
      bestLag = lag;
    }
  }
  return best > 0.5 && bestLag > 0 ? sampleRate / bestLag : null;
}

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

/**
 * Reads level, pitch and pauses from a MediaStreamTrack (the Agora mic track's
 * underlying track). The caller keeps ownership of the track; this hook only
 * attaches its own AudioContext and closes that on cleanup.
 */
export function useVoiceCues(track: MediaStreamTrack | null): VoiceCues {
  const [cues, setCues] = useState<VoiceCues>(EMPTY);
  const state = useRef({
    timeline: [] as TimelinePoint[],
    pitchSamples: [] as number[],
    baseline: null as number | null,
    quietSince: null as number | null,
    heardSpeech: false,
    lastPause: null as number | null,
    longestPause: null as number | null,
    pauseCount: 0,
  });

  useEffect(() => {
    if (!track) return;
    const ctx = new AudioContext();
    const source = ctx.createMediaStreamSource(new MediaStream([track]));
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    source.connect(analyser);
    const buf = new Float32Array(analyser.fftSize);
    // A new source is a new voice, so its baseline and pauses start over.
    state.current = {
      timeline: [],
      pitchSamples: [],
      baseline: null,
      quietSince: null,
      heardSpeech: false,
      lastPause: null,
      longestPause: null,
      pauseCount: 0,
    };
    const s = state.current;

    const id = window.setInterval(() => {
      analyser.getFloatTimeDomainData(buf);
      const dbfs = rmsDbfs(buf);
      const speaking = dbfs > SPEECH_DBFS;
      const now = performance.now();
      const pitch = speaking ? detectPitch(buf, ctx.sampleRate) : null;

      if (pitch && s.baseline === null) {
        s.pitchSamples.push(pitch);
        if (s.pitchSamples.length >= BASELINE_SAMPLES) {
          s.baseline = median(s.pitchSamples);
        }
      }

      if (speaking) {
        if (s.quietSince !== null && s.heardSpeech) {
          const gap = (now - s.quietSince) / 1000;
          if (gap >= MIN_PAUSE_S && gap <= MAX_PAUSE_S) {
            s.lastPause = gap;
            s.longestPause = Math.max(s.longestPause ?? 0, gap);
            s.pauseCount += 1;
          }
        }
        s.quietSince = null;
        s.heardSpeech = true;
      } else if (s.quietSince === null) {
        s.quietSince = now;
      }

      const quietRun = s.quietSince !== null ? (now - s.quietSince) / 1000 : 0;
      s.timeline.push({
        dbfs,
        quiet:
          s.heardSpeech && quietRun >= MIN_PAUSE_S && quietRun <= MAX_PAUSE_S,
      });
      if (s.timeline.length > TIMELINE_POINTS) s.timeline.shift();

      setCues({
        ready: true,
        dbfs,
        pitchHz: pitch,
        baselinePitchHz: s.baseline,
        lastPauseS: s.lastPause,
        longestPauseS: s.longestPause,
        pauseCount: s.pauseCount,
        speaking,
        timeline: [...s.timeline],
      });
    }, TIMELINE_STEP_MS);

    return () => {
      window.clearInterval(id);
      source.disconnect();
      ctx.close().catch(() => {});
    };
  }, [track]);

  return cues;
}
