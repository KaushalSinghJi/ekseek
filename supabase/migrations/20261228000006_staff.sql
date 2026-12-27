-- Staff console: teacher verification review, safety reports, blocked-chat alerts, suspensions
-- and weekly teacher payouts. Staff are ordinary signed-in users listed in private.staff
-- (add one with: insert into private.staff (user_id, note) values ('<auth user id>', 'Founder');).
-- Every staff function checks private.staff, and every look at someone's documents or chat is logged.

create table private.staff (
  user_id uuid primary key references auth.users (id) on delete cascade,
  note text not null default '',
  added_at timestamptz not null default now()
);

create or replace function public.is_staff() returns boolean language sql stable security definer
set search_path = '' as $$ select exists (select 1 from private.staff where user_id = auth.uid()) $$;

create or replace function private.require_staff() returns uuid language plpgsql stable
set search_path = '' as $$
begin
  if auth.uid() is null or not exists (select 1 from private.staff where user_id = auth.uid()) then raise exception 'NOT_STAFF'; end if;
  return auth.uid();
end $$;

create or replace function private.log_staff(p_subject uuid, p_what text, p_why text) returns void language sql
set search_path = '' as $$
  insert into private.staff_access_log (staff_email, subject_id, what, why) values ('staff:' || auth.uid()::text, p_subject, p_what, p_why)
$$;

-- ---------- suspensions ----------
alter table public.profiles add column suspended_at timestamptz;

-- A suspended teacher drops out of search. The generated columns are rebuilt to include it.
drop policy "listed teachers are public" on public.teachers;
alter table public.teachers drop column is_listed, drop column can_teach_minors;
alter table public.teachers add column suspended boolean not null default false;
alter table public.teachers add column is_listed boolean generated always as (
  not suspended and id_check = 'approved' and pan_check = 'approved' and qualification_check = 'approved' and demo_check = 'approved'
) stored;
alter table public.teachers add column can_teach_minors boolean generated always as (
  not suspended and id_check = 'approved' and pan_check = 'approved' and qualification_check = 'approved' and demo_check = 'approved' and police_check = 'approved'
) stored;
create policy "listed teachers are public" on public.teachers for select to authenticated using (is_listed or id = auth.uid());

create table private.suspensions (
  id bigserial primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  action text not null check (action in ('suspend', 'restore')),
  reason text not null,
  staff_id uuid not null,
  created_at timestamptz not null default now()
);

-- Every app action goes through require_user, so a suspended account can still sign in and read
-- its own history but cannot book, pay, message, call or rate.
create or replace function private.require_user() returns uuid language plpgsql stable
set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'NOT_SIGNED_IN'; end if;
  if exists (select 1 from public.profiles where id = auth.uid() and suspended_at is not null) then raise exception 'SUSPENDED'; end if;
  return auth.uid();
end $$;

create or replace function public.my_status() returns jsonb language sql stable security definer
set search_path = public, private, pg_temp
as $$ select jsonb_build_object(
  'is_minor', private.is_minor(auth.uid()),
  'is_staff', exists (select 1 from private.staff where user_id = auth.uid()),
  'suspended', exists (select 1 from public.profiles where id = auth.uid() and suspended_at is not null)
) $$;

create or replace function private.set_suspended(p_user uuid, p_on boolean, p_reason text) returns void language plpgsql
set search_path = '' as $$
begin
  if char_length(trim(coalesce(p_reason, ''))) < 5 then raise exception 'REASON_REQUIRED'; end if;
  update public.profiles set suspended_at = case when p_on then coalesce(suspended_at, now()) end where id = p_user;
  if not found then raise exception 'NOT_FOUND'; end if;
  update public.teachers set suspended = p_on where id = p_user;
  insert into private.suspensions (user_id, action, reason, staff_id) values (p_user, case when p_on then 'suspend' else 'restore' end, trim(p_reason), auth.uid());
  perform private.log_staff(p_user, case when p_on then 'suspend account' else 'restore account' end, trim(p_reason));
end $$;

create or replace function public.staff_suspend(p_user uuid, p_reason text) returns void language plpgsql security definer
set search_path = '' as $$ begin perform private.require_staff(); perform private.set_suspended(p_user, true, p_reason); end $$;

