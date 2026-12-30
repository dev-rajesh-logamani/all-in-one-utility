interface WaveformBarProps {
  peaks: number[];
  duration: number;
  startSec?: number;
  endSec?: number;
  playheadSec?: number;
  reversed?: boolean;
}

export function WaveformBar({
  peaks,
  duration,
  startSec = 0,
  endSec,
  playheadSec,
  reversed = false,
}: WaveformBarProps) {
  const safeDuration = Math.max(0.01, duration);
  const startFrac = Math.max(0, Math.min(1, startSec / safeDuration));
  const endFrac = Math.max(startFrac, Math.min(1, (endSec ?? safeDuration) / safeDuration));
  const headFrac = playheadSec !== undefined ? Math.max(0, Math.min(1, playheadSec / safeDuration)) : -1;
  const displayPeaks = reversed ? [...peaks].reverse() : peaks;

  return (
    <div className="relative flex h-24 w-full items-center gap-[2px] overflow-hidden rounded-xl border border-line bg-bg px-2">
      {displayPeaks.map((amp, i) => {
        const frac = i / Math.max(1, displayPeaks.length - 1);
        const inside = frac >= startFrac && frac <= endFrac;
        const passed = headFrac >= 0 && frac <= headFrac && inside;
        const h = Math.max(10, Math.round(amp * 82));

        return (
          <div
            key={i}
            style={{ height: `${h}%` }}
            className={`flex-1 rounded-full transition-colors ${
              passed
                ? 'bg-accent'
                : inside
                ? 'bg-accent/70'
                : 'bg-line'
            }`}
          />
        );
      })}
      {headFrac >= 0 && (
        <div
          style={{ left: `${headFrac * 100}%` }}
          className="pointer-events-none absolute inset-y-0 w-0.5 bg-ink"
        />
      )}
    </div>
  );
}
