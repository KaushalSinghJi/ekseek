// A complete in-app backend used until Supabase keys are added.
// It follows the same rules as the database functions in supabase/migrations,
// and keeps its data on the phone so the whole app can be tried offline.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ApiError, type Api, type DemoPersona, type SignupInput } from './api';
import type {
  Availability, Booking, BookingStatus, CheckKey, CheckState, Child, Me, Message,
  ParentSettings, ReportReason, Role, TeacherCard, TeacherDetail, Thread,
} from './types';
import { checkMessage } from '../lib/contactFilter';
import { cancellationOutcome, isMinor, MINOR_END_MIN, MINOR_START_MIN, MIN_LEAD_MIN, ratingVisible, splitPayment } from '../lib/rules';
import { generateSlots, istDateIso, istDayStartMs, istMinutes, istWeekday, nextDays } from '../lib/slots';

const KEY = 'eksek-demo-v1';
const UPI_RE = /^[a-z0-9][a-z0-9._-]{1,255}@[a-z][a-z0-9]{1,63}$/;
const maskUpi = (v: string) => `${v.split('@')[0].slice(0, 2)}•••@${v.split('@')[1]}`;
const HOUR = 3600_000;
const DAY = 86400_000;

type User = { id: string; role: Role; name: string; dob?: string; classLevel?: number; languages: string[] };
type Teacher = {
  id: string; subjects: string[]; classes: string; bio: string; price60: number; price30: number;
  checks: Record<CheckKey, CheckState>; maxPerDay: number; baseClasses: number;
};
type BookingRow = {
  id: string; studentId: string; teacherId: string; subject: string; startsMs: number; durationMin: 30 | 60;
  price: number; status: BookingStatus; minor: boolean; refund: number | null; payout: number | null; platform: number | null;
};
type RatingRow = { bookingId: string; raterId: string; rateeId: string; stars: number; tags: string[]; comment: string; createdMs: number };
type ThreadRow = { id: string; studentId: string; teacherId: string };
type State = {
  me: string | null;
  upi?: Record<string, string>;
  users: User[];
  teachers: Teacher[];
  availability: Record<string, Availability[]>;
  bookings: BookingRow[];
  ratings: RatingRow[];
  threads: ThreadRow[];
  messages: Message[];
  guardians: { parentId: string; studentId: string; monthlyLimit: number }[];
  linkCodes: Record<string, string>;
  blocks: { by: string; threadId: string }[];
  reports: { by: string; reason: ReportReason; threadId?: string; bookingId?: string; createdMs: number }[];
  flags: { by: string; threadId: string; reason: string; createdMs: number }[];
  parentSettings: Record<string, ParentSettings>;
  seq: number;
};

const ALL_APPROVED: Record<CheckKey, CheckState> = {
  id_check: 'approved', pan_check: 'approved', qualification_check: 'approved', demo_check: 'approved', police_check: 'approved',
};

function weekdays(days: number[], startMin: number, endMin: number): Availability[] {
  return days.map((weekday) => ({ weekday, startMin, endMin }));
}