create or replace function public.staff_restore(p_user uuid, p_reason text) returns void language plpgsql security definer
set search_path = '' as $$ begin perform private.require_staff(); perform private.set_suspended(p_user, false, p_reason); end $$;

-- ---------- teacher verification ----------
create table private.check_notes (
  teacher_id uuid not null references public.teachers (id) on delete cascade,
  check_key text not null,
  note text not null,
  reviewed_by uuid not null,
  reviewed_at timestamptz not null default now(),
  primary key (teacher_id, check_key)
);

-- Why a check was sent back, for the teacher's own verification screen.
create or replace function public.my_check_notes() returns jsonb language sql stable security definer
set search_path = '' as $$
  select coalesce(jsonb_object_agg(check_key, note), '{}'::jsonb) from private.check_notes where teacher_id = auth.uid()
$$;

create or replace function private.teacher_docs(p_teacher uuid) returns jsonb language plpgsql stable
set search_path = '' as $$
declare r jsonb;
begin
  if to_regclass('storage.objects') is null then return '[]'::jsonb; end if;
  execute $q$select coalesce(jsonb_agg(jsonb_build_object('key', split_part(split_part(name, '/', 2), '-', 1), 'path', name, 'uploaded_at', created_at) order by created_at desc), '[]'::jsonb)
             from storage.objects where bucket_id = 'verification-docs' and name like $1 || '/%'$q$ into r using p_teacher::text;
  return r;
end $$;

create or replace function public.staff_pending_checks() returns jsonb language plpgsql stable security definer
set search_path = '' as $$
begin
  perform private.require_staff();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'teacher_id', t.id, 'name', p.display_name, 'joined_at', p.created_at, 'subjects', t.subjects, 'classes', t.classes, 'bio', t.bio,
      'checks', jsonb_build_object('id_check', t.id_check, 'pan_check', t.pan_check, 'qualification_check', t.qualification_check,
                                   'demo_check', t.demo_check, 'police_check', t.police_check),
      'docs', private.teacher_docs(t.id)
    ) order by p.created_at)
    from public.teachers t join public.profiles p on p.id = t.id
    where 'submitted' in (t.id_check, t.pan_check, t.qualification_check, t.demo_check, t.police_check)
  ), '[]'::jsonb);
end $$;

-- Opening a document is logged first; the app then fetches a short-lived signed link.
create or replace function public.staff_log_document(p_teacher uuid, p_path text) returns void language plpgsql security definer
set search_path = '' as $$
begin
  perform private.require_staff();
  if p_path not like p_teacher::text || '/%' then raise exception 'NOT_ALLOWED'; end if;
  perform private.log_staff(p_teacher, 'open document ' || p_path, 'verification review');
end $$;

create or replace function public.staff_review_check(p_teacher uuid, p_key text, p_approve boolean, p_note text default '')
returns void language plpgsql security definer
set search_path = '' as $$
declare st public.check_state; note text := trim(coalesce(p_note, ''));
begin
  perform private.require_staff();
  if p_key not in ('id_check', 'pan_check', 'qualification_check', 'demo_check', 'police_check') then raise exception 'BAD_CHECK'; end if;
  execute format('select %I from public.teachers where id = $1', p_key) into st using p_teacher;
  if st is null then raise exception 'NOT_FOUND'; end if;
  if st <> 'submitted' then raise exception 'NOT_SUBMITTED'; end if;
  if not p_approve and char_length(note) < 5 then raise exception 'NOTE_REQUIRED'; end if;
  execute format('update public.teachers set %I = $1 where id = $2', p_key)
    using (case when p_approve then 'approved' else 'rejected' end)::public.check_state, p_teacher;
  if p_approve then
    delete from private.check_notes where teacher_id = p_teacher and check_key = p_key;
  else
    insert into private.check_notes (teacher_id, check_key, note, reviewed_by) values (p_teacher, p_key, note, auth.uid())
    on conflict (teacher_id, check_key) do update set note = excluded.note, reviewed_by = excluded.reviewed_by, reviewed_at = now();
  end if;
  perform private.log_staff(p_teacher, 'review ' || p_key, case when p_approve then 'approved' else 'rejected: ' || note end);
