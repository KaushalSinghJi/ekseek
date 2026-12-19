-- EkSeEk schema. Money is stored in paise (integers). Times are timestamptz; rules use India Standard Time.
-- Privacy model: everything a student or teacher can read about another person lives in public tables
-- and contains no contact details. Phone numbers, emails and dates of birth live in the "private"
-- schema, which app users cannot read at all; only security-definer functions and the server touch it.

create extension if not exists btree_gist with schema extensions;
create schema if not exists private;
revoke all on schema private from public;

create type public.user_role as enum ('student', 'parent', 'teacher');
create type public.booking_status as enum ('pending_parent', 'awaiting_payment', 'confirmed', 'completed', 'cancelled', 'declined');
create type public.check_state as enum ('todo', 'submitted', 'approved', 'rejected');

-- Public profile: an alias and teaching-relevant facts only.
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  role public.user_role not null,
  display_name text not null check (char_length(display_name) between 2 and 40),
  class_level smallint check (class_level between 1 and 12),
  languages text[] not null default '{}',
  deletion_requested_at timestamptz,
  created_at timestamptz not null default now()
);

-- Private details. No policies and no grants: unreadable from the app.
create table private.contacts (
  user_id uuid primary key references auth.users (id) on delete cascade,
  phone text,
  email text
);
create table private.students (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  date_of_birth date not null,
  link_code text not null unique default upper(substr(md5(gen_random_uuid()::text), 1, 6))
);

create table public.guardians (
  parent_id uuid not null references public.profiles (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete cascade,
  monthly_limit integer not null default 300000 check (monthly_limit >= 0),
  new_teacher_alerts boolean not null default true,
  weekly_summary boolean not null default true,
  created_at timestamptz not null default now(),
  primary key (parent_id, student_id)
);

create table public.teachers (
  id uuid primary key references public.profiles (id) on delete cascade,
  subjects text[] not null default '{}',
  classes text not null default '',
  bio text not null default '' check (char_length(bio) <= 600),
  price_60 integer not null default 45000 check (price_60 between 10000 and 500000),
  price_30 integer not null default 14900 check (price_30 between 5000 and 250000),
  max_per_day smallint not null default 5 check (max_per_day between 1 and 12),
  id_check public.check_state not null default 'todo',
  pan_check public.check_state not null default 'todo',
  qualification_check public.check_state not null default 'todo',
  demo_check public.check_state not null default 'todo',
  police_check public.check_state not null default 'todo',
  strikes smallint not null default 0,
  is_listed boolean generated always as (
    id_check = 'approved' and pan_check = 'approved' and qualification_check = 'approved' and demo_check = 'approved'
  ) stored,
  can_teach_minors boolean generated always as (
    id_check = 'approved' and pan_check = 'approved' and qualification_check = 'approved' and demo_check = 'approved' and police_check = 'approved'
  ) stored
);

create table public.availability (
  teacher_id uuid not null references public.teachers (id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6), -- 0 = Monday, IST
  start_min smallint not null check (start_min between 0 and 1440),
  end_min smallint not null check (end_min between 0 and 1440),
  check (end_min > start_min),
  primary key (teacher_id, weekday, start_min)
);

create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles (id),
  teacher_id uuid not null references public.teachers (id),
  subject text not null,
  starts_at timestamptz not null,
  duration_min smallint not null check (duration_min in (30, 60)),
  price integer not null check (price > 0),
  status public.booking_status not null,
  student_is_minor boolean not null,
  -- the teacher's time this class blocks, including a 10-minute buffer either side
  block_start timestamptz not null,
  block_end timestamptz not null,
  cancelled_by text check (cancelled_by in ('student', 'teacher', 'parent', 'system')),
  refund integer,
  teacher_payout integer,
  platform_fee integer,
  created_at timestamptz not null default now(),
  exclude using gist (teacher_id with =, tstzrange(block_start, block_end) with &&)
    where (status in ('pending_parent', 'awaiting_payment', 'confirmed'))
);
create index on public.bookings (student_id, starts_at);
create index on public.bookings (teacher_id, starts_at);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings (id),
  payer_id uuid not null references public.profiles (id),
  provider text not null check (provider in ('demo', 'razorpay')),
  provider_order_id text unique,
  provider_payment_id text unique,
  amount integer not null,
  status text not null check (status in ('created', 'paid', 'refund_pending', 'refunded', 'failed')),
  created_at timestamptz not null default now()
);

create table public.threads (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles (id),
  teacher_id uuid not null references public.teachers (id),
  blocked_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  unique (student_id, teacher_id)
);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references public.threads (id) on delete cascade,
  sender_id uuid not null references public.profiles (id),
  body text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index on public.messages (thread_id, created_at);

create table public.ratings (
  booking_id uuid not null references public.bookings (id),
  rater_id uuid not null references public.profiles (id),
  ratee_id uuid not null references public.profiles (id),
  stars smallint not null check (stars between 1 and 5),
  tags text[] not null default '{}',
  comment text not null default '' check (char_length(comment) <= 500),
  created_at timestamptz not null default now(),
  primary key (booking_id, rater_id)
);

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles (id),
  reported_id uuid references public.profiles (id),
  thread_id uuid references public.threads (id),
  booking_id uuid references public.bookings (id),
  reason text not null check (reason in ('contact_request', 'uncomfortable', 'off_platform_payment', 'no_show', 'other')),
  details text not null default '' check (char_length(details) <= 1000),
  status text not null default 'open' check (status in ('open', 'reviewing', 'closed')),
  created_at timestamptz not null default now()
);

-- Blocked chat attempts, for the safety team. Not readable from the app.
create table private.moderation_flags (
  id bigserial primary key,
  sender_id uuid not null,
  thread_id uuid not null,
  reason text not null,
  body text not null,
  created_at timestamptz not null default now()
);

-- Every time staff open someone's chat or recording, it is logged here.
create table private.staff_access_log (
  id bigserial primary key,
  staff_email text not null,
  subject_id uuid,
  what text not null,
  why text not null,
  created_at timestamptz not null default now()
);

-- Runtime switches (demo payments are off by default in production).
create table private.settings (key text primary key, value text not null);
insert into private.settings values ('demo_payments', 'false');
