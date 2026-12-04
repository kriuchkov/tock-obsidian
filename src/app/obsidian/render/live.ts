import { formatClock, formatShort } from "../../../core/models/duration.ts";

export type DurationFormat = "clock" | "short";

const FORMATS: Record<DurationFormat, (ms: number) => string> = {
  clock: formatClock,
  short: formatShort,
};

/**
 * A duration on screen: the time already counted, and when the running part started, if one runs.
 */
export interface LiveDuration {
  readonly baseMs: number;
  readonly since: Date | null;
  readonly format: DurationFormat;
  readonly cls: string;
}

/** A duration that keeps counting while something runs; `tickLive` moves it on. */
export function liveDuration(parent: HTMLElement, duration: LiveDuration, now: Date): HTMLElement {
  const el = parent.createSpan({ cls: duration.cls });
  el.dataset["tockBase"] = String(duration.baseMs);
  el.dataset["tockFormat"] = duration.format;
  if (duration.since !== null) {
    el.dataset["tockSince"] = String(duration.since.getTime());
  }
  update(el, now);
  return el;
}

export function tickLive(root: HTMLElement, now: Date, selector = "[data-tock-since]"): void {
  root.querySelectorAll<HTMLElement>(selector).forEach((el) => {
    update(el, now);
  });
}

function update(el: HTMLElement, now: Date): void {
  const base = Number(el.dataset["tockBase"] ?? 0);
  const since = el.dataset["tockSince"];
  const ms = base + (since === undefined ? 0 : now.getTime() - Number(since));
  const format = el.dataset["tockFormat"] === "clock" ? "clock" : "short";
  el.setText(FORMATS[format](ms));
}
