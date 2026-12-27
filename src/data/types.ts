export type Role = 'student' | 'parent' | 'teacher';
export type BookingStatus =
  | 'pending_parent'
  | 'awaiting_payment'
  | 'confirmed'
  | 'completed'
  | 'cancelled'
  | 'declined';
export type CheckState = 'todo' | 'submitted' | 'approved' | 'rejected';
export type CheckKey = 'id_check' | 'pan_check' | 'qualification_check' | 'demo_check' | 'police_check';

export type Me = {
  id: string;
  role: Role;
  displayName: string;
  isMinor: boolean;
  classLevel: number | null;
  languages: string[];
  isStaff: boolean;
  suspended: boolean;
};

export type TeacherCard = {
  id: string;
  displayName: string;
  subjects: string[];
  classes: string;
  languages: string[];
  price60: number; // paise
  price30: number;
  rating: number | null; // null until 5 revealed ratings
  ratingCount: number;
  classesTaught: number;
  rebookRate: number | null;
  policeVerified: boolean;
  nextFreeMs: number | null;
};

export type TeacherDetail = TeacherCard & {
  bio: string;
  checks: Record<CheckKey, CheckState>;
  tagAverages: { label: string; value: number }[];
  reviews: { id: string; text: string; stars: number; context: string; createdMs: number }[];
};

export type Availability = { weekday: number; startMin: number; endMin: number };

export type Booking = {
  id: string;
  studentId: string;
  studentName: string;
  studentClass: number | null;
  teacherId: string;
  teacherName: string;
  subject: string;
  startsMs: number;
  durationMin: 30 | 60;
  price: number; // paise
  status: BookingStatus;
  studentIsMinor: boolean;
  threadId: string;
  myRating: number | null;
  refund: number | null;
  teacherPayout: number | null;
};

export type Thread = {
  id: string;
  otherName: string;
  otherRole: Role;
  lastMessage: string | null;
  lastMs: number | null;
  nextClass: Booking | null;
};

export type Message = { id: string; threadId: string; senderId: string; body: string; createdMs: number };

export type Child = { id: string; displayName: string; classLevel: number | null; monthlyLimit: number };

export type ParentSettings = { approveEveryBooking: true; newTeacherAlerts: boolean; weeklySummary: boolean };

export type Earnings = {
  weekStartMs: number;
  classes: number;
  fees: number;
  payout: number;
  platform: number;
  nextPayoutMs: number;
};

export type ReportReason = 'contact_request' | 'uncomfortable' | 'off_platform_payment' | 'no_show' | 'other';

export type ClassRoom = { mode: 'demo' } | { mode: 'live'; url: string };

export type PayoutRecord = { id: string; periodEnd: string; amount: number; classes: number; status: 'due' | 'paid'; paidMs: number | null; reference: string | null };
export type PayoutInfo = { upiMasked: string | null; ready: number; payouts: PayoutRecord[] };

// ---- Staff console ----
export type StaffOverview = {
  checksWaiting: number; openReports: number; flags7d: number; payoutsDue: number; payoutsReady: number;
  weekBookings: number; weekFees: number; weekPlatform: number;
  students: number; parents: number; teachers: number; listedTeachers: number; suspended: number; testPayments: boolean;
};
export type StaffDoc = { key: CheckKey; path: string; uploadedMs: number };
export type PendingTeacher = {
  teacherId: string; name: string; joinedMs: number; subjects: string[]; classes: string; bio: string;
  checks: Record<CheckKey, CheckState>; docs: StaffDoc[];
};
export type ReportAction = 'dismiss' | 'warn' | 'strike' | 'suspend';
export type StaffReport = {
  id: string; reason: ReportReason; details: string; createdMs: number; threadId: string | null; bookingId: string | null;
  reporterName: string; reporterRole: Role; reportedId: string | null; reportedName: string | null; reportedRole: Role | null;
  reportedSuspended: boolean; reportedStrikes: number; reportedReportCount: number; reportedFlags30d: number;
};
export type StaffFlag = {
  senderId: string; senderName: string; senderRole: Role; suspended: boolean; threadId: string;
  count30d: number; lastMs: number; reasons: string[]; lastBody: string;
};
export type StaffThread = {
  student: { id: string; name: string }; teacher: { id: string; name: string };
  items: { id: string; senderId: string; body: string; createdMs: number; blocked: boolean; reason?: string }[];
};
export type StaffPayouts = {
  ready: { teacherId: string; name: string; amount: number; classes: number; upi: string | null }[];
  due: { id: string; teacherId: string; name: string; amount: number; classes: number; upi: string; periodEnd: string }[];
  paid: { id: string; name: string; amount: number; reference: string; paidMs: number }[];
};