end $$;

-- ---------- safety: reports and blocked messages ----------
create table private.report_actions (
  report_id uuid primary key references public.reports (id) on delete cascade,
  action text not null check (action in ('dismiss', 'warn', 'strike', 'suspend')),
  note text not null,
  staff_id uuid not null,
  created_at timestamptz not null default now()
);

create or replace function public.staff_reports() returns jsonb language plpgsql stable security definer
set search_path = '' as $$
begin
  perform private.require_staff();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', r.id, 'reason', r.reason, 'details', r.details, 'status', r.status, 'created_at', r.created_at,
      'thread_id', r.thread_id, 'booking_id', r.booking_id,
      'reporter_id', r.reporter_id, 'reporter_name', rp.display_name, 'reporter_role', rp.role,
      'reported_id', r.reported_id, 'reported_name', dp.display_name, 'reported_role', dp.role,
      'reported_suspended', dp.suspended_at is not null,
      'reported_strikes', coalesce((select strikes from public.teachers where id = r.reported_id), 0),
      'reported_report_count', (select count(*) from public.reports o where o.reported_id = r.reported_id),
      'reported_flags_30d', (select count(*) from private.moderation_flags f where f.sender_id = r.reported_id and f.created_at > now() - interval '30 days')
    ) order by r.created_at)
    from public.reports r join public.profiles rp on rp.id = r.reporter_id left join public.profiles dp on dp.id = r.reported_id
    where r.status <> 'closed'
  ), '[]'::jsonb);
end $$;

create or replace function public.staff_resolve_report(p_report uuid, p_action text, p_note text) returns void language plpgsql security definer
set search_path = '' as $$
declare r public.reports; note text := trim(coalesce(p_note, '')); v_strikes smallint;
begin
  perform private.require_staff();
  if p_action not in ('dismiss', 'warn', 'strike', 'suspend') then raise exception 'BAD_ACTION'; end if;
  if char_length(note) < 5 then raise exception 'NOTE_REQUIRED'; end if;
  select * into r from public.reports where id = p_report;
  if r.id is null then raise exception 'NOT_FOUND'; end if;
  if r.status = 'closed' then raise exception 'ALREADY_CLOSED'; end if;
  if p_action in ('strike', 'suspend') and r.reported_id is null then raise exception 'NO_REPORTED_USER'; end if;
  if p_action = 'strike' then
    update public.teachers set strikes = public.teachers.strikes + 1 where id = r.reported_id returning public.teachers.strikes into v_strikes;
    -- Three strikes and a teacher is suspended until the team restores them.
    if v_strikes >= 3 then perform private.set_suspended(r.reported_id, true, 'Third strike: ' || note); end if;
  elsif p_action = 'suspend' then
    perform private.set_suspended(r.reported_id, true, note);
  end if;
  update public.reports set status = 'closed' where id = r.id;
  insert into private.report_actions (report_id, action, note, staff_id) values (r.id, p_action, note, auth.uid());
  perform private.log_staff(r.reported_id, 'resolve report ' || r.id::text, p_action || ': ' || note);
end $$;

-- Reading a chat is logged with the reason. Blocked attempts are included with digits hidden.
create or replace function public.staff_thread(p_thread uuid, p_why text) returns jsonb language plpgsql security definer
set search_path = '' as $$
declare th public.threads;
begin
  perform private.require_staff();
  if char_length(trim(coalesce(p_why, ''))) < 5 then raise exception 'REASON_REQUIRED'; end if;
  select * into th from public.threads where id = p_thread;
  if th.id is null then raise exception 'NOT_FOUND'; end if;
  perform private.log_staff(th.teacher_id, 'read chat ' || th.id::text, trim(p_why));
  perform private.log_staff(th.student_id, 'read chat ' || th.id::text, trim(p_why));
  return jsonb_build_object(
    'student', (select jsonb_build_object('id', id, 'name', display_name) from public.profiles where id = th.student_id),
    'teacher', (select jsonb_build_object('id', id, 'name', display_name) from public.profiles where id = th.teacher_id),
    'messages', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'sender_id', m.sender_id, 'body', m.body, 'created_at', m.created_at, 'blocked', false) order by m.created_at)
                          from public.messages m where m.thread_id = th.id), '[]'::jsonb),
    'blocked', coalesce((select jsonb_agg(jsonb_build_object('sender_id', f.sender_id, 'body', regexp_replace(f.body, '[0-9०-९]', '•', 'g'), 'reason', f.reason, 'created_at', f.created_at) order by f.created_at)
                         from private.moderation_flags f where f.thread_id = th.id), '[]'::jsonb)
  );