function seed(now: number): State {
  const today = istDayStartMs(istDateIso(now));
  const at = (dayOffset: number, hour: number) => today + dayOffset * DAY + hour * HOUR;
  const users: User[] = [
    { id: 's_aarav', role: 'student', name: 'Aarav', dob: '2011-03-14', classLevel: 10, languages: ['Hindi', 'English'] },
    { id: 's_neha', role: 'student', name: 'Neha', dob: '2006-08-02', classLevel: 12, languages: ['English'] },
    { id: 'p_meera', role: 'parent', name: 'Meera', languages: ['Hindi', 'English'] },
    { id: 't_priya', role: 'teacher', name: 'Priya S.', languages: ['Hindi', 'English'] },
    { id: 't_rahul', role: 'teacher', name: 'Rahul M.', languages: ['English'] },
    { id: 't_ananya', role: 'teacher', name: 'Ananya R.', languages: ['English', 'Tamil'] },
    { id: 't_imran', role: 'teacher', name: 'Imran K.', languages: ['Hindi', 'Urdu'] },
    { id: 't_kavya', role: 'teacher', name: 'Kavya T.', languages: ['English', 'Kannada'] },
  ];
  const ghosts = ['g1', 'g2', 'g3', 'g4', 'g5', 'g6'];
  ghosts.forEach((g, i) => users.push({ id: g, role: 'student', name: 'Student', classLevel: 8 + (i % 5), dob: '2010-01-01', languages: [] }));
  const teachers: Teacher[] = [
    { id: 't_priya', subjects: ['Maths'], classes: 'Class 8–12, CBSE and ICSE', price60: 45000, price30: 14900, maxPerDay: 5, baseClasses: 112,
      bio: 'M.Sc. Maths, 8 years teaching. I explain each step slowly and check you understood before moving on.', checks: { ...ALL_APPROVED } },
    { id: 't_rahul', subjects: ['Physics'], classes: 'Class 11–12, JEE', price60: 60000, price30: 19900, maxPerDay: 6, baseClasses: 160,
      bio: 'B.Tech, IIT alumnus. Physics for boards and JEE with lots of practice problems.', checks: { ...ALL_APPROVED } },
    { id: 't_ananya', subjects: ['English'], classes: 'Class 6–10', price60: 35000, price30: 12900, maxPerDay: 4, baseClasses: 3,
      bio: 'M.A. English. Grammar, writing and spoken English, taught gently.', checks: { ...ALL_APPROVED, police_check: 'submitted' } },
    { id: 't_imran', subjects: ['Maths', 'Science'], classes: 'Class 6–10', price60: 40000, price30: 14900, maxPerDay: 5, baseClasses: 54,
      bio: 'B.Sc., B.Ed. Patient teacher for middle-school maths and science.', checks: { ...ALL_APPROVED } },
    { id: 't_kavya', subjects: ['Chemistry'], classes: 'Class 11–12, NEET', price60: 50000, price30: 16900, maxPerDay: 5, baseClasses: 0,
      bio: 'M.Sc. Chemistry. New to EkSeEk.', checks: { id_check: 'approved', pan_check: 'todo', qualification_check: 'todo', demo_check: 'todo', police_check: 'todo' } },
  ];
  const availability: Record<string, Availability[]> = {
    t_priya: [...weekdays([0, 1, 2, 3, 4], 7 * 60, 9 * 60), ...weekdays([0, 1, 2, 3, 4], 17 * 60, 21 * 60), ...weekdays([5], 9 * 60, 13 * 60)],
    t_rahul: [...weekdays([0, 1, 2, 3, 4, 5], 6 * 60, 8 * 60), ...weekdays([0, 1, 2, 3, 4, 5], 18 * 60, 22 * 60)],
    t_ananya: weekdays([0, 1, 2, 3, 4, 5, 6], 16 * 60, 21 * 60),
    t_imran: weekdays([0, 1, 2, 3, 4, 5], 15 * 60, 20 * 60),
    t_kavya: weekdays([0, 2, 4], 18 * 60, 20 * 60),
  };
  const b = (id: string, studentId: string, teacherId: string, subject: string, startsMs: number, status: BookingStatus, minor: boolean, price = 45000): BookingRow => {
    const done = status === 'completed' ? splitPayment(price) : null;
    return { id, studentId, teacherId, subject, startsMs, durationMin: 60, price, status, minor, refund: null, payout: done?.teacher ?? null, platform: done?.platform ?? null };
  };
  const bookings: BookingRow[] = [
    b('b_done', 's_aarav', 't_priya', 'Maths', at(-2, 18), 'completed', true),
    b('b_next', 's_aarav', 't_priya', 'Maths', at(1, 18), 'confirmed', true),
    b('b_req', 's_aarav', 't_rahul', 'Physics', at(2, 19), 'pending_parent', true, 60000),
    b('b_neha', 's_neha', 't_priya', 'Maths', at(1, 20), 'confirmed', false),
  ];
  const ratings: RatingRow[] = [];
  const reviewTexts = [
    'Explains each step slowly and checks I understood before moving on.',
    'Always on time. Good practice questions for board exams.',
    'Made algebra finally make sense.',
    'Very patient with my doubts.',
    'Helpful, but sometimes goes a little fast.',
  ];
  ghosts.forEach((g, i) => {
    const id = 'b_g' + i;
    bookings.push(b(id, g, 't_priya', 'Maths', now - (i + 1) * 20 * HOUR, 'completed', true));
    ratings.push({ bookingId: id, raterId: g, rateeId: 't_priya', stars: i === 4 ? 4 : 5, tags: i % 2 ? ['On time', 'Clear explanations'] : ['Patient', 'Clear explanations'], comment: reviewTexts[i % reviewTexts.length], createdMs: now - (i + 1) * 20 * HOUR - 60 * HOUR });
    ratings.push({ bookingId: id, raterId: 't_priya', rateeId: g, stars: 5, tags: ['Attentive'], comment: '', createdMs: now - (i + 1) * 20 * HOUR });
  });
  // Returning students, so the rebook rate reflects repeat bookings.
  ghosts.slice(0, 4).forEach((g, i) => bookings.push(b('b_gr' + i, g, 't_priya', 'Maths', now - (i + 8) * DAY, 'completed', true)));
  // Priya rated Aarav after the last class; Aarav hasn't rated yet, so Priya's rating stays hidden from him.
  ratings.push({ bookingId: 'b_done', raterId: 't_priya', rateeId: 's_aarav', stars: 5, tags: ['Prepared', 'Asks good questions'], comment: '', createdMs: at(-2, 19) + HOUR });
  // Rahul: 7 older revealed ratings
  for (let i = 0; i < 7; i++) {
    const id = 'b_r' + i;
    bookings.push(b(id, ghosts[i % ghosts.length], 't_rahul', 'Physics', now - (i + 2) * 3 * DAY, 'completed', true, 60000));
    ratings.push({ bookingId: id, raterId: ghosts[i % ghosts.length], rateeId: 't_rahul', stars: i === 3 ? 4 : 5, tags: ['Good examples'], comment: i === 0 ? 'Great for JEE numericals.' : '', createdMs: now - (i + 2) * 3 * DAY });
  }
  for (let i = 0; i < 6; i++) {
    const id = 'b_i' + i;
    bookings.push(b(id, ghosts[i], 't_imran', 'Maths', now - (i + 3) * 2 * DAY, 'completed', true, 40000));
    ratings.push({ bookingId: id, raterId: ghosts[i], rateeId: 't_imran', stars: i < 2 ? 4 : 5, tags: ['Patient'], comment: '', createdMs: now - (i + 3) * 2 * DAY });
  }
  const threads: ThreadRow[] = [
    { id: 'th_aarav_priya', studentId: 's_aarav', teacherId: 't_priya' },
    { id: 'th_aarav_rahul', studentId: 's_aarav', teacherId: 't_rahul' },
    { id: 'th_neha_priya', studentId: 's_neha', teacherId: 't_priya' },
  ];
  const messages: Message[] = [
    { id: 'm1', threadId: 'th_aarav_priya', senderId: 't_priya', body: 'Hi Aarav! For our next class, please keep Chapter 4 (Quadratic Equations) open.', createdMs: now - 5 * HOUR },
    { id: 'm2', threadId: 'th_aarav_priya', senderId: 's_aarav', body: 'Okay ma’am. Can we also do word problems?', createdMs: now - 4.9 * HOUR },
    { id: 'm3', threadId: 'th_aarav_priya', senderId: 't_priya', body: 'Yes, we’ll start with those.', createdMs: now - 4.8 * HOUR },
    { id: 'm4', threadId: 'th_neha_priya', senderId: 's_neha', body: 'Could we revise integration by parts?', createdMs: now - 2 * HOUR },
  ];
  return {
    me: null, users, teachers, availability, bookings, ratings, threads, messages,
    guardians: [{ parentId: 'p_meera', studentId: 's_aarav', monthlyLimit: 300000 }],
    linkCodes: { s_aarav: 'AARV42', s_neha: 'NEHA77' },
    blocks: [], reports: [], flags: [],
    parentSettings: { p_meera: { approveEveryBooking: true, newTeacherAlerts: true, weeklySummary: true } },
    seq: 1,
  };
}

