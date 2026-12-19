// Business rules shared by the app and mirrored in the database functions.
// Money is always in paise (integer) to avoid rounding errors.

export const TEACHER_SHARE = 0.85;
export const MINOR_START_MIN = 7 * 60; // 7:00 am IST
export const MINOR_END_MIN = 21 * 60; // classes must end by 9:00 pm IST
export const BUFFER_MIN = 10;
export const MIN_LEAD_MIN = 60; // book at least an hour ahead
export const FREE_CANCEL_HOURS = 12;
export const RATING_REVEAL_HOURS = 48;
export const RECORDING_DAYS = 90;

export function splitPayment(amountPaise: number) {
  const teacher = Math.round(amountPaise * TEACHER_SHARE);
  return { teacher, platform: amountPaise - teacher };
}

export type CancelBy = 'student' | 'teacher' | 'teacher_no_show';

/** What happens to the money when a class is cancelled. */
export function cancellationOutcome(amountPaise: number, minutesBeforeStart: number, by: CancelBy) {
  if (by !== 'student' || minutesBeforeStart >= FREE_CANCEL_HOURS * 60) {
    return { refund: amountPaise, teacher: 0, platform: 0, strike: by === 'teacher_no_show' };
  }
  const refund = Math.round(amountPaise / 2);
  const kept = amountPaise - refund;
  const teacher = Math.round(kept * TEACHER_SHARE);
  return { refund, teacher, platform: kept - teacher, strike: false };
}

export function formatRupees(paise: number): string {
  const rupees = paise / 100;
  return '₹' + rupees.toLocaleString('en-IN', {
    minimumFractionDigits: Number.isInteger(rupees) ? 0 : 2,
    maximumFractionDigits: 2,
  });
}

/** Ratings stay hidden until both sides have rated, or 48 hours after the class. */
export function ratingVisible(opts: { bothRated: boolean; classEndMs: number; nowMs: number }): boolean {
  return opts.bothRated || opts.nowMs - opts.classEndMs >= RATING_REVEAL_HOURS * 3600_000;
}

export function isMinor(dobIso: string, nowMs: number): boolean {
  // Compare calendar dates in IST.
  const dob = new Date(dobIso + 'T00:00:00Z');
  const now = new Date(nowMs + 330 * 60_000);
  let age = now.getUTCFullYear() - dob.getUTCFullYear();
  const m = now.getUTCMonth() - dob.getUTCMonth();
  if (m < 0 || (m === 0 && now.getUTCDate() < dob.getUTCDate())) age -= 1;
  return age < 18;
}