end $$;

create or replace function public.staff_flags() returns jsonb language plpgsql stable security definer
set search_path = '' as $$
begin
  perform private.require_staff();
  return coalesce((
    select jsonb_agg(x order by (x->>'last_at') desc) from (
      select jsonb_build_object(
        'sender_id', f.sender_id, 'sender_name', p.display_name, 'sender_role', p.role, 'suspended', p.suspended_at is not null,
        'thread_id', (array_agg(f.thread_id order by f.created_at desc))[1],
        'count_30d', count(*), 'last_at', max(f.created_at),
        'reasons', (select jsonb_agg(distinct g.reason) from private.moderation_flags g where g.sender_id = f.sender_id and g.created_at > now() - interval '30 days'),
        'last_body', regexp_replace((array_agg(f.body order by f.created_at desc))[1], '[0-9०-९]', '•', 'g')
      ) x
      from private.moderation_flags f join public.profiles p on p.id = f.sender_id
      where f.created_at > now() - interval '30 days'
      group by f.sender_id, p.display_name, p.role, p.suspended_at
    ) s
  ), '[]'::jsonb);
end $$;

-- ---------- teacher payouts ----------
-- Fees are collected into EkSeEk's Razorpay account; teachers are paid their share weekly by UPI.
create table private.payout_details (
  teacher_id uuid primary key references public.teachers (id) on delete cascade,
  upi_id text not null,
  updated_at timestamptz not null default now()
);
create table private.payouts (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.teachers (id),
  period_end date not null,
  amount integer not null check (amount > 0),
  classes integer not null,
  upi_id text not null,
  status text not null default 'due' check (status in ('due', 'paid')),
  reference text,
  created_at timestamptz not null default now(),
  paid_at timestamptz,
  paid_by uuid
);
create table private.payout_items (
  booking_id uuid primary key references public.bookings (id),
  payout_id uuid not null references private.payouts (id) on delete cascade
);

create or replace function private.week_start() returns timestamptz language sql stable
set search_path = '' as $$ select (date_trunc('week', now() at time zone 'Asia/Kolkata')) at time zone 'Asia/Kolkata' $$;

-- Earnings from finished weeks that are not in a payout yet.
create or replace function private.payable(p_teacher uuid) returns table (booking_id uuid, amount integer, completed boolean) language sql stable
set search_path = '' as $$
  select b.id, b.teacher_payout, b.status = 'completed' from public.bookings b
  where (p_teacher is null or b.teacher_id = p_teacher)
    and (b.status = 'completed' or b.status = 'cancelled') and coalesce(b.teacher_payout, 0) > 0
    and b.starts_at < private.week_start()
    and not exists (select 1 from private.payout_items i where i.booking_id = b.id)
$$;

create or replace function private.mask_upi(v text) returns text language sql immutable
set search_path = '' as $$ select case when v is null then null else left(split_part(v, '@', 1), 2) || '•••@' || split_part(v, '@', 2) end $$;

create or replace function public.set_payout_upi(p_upi text) returns text language plpgsql security definer
set search_path = '' as $$
declare uid uuid := private.require_user(); v text := lower(trim(coalesce(p_upi, '')));
begin
  if not exists (select 1 from public.teachers where id = uid) then raise exception 'NOT_ALLOWED'; end if;
  if v !~ '^[a-z0-9][a-z0-9._-]{1,255}@[a-z][a-z0-9]{1,63}$' then raise exception 'BAD_UPI'; end if;
  insert into private.payout_details (teacher_id, upi_id) values (uid, v)
  on conflict (teacher_id) do update set upi_id = excluded.upi_id, updated_at = now();
  return private.mask_upi(v);
