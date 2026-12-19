import { formatTime, istDateIso, istMinutes } from '../lib/slots';
export { formatRupees } from '../lib/rules';

const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function dayLabel(ms: number, now = Date.now()): string {
  const d = istDateIso(ms);
  if (d === istDateIso(now)) return 'Today';
  if (d === istDateIso(now + 86400_000)) return 'Tomorrow';
  if (d === istDateIso(now - 86400_000)) return 'Yesterday';
  const dt = new Date(d + 'T00:00:00Z');
  return `${DOW[dt.getUTCDay()]} ${dt.getUTCDate()} ${MON[dt.getUTCMonth()]}`;
}
export const timeLabel = (ms: number) => formatTime(istMinutes(ms));
export const whenLabel = (ms: number, durationMin?: number) =>
  `${dayLabel(ms)}, ${timeLabel(ms)}${durationMin ? '–' + timeLabel(ms + durationMin * 60_000) : ''}`;

export const STATUS_TEXT: Record<string, string> = {
  pending_parent: 'Waiting for parent', awaiting_payment: 'Waiting for payment', confirmed: 'Booked',
  completed: 'Finished', cancelled: 'Cancelled', declined: 'Declined by parent',
};
