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
