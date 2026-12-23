import {
  SPEECH_DBFS,
  TIMELINE_SECONDS,
  type TimelinePoint,
} from '@/lib/cues/voice';

type SpeechTimelineProps = {
  timeline: TimelinePoint[];
  lastPauseS: number | null;
  pauseCount: number;
};

const POINTS = TIMELINE_SECONDS * 10;

// Last 30s of the user's speech level. Quiet intervals (0.4–4s gaps after the
// user started talking) are marked in warning amber, like the reference clip.
export function SpeechTimeline({
  timeline,
  lastPauseS,
  pauseCount,
}: SpeechTimelineProps) {
  const padded: (TimelinePoint | null)[] = [
    ...Array(Math.max(0, POINTS - timeline.length)).fill(null),
    ...timeline,
  ];

  return (
    <section
      className="flex flex-col gap-2 border border-border bg-card px-3 py-3"
      aria-label="Speech audio timeline"
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <h3 className="ds-eyebrow text-foreground">Speech Audio</h3>
        <span className="ds-eyebrow flex items-center gap-1.5">
          <span
            className="inline-block h-2 w-2 bg-[var(--ds-warning)]"
            aria-hidden
          />
          Quiet Intervals
        </span>
        <span className="ds-eyebrow">Below {SPEECH_DBFS} dBFS</span>
        <span className="ds-eyebrow ml-auto ds-num">
          {pauseCount} {pauseCount === 1 ? 'pause' : 'pauses'}
          {lastPauseS !== null && ` · last ${lastPauseS.toFixed(2)}s`}
        </span>
      </div>
      <div className="flex h-14 items-center gap-px" aria-hidden>
        {padded.map((p, i) => {
          if (!p) {
            return <div key={i} className="h-px flex-1 bg-border" />;
          }
          // Map -70…-10 dBFS onto bar height.
          const h = Math.max(0.03, Math.min(1, (p.dbfs + 70) / 60));
          return (
            <div
              key={i}
              className="flex-1"
              style={{
                height: `${h * 100}%`,
                background: p.quiet
                  ? 'var(--ds-warning)'
                  : p.dbfs > SPEECH_DBFS
                    ? 'var(--ds-chart-series)'
                    : 'var(--ds-line-strong)',
              }}
            />
          );
        })}
      </div>
      <div className="ds-eyebrow ds-num flex justify-between">
        <span>−{TIMELINE_SECONDS}s</span>
        <span>Now</span>
      </div>
    </section>
  );
}
