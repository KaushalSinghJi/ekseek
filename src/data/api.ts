import type {
  Availability, Booking, CheckKey, CheckState, Child, ClassRoom, Earnings, Me, Message, ParentSettings, PayoutInfo,
  PendingTeacher, ReportAction, ReportReason, Role, StaffFlag, StaffOverview, StaffPayouts, StaffReport, StaffThread,
  TeacherCard, TeacherDetail, Thread,
} from './types';

export type CheckoutOrder = { orderId: string; keyId: string; amount: number; description: string };

export type DemoPersona = { id: string; role: Role; displayName: string; blurb: string };

export type SignupInput = {
  role: Role;
  displayName: string;
  dateOfBirth?: string; // students
  classLevel?: number;
  languages: string[];
  subjects?: string[]; // teachers
};

/** Everything the screens need. Implemented by the demo store and by Supabase. */
export interface Api {
  mode: 'demo' | 'live';

  // Session
  getMe(): Promise<Me | null>;
  demoPersonas(): DemoPersona[];
  signInDemo(personaId: string): Promise<Me>;
  sendOtp(phoneE164: string): Promise<void>;
  verifyOtp(phoneE164: string, code: string): Promise<{ needsSignup: boolean }>;
  completeSignup(input: SignupInput): Promise<Me>;
  signOut(): Promise<void>;
  requestAccountDeletion(): Promise<void>;
  resetDemo(): Promise<void>;

  // Discovery
  listTeachers(filter: { subject?: string; query?: string }): Promise<TeacherCard[]>;
  getTeacher(id: string): Promise<TeacherDetail>;
  getAvailability(teacherId: string): Promise<Availability[]>;
  getBusy(teacherId: string, fromMs: number, toMs: number): Promise<{ startMs: number; durationMin: number }[]>;

  // Bookings
  bookClass(teacherId: string, startsMs: number, durationMin: 30 | 60, subject: string): Promise<Booking>;
  myBookings(): Promise<Booking[]>;
  getBooking(id: string): Promise<Booking>;
  payForBooking(id: string): Promise<{ status: 'paid' } | { status: 'checkout'; order: CheckoutOrder }>;
  verifyPayment(orderId: string, paymentId: string, signature: string): Promise<void>;
  cancelBooking(id: string): Promise<Booking>;
  joinClass(id: string): Promise<ClassRoom>;
  endDemoClass(id: string): Promise<void>;
  rateBooking(id: string, stars: number, tags: string[], comment: string): Promise<void>;

  // Chat and safety
  threads(): Promise<Thread[]>;
  messages(threadId: string): Promise<Message[]>;
  sendMessage(threadId: string, body: string): Promise<{ ok: true } | { ok: false; reason: string }>;
  onMessage(threadId: string, cb: (m: Message) => void): () => void;
  maskedCall(threadId: string): Promise<{ ok: boolean; message: string }>;
  report(input: { reportedId?: string; threadId?: string; bookingId?: string; reason: ReportReason; details?: string }): Promise<void>;
  block(threadId: string): Promise<void>;

  // Parent
  children(): Promise<Child[]>;
  linkChild(code: string): Promise<Child>;
  myLinkCode(): Promise<string>;
  hasParent(): Promise<boolean>;
  respondAsParent(bookingId: string, approve: boolean): Promise<Booking>;
  monthSpend(childId: string): Promise<number>;
  parentSettings(): Promise<ParentSettings>;
  updateParentSettings(s: Partial<ParentSettings>): Promise<ParentSettings>;

  // Teacher
  myChecks(): Promise<Record<CheckKey, CheckState>>;
  submitCheck(key: CheckKey, document?: { uri: string; name: string; mimeType?: string }): Promise<Record<CheckKey, CheckState>>;
  myAvailability(): Promise<Availability[]>;
  saveAvailability(a: Availability[]): Promise<void>;
  earnings(): Promise<Earnings>;
  checkNotes(): Promise<Partial<Record<CheckKey, string>>>;
  payoutInfo(): Promise<PayoutInfo>;
  setPayoutUpi(upi: string): Promise<string>;