end $$;

create or replace function public.my_payouts() returns jsonb language sql stable security definer
set search_path = '' as $$
  select jsonb_build_object(
    'upi', (select private.mask_upi(upi_id) from private.payout_details where teacher_id = auth.uid()),
    'ready', coalesce((select sum(amount) from private.payable(auth.uid())), 0),
    'payouts', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'period_end', period_end, 'amount', amount, 'classes', classes,
                         'status', status, 'paid_at', paid_at, 'reference', reference) order by created_at desc)
                         from (select * from private.payouts where teacher_id = auth.uid() order by created_at desc limit 26) p), '[]'::jsonb)
  )
$$;

create or replace function public.staff_payouts() returns jsonb language plpgsql stable security definer
set search_path = '' as $$
begin
  perform private.require_staff();
  return jsonb_build_object(
    'ready', coalesce((
      select jsonb_agg(jsonb_build_object('teacher_id', x.teacher_id, 'name', p.display_name, 'amount', x.amount, 'classes', x.classes,
                                          'upi', d.upi_id) order by p.display_name)
      from (select b.teacher_id, sum(pb.amount)::int amount, count(*) filter (where pb.completed)::int classes
            from private.payable(null) pb join public.bookings b on b.id = pb.booking_id group by b.teacher_id) x
      join public.profiles p on p.id = x.teacher_id left join private.payout_details d on d.teacher_id = x.teacher_id
    ), '[]'::jsonb),
    'due', coalesce((
      select jsonb_agg(jsonb_build_object('id', o.id, 'teacher_id', o.teacher_id, 'name', p.display_name, 'amount', o.amount, 'classes', o.classes,
                                          'upi', o.upi_id, 'period_end', o.period_end, 'created_at', o.created_at) order by o.created_at)
      from private.payouts o join public.profiles p on p.id = o.teacher_id where o.status = 'due'
    ), '[]'::jsonb),
    'paid', coalesce((
      select jsonb_agg(jsonb_build_object('id', o.id, 'name', o.name, 'amount', o.amount, 'reference', o.reference, 'paid_at', o.paid_at) order by o.paid_at desc)
      from (select o.*, p.display_name as name from private.payouts o join public.profiles p on p.id = o.teacher_id
            where o.status = 'paid' order by o.paid_at desc limit 30) o
    ), '[]'::jsonb)
  );
end $$;

-- Turns every finished week's unpaid earnings into a payout to send, for teachers who have a UPI ID.
create or replace function public.staff_prepare_payouts() returns jsonb language plpgsql security definer
set search_path = '' as $$
declare r record; pid uuid; n int := 0; total bigint := 0;
begin
  perform private.require_staff();
  for r in
    select b.teacher_id, d.upi_id, sum(pb.amount)::int amount, count(*) filter (where pb.completed)::int classes, array_agg(pb.booking_id) ids
    from private.payable(null) pb join public.bookings b on b.id = pb.booking_id
    join private.payout_details d on d.teacher_id = b.teacher_id
    join public.teachers t on t.id = b.teacher_id
    where not t.suspended
    group by b.teacher_id, d.upi_id
  loop
    insert into private.payouts (teacher_id, period_end, amount, classes, upi_id)
    values (r.teacher_id, (private.week_start() at time zone 'Asia/Kolkata')::date - 1, r.amount, r.classes, r.upi_id) returning id into pid;
    insert into private.payout_items (booking_id, payout_id) select unnest(r.ids), pid;
    n := n + 1; total := total + r.amount;
  end loop;
  perform private.log_staff(null, 'prepare payouts', n || ' payouts, ' || total || ' paise');
  return jsonb_build_object('count', n, 'total', total);
end $$;