const PERSONAS: DemoPersona[] = [
  { id: 's_aarav', role: 'student', displayName: 'Aarav', blurb: 'Class 10 · under 18, so his parent approves bookings' },
  { id: 's_neha', role: 'student', displayName: 'Neha', blurb: 'Class 12 · 19 years old, books and pays herself' },
  { id: 'p_meera', role: 'parent', displayName: 'Meera', blurb: "Aarav's parent · approves his classes" },
  { id: 't_priya', role: 'teacher', displayName: 'Priya S.', blurb: 'Verified Maths teacher with classes and earnings' },
  { id: 't_kavya', role: 'teacher', displayName: 'Kavya T.', blurb: 'New Chemistry teacher, still getting verified' },
];

export function createDemoApi(): Api {
  let state: State | null = null;
  const listeners = new Map<string, Set<(m: Message) => void>>();

  async function load(): Promise<State> {
    if (state) return state;
    try {
      const raw = await AsyncStorage.getItem(KEY);
      state = raw ? (JSON.parse(raw) as State) : seed(Date.now());
    } catch {
      state = seed(Date.now());
    }
    return state;
  }
  async function save() {
    try { await AsyncStorage.setItem(KEY, JSON.stringify(state)); } catch { /* storage unavailable: keep in memory */ }
  }
  const id = (p: string) => `${p}_${Date.now().toString(36)}_${(state!.seq++).toString(36)}`;
  const user = (s: State, uid: string) => {
    const u = s.users.find((x) => x.id === uid);
    if (!u) throw new ApiError('NOT_FOUND', 'User not found');
    return u;
  };
  const meOrThrow = (s: State) => {
    if (!s.me) throw new ApiError('NOT_SIGNED_IN', 'Please sign in');
    return user(s, s.me);
  };
  const minor = (u: User) => !!u.dob && isMinor(u.dob, Date.now());
  const toMe = (u: User): Me => ({ id: u.id, role: u.role, displayName: u.name, isMinor: minor(u), classLevel: u.classLevel ?? null, languages: u.languages, isStaff: false, suspended: false });
  const isGuardian = (s: State, parentId: string, studentId: string) => s.guardians.some((g) => g.parentId === parentId && g.studentId === studentId);
  const listed = (t: Teacher) => (['id_check', 'pan_check', 'qualification_check', 'demo_check'] as CheckKey[]).every((k) => t.checks[k] === 'approved');
  const minorsOk = (t: Teacher) => listed(t) && t.checks.police_check === 'approved';

  function threadFor(s: State, studentId: string, teacherId: string): ThreadRow {
    let th = s.threads.find((t) => t.studentId === studentId && t.teacherId === teacherId);
    if (!th) { th = { id: id('th'), studentId, teacherId }; s.threads.push(th); }
    return th;
  }

  function settle(s: State) {
    // Classes whose end has passed become completed, and the teacher's share is fixed.
    const now = Date.now();
    for (const bk of s.bookings) {
      if (bk.status === 'confirmed' && bk.startsMs + bk.durationMin * 60_000 < now) {
        const sp = splitPayment(bk.price);
        bk.status = 'completed'; bk.payout = sp.teacher; bk.platform = sp.platform;
      }
    }
  }

  function toBooking(s: State, bk: BookingRow, viewer: string): Booking {
    const st = user(s, bk.studentId);
    const th = threadFor(s, bk.studentId, bk.teacherId);
    const mine = s.ratings.find((r) => r.bookingId === bk.id && r.raterId === viewer);
    return {
      id: bk.id, studentId: bk.studentId, studentName: st.name, studentClass: st.classLevel ?? null,
      teacherId: bk.teacherId, teacherName: user(s, bk.teacherId).name, subject: bk.subject,
      startsMs: bk.startsMs, durationMin: bk.durationMin, price: bk.price, status: bk.status,
      studentIsMinor: bk.minor, threadId: th.id, myRating: mine?.stars ?? null, refund: bk.refund, teacherPayout: bk.payout,
    };
  }

  function canSee(s: State, viewer: string, bk: BookingRow) {
    return bk.studentId === viewer || bk.teacherId === viewer || isGuardian(s, viewer, bk.studentId);
  }

  function visibleRatingsFor(s: State, rateeId: string) {
    const now = Date.now();
    return s.ratings.filter((r) => {
      if (r.rateeId !== rateeId) return false;
      const bk = s.bookings.find((x) => x.id === r.bookingId);
      if (!bk) return false;
      const both = s.ratings.filter((x) => x.bookingId === r.bookingId).length >= 2;
      return ratingVisible({ bothRated: both, classEndMs: bk.startsMs + bk.durationMin * 60_000, nowMs: now });
    });
  }

  function busyFor(s: State, teacherId: string) {
    return s.bookings
      .filter((x) => x.teacherId === teacherId && ['pending_parent', 'awaiting_payment', 'confirmed'].includes(x.status))
      .map((x) => ({ startMs: x.startsMs, durationMin: x.durationMin }));
  }

  function card(s: State, t: Teacher, viewerMinor: boolean): TeacherCard {
    const vis = visibleRatingsFor(s, t.id);
    const done = s.bookings.filter((x) => x.teacherId === t.id && x.status === 'completed');
    const byStudent = new Map<string, number>();
    done.forEach((x) => byStudent.set(x.studentId, (byStudent.get(x.studentId) ?? 0) + 1));
    const repeat = [...byStudent.values()].filter((n) => n > 1).length;
    const now = Date.now();
    let nextFreeMs: number | null = null;
    for (const day of nextDays(now, 7)) {
      const slot = generateSlots({ dateIso: day, durationMin: 60, availability: s.availability[t.id] ?? [], busy: busyFor(s, t.id), isMinor: viewerMinor, nowMs: now }).find((x) => x.available);
      if (slot) { nextFreeMs = slot.startMs; break; }
    }
    const u = user(s, t.id);
    return {
      id: t.id, displayName: u.name, subjects: t.subjects, classes: t.classes, languages: u.languages,
      price60: t.price60, price30: t.price30,
      rating: vis.length >= 5 ? Math.round((vis.reduce((a, r) => a + r.stars, 0) / vis.length) * 10) / 10 : null,
      ratingCount: vis.length,
      classesTaught: t.baseClasses + done.length,
      rebookRate: byStudent.size >= 3 ? Math.round((repeat / byStudent.size) * 100) : null,
      policeVerified: t.checks.police_check === 'approved',
      nextFreeMs,
    };
  }

  function emit(m: Message) {
    listeners.get(m.threadId)?.forEach((cb) => cb(m));
  }

  const api: Api = {
    mode: 'demo',

    async getMe() { const s = await load(); return s.me ? toMe(user(s, s.me)) : null; },
    demoPersonas: () => PERSONAS,
    async signInDemo(pid) { const s = await load(); s.me = pid; await save(); return toMe(user(s, pid)); },
    async sendOtp() { throw new ApiError('DEMO', 'Phone sign-in works once Supabase is connected. Pick a demo account for now.'); },
    async verifyOtp() { throw new ApiError('DEMO', 'Phone sign-in works once Supabase is connected.'); },
    async completeSignup(input: SignupInput) {
      const s = await load();
      const uid = id('u');
      s.users.push({ id: uid, role: input.role, name: input.displayName, dob: input.dateOfBirth, classLevel: input.classLevel, languages: input.languages });
      s.me = uid; await save();
      return toMe(user(s, uid));
    },
    async signOut() { const s = await load(); s.me = null; await save(); },
    async requestAccountDeletion() { const s = await load(); s.me = null; await save(); },
    async resetDemo() { state = seed(Date.now()); await save(); },

    async listTeachers({ subject, query }) {
      const s = await load(); const me = meOrThrow(s); const m = minor(me);
      const q = (query ?? '').trim().toLowerCase();
      return s.teachers
        .filter((t) => listed(t) && (!m || minorsOk(t)))
        .filter((t) => !subject || subject === 'All' || t.subjects.includes(subject))
        .filter((t) => !q || [user(s, t.id).name, ...t.subjects, t.classes, ...user(s, t.id).languages].join(' ').toLowerCase().includes(q))
        .map((t) => card(s, t, m))
        .sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
    },
    async getTeacher(tid) {
      const s = await load(); const me = meOrThrow(s);
      const t = s.teachers.find((x) => x.id === tid);
      if (!t) throw new ApiError('NOT_FOUND', 'Teacher not found');
      const vis = visibleRatingsFor(s, tid);
      const tagCount = (label: string) => vis.filter((r) => r.tags.includes(label)).length;
      const tags = ['Clear explanations', 'Patient', 'On time', 'Good examples'].map((label) => ({ label, value: vis.length ? tagCount(label) / vis.length : 0 })).filter((x) => x.value > 0);
      return {
        ...card(s, t, minor(me)), bio: t.bio, checks: t.checks, tagAverages: tags,
        reviews: vis.filter((r) => r.comment).slice(0, 5).map((r) => {
          const st = user(s, r.raterId);
          return { id: r.bookingId + r.raterId, text: r.comment, stars: r.stars, context: `Student${st.classLevel ? ', Class ' + st.classLevel : ''}`, createdMs: r.createdMs };
        }),
      };
    },
    async getAvailability(tid) { const s = await load(); return s.availability[tid] ?? []; },
    async getBusy(tid) { const s = await load(); return busyFor(s, tid); },

    async bookClass(tid, startsMs, durationMin, subject) {
      const s = await load(); const me = meOrThrow(s);
      if (me.role !== 'student') throw new ApiError('NOT_ALLOWED', 'NOT_ALLOWED');
      const t = s.teachers.find((x) => x.id === tid);
      if (!t || !listed(t)) throw new ApiError('NOT_FOUND', 'Teacher not found');
      const m = minor(me);
      if (m && !minorsOk(t)) throw new ApiError('TEACHER_NOT_CLEARED_FOR_MINORS', 'TEACHER_NOT_CLEARED_FOR_MINORS');
      const th = threadFor(s, me.id, tid);
      if (s.blocks.some((x) => x.threadId === th.id)) throw new ApiError('BLOCKED', 'BLOCKED');
      const startMin = istMinutes(startsMs);
      if (m && (startMin < MINOR_START_MIN || startMin + durationMin > MINOR_END_MIN)) throw new ApiError('OUTSIDE_MINOR_HOURS', 'OUTSIDE_MINOR_HOURS');
      if (startsMs < Date.now() + MIN_LEAD_MIN * 60_000) throw new ApiError('TOO_SOON', 'TOO_SOON');
      const wd = istWeekday(istDateIso(startsMs));
      if (!(s.availability[tid] ?? []).some((a) => a.weekday === wd && a.startMin <= startMin && a.endMin >= startMin + durationMin)) throw new ApiError('NOT_AVAILABLE', 'NOT_AVAILABLE');
      const slot = generateSlots({ dateIso: istDateIso(startsMs), durationMin, availability: s.availability[tid] ?? [], busy: busyFor(s, tid), isMinor: m, nowMs: Date.now() }).find((x) => x.startMs === startsMs);
      if (!slot || !slot.available) throw new ApiError('SLOT_TAKEN', 'SLOT_TAKEN');
      const sameDay = s.bookings.filter((x) => x.teacherId === tid && istDateIso(x.startsMs) === istDateIso(startsMs) && ['pending_parent', 'awaiting_payment', 'confirmed'].includes(x.status)).length;
      if (sameDay >= t.maxPerDay) throw new ApiError('DAILY_LIMIT', 'DAILY_LIMIT');
      const row: BookingRow = {
        id: id('b'), studentId: me.id, teacherId: tid, subject, startsMs, durationMin,
        price: durationMin === 60 ? t.price60 : t.price30, status: m ? 'pending_parent' : 'awaiting_payment', minor: m,
        refund: null, payout: null, platform: null,
      };
      s.bookings.push(row); await save();
      return toBooking(s, row, me.id);
    },
    async myBookings() {
      const s = await load(); const me = meOrThrow(s); settle(s); await save();
      return s.bookings.filter((x) => canSee(s, me.id, x) && !x.studentId.startsWith('g')).sort((a, b) => a.startsMs - b.startsMs).map((x) => toBooking(s, x, me.id));
    },
    async getBooking(bid) {
      const s = await load(); const me = meOrThrow(s); settle(s);
      const bk = s.bookings.find((x) => x.id === bid);
      if (!bk || !canSee(s, me.id, bk)) throw new ApiError('NOT_FOUND', 'Booking not found');
      return toBooking(s, bk, me.id);
    },
    async payForBooking(bid) {
      const s = await load(); const me = meOrThrow(s);
      const bk = s.bookings.find((x) => x.id === bid);
      if (!bk) throw new ApiError('NOT_FOUND', 'Booking not found');
      const payer = bk.minor ? isGuardian(s, me.id, bk.studentId) : bk.studentId === me.id;
      if (!payer || bk.status !== 'awaiting_payment') throw new ApiError('NOT_ALLOWED', 'NOT_ALLOWED');
      bk.status = 'confirmed'; await save();
      return { status: 'paid' };
    },
    async verifyPayment() { /* demo payments confirm instantly */ },
    async cancelBooking(bid) {
      const s = await load(); const me = meOrThrow(s);
      const bk = s.bookings.find((x) => x.id === bid);
      if (!bk || !canSee(s, me.id, bk)) throw new ApiError('NOT_FOUND', 'Booking not found');
      if (!['pending_parent', 'awaiting_payment', 'confirmed'].includes(bk.status)) throw new ApiError('NOT_ALLOWED', 'NOT_ALLOWED');
      if (bk.status === 'confirmed') {
        const by = me.id === bk.teacherId ? 'teacher' : 'student';
        const out = cancellationOutcome(bk.price, (bk.startsMs - Date.now()) / 60_000, by);
        bk.refund = out.refund; bk.payout = out.teacher; bk.platform = out.platform;
      }
      bk.status = 'cancelled'; await save();
      return toBooking(s, bk, me.id);
    },
    async joinClass(bid) {
      const s = await load(); const me = meOrThrow(s);
      const bk = s.bookings.find((x) => x.id === bid);
      if (!bk || (bk.studentId !== me.id && bk.teacherId !== me.id && !isGuardian(s, me.id, bk.studentId))) throw new ApiError('NOT_ALLOWED', 'NOT_ALLOWED');
      return { mode: 'demo' };
    },
    async endDemoClass(bid) {
      const s = await load();
      const bk = s.bookings.find((x) => x.id === bid);
      if (bk && bk.status === 'confirmed') {
        const sp = splitPayment(bk.price);
        bk.status = 'completed'; bk.payout = sp.teacher; bk.platform = sp.platform;
        bk.startsMs = Math.min(bk.startsMs, Date.now() - bk.durationMin * 60_000);
        await save();
      }
    },
    async rateBooking(bid, stars, tags, comment) {
      const s = await load(); const me = meOrThrow(s);
      const bk = s.bookings.find((x) => x.id === bid);
      if (!bk || (bk.studentId !== me.id && bk.teacherId !== me.id)) throw new ApiError('NOT_ALLOWED', 'NOT_ALLOWED');
      if (bk.status !== 'completed') throw new ApiError('CANNOT_RATE', 'CANNOT_RATE');
      if (s.ratings.some((r) => r.bookingId === bid && r.raterId === me.id)) throw new ApiError('ALREADY_RATED', 'ALREADY_RATED');
      s.ratings.push({ bookingId: bid, raterId: me.id, rateeId: me.id === bk.studentId ? bk.teacherId : bk.studentId, stars, tags, comment: comment.trim(), createdMs: Date.now() });
      await save();
    },

    async threads() {
      const s = await load(); const me = meOrThrow(s); settle(s);
      const mine = s.threads.filter((t) => t.studentId === me.id || t.teacherId === me.id || isGuardian(s, me.id, t.studentId));
      return mine.map((t): Thread => {
        const msgs = s.messages.filter((m) => m.threadId === t.id);
        const last = msgs[msgs.length - 1];
        const other = me.id === t.teacherId ? user(s, t.studentId) : user(s, t.teacherId);
        const next = s.bookings.filter((x) => x.studentId === t.studentId && x.teacherId === t.teacherId && x.status === 'confirmed').sort((a, b) => a.startsMs - b.startsMs)[0];
        return { id: t.id, otherName: other.name, otherRole: other.role, lastMessage: last?.body ?? null, lastMs: last?.createdMs ?? null, nextClass: next ? toBooking(s, next, me.id) : null };
      }).sort((a, b) => (b.lastMs ?? 0) - (a.lastMs ?? 0));
    },
    async messages(tid) {
      const s = await load(); const me = meOrThrow(s);
      const th = s.threads.find((t) => t.id === tid);
      if (!th || !(th.studentId === me.id || th.teacherId === me.id || isGuardian(s, me.id, th.studentId))) throw new ApiError('NOT_ALLOWED', 'NOT_ALLOWED');
      return s.messages.filter((m) => m.threadId === tid);
    },
    async sendMessage(tid, body) {
      const s = await load(); const me = meOrThrow(s);
      const th = s.threads.find((t) => t.id === tid);
      if (!th || !(th.studentId === me.id || th.teacherId === me.id)) throw new ApiError('NOT_ALLOWED', 'NOT_ALLOWED');
      if (s.blocks.some((x) => x.threadId === tid)) return { ok: false, reason: 'This chat is blocked' };
      const text = body.trim();
      if (!text) return { ok: false, reason: 'Empty message' };
      const check = checkMessage(text);
      if (check.blocked) { s.flags.push({ by: me.id, threadId: tid, reason: check.reason, createdMs: Date.now() }); await save(); return { ok: false, reason: check.reason }; }
      const m: Message = { id: id('m'), threadId: tid, senderId: me.id, body: text.slice(0, 1000), createdMs: Date.now() };
      s.messages.push(m); await save(); emit(m);
      return { ok: true };
    },
    onMessage(tid, cb) {
      if (!listeners.has(tid)) listeners.set(tid, new Set());
      listeners.get(tid)!.add(cb);
      return () => { listeners.get(tid)?.delete(cb); };
    },
    async maskedCall(tid) {
      const s = await load(); meOrThrow(s);
      const th = s.threads.find((t) => t.id === tid);
      const now = Date.now();
      const inWindow = s.bookings.some((x) => th && x.studentId === th.studentId && x.teacherId === th.teacherId && x.status === 'confirmed' && now >= x.startsMs - 15 * 60_000 && now <= x.startsMs + (x.durationMin + 15) * 60_000);
      if (!inWindow) return { ok: false, message: 'Private calls open 15 minutes before a booked class and close 15 minutes after it.' };
      return { ok: true, message: 'Demo mode: in the live app both phones ring through a temporary EkSeEk number, and neither of you sees the real number.' };
    },
    async report(input) {
      const s = await load(); const me = meOrThrow(s);
      s.reports.push({ by: me.id, reason: input.reason, threadId: input.threadId, bookingId: input.bookingId, createdMs: Date.now() });
      await save();
    },
    async block(tid) { const s = await load(); const me = meOrThrow(s); s.blocks.push({ by: me.id, threadId: tid }); await save(); },

    async children() {
      const s = await load(); const me = meOrThrow(s);
      return s.guardians.filter((g) => g.parentId === me.id).map((g): Child => {
        const u = user(s, g.studentId);
        return { id: u.id, displayName: u.name, classLevel: u.classLevel ?? null, monthlyLimit: g.monthlyLimit };
      });
    },
    async linkChild(code) {
      const s = await load(); const me = meOrThrow(s);
      const sid = Object.keys(s.linkCodes).find((k) => s.linkCodes[k] === code.trim().toUpperCase());
      if (!sid) throw new ApiError('CODE_NOT_FOUND', 'CODE_NOT_FOUND');
      if (!isGuardian(s, me.id, sid)) s.guardians.push({ parentId: me.id, studentId: sid, monthlyLimit: 300000 });
      await save();
      const u = user(s, sid);
      return { id: u.id, displayName: u.name, classLevel: u.classLevel ?? null, monthlyLimit: 300000 };
    },
    async myLinkCode() {
      const s = await load(); const me = meOrThrow(s);
      if (!s.linkCodes[me.id]) { s.linkCodes[me.id] = Math.random().toString(36).slice(2, 8).toUpperCase(); await save(); }
      return s.linkCodes[me.id];
    },
    async hasParent() { const s = await load(); const me = meOrThrow(s); return s.guardians.some((g) => g.studentId === me.id); },
    async respondAsParent(bid, approve) {
      const s = await load(); const me = meOrThrow(s);
      const bk = s.bookings.find((x) => x.id === bid);
      if (!bk || !isGuardian(s, me.id, bk.studentId) || bk.status !== 'pending_parent') throw new ApiError('NOT_ALLOWED', 'NOT_ALLOWED');
      if (approve) {
        const limit = s.guardians.find((g) => g.parentId === me.id && g.studentId === bk.studentId)!.monthlyLimit;
        if ((await api.monthSpend(bk.studentId)) + bk.price > limit) throw new ApiError('OVER_LIMIT', 'OVER_LIMIT');
      }
      bk.status = approve ? 'awaiting_payment' : 'declined'; await save();
      return toBooking(s, bk, me.id);
    },
    async monthSpend(childId) {
      const s = await load();
      const month = istDateIso(Date.now()).slice(0, 7);
      return s.bookings
        .filter((x) => x.studentId === childId && istDateIso(x.startsMs).slice(0, 7) === month && ['confirmed', 'completed'].includes(x.status))
        .reduce((a, x) => a + x.price - (x.refund ?? 0), 0);
    },
    async parentSettings() { const s = await load(); const me = meOrThrow(s); return s.parentSettings[me.id] ?? { approveEveryBooking: true, newTeacherAlerts: true, weeklySummary: true }; },
    async updateParentSettings(p) {
      const s = await load(); const me = meOrThrow(s);
      s.parentSettings[me.id] = { ...(await api.parentSettings()), ...p, approveEveryBooking: true }; await save();
      return s.parentSettings[me.id];
    },

    async myChecks() { const s = await load(); const me = meOrThrow(s); return s.teachers.find((t) => t.id === me.id)!.checks; },
    async submitCheck(key) {
      const s = await load(); const me = meOrThrow(s);
      const t = s.teachers.find((x) => x.id === me.id)!;
      // Demo mode approves straight away; live mode waits for the review team.
      t.checks[key] = 'approved'; await save();
      return t.checks;
    },
    async myAvailability() { const s = await load(); const me = meOrThrow(s); return s.availability[me.id] ?? []; },
    async saveAvailability(a) { const s = await load(); const me = meOrThrow(s); s.availability[me.id] = a; await save(); },
    async earnings() {
      const s = await load(); const me = meOrThrow(s); settle(s);
      const now = Date.now();
      const todayStart = istDayStartMs(istDateIso(now));
      const weekStartMs = todayStart - istWeekday(istDateIso(now)) * DAY;
      const done = s.bookings.filter((x) => x.teacherId === me.id && x.startsMs >= weekStartMs && (x.status === 'completed' || (x.status === 'cancelled' && (x.payout ?? 0) > 0)));
      const fees = done.reduce((a, x) => a + (x.status === 'completed' ? x.price : x.price - (x.refund ?? 0)), 0);
      const payout = done.reduce((a, x) => a + (x.payout ?? 0), 0);
      return { weekStartMs, classes: done.filter((x) => x.status === 'completed').length, fees, payout, platform: fees - payout, nextPayoutMs: weekStartMs + 7 * DAY + 10 * HOUR };
    },
    async checkNotes() { return {}; },
    async payoutInfo() {
      const s = await load(); const me = meOrThrow(s); settle(s);
      const upi = (s.upi ??= {})[me.id];
      const now = Date.now();
      const weekStartMs = istDayStartMs(istDateIso(now)) - istWeekday(istDateIso(now)) * DAY;
      const ready = s.bookings.filter((x) => x.teacherId === me.id && x.startsMs < weekStartMs && (x.payout ?? 0) > 0).reduce((a, x) => a + (x.payout ?? 0), 0);
      return { upiMasked: upi ? maskUpi(upi) : null, ready, payouts: [] };
    },
    async setPayoutUpi(upi) {
      const s = await load(); const me = meOrThrow(s);
      if (me.role !== 'teacher') throw new ApiError('NOT_ALLOWED', 'NOT_ALLOWED');
      const v = upi.trim().toLowerCase();
      if (!UPI_RE.test(v)) throw new ApiError('BAD_UPI', 'BAD_UPI');
      (s.upi ??= {})[me.id] = v; await save();
      return maskUpi(v);
    },
    staff: null,
  };
  return api;
}
