'use client';

import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { SessionMode } from '@/types/conversation';

const MODES: {
  id: SessionMode;
  label: string;
  intro: string;
  facts: [string, string][];
  start: string;
  permission: string;
}[] = [
  {
    id: 'interview',
    label: 'Interview Me',
    intro:
      'State a claim. Quinn, a voice agent, questions you on it while this screen measures your voice pitch, pauses, eye tilt and wording.',
    facts: [
      ['Voice', 'Sent to the agent'],
      ['Camera', 'Stays in this browser'],
      ['Cues', 'Computed locally'],
    ],
    start: 'Start Interview',
    permission: 'Your browser will ask for microphone and camera access.',
  },
  {
    id: 'watch',
    label: 'Watch A Video',
    intro:
      'Share a browser tab with its sound. This screen captions and measures the person speaking, and Quinn gives a read when you ask.',
    facts: [
      ['Video Sound', 'Sent to the agent'],
      ['Picture', 'Stays in this browser'],
      ['Mic And Camera', 'Not used'],
    ],
    start: 'Open Viewing Room',
    permission: 'You choose the tab to share in the next step.',
  },
];

type QuickstartPreCallCardProps = {
  mode: SessionMode;
  onModeChange: (mode: SessionMode) => void;
  isLoading: boolean;
  error: string | null;
  onStartConversation: () => void;
};

export function QuickstartPreCallCard({
  mode,
  onModeChange,
  isLoading,
  error,
  onStartConversation,
}: QuickstartPreCallCardProps) {
  const copy = MODES.find((m) => m.id === mode) ?? MODES[0];

  return (
    <div className="mx-auto flex w-[min(92vw,30rem)] animate-fade-up flex-col border border-border bg-card px-6 py-6 text-left sm:px-8 sm:py-8">
      <p className="ds-eyebrow">Experimental · Agora Conversational AI</p>
      <h1 className="mt-3 text-[34px] font-medium leading-[1.05] tracking-[-0.045em] text-foreground">
        Claim Check
      </h1>
      <fieldset className="mt-5 grid grid-cols-2 gap-2" disabled={isLoading}>
        <legend className="sr-only">Choose a mode</legend>
        {MODES.map((m) => (
          <label
            key={m.id}
            className="flex h-11 cursor-pointer items-center justify-center border border-input text-[13px] font-medium text-muted-foreground transition-colors duration-fast ease-standard has-[:checked]:border-primary has-[:checked]:text-foreground has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-primary"
          >
            <input
              type="radio"
              name="mode"
              className="sr-only"
              checked={mode === m.id}
              onChange={() => onModeChange(m.id)}
            />
            {m.label}
          </label>
        ))}
      </fieldset>
      <p className="mt-4 text-[14px] leading-6 text-muted-foreground">
        {copy.intro}
      </p>

      <dl className="mt-6 grid grid-cols-1 gap-px border border-border bg-border sm:grid-cols-3">
        {copy.facts.map(([term, value]) => (
          <div key={term} className="bg-card px-3 py-2.5">
            <dt className="ds-eyebrow">{term}</dt>
            <dd className="mt-1 text-[13px] text-foreground">{value}</dd>
          </div>
        ))}
      </dl>

      <p className="mt-4 border-l-2 border-[var(--ds-warning)] pl-3 text-[13px] leading-5 text-muted-foreground">
        None of these cues can prove a lie. Treat the result as an experiment,
        not evidence.
      </p>

      <Button
        onClick={onStartConversation}
        disabled={isLoading}
        className="mt-6 h-11 w-full border border-primary bg-primary text-[14px] font-medium text-primary-foreground transition-colors duration-fast ease-standard hover:border-foreground hover:bg-foreground disabled:hover:border-primary disabled:hover:bg-primary"
        aria-label={
          isLoading
            ? 'Starting conversation with AI agent'
            : 'Start conversation with AI agent'
        }
      >
        {isLoading ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            Opening the room…
          </>
        ) : (
          copy.start
        )}
      </Button>
      <p className="mt-2 text-center text-[12px] text-muted-foreground">
        {copy.permission}
      </p>
      {error && <p className="mt-3 text-[13px] text-destructive">{error}</p>}
    </div>
  );
}
