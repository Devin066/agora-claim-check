'use client';

import type { ReactNode } from 'react';
import Image from 'next/image';

type RoomLayoutProps = {
  statusPanel: ReactNode;
  pipelineMetrics: ReactNode;
  agentVisualizer: ReactNode;
  agentStateLabel: string;
  transcriptPanel: ReactNode;
  camera: ReactNode;
  timeline: ReactNode;
  controls: ReactNode;
  cues: ReactNode;
  verdict: ReactNode;
  onEndConversation: () => void;
};

// Three columns on wide screens: transcript | camera + timeline | cues.
// Stacks to camera → cues → transcript on narrow screens.
export function RoomLayout({
  statusPanel,
  pipelineMetrics,
  agentVisualizer,
  agentStateLabel,
  transcriptPanel,
  camera,
  timeline,
  controls,
  cues,
  verdict,
  onEndConversation,
}: RoomLayoutProps) {
  return (
    <div className="flex min-h-0 flex-1 flex-col text-left">
      <header className="flex shrink-0 flex-col gap-3 border-b border-border px-4 py-3 md:h-14 md:flex-row md:items-center md:justify-between md:py-0">
        <div className="flex min-w-0 items-center gap-3">
          <Image
            src="/agora-logo-mark.svg"
            alt="Agora"
            width={24}
            height={24}
            className="h-6 w-6 shrink-0 object-contain"
          />
          <h1 className="truncate text-[15px] font-medium tracking-[-0.035em] text-foreground">
            Claim Check
          </h1>
          <span className="ds-eyebrow hidden border-l border-border pl-3 md:inline">
            With Quinn
          </span>
          <div className="hidden min-w-0 lg:block">{pipelineMetrics}</div>
        </div>

        <div className="flex items-center gap-2">
          {statusPanel}
          <button
            type="button"
            onClick={onEndConversation}
            aria-label="End conversation with AI agent"
            className="h-11 border border-destructive px-4 text-[12px] font-medium text-destructive transition-colors duration-fast ease-standard hover:bg-destructive/10"
          >
            End Session
          </button>
        </div>
      </header>

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 overflow-y-auto p-3 xl:grid-cols-[18rem_minmax(0,1fr)_22rem] xl:overflow-hidden">
        <aside className="order-3 flex h-72 min-h-0 flex-col xl:order-1 xl:h-auto">
          {transcriptPanel}
        </aside>

        <main className="order-1 flex min-h-[28rem] flex-col gap-3 xl:order-2 xl:min-h-0">
          {camera}
          {timeline}
          <div className="flex items-center gap-3 border border-border bg-card px-3 py-2">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden">
              {agentVisualizer}
            </div>
            <div className="min-w-0">
              <p className="ds-eyebrow">Quinn</p>
              <p className="text-[13px] text-foreground">{agentStateLabel}</p>
            </div>
            <div className="ml-auto">{controls}</div>
          </div>
        </main>

        <aside className="order-2 flex min-h-0 flex-col gap-3 xl:order-3 xl:overflow-y-auto">
          {cues}
          {verdict}
        </aside>
      </div>
    </div>
  );
}
