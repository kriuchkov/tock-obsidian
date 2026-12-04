/** A time of day, as `tock start --time` takes it. */
export interface ClockTime {
  readonly hours: number;
  readonly minutes: number;
}

const CLOCK_TIME = /^([01]?\d|2[0-3]):([0-5]\d)$/;

/** Parses "9:05" or "17:30"; anything else is null. */
export function parseClockTime(text: string): ClockTime | null {
  const match = CLOCK_TIME.exec(text.trim());
  if (match === null) {
    return null;
  }
  return { hours: Number(match[1]), minutes: Number(match[2]) };
}

export function formatClockTime(time: ClockTime): string {
  return `${String(time.hours).padStart(2, "0")}:${String(time.minutes).padStart(2, "0")}`;
}

export function clockTimeOf(date: Date): ClockTime {
  return { hours: date.getHours(), minutes: date.getMinutes() };
}

/** "2026-12-02" in local time, the date format tock's flags take. */
export function formatDay(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${String(date.getFullYear())}-${month}-${day}`;
}

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Parses "2026-12-02" as a local day. Anything else, including 2026-02-30, is null. */
export function parseDay(text: string): Date | null {
  const match = DAY.exec(text.trim());
  if (match === null) {
    return null;
  }
  const [year, month, day] = [Number(match[1]), Number(match[2]) - 1, Number(match[3])];
  const date = new Date(year, month, day);
  return date.getFullYear() === year && date.getMonth() === month && date.getDate() === day
    ? date
    : null;
}

export function addDays(date: Date, days: number): Date {
  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return result;
}

export function isSameDay(a: Date, b: Date): boolean {
  return formatDay(a) === formatDay(b);
}

export function startOfDay(date: Date): Date {
  const result = new Date(date);
  result.setHours(0, 0, 0, 0);
  return result;
}

/** Weeks start on Monday, as tock counts them. */
export function startOfWeek(date: Date): Date {
  const day = startOfDay(date);
  const sinceMonday = (day.getDay() + 6) % 7;
  return addDays(day, -sinceMonday);
}

/** Whole local days, both ends included. */
export interface DayRange {
  readonly from: Date;
  readonly to: Date;
}

export function daysOf(range: DayRange): Date[] {
  const days: Date[] = [];
  for (
    let day = startOfDay(range.from);
    day.getTime() <= range.to.getTime();
    day = addDays(day, 1)
  ) {
    days.push(day);
  }
  return days;
}
