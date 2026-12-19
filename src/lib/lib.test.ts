import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkMessage } from './contactFilter.ts';
import { cancellationOutcome, isMinor, ratingVisible, splitPayment, formatRupees } from './rules.ts';
import { generateSlots, istDayStartMs, istWeekday, formatTime } from './slots.ts';

test('contact filter blocks contact details in many disguises', () => {
  const blocked = [
    'call me 9876543210',
    '98765 43210',
    '+91-98765-43210',
    'nine eight seven six five four three two one zero',
    '९८७६५४३२१०',
    'mail me at priya.s@gmail.com',
    'priya dot s at gmail dot com',
    'pay on priya@okhdfcbank',
    'add me on whatsapp',
    'msg me on insta',
    'send your number',
    'join www.example.com',
    'nau aath saat chhe paanch char teen ek',
  ];
  for (const m of blocked) assert.equal(checkMessage(m).blocked, true, m);
});

test('contact filter allows normal study chat', () => {
  const allowed = [
    'Please do questions 4 to 12 from chapter 3',
    'x² − 5x + 6 = 0 so x = 2 or 3',
    'See you on 21/12 at 6 pm',
    'The answer is 3.14159',
    'Can we do ek aur sawaal?',
    'I scored 45 out of 50!',
  ];
  for (const m of allowed) assert.equal(checkMessage(m).blocked, false, m);
});

test('payment split is 85/15 in whole paise', () => {
  assert.deepEqual(splitPayment(45000), { teacher: 38250, platform: 6750 });
  assert.deepEqual(splitPayment(14900), { teacher: 12665, platform: 2235 });
  assert.equal(formatRupees(38250), '₹382.50');
  assert.equal(formatRupees(45000), '₹450');
});

test('cancellation rules', () => {
  assert.deepEqual(cancellationOutcome(45000, 13 * 60, 'student'), { refund: 45000, teacher: 0, platform: 0, strike: false });
  assert.deepEqual(cancellationOutcome(45000, 60, 'student'), { refund: 22500, teacher: 19125, platform: 3375, strike: false });
  assert.equal(cancellationOutcome(45000, 0, 'teacher_no_show').refund, 45000);
  assert.equal(cancellationOutcome(45000, 0, 'teacher_no_show').strike, true);
});

test('ratings stay hidden until both rate or 48 hours pass', () => {
  const end = Date.parse('2026-12-21T13:30:00Z');
  assert.equal(ratingVisible({ bothRated: false, classEndMs: end, nowMs: end + 3600_000 }), false);
  assert.equal(ratingVisible({ bothRated: true, classEndMs: end, nowMs: end + 3600_000 }), true);
  assert.equal(ratingVisible({ bothRated: false, classEndMs: end, nowMs: end + 48 * 3600_000 }), true);
});

test('minor check', () => {
  const now = Date.parse('2026-12-19T06:00:00Z');
  assert.equal(isMinor('2010-05-01', now), true);
  assert.equal(isMinor('2008-12-19', now), false);
  assert.equal(isMinor('2008-12-20', now), true);
});

test('slots respect IST, minor hours, lead time and buffers', () => {
  assert.equal(istWeekday('2026-12-21'), 0); // Monday
  const day = '2026-12-21';
  const dayStart = istDayStartMs(day);
  const availability = [{ weekday: 0, startMin: 6 * 60, endMin: 22 * 60 }];
  const now = dayStart; // midnight IST, so nothing is "past"
  const adult = generateSlots({ dateIso: day, durationMin: 60, availability, busy: [], isMinor: false, nowMs: now });
  const minor = generateSlots({ dateIso: day, durationMin: 60, availability, busy: [], isMinor: true, nowMs: now });
  assert.equal(formatTime(adult[0].startMin), '6:00 am');
  assert.equal(formatTime(adult[adult.length - 1].startMin), '9:00 pm');
  assert.equal(formatTime(minor[0].startMin), '7:00 am');
  assert.equal(formatTime(minor[minor.length - 1].startMin), '8:00 pm');
  // A booked 6 pm class blocks 5 pm (buffer overlap) and 6 pm, but not 4 pm or 7:30 pm (30-min).
  const busy = [{ startMs: dayStart + 18 * 3600_000, durationMin: 60 }];
  const s = generateSlots({ dateIso: day, durationMin: 60, availability, busy, isMinor: false, nowMs: now });
  const at = (h: number) => s.find((x) => x.startMin === h * 60)!;
  assert.equal(at(18).available, false);
  assert.equal(at(17).available, false);
  assert.equal(at(16).available, true);
  assert.equal(at(19).available, false); // 7 pm starts inside the 10-minute buffer
  const s30 = generateSlots({ dateIso: day, durationMin: 30, availability, busy, isMinor: false, nowMs: now });
  assert.equal(s30.find((x) => x.startMin === 19 * 60 + 30)!.available, true);
  // Lead time: slots less than an hour away are marked past.
  const late = generateSlots({ dateIso: day, durationMin: 60, availability, busy: [], isMinor: false, nowMs: dayStart + 15.5 * 3600_000 });
  assert.equal(late.find((x) => x.startMin === 16 * 60)!.available, false);
  assert.equal(late.find((x) => x.startMin === 17 * 60)!.available, true);
});
