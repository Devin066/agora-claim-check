import { MonitorUp, OctagonX, Square } from 'lucide-react';

type ShareControlsProps = {
  sharing: boolean;
  canAsk: boolean;
  canStopAgent: boolean; // Quinn is preparing or giving an answer
  onShare: () => void;
  onStop: () => void;
  onAsk: () => void;
  onStopAgent: () => void;
};

const BASE =
  'inline-flex h-11 items-center gap-2 border px-4 text-[13px] font-medium transition-colors duration-fast ease-standard disabled:cursor-not-allowed disabled:opacity-50';
const PRIMARY =
  'border-primary bg-primary text-primary-foreground enabled:hover:border-foreground enabled:hover:bg-foreground';
const SECONDARY =
  'border-input text-foreground enabled:hover:border-foreground';

type InterviewControlsProps = {
  canAsk: boolean;
  canStopAgent: boolean;
  onAsk: () => void;
  onStopAgent: () => void;
};

function StopAgentButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={`${BASE} ${SECONDARY}`}>
      <OctagonX className="h-4 w-4" aria-hidden />
      Stop Quinn
    </button>
  );
}

// Interview mode: cut Quinn off, or end the questions and hear the feedback.
export function InterviewControls({
  canAsk,
  canStopAgent,
  onAsk,
  onStopAgent,
}: InterviewControlsProps) {
  return (
    <>
      {canStopAgent && <StopAgentButton onClick={onStopAgent} />}
      <button
        type="button"
        onClick={onAsk}
        disabled={!canAsk}
        className={`${BASE} ${PRIMARY}`}
      >
        Get Feedback
      </button>
    </>
  );
}

export function ShareControls({
  sharing,
  canAsk,
  canStopAgent,
  onShare,
  onStop,
  onAsk,
  onStopAgent,
}: ShareControlsProps) {
  if (!sharing) {
    return (
      <div className="flex flex-wrap items-center justify-end gap-2">
        {canStopAgent && <StopAgentButton onClick={onStopAgent} />}
        <button
          type="button"
          onClick={onShare}
          className={`${BASE} ${PRIMARY}`}
        >
          <MonitorUp className="h-4 w-4" aria-hidden />
          Share Video
        </button>
      </div>
    );
  }
  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      <button type="button" onClick={onStop} className={`${BASE} ${SECONDARY}`}>
        <Square className="h-3.5 w-3.5" aria-hidden />
        Stop Sharing
      </button>
      {canStopAgent ? (
        <StopAgentButton onClick={onStopAgent} />
      ) : (
        <button
          type="button"
          onClick={onAsk}
          disabled={!canAsk}
          className={`${BASE} ${PRIMARY}`}
        >
          Ask Quinn
        </button>
      )}
    </div>
  );
}
