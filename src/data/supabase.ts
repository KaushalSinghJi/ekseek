// The live backend: Supabase (Postgres in the Mumbai region) plus three edge functions.
// All rules run in the database (supabase/migrations); this file only calls them.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { Platform } from 'react-native';
import { ApiError, type Api, type CheckoutOrder, type SignupInput, type StaffApi } from './api';
import type {
  Availability, Booking, CheckKey, CheckState, Child, ClassRoom, Me, Message, ParentSettings, PayoutInfo, PendingTeacher, Role,
  StaffFlag, StaffOverview, StaffPayouts, StaffReport, StaffThread, TeacherCard, TeacherDetail, Thread,
} from './types';

type Row = Record<string, any>;

export function createSupabaseApi(url: string, anonKey: string): Api {
  const sb: SupabaseClient = createClient(url, anonKey, {
    auth: {
      storage: Platform.OS === 'web' ? undefined : AsyncStorage,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
    },
  });

  const fail = (e: { message: string } | null) => { if (e) throw new ApiError(/[A-Z_]{5,}/.exec(e.message)?.[0] ?? 'ERROR', e.message); };
  async function uid(): Promise<string> {
    const { data } = await sb.auth.getSession();
    const id = data.session?.user.id;
    if (!id) throw new ApiError('NOT_SIGNED_IN', 'Please sign in');
    return id;
  }
  async function rpc<T = any>(fn: string, args?: Row): Promise<T> {
    const { data, error } = await sb.rpc(fn, args);
    fail(error);
    return data as T;
  }
  async function invoke<T = any>(fn: string, body: Row): Promise<T> {
    const { data, error } = await sb.functions.invoke(fn, { body });
    if (error) {
      let code = 'ERROR';
      try { code = (await (error as any).context?.json())?.error ?? code; } catch { /* not JSON */ }
      throw new ApiError(code, code);
    }
    return data as T;
  }

  const card = (r: Row): TeacherCard => ({
    id: r.id, displayName: r.display_name, subjects: r.subjects ?? [], classes: r.classes ?? '', languages: r.languages ?? [],
    price60: r.price_60, price30: r.price_30, rating: r.rating === null || r.rating === undefined ? null : Number(r.rating),
    ratingCount: Number(r.rating_count ?? 0), classesTaught: Number(r.classes_taught ?? 0),
    rebookRate: r.rebook_rate === null || r.rebook_rate === undefined ? null : Number(r.rebook_rate),
    policeVerified: !!r.police_verified, nextFreeMs: null,
  });

  const BOOKING_SELECT = '*, student:profiles!bookings_student_id_fkey(display_name, class_level), teacher:teachers!bookings_teacher_id_fkey(profile:profiles!teachers_id_fkey(display_name))';

  async function toBookings(rows: Row[]): Promise<Booking[]> {
    const me = await uid();
    const [{ data: threads }, { data: ratings }] = await Promise.all([
      sb.from('threads').select('id, student_id, teacher_id'),
      sb.from('ratings').select('booking_id, stars').eq('rater_id', me),
    ]);
    return rows.map((r) => ({
      id: r.id, studentId: r.student_id, studentName: r.student?.display_name ?? 'Student', studentClass: r.student?.class_level ?? null,
      teacherId: r.teacher_id, teacherName: r.teacher?.profile?.display_name ?? 'Teacher', subject: r.subject,
      startsMs: Date.parse(r.starts_at), durationMin: r.duration_min, price: r.price, status: r.status,
      studentIsMinor: r.student_is_minor,
      threadId: threads?.find((t) => t.student_id === r.student_id && t.teacher_id === r.teacher_id)?.id ?? '',
      myRating: ratings?.find((x) => x.booking_id === r.id)?.stars ?? null,
      refund: r.refund, teacherPayout: r.teacher_payout,
    }));
  }

  async function getBooking(id: string): Promise<Booking> {
    const { data, error } = await sb.from('bookings').select(BOOKING_SELECT).eq('id', id).single();
    fail(error);
    return (await toBookings([data!]))[0];
  }

  async function checks(): Promise<Record<CheckKey, CheckState>> {
    const me = await uid();
    const { data, error } = await sb.from('teachers').select('id_check, pan_check, qualification_check, demo_check, police_check').eq('id', me).single();
    fail(error);
    return data as Record<CheckKey, CheckState>;
  }

  const api: Api = {
    mode: 'live',

    async getMe() {
      const { data } = await sb.auth.getSession();
      const id = data.session?.user.id;
      if (!id) return null;
      const { data: p } = await sb.from('profiles').select('*').eq('id', id).maybeSingle();
      if (!p) return null;
      const status = await rpc<{ is_minor: boolean; is_staff?: boolean; suspended?: boolean }>('my_status');
      return {
        id, role: p.role as Role, displayName: p.display_name, isMinor: !!status?.is_minor, classLevel: p.class_level, languages: p.languages ?? [],
        isStaff: !!status?.is_staff, suspended: !!status?.suspended,
      } satisfies Me;
    },
    demoPersonas: () => [],
    async signInDemo() { throw new ApiError('LIVE', 'Demo accounts are only in demo mode'); },
    async sendOtp(phone) { const { error } = await sb.auth.signInWithOtp({ phone }); fail(error); },
    async verifyOtp(phone, token) {
      const { data, error } = await sb.auth.verifyOtp({ phone, token, type: 'sms' });
      fail(error);
      const { data: p } = await sb.from('profiles').select('id').eq('id', data.user!.id).maybeSingle();
      return { needsSignup: !p };
    },
    async completeSignup(input: SignupInput) {
      await rpc('complete_signup', {
        p_role: input.role, p_display_name: input.displayName, p_date_of_birth: input.dateOfBirth ?? null,
        p_class_level: input.classLevel ?? null, p_languages: input.languages, p_subjects: input.subjects ?? [],
      });
      return (await api.getMe())!;
    },
    async signOut() { await sb.auth.signOut(); },
    async requestAccountDeletion() { await rpc('request_account_deletion'); await sb.auth.signOut(); },
    async resetDemo() { /* live mode has no demo data */ },

    async listTeachers({ subject, query }) {
      const rows = await rpc<Row[]>('list_teachers', { p_subject: subject ?? null, p_query: query ?? null });
      return (rows ?? []).map(card).sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
    },
    async getTeacher(id) {
      const r = await rpc<Row>('get_teacher', { p_id: id });
      if (!r) throw new ApiError('NOT_FOUND', 'Teacher not found');
      const reviews: Row[] = r.reviews ?? [];
      const tag = (label: string) => reviews.length ? reviews.filter((x) => (x.tags ?? []).includes(label)).length / reviews.length : 0;
      return {
        ...card(r), bio: r.bio ?? '', checks: r.checks,
        tagAverages: ['Clear explanations', 'Patient', 'On time', 'Good examples'].map((label) => ({ label, value: tag(label) })).filter((x) => x.value > 0),
        reviews: reviews.filter((x) => x.comment).slice(0, 5).map((x, i) => ({
          id: String(i), text: x.comment, stars: x.stars, context: `Student${x.class_level ? ', Class ' + x.class_level : ''}`, createdMs: Date.parse(x.created_at),
        })),
      } satisfies TeacherDetail;
    },
    async getAvailability(teacherId) {
      const { data, error } = await sb.from('availability').select('weekday, start_min, end_min').eq('teacher_id', teacherId);
      fail(error);
      return (data ?? []).map((a) => ({ weekday: a.weekday, startMin: a.start_min, endMin: a.end_min }));
    },
    async getBusy(teacherId, fromMs, toMs) {
      const rows = await rpc<Row[]>('teacher_busy', { p_teacher: teacherId, p_from: new Date(fromMs).toISOString(), p_to: new Date(toMs).toISOString() });
      return (rows ?? []).map((r) => ({ startMs: Date.parse(r.starts_at), durationMin: r.duration_min }));
    },

    async bookClass(teacherId, startsMs, durationMin, subject) {
      const row = await rpc<Row>('book_class', { p_teacher: teacherId, p_starts: new Date(startsMs).toISOString(), p_duration: durationMin, p_subject: subject });
      return getBooking(row.id);
    },
    async myBookings() {
      const { data, error } = await sb.from('bookings').select(BOOKING_SELECT).order('starts_at');
      fail(error);
      return toBookings(data ?? []);
    },
    getBooking,
    async payForBooking(id) {
      try {
        const order = await invoke<CheckoutOrder>('payments', { action: 'create', bookingId: id });
        return { status: 'checkout', order };
      } catch (e) {
        // Test projects can switch on demo payments instead of Razorpay.
        if (e instanceof ApiError && e.code === 'PAYMENTS_NOT_CONFIGURED') {
          await rpc('demo_pay', { p_booking: id });
          return { status: 'paid' };
        }
        throw e;
      }
    },
    async verifyPayment(orderId, paymentId, signature) {
      await invoke('payments', { action: 'verify', orderId, paymentId, signature });
    },
    async cancelBooking(id) { await rpc('cancel_booking', { p_booking: id }); return getBooking(id); },
    async joinClass(id) { return invoke<ClassRoom>('class-room', { bookingId: id }); },
    async endDemoClass() { /* live classes end on their own */ },
    async rateBooking(id, stars, tags, comment) { await rpc('rate_booking', { p_booking: id, p_stars: stars, p_tags: tags, p_comment: comment }); },

    async threads() {
      const rows = await rpc<Row[]>('my_threads');
      return Promise.all((rows ?? []).map(async (r): Promise<Thread> => ({
        id: r.id, otherName: r.other_name, otherRole: r.other_role, lastMessage: r.last_message, lastMs: r.last_at ? Date.parse(r.last_at) : null,
        nextClass: r.next_booking_id ? await getBooking(r.next_booking_id) : null,
      })));
    },
    async messages(threadId) {
      const { data, error } = await sb.from('messages').select('*').eq('thread_id', threadId).order('created_at').limit(500);
      fail(error);
      return (data ?? []).map((m) => ({ id: m.id, threadId: m.thread_id, senderId: m.sender_id, body: m.body, createdMs: Date.parse(m.created_at) }));
    },
    async sendMessage(threadId, body) {
      const r = await rpc<{ ok: boolean; reason?: string }>('send_message', { p_thread: threadId, p_body: body });
      return r.ok ? { ok: true } : { ok: false, reason: r.reason ?? 'Not sent' };
    },
    onMessage(threadId, cb) {
      const ch = sb.channel('thread:' + threadId)
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `thread_id=eq.${threadId}` }, (p) => {
          const m = p.new as Row;
          cb({ id: m.id, threadId: m.thread_id, senderId: m.sender_id, body: m.body, createdMs: Date.parse(m.created_at) } satisfies Message);
        })
        .subscribe();
      return () => { sb.removeChannel(ch); };
    },
    async maskedCall(threadId) {
      try {
        return await invoke<{ ok: boolean; message: string }>('masked-call', { threadId });
      } catch (e) {
        throw e instanceof ApiError ? new ApiError(e.code, e.code) : e;
      }
    },
    async report({ threadId, bookingId, reason, details }) {
      await rpc('report_user', { p_reason: reason, p_details: details ?? '', p_thread: threadId ?? null, p_booking: bookingId ?? null });
    },
    async block(threadId) { await rpc('block_thread', { p_thread: threadId }); },

    async children() {
      const me = await uid();
      const { data, error } = await sb.from('guardians').select('student_id, monthly_limit, student:profiles!guardians_student_id_fkey(display_name, class_level)').eq('parent_id', me);
      fail(error);
      return (data ?? []).map((g: Row): Child => ({ id: g.student_id, displayName: g.student?.display_name ?? 'Child', classLevel: g.student?.class_level ?? null, monthlyLimit: g.monthly_limit }));
    },
    async linkChild(code) {
      const p = await rpc<Row>('link_child', { p_code: code });
      return { id: p.id, displayName: p.display_name, classLevel: p.class_level, monthlyLimit: 300000 };
    },
    async myLinkCode() { return rpc<string>('my_link_code'); },
    async hasParent() {
      const me = await uid();
      const { count } = await sb.from('guardians').select('parent_id', { count: 'exact', head: true }).eq('student_id', me);
      return (count ?? 0) > 0;
    },
    async respondAsParent(id, approve) { await rpc('respond_as_parent', { p_booking: id, p_approve: approve }); return getBooking(id); },
    async monthSpend(childId) { return Number(await rpc('month_spend', { p_student: childId })); },
    async parentSettings() {
      const me = await uid();
      const { data } = await sb.from('guardians').select('new_teacher_alerts, weekly_summary').eq('parent_id', me).limit(1).maybeSingle();
      return { approveEveryBooking: true, newTeacherAlerts: data?.new_teacher_alerts ?? true, weeklySummary: data?.weekly_summary ?? true } satisfies ParentSettings;
    },
    async updateParentSettings(p) {
      const me = await uid();
      const patch: Row = {};
      if (p.newTeacherAlerts !== undefined) patch.new_teacher_alerts = p.newTeacherAlerts;
      if (p.weeklySummary !== undefined) patch.weekly_summary = p.weeklySummary;
      const { error } = await sb.from('guardians').update(patch).eq('parent_id', me);
      fail(error);
      return api.parentSettings();
    },

    myChecks: checks,
    async submitCheck(key, document) {
      if (document) {
        const me = await uid();
        const blob = await (await fetch(document.uri)).blob();
        const ext = document.name.includes('.') ? document.name.split('.').pop() : 'bin';
        const { error } = await sb.storage.from('verification-docs').upload(`${me}/${key}-${Date.now()}.${ext}`, blob, { contentType: document.mimeType ?? blob.type, upsert: false });
        fail(error);
      }
      await rpc('submit_check', { p_key: key });
      return checks();
    },
    async myAvailability() { return api.getAvailability(await uid()); },
    async saveAvailability(a: Availability[]) { await rpc('save_availability', { p_slots: a }); },
    async earnings() {
      const r = await rpc<Row>('earnings_this_week');
      return {
        weekStartMs: Date.parse(r.week_start + '+05:30'), classes: Number(r.classes), fees: Number(r.fees),
        payout: Number(r.payout), platform: Number(r.platform), nextPayoutMs: Date.parse(r.next_payout + '+05:30'),
      };
    },
    async checkNotes() { return (await rpc<Partial<Record<CheckKey, string>>>('my_check_notes')) ?? {}; },
    async payoutInfo() {
      const r = await rpc<Row>('my_payouts');
      return {
        upiMasked: r.upi ?? null, ready: Number(r.ready ?? 0),
        payouts: (r.payouts ?? []).map((x: Row) => ({
          id: x.id, periodEnd: x.period_end, amount: x.amount, classes: x.classes, status: x.status,
          paidMs: x.paid_at ? Date.parse(x.paid_at) : null, reference: x.reference ?? null,
        })),
      } satisfies PayoutInfo;
    },
    async setPayoutUpi(upi) { return rpc<string>('set_payout_upi', { p_upi: upi }); },
    staff: null,
  };

  const staff: StaffApi = {
    async overview() {
      const r = await rpc<Row>('staff_overview');
      return {
        checksWaiting: r.checks_waiting, openReports: r.open_reports, flags7d: r.flags_7d, payoutsDue: Number(r.payouts_due),
        payoutsReady: Number(r.payouts_ready), weekBookings: r.week_bookings, weekFees: Number(r.week_fees), weekPlatform: Number(r.week_platform),
        students: r.students, parents: r.parents, teachers: r.teachers, listedTeachers: r.listed_teachers, suspended: r.suspended,
        testPayments: !!r.test_payments,
      } satisfies StaffOverview;
    },
    async pendingChecks() {
      const rows = await rpc<Row[]>('staff_pending_checks');
      return (rows ?? []).map((r): PendingTeacher => ({
        teacherId: r.teacher_id, name: r.name, joinedMs: Date.parse(r.joined_at), subjects: r.subjects ?? [], classes: r.classes ?? '',
        bio: r.bio ?? '', checks: r.checks,
        docs: (r.docs ?? []).map((d: Row) => ({ key: d.key, path: d.path, uploadedMs: Date.parse(d.uploaded_at) })),
      }));
    },
    async documentLink(teacherId, path) {
      await rpc('staff_log_document', { p_teacher: teacherId, p_path: path });
      const { data, error } = await sb.storage.from('verification-docs').createSignedUrl(path, 120);
      fail(error);
      return data!.signedUrl;
    },
    async reviewCheck(teacherId, key, approve, note) {
      await rpc('staff_review_check', { p_teacher: teacherId, p_key: key, p_approve: approve, p_note: note ?? '' });
    },
    async reports() {
      const rows = await rpc<Row[]>('staff_reports');
      return (rows ?? []).map((r): StaffReport => ({
        id: r.id, reason: r.reason, details: r.details ?? '', createdMs: Date.parse(r.created_at), threadId: r.thread_id, bookingId: r.booking_id,
        reporterName: r.reporter_name, reporterRole: r.reporter_role, reportedId: r.reported_id, reportedName: r.reported_name,
        reportedRole: r.reported_role, reportedSuspended: !!r.reported_suspended, reportedStrikes: Number(r.reported_strikes ?? 0),
        reportedReportCount: Number(r.reported_report_count ?? 0), reportedFlags30d: Number(r.reported_flags_30d ?? 0),
      }));
    },
    async resolveReport(id, action, note) { await rpc('staff_resolve_report', { p_report: id, p_action: action, p_note: note }); },
    async flags() {
      const rows = await rpc<Row[]>('staff_flags');
      return (rows ?? []).map((r): StaffFlag => ({
        senderId: r.sender_id, senderName: r.sender_name, senderRole: r.sender_role, suspended: !!r.suspended, threadId: r.thread_id,
        count30d: Number(r.count_30d), lastMs: Date.parse(r.last_at), reasons: r.reasons ?? [], lastBody: r.last_body ?? '',
      }));
    },
    async thread(id, why) {
      const r = await rpc<Row>('staff_thread', { p_thread: id, p_why: why });
      const items = [
        ...(r.messages ?? []).map((m: Row) => ({ id: m.id, senderId: m.sender_id, body: m.body, createdMs: Date.parse(m.created_at), blocked: false })),
        ...(r.blocked ?? []).map((m: Row, i: number) => ({ id: 'b' + i, senderId: m.sender_id, body: m.body, createdMs: Date.parse(m.created_at), blocked: true, reason: m.reason })),
      ].sort((a, b) => a.createdMs - b.createdMs);
      return { student: r.student, teacher: r.teacher, items } satisfies StaffThread;
    },
    async suspend(userId, reason) { await rpc('staff_suspend', { p_user: userId, p_reason: reason }); },
    async restore(userId, reason) { await rpc('staff_restore', { p_user: userId, p_reason: reason }); },
    async payouts() {
      const r = await rpc<Row>('staff_payouts');
      return {
        ready: (r.ready ?? []).map((x: Row) => ({ teacherId: x.teacher_id, name: x.name, amount: x.amount, classes: x.classes, upi: x.upi ?? null })),
        due: (r.due ?? []).map((x: Row) => ({ id: x.id, teacherId: x.teacher_id, name: x.name, amount: x.amount, classes: x.classes, upi: x.upi, periodEnd: x.period_end })),
        paid: (r.paid ?? []).map((x: Row) => ({ id: x.id, name: x.name, amount: x.amount, reference: x.reference, paidMs: Date.parse(x.paid_at) })),
      } satisfies StaffPayouts;
    },
    async preparePayouts() { const r = await rpc<Row>('staff_prepare_payouts'); return { count: Number(r.count), total: Number(r.total) }; },
    async markPaid(id, reference) { await rpc('staff_mark_paid', { p_payout: id, p_reference: reference }); },
  };
  api.staff = staff;
  return api;
}
