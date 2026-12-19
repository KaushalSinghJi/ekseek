// Slot generation in India Standard Time. All "minutes" are minutes after midnight IST.

const IST_OFFSET_MS = 330 * 60_000;
const MINOR_START = 7 * 60;
const MINOR_END = 21 * 60;
const BUFFER = 10;
const LEAD = 60;

export type Availability = { weekday: number; startMin: number; endMin: number }; // weekday 0 = Monday
export type Busy = { startMs: number; durationMin: number };
export type Slot = { startMs: number; startMin: number; available: boolean; reason?: 'booked' | 'past' };

/** Start of a calendar day in IST, as a UTC timestamp. dateIso = 'YYYY-MM-DD'. */
export function istDayStartMs(dateIso: string): number {
  return Date.parse(dateIso + 'T00:00:00Z') - IST_OFFSET_MS;
}

/** Monday = 0 … Sunday = 6 for an IST calendar date. */
export function istWeekday(dateIso: string): number {
  const d = new Date(dateIso + 'T00:00:00Z').getUTCDay(); // 0 = Sunday
  return (d + 6) % 7;
}

export function istDateIso(ms: number): string {
  return new Date(ms + IST_OFFSET_MS).toISOString().slice(0, 10);
}

export function istMinutes(ms: number): number {
  const d = new Date(ms + IST_OFFSET_MS);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}

export function formatTime(min: number): string {
  const h = Math.floor(min / 60) % 24;
  const m = min % 60;
  const ap = h >= 12 ? 'pm' : 'am';
  const h12 = ((h + 11) % 12) + 1;
  return `${h12}:${m.toString().padStart(2, '0')} ${ap}`;
}

export function nextDays(fromMs: number, count: number): string[] {
  const start = istDayStartMs(istDateIso(fromMs));
  return Array.from({ length: count }, (_, i) => istDateIso(start + i * 86400_000 + 3600_000));
}

/**
 * Every possible class start on a day, stepping by the class length, inside the
 * teacher's open windows. Minors only get classes fully inside 7 am–9 pm.
 * A slot is unavailable if it is too soon or overlaps another class (plus a 10-minute buffer).
 */
export function generateSlots(opts: {
  dateIso: string;
  durationMin: number;
  availability: Availability[];
  busy: Busy[];
  isMinor: boolean;
  nowMs: number;
}): Slot[] {
  const { dateIso, durationMin, availability, busy, isMinor, nowMs } = opts;
  const dayStart = istDayStartMs(dateIso);
  const weekday = istWeekday(dateIso);
  const out: Slot[] = [];
  for (const w of availability.filter((a) => a.weekday === weekday)) {
    let from = w.startMin;
    let to = w.endMin;
    if (isMinor) {
      from = Math.max(from, MINOR_START);
      to = Math.min(to, MINOR_END);
    }
    for (let s = from; s + durationMin <= to; s += durationMin === 30 ? 30 : 60) {
      const startMs = dayStart + s * 60_000;
      const endMs = startMs + durationMin * 60_000;
      if (startMs < nowMs + LEAD * 60_000) {
        out.push({ startMs, startMin: s, available: false, reason: 'past' });
        continue;
      }
      const clash = busy.some((b) => {
        const bStart = b.startMs - BUFFER * 60_000;
        const bEnd = b.startMs + (b.durationMin + BUFFER) * 60_000;
        return startMs < bEnd && endMs > bStart;
      });
      out.push({ startMs, startMin: s, available: !clash, reason: clash ? 'booked' : undefined });
    }
  }
  return out.sort((a, b) => a.startMs - b.startMs);
}