  /** The EkSeEk team's console. Only in the live app, and only for accounts listed as staff. */
  staff: StaffApi | null;
}

export interface StaffApi {
  overview(): Promise<StaffOverview>;
  pendingChecks(): Promise<PendingTeacher[]>;
  /** Logs the look, then returns a link that works for 2 minutes. */
  documentLink(teacherId: string, path: string): Promise<string>;
  reviewCheck(teacherId: string, key: CheckKey, approve: boolean, note?: string): Promise<void>;
  reports(): Promise<StaffReport[]>;
  resolveReport(id: string, action: ReportAction, note: string): Promise<void>;
  flags(): Promise<StaffFlag[]>;
  thread(id: string, why: string): Promise<StaffThread>;
  suspend(userId: string, reason: string): Promise<void>;
  restore(userId: string, reason: string): Promise<void>;
  payouts(): Promise<StaffPayouts>;
  preparePayouts(): Promise<{ count: number; total: number }>;
  markPaid(payoutId: string, reference: string): Promise<void>;
}

export class ApiError extends Error {
  constructor(public code: string, message: string) {
    super(message);
  }
}

/** Human-readable text for errors raised by the database functions. */
export function friendlyError(e: unknown): string {
  const raw = e instanceof Error ? e.message : String(e);
  const known: Record<string, string> = {
    SLOT_TAKEN: 'Someone just booked that time. Please pick another slot.',
    OUTSIDE_MINOR_HOURS: 'Students under 18 can only book classes between 7 am and 9 pm.',
    TEACHER_NOT_CLEARED_FOR_MINORS: "This teacher hasn't finished police verification yet, so they can't teach students under 18.",
    NOT_AVAILABLE: "That time isn't in the teacher's availability.",
    TOO_SOON: 'Classes must be booked at least an hour ahead.',
    DAILY_LIMIT: 'This teacher is fully booked that day.',
    BLOCKED: "You can't book or message this person.",
    OVER_LIMIT: "This booking is over the child's monthly spending limit.",
    NOT_ALLOWED: "You don't have permission to do that.",
    CODE_NOT_FOUND: "That code didn't match a student account. Check it and try again.",
    PAYMENTS_NOT_CONFIGURED: "Online payment isn't set up yet. Ask the EkSeEk team to add the Razorpay keys.",
    CALLS_NOT_CONFIGURED: "Private calling isn't set up yet. Please use chat for now.",
    CALL_WINDOW: 'Private calls open 15 minutes before a booked class and close 15 minutes after it.',
    ALREADY_RATED: "You've already rated this class.",
    CANNOT_RATE: 'You can rate a class once it has finished.',
    SMS_NOT_CONFIGURED: "Text-message codes aren't switched on yet. While EkSeEk is being tested, only the test phone numbers can sign in.",
    'Token has expired or is invalid': "That code is wrong or has expired. Tap 'Use a different number' to get a new one.",
    'Phone logins are disabled': 'Phone sign-in is switched off on the server right now.',
    SUSPENDED: 'Your account is paused while the EkSeEk team looks into a report. Write to support@eksek.in if you think this is a mistake.',
    NOTE_REQUIRED: 'Please write a short note (at least 5 characters).',
    REASON_REQUIRED: 'Please write why (at least 5 characters). It is kept in the access log.',
    REFERENCE_REQUIRED: 'Enter the UPI transaction reference (6 to 40 characters).',
    BAD_UPI: "That doesn't look like a UPI ID. It should look like name@bank.",
    NOT_STAFF: 'Only the EkSeEk team can do this.',
    NOT_SUBMITTED: 'This check has already been reviewed.',
    ALREADY_CLOSED: 'Someone on the team has already closed this report.',
    NO_REPORTED_USER: 'This report has no person attached, so it can only be dismissed or warned.',
  };
  for (const k of Object.keys(known)) if (raw.includes(k)) return known[k];
  return raw || 'Something went wrong. Please try again.';
}
