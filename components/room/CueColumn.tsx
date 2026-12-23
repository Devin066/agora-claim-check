import type { VoiceCues } from '@/lib/cues/voice';
import type { FaceCues } from '@/lib/cues/face';
import type { TranscriptCues } from '@/lib/cues/transcript';
import { CueTile, Meter } from './CueTile';

type CueColumnProps = {
  claim: string | null;
  watch?: boolean;
  question: string | null;
  voice: VoiceCues;
  face: FaceCues;
  words: TranscriptCues;
};

function fmt(n: number | null, digits = 0): string {
  return n === null ? '—' : n.toFixed(digits);
}

export function CueColumn({
  claim,
  watch = false,
  question,
  voice,
  face,
  words,
}: CueColumnProps) {
  const pitchDelta =
    voice.pitchHz !== null && voice.baselinePitchHz !== null
      ? voice.pitchHz - voice.baselinePitchHz
      : null;

  return (
    <div className="flex flex-col gap-3">
      <section className="flex flex-col gap-2 border border-border bg-card px-3 py-3">
        <h3 className="ds-eyebrow">
          {watch ? 'Latest Statement' : 'Claim Under Test'}
        </h3>
        <p className="text-[18px] font-medium leading-6 tracking-[-0.035em] text-foreground">
          {claim ??
            (watch
              ? 'Share a video to see what is being said.'
              : 'State one claim out loud to begin.')}
        </p>
        {question && (
          <>
            <h3 className="ds-eyebrow mt-1">Current Question</h3>
            <p className="text-[13px] leading-5 text-muted-foreground">
              {question}
            </p>
          </>
        )}
      </section>

      <div className="grid grid-cols-2 gap-3">
        <CueTile
          label="Voice Pitch"
          value={fmt(voice.pitchHz)}
          unit="Hz"
          detail={
            voice.baselinePitchHz === null
              ? 'Building a baseline from the first few seconds of speech.'
              : `Baseline ${voice.baselinePitchHz.toFixed(0)} Hz${
                  pitchDelta !== null
                    ? ` · ${pitchDelta >= 0 ? '+' : ''}${pitchDelta.toFixed(0)} Hz`
                    : ''
                }`
          }
        />
        <CueTile
          label="Audio Level"
          value={voice.ready ? voice.dbfs.toFixed(0) : '—'}
          unit="dBFS"
          detail={voice.speaking ? 'Speaking' : 'Quiet'}
        >
          <Meter value={(voice.dbfs + 70) / 60} label="Audio level" />
        </CueTile>
      </div>

      <CueTile
        label="Face Tracking"
        value={fmt(face.headTiltDeg, 1)}
        unit="° eye tilt"
        detail={`${face.blinksPerMin} blinks in the last minute`}
      >
        <div className="grid grid-cols-2 gap-x-3 gap-y-1.5">
          <span className="ds-eyebrow">Mouth</span>
          <span className="ds-eyebrow">Gaze Away</span>
          <Meter value={face.mouthOpen ?? 0} label="Mouth open" />
          <Meter value={face.gazeAway ?? 0} label="Gaze away" />
        </div>
      </CueTile>

      <div className="grid grid-cols-2 gap-3">
        <CueTile
          label="Repetition"
          value={words.topRepeat ? `×${words.topRepeat.count}` : '—'}
          detail={
            words.topRepeat
              ? `“${words.topRepeat.phrase}”`
              : 'No repeated phrase yet.'
          }
          caveat="Repetition cannot establish intent."
        />
        <CueTile
          label="Quiet Interval"
          value={fmt(voice.longestPauseS, 2)}
          unit="s longest"
          detail={`${voice.pauseCount} ${voice.pauseCount === 1 ? 'pause' : 'pauses'} between 0.4s and 4s`}
        />
      </div>

      <CueTile
        label="Hedge Words"
        value={words.hedges.reduce((n, h) => n + h.count, 0)}
        detail={
          words.hedges.length
            ? words.hedges
                .slice(0, 3)
                .map((h) => `“${h.word}” ×${h.count}`)
                .join(' · ')
            : 'None counted yet.'
        }
        caveat="Wording habits cannot establish deception."
      />
    </div>
  );
}

type VerdictPanelProps = { watch?: boolean; verdict: string | null };

export function VerdictPanel({ verdict, watch = false }: VerdictPanelProps) {
  return (
    <section
      // Feedback moves above the cues, which otherwise push it out of view.
      className={`flex shrink-0 flex-col gap-2 border bg-card px-3 py-3 ${verdict ? 'order-first border-primary' : 'border-border'}`}
      aria-live="polite"
    >
      <div className="flex items-center gap-2">
        <h3 className="ds-eyebrow">Verdict And Feedback</h3>
        <span className="ds-eyebrow ml-auto flex items-center gap-1.5 border border-border px-1.5 py-0.5 text-[var(--ds-warning)]">
          <span
            className="h-1 w-1 rounded-full bg-[var(--ds-warning)]"
            aria-hidden
          />
          Unresolved
        </span>
      </div>
      <p className="text-[18px] font-medium leading-6 tracking-[-0.035em] text-foreground">
        {`${watch ? 'Did they lie?' : 'Did you lie?'} Deliberate deception isn’t established.`}
      </p>
      <p
        className={`text-[13px] leading-5 ${verdict ? 'text-foreground' : 'text-muted-foreground'}`}
      >
        {verdict ??
          (watch
            ? 'Press Ask Quinn for feedback on what was just said. Voice and face cues alone cannot prove a lie, so the verdict stays unresolved.'
            : 'Press Get Feedback, or say “I’m done”, to end the questions and hear how your answers held up. Voice and face cues alone cannot prove a lie, so the verdict stays unresolved.')}
      </p>
    </section>
  );
}
