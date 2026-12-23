import type { ReactNode } from 'react';

type CueTileProps = {
  label: string;
  value: ReactNode;
  unit?: string;
  detail?: ReactNode;
  // The caveat every cue carries. Kept visible, never tucked into a tooltip.
  caveat?: string;
  children?: ReactNode;
};

export const DEFAULT_CAVEAT = 'This cue cannot establish deception.';

export function CueTile({
  label,
  value,
  unit,
  detail,
  caveat = DEFAULT_CAVEAT,
  children,
}: CueTileProps) {
  return (
    <section className="flex min-w-0 flex-col gap-2 border border-border bg-card px-3 py-3">
      <h3 className="ds-eyebrow">{label}</h3>
      <div className="flex items-baseline gap-1.5">
        <span className="ds-num text-[24px] font-medium leading-none tracking-[-0.045em] text-foreground">
          {value}
        </span>
        {unit && (
          <span className="ds-num text-[12px] text-muted-foreground">
            {unit}
          </span>
        )}
      </div>
      {detail && (
        <p className="text-[12px] leading-[18px] text-muted-foreground">
          {detail}
        </p>
      )}
      {children}
      <p className="mt-auto border-t border-border pt-2 text-[11px] leading-4 text-muted-foreground">
        {caveat}
      </p>
    </section>
  );
}

// A thin horizontal meter. Value is 0–1.
export function Meter({ value, label }: { value: number; label: string }) {
  const pct = Math.round(Math.min(1, Math.max(0, value)) * 100);
  return (
    <div
      className="h-1 w-full bg-[var(--ds-canvas-alt)]"
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
    >
      <div
        className="h-full bg-primary transition-[width] duration-fast ease-standard"
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}
