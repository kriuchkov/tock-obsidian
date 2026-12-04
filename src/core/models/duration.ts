const MS_PER_SECOND = 1000;
const SECONDS_PER_MINUTE = 60;
const SECONDS_PER_HOUR = 3600;

/** A duration split for display. */
interface Parts {
  readonly hours: number;
  readonly minutes: number;
  readonly seconds: number;
}

function split(ms: number): Parts {
  const total = Math.floor(Math.max(0, ms) / MS_PER_SECOND);
  return {
    hours: Math.floor(total / SECONDS_PER_HOUR),
    minutes: Math.floor(total / SECONDS_PER_MINUTE) % SECONDS_PER_MINUTE,
    seconds: total % SECONDS_PER_MINUTE,
  };
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

/** "01:24:10", the format tock prints for durations. */
export function formatClock(ms: number): string {
  const { hours, minutes, seconds } = split(ms);
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
}

/** "1h 24m" or "50m", for totals where seconds are noise. */
export function formatShort(ms: number): string {
  const { hours, minutes } = split(ms);
  return hours === 0 ? `${String(minutes)}m` : `${String(hours)}h ${pad(minutes)}m`;
}