create or replace function public.staff_mark_paid(p_payout uuid, p_reference text) returns void language plpgsql security definer
set search_path = '' as $$
declare ref text := trim(coalesce(p_reference, '')); o private.payouts;
begin
  perform private.require_staff();
  if char_length(ref) < 6 or char_length(ref) > 40 then raise exception 'REFERENCE_REQUIRED'; end if;
  update private.payouts set status = 'paid', reference = ref, paid_at = now(), paid_by = auth.uid()
   where id = p_payout and status = 'due' returning * into o;
  if o.id is null then raise exception 'NOT_FOUND'; end if;
  perform private.log_staff(o.teacher_id, 'mark payout paid ' || o.id::text, ref);
end $$;

-- ---------- overview ----------
create or replace function public.staff_overview() returns jsonb language plpgsql stable security definer
set search_path = '' as $$
declare ws timestamptz := private.week_start();
begin
  perform private.require_staff();
  return jsonb_build_object(
    'checks_waiting', (select count(*) from public.teachers where 'submitted' in (id_check, pan_check, qualification_check, demo_check, police_check)),
    'open_reports', (select count(*) from public.reports where status <> 'closed'),
    'flags_7d', (select count(*) from private.moderation_flags where created_at > now() - interval '7 days'),
    'payouts_due', coalesce((select sum(amount) from private.payouts where status = 'due'), 0),
    'payouts_ready', coalesce((select sum(amount) from private.payable(null)), 0),
    'week_bookings', (select count(*) from public.bookings where starts_at >= ws and status in ('confirmed', 'completed')),
    'week_fees', coalesce((select sum(price - coalesce(refund, 0)) from public.bookings where starts_at >= ws and status in ('confirmed', 'completed', 'cancelled')
                           and (status <> 'cancelled' or coalesce(teacher_payout, 0) > 0)), 0),
    'week_platform', coalesce((select sum(platform_fee) from public.bookings where starts_at >= ws and status in ('completed', 'cancelled')), 0),
    'students', (select count(*) from public.profiles where role = 'student'),
    'parents', (select count(*) from public.profiles where role = 'parent'),
    'teachers', (select count(*) from public.profiles where role = 'teacher'),
    'listed_teachers', (select count(*) from public.teachers where is_listed),
    'suspended', (select count(*) from public.profiles where suspended_at is not null),
    'test_payments', coalesce((select value from private.settings where key = 'demo_payments'), 'false') = 'true'
  );
end $$;

-- ---------- permissions ----------
revoke all on all tables in schema private from authenticated, anon;
grant all on all tables in schema private to service_role;
grant all on all sequences in schema private to service_role;
revoke execute on function private.require_staff(), private.log_staff(uuid, text, text), private.set_suspended(uuid, boolean, text),
  private.teacher_docs(uuid), private.week_start(), private.payable(uuid), private.mask_upi(text) from public, anon, authenticated;
revoke execute on function public.is_staff(), public.my_check_notes(), public.staff_pending_checks(), public.staff_log_document(uuid, text),
  public.staff_review_check(uuid, text, boolean, text), public.staff_reports(), public.staff_resolve_report(uuid, text, text),
  public.staff_thread(uuid, text), public.staff_flags(), public.staff_suspend(uuid, text), public.staff_restore(uuid, text),
  public.set_payout_upi(text), public.my_payouts(), public.staff_payouts(), public.staff_prepare_payouts(),
  public.staff_mark_paid(uuid, text), public.staff_overview() from public, anon;
grant execute on function public.is_staff(), public.my_check_notes(), public.staff_pending_checks(), public.staff_log_document(uuid, text),
  public.staff_review_check(uuid, text, boolean, text), public.staff_reports(), public.staff_resolve_report(uuid, text, text),
  public.staff_thread(uuid, text), public.staff_flags(), public.staff_suspend(uuid, text), public.staff_restore(uuid, text),
  public.set_payout_upi(text), public.my_payouts(), public.staff_payouts(), public.staff_prepare_payouts(),
  public.staff_mark_paid(uuid, text), public.staff_overview() to authenticated, service_role;

-- Staff can open verification documents (each opening is logged by staff_log_document first).
do $$ begin
  if to_regclass('storage.objects') is not null then
    execute $p$create policy "staff read documents" on storage.objects for select to authenticated
      using (bucket_id = 'verification-docs' and public.is_staff())$p$;
  end if;
end $$;
