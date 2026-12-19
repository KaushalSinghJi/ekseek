-- Business rules, enforced in the database so no app version can skip them.

-- ---------- helpers ----------
create or replace function private.ist_min(ts timestamptz) returns int language sql stable
as $$ select (extract(hour from ts at time zone 'Asia/Kolkata') * 60 + extract(minute from ts at time zone 'Asia/Kolkata'))::int $$;

create or replace function private.ist_weekday(ts timestamptz) returns int language sql stable
as $$ select extract(isodow from ts at time zone 'Asia/Kolkata')::int - 1 $$;

create or replace function private.ist_date(ts timestamptz) returns date language sql stable
as $$ select (ts at time zone 'Asia/Kolkata')::date $$;

create or replace function private.is_minor(uid uuid) returns boolean language sql stable security definer
set search_path = public, private, pg_temp
as $$ select coalesce((select date_of_birth > (now() at time zone 'Asia/Kolkata')::date - interval '18 years' from private.students where user_id = uid), false) $$;

create or replace function private.is_guardian(parent uuid, student uuid) returns boolean language sql stable security definer
set search_path = public, private, pg_temp
as $$ select exists (select 1 from public.guardians g where g.parent_id = parent and g.student_id = student) $$;

create or replace function private.require_user() returns uuid language plpgsql stable
as $$ begin
  if auth.uid() is null then raise exception 'NOT_SIGNED_IN'; end if;
  return auth.uid();
end $$;

-- Same rules as src/lib/contactFilter.ts. Returns the reason, or null when the text is fine.
create or replace function private.contact_reason(raw text) returns text language plpgsql immutable
as $$
declare
  t text := lower(raw);
  w text;
  words text[] := array['zero','oh','one','two','three','four','five','six','seven','eight','nine',
                        'shunya','ek','teen','char','chaar','paanch','panch','chhe','che','saat','aath','nau'];
  digs text[] := array['0','0','1','2','3','4','5','6','7','8','9',
                       '0','1','3','4','4','5','5','6','6','7','8','9'];
  i int;
  compact text;
begin
  -- Indic digits (Devanagari, Bengali, Gurmukhi, Gujarati, Odia, Tamil, Telugu, Kannada, Malayalam) to 0-9
  t := translate(t,
    '०१२३४५६७८९০১২৩৪৫৬৭৮৯੦੧੨੩੪੫੬੭੮੯૦૧૨૩૪૫૬૭૮૯୦୧୨୩୪୫୬୭୮୯௦௧௨௩௪௫௬௭௮௯౦౧౨౩౪౫౬౭౮౯೦೧೨೩೪೫೬೭೮೯൦൧൨൩൪൫൬൭൮൯',
    '012345678901234567890123456789012345678901234567890123456789012345678901234567890123456789');
  compact := t;
  for i in 1 .. array_length(words, 1) loop
    w := words[i];
    compact := regexp_replace(compact, '\m' || w || '\M', digs[i], 'g');
  end loop;
  -- join digits separated by spaces, dots, dashes, brackets, plus, underscore or slash
  compact := regexp_replace(compact, '(\d)[\s.\-()+_/]+(?=\d)', '\1', 'g');
  if compact ~ '\d{8,}' then return 'A phone number'; end if;
  if t ~ '[a-z0-9._%+-]+\s*(@|\(at\)|\[at\]|\sat\s)\s*[a-z0-9-]+\s*(\.|\(dot\)|\[dot\]|\sdot\s)\s*[a-z]{2,}' then return 'An email address'; end if;
  if t ~ '[a-z0-9._-]{2,}@[a-z]{2,}\M' then return 'A UPI ID'; end if;
  if t ~ '\m(https?://|www\.)\S+' then return 'A link'; end if;
  if t ~ '\m(whats\s*app|watsapp|wa\.me|insta(gram)?|telegram|t\.me|snap(chat)?|facebook|fb\.com|signal\s*app|discord|(your|ur|my)\s*(phone|mobile|cell|contact)|(your|ur)\s*(number|no)|call\s*me\s*on|dm\s*me)\M' then
    return 'Another app or contact detail';
  end if;
  return null;
end $$;

-- ---------- sign-up and family links ----------
create or replace function public.complete_signup(
  p_role public.user_role, p_display_name text, p_date_of_birth date default null,
  p_class_level smallint default null, p_languages text[] default '{}', p_subjects text[] default '{}'
) returns public.profiles language plpgsql security definer
set search_path = public, private, pg_temp
as $$
declare uid uuid := private.require_user(); prof public.profiles;
begin
  if exists (select 1 from public.profiles where id = uid) then raise exception 'ALREADY_SIGNED_UP'; end if;
  if p_role = 'student' and p_date_of_birth is null then raise exception 'DOB_REQUIRED'; end if;
  insert into public.profiles (id, role, display_name, class_level, languages)
    values (uid, p_role, trim(p_display_name), p_class_level, coalesce(p_languages, '{}')) returning * into prof;
  insert into private.contacts (user_id, phone, email)
    select id, phone, email from auth.users where id = uid
    on conflict (user_id) do nothing;
  if p_role = 'student' then insert into private.students (user_id, date_of_birth) values (uid, p_date_of_birth); end if;
  if p_role = 'teacher' then insert into public.teachers (id, subjects) values (uid, coalesce(p_subjects, '{}')); end if;
  return prof;
end $$;

create or replace function public.my_status() returns jsonb language sql stable security definer
set search_path = public, private, pg_temp
as $$ select jsonb_build_object('is_minor', private.is_minor(auth.uid())) $$;

create or replace function public.my_link_code() returns text language sql stable security definer
set search_path = public, private, pg_temp
as $$ select link_code from private.students where user_id = auth.uid() $$;

create or replace function public.link_child(p_code text) returns public.profiles language plpgsql security definer
set search_path = public, private, pg_temp
as $$
declare uid uuid := private.require_user(); sid uuid; prof public.profiles;
begin
  if (select role from public.profiles where id = uid) <> 'parent' then raise exception 'NOT_ALLOWED'; end if;
  select user_id into sid from private.students where link_code = upper(trim(p_code));
  if sid is null then raise exception 'CODE_NOT_FOUND'; end if;
  insert into public.guardians (parent_id, student_id) values (uid, sid) on conflict do nothing;
  select * into prof from public.profiles where id = sid;
  return prof;
end $$;

-- ---------- discovery ----------
create or replace function private.teacher_card(t public.teachers) returns jsonb language sql stable security definer
set search_path = public, private, pg_temp
as $$
  with revealed as (
    select r.stars from public.ratings r join public.bookings b on b.id = r.booking_id
    where r.ratee_id = t.id
      and ((select count(*) from public.ratings r2 where r2.booking_id = r.booking_id) >= 2
           or now() >= b.starts_at + make_interval(mins => b.duration_min) + interval '48 hours')
  ), done as (
    select student_id, count(*) n from public.bookings where teacher_id = t.id and status = 'completed' group by student_id
  )
  select jsonb_build_object(
    'id', t.id, 'display_name', p.display_name, 'subjects', t.subjects, 'classes', t.classes,
    'languages', p.languages, 'price_60', t.price_60, 'price_30', t.price_30,
    'rating', case when (select count(*) from revealed) >= 5 then round((select avg(stars) from revealed), 1) end,
    'rating_count', (select count(*) from revealed),
    'classes_taught', coalesce((select sum(n) from done), 0),
    'rebook_rate', case when (select count(*) from done) >= 3
      then round(100.0 * (select count(*) from done where n > 1) / (select count(*) from done)) end,
    'police_verified', t.police_check = 'approved'
  ) from public.profiles p where p.id = t.id
$$;

create or replace function public.list_teachers(p_subject text default null, p_query text default null)
returns setof jsonb language sql stable security definer
set search_path = public, private, pg_temp
as $$
  select private.teacher_card(t) from public.teachers t join public.profiles p on p.id = t.id
  where t.is_listed
    and (not private.is_minor(auth.uid()) or t.can_teach_minors)
    and (p_subject is null or p_subject = 'All' or p_subject = any (t.subjects))
    and (p_query is null or p_query = '' or
         (p.display_name || ' ' || array_to_string(t.subjects, ' ') || ' ' || t.classes || ' ' || array_to_string(p.languages, ' ')) ilike '%' || p_query || '%')
    and p.deletion_requested_at is null
$$;

create or replace function public.get_teacher(p_id uuid) returns jsonb language sql stable security definer
set search_path = public, private, pg_temp
as $$
  select private.teacher_card(t) || jsonb_build_object(
    'bio', t.bio,
    'checks', jsonb_build_object('id_check', t.id_check, 'pan_check', t.pan_check, 'qualification_check', t.qualification_check,
                                 'demo_check', t.demo_check, 'police_check', t.police_check),
    'reviews', coalesce((
      select jsonb_agg(jsonb_build_object('stars', r.stars, 'comment', r.comment, 'tags', r.tags, 'created_at', r.created_at,
                                          'class_level', sp.class_level) order by r.created_at desc)
      from public.ratings r join public.bookings b on b.id = r.booking_id join public.profiles sp on sp.id = r.rater_id
      where r.ratee_id = t.id
        and ((select count(*) from public.ratings r2 where r2.booking_id = r.booking_id) >= 2
             or now() >= b.starts_at + make_interval(mins => b.duration_min) + interval '48 hours')
    ), '[]'::jsonb)
  ) from public.teachers t where t.id = p_id and (t.is_listed or t.id = auth.uid())
$$;

-- When a teacher is busy, without revealing who with.
create or replace function public.teacher_busy(p_teacher uuid, p_from timestamptz, p_to timestamptz)
returns table (starts_at timestamptz, duration_min smallint) language sql stable security definer
set search_path = public, private, pg_temp
as $$
  select b.starts_at, b.duration_min from public.bookings b
  where b.teacher_id = p_teacher and b.status in ('pending_parent', 'awaiting_payment', 'confirmed')
    and b.starts_at between p_from and p_to
$$;

-- ---------- bookings ----------
create or replace function public.book_class(p_teacher uuid, p_starts timestamptz, p_duration int, p_subject text)
returns public.bookings language plpgsql security definer
set search_path = public, private, pg_temp
as $$
declare
  uid uuid := private.require_user();
  t public.teachers;
  minor boolean := private.is_minor(uid);
  smin int := private.ist_min(p_starts);
  wd int := private.ist_weekday(p_starts);
  b public.bookings;
begin
  if (select role from public.profiles where id = uid) <> 'student' then raise exception 'NOT_ALLOWED'; end if;
  select * into t from public.teachers where id = p_teacher;
  if t.id is null or not t.is_listed then raise exception 'NOT_FOUND'; end if;
  if minor and not t.can_teach_minors then raise exception 'TEACHER_NOT_CLEARED_FOR_MINORS'; end if;
  if exists (select 1 from public.threads where student_id = uid and teacher_id = p_teacher and blocked_by is not null) then raise exception 'BLOCKED'; end if;
  if p_duration not in (30, 60) then raise exception 'BAD_DURATION'; end if;
  if extract(second from p_starts) <> 0 or smin % 30 <> 0 then raise exception 'NOT_AVAILABLE'; end if;
  if minor and (smin < 7 * 60 or smin + p_duration > 21 * 60) then raise exception 'OUTSIDE_MINOR_HOURS'; end if;
  if p_starts < now() + interval '60 minutes' then raise exception 'TOO_SOON'; end if;
  if not exists (select 1 from public.availability a where a.teacher_id = p_teacher and a.weekday = wd
                 and a.start_min <= smin and a.end_min >= smin + p_duration) then
    raise exception 'NOT_AVAILABLE';
  end if;
  if (select count(*) from public.bookings x where x.teacher_id = p_teacher
      and private.ist_date(x.starts_at) = private.ist_date(p_starts)
      and x.status in ('pending_parent', 'awaiting_payment', 'confirmed')) >= t.max_per_day then
    raise exception 'DAILY_LIMIT';
  end if;
  begin
    insert into public.bookings (student_id, teacher_id, subject, starts_at, duration_min, price, status, student_is_minor, block_start, block_end)
    values (uid, p_teacher, p_subject, p_starts, p_duration,
            case when p_duration = 60 then t.price_60 else t.price_30 end,
            (case when minor then 'pending_parent' else 'awaiting_payment' end)::public.booking_status, minor,
            p_starts - interval '10 minutes', p_starts + make_interval(mins => p_duration + 10))
    returning * into b;
  exception when exclusion_violation then
    raise exception 'SLOT_TAKEN';
  end;
  insert into public.threads (student_id, teacher_id) values (uid, p_teacher) on conflict do nothing;
  return b;
end $$;

create or replace function public.month_spend(p_student uuid) returns integer language sql stable security definer
set search_path = public, private, pg_temp
as $$
  select coalesce(sum(price - coalesce(refund, 0)), 0)::int from public.bookings
  where student_id = p_student and status in ('confirmed', 'completed', 'awaiting_payment')
    and date_trunc('month', starts_at at time zone 'Asia/Kolkata') = date_trunc('month', now() at time zone 'Asia/Kolkata')
    and (auth.uid() = p_student or private.is_guardian(auth.uid(), p_student))
$$;

create or replace function public.respond_as_parent(p_booking uuid, p_approve boolean)
returns public.bookings language plpgsql security definer
set search_path = public, private, pg_temp
as $$
declare uid uuid := private.require_user(); b public.bookings; lim int;
begin
  select * into b from public.bookings where id = p_booking for update;
  if b.id is null or not private.is_guardian(uid, b.student_id) or b.status <> 'pending_parent' then raise exception 'NOT_ALLOWED'; end if;
  if p_approve then
    select monthly_limit into lim from public.guardians where parent_id = uid and student_id = b.student_id;
    if public.month_spend(b.student_id) + b.price > lim then raise exception 'OVER_LIMIT'; end if;
    update public.bookings set status = 'awaiting_payment' where id = p_booking returning * into b;
  else
    update public.bookings set status = 'declined', cancelled_by = 'parent' where id = p_booking returning * into b;
  end if;
  return b;
end $$;

-- Who may pay: the adult student themselves, or a linked parent for a minor.
create or replace function private.can_pay(uid uuid, b public.bookings) returns boolean language sql stable
as $$ select case when b.student_is_minor then private.is_guardian(uid, b.student_id) else b.student_id = uid end $$;

-- Demo payments only work when private.settings.demo_payments = 'true' (test projects).
create or replace function public.demo_pay(p_booking uuid) returns public.bookings language plpgsql security definer
set search_path = public, private, pg_temp
as $$
declare uid uuid := private.require_user(); b public.bookings;
begin
  if coalesce((select value from private.settings where key = 'demo_payments'), 'false') <> 'true' then raise exception 'PAYMENTS_NOT_CONFIGURED'; end if;
  select * into b from public.bookings where id = p_booking for update;
  if b.id is null or b.status <> 'awaiting_payment' or not private.can_pay(uid, b) then raise exception 'NOT_ALLOWED'; end if;
  insert into public.payments (booking_id, payer_id, provider, amount, status) values (b.id, uid, 'demo', b.price, 'paid');
  update public.bookings set status = 'confirmed' where id = b.id returning * into b;
  return b;
end $$;

-- Called by the payments edge function (service role) before opening Razorpay checkout.
create or replace function public.prepare_payment(p_booking uuid, p_payer uuid, p_order_id text)
returns public.payments language plpgsql security definer
set search_path = public, private, pg_temp
as $$
declare b public.bookings; p public.payments;
begin
  select * into b from public.bookings where id = p_booking;
  if b.id is null or b.status <> 'awaiting_payment' or not private.can_pay(p_payer, b) then raise exception 'NOT_ALLOWED'; end if;
  insert into public.payments (booking_id, payer_id, provider, provider_order_id, amount, status)
    values (b.id, p_payer, 'razorpay', p_order_id, b.price, 'created') returning * into p;
  return p;
end $$;

-- Called by the Razorpay webhook (service role) after the signature is verified.
create or replace function public.confirm_payment(p_order_id text, p_payment_id text, p_amount int)
returns void language plpgsql security definer
set search_path = public, private, pg_temp
as $$
declare p public.payments;
begin
  select * into p from public.payments where provider_order_id = p_order_id for update;
  if p.id is null then raise exception 'NOT_FOUND'; end if;
  if p.status = 'paid' then return; end if; -- webhooks can arrive twice
  if p_amount <> p.amount then raise exception 'AMOUNT_MISMATCH'; end if;
  update public.payments set status = 'paid', provider_payment_id = p_payment_id where id = p.id;
  update public.bookings set status = 'confirmed' where id = p.booking_id and status = 'awaiting_payment';
end $$;

create or replace function public.payment_status(p_booking uuid) returns text language sql stable security definer
set search_path = public, private, pg_temp
as $$ select status::text from public.bookings b where b.id = p_booking
      and (b.student_id = auth.uid() or b.teacher_id = auth.uid() or private.is_guardian(auth.uid(), b.student_id)) $$;

create or replace function public.cancel_booking(p_booking uuid) returns public.bookings language plpgsql security definer
set search_path = public, private, pg_temp
as $$
declare
  uid uuid := private.require_user(); b public.bookings; who text;
  mins numeric; v_refund int; v_kept int; v_teacher int;
begin
  select * into b from public.bookings where id = p_booking for update;
  if b.id is null then raise exception 'NOT_FOUND'; end if;
  who := case when uid = b.teacher_id then 'teacher' when uid = b.student_id then 'student'
              when private.is_guardian(uid, b.student_id) then 'parent' end;
  if who is null or b.status not in ('pending_parent', 'awaiting_payment', 'confirmed') then raise exception 'NOT_ALLOWED'; end if;
  if b.status = 'confirmed' then
    mins := extract(epoch from (b.starts_at - now())) / 60;
    if who = 'teacher' or mins >= 12 * 60 then
      v_refund := b.price; v_teacher := 0; v_kept := 0;
    else
      v_refund := round(b.price / 2.0); v_kept := b.price - v_refund; v_teacher := round(v_kept * 0.85);
    end if;
    update public.bookings set status = 'cancelled', cancelled_by = who, refund = v_refund,
      teacher_payout = v_teacher, platform_fee = v_kept - v_teacher where id = b.id returning * into b;
    update public.payments set status = 'refund_pending' where booking_id = b.id and status = 'paid' and v_refund > 0;
    if who = 'teacher' then update public.teachers set strikes = strikes + 1 where id = b.teacher_id; end if;
  else
    update public.bookings set status = 'cancelled', cancelled_by = who where id = b.id returning * into b;
  end if;
  return b;
end $$;

-- Run every 10 minutes by pg_cron: finished classes become completed and the 85% share is fixed.
create or replace function private.complete_finished_classes() returns int language sql security definer
set search_path = public, private, pg_temp
as $$
  with done as (
    update public.bookings set status = 'completed',
      teacher_payout = round(price * 0.85), platform_fee = price - round(price * 0.85)
    where status = 'confirmed' and starts_at + make_interval(mins => duration_min) < now()
    returning 1
  ) select count(*)::int from done
$$;

create or replace function public.rate_booking(p_booking uuid, p_stars int, p_tags text[], p_comment text)
returns void language plpgsql security definer
set search_path = public, private, pg_temp
as $$
declare uid uuid := private.require_user(); b public.bookings;
begin
  perform private.complete_finished_classes();
  select * into b from public.bookings where id = p_booking;
  if b.id is null or uid not in (b.student_id, b.teacher_id) then raise exception 'NOT_ALLOWED'; end if;
  if b.status <> 'completed' or now() > b.starts_at + interval '7 days' then raise exception 'CANNOT_RATE'; end if;
  begin
    insert into public.ratings (booking_id, rater_id, ratee_id, stars, tags, comment)
    values (b.id, uid, case when uid = b.student_id then b.teacher_id else b.student_id end, p_stars,
            coalesce(p_tags, '{}'), coalesce(left(trim(p_comment), 500), ''));
  exception when unique_violation then raise exception 'ALREADY_RATED';
  end;
end $$;

-- ---------- chat and safety ----------
create or replace function private.in_thread(uid uuid, th public.threads, allow_guardian boolean) returns boolean language sql stable
as $$ select uid in (th.student_id, th.teacher_id) or (allow_guardian and private.is_guardian(uid, th.student_id)) $$;

create or replace function public.send_message(p_thread uuid, p_body text) returns jsonb language plpgsql security definer
set search_path = public, private, pg_temp
as $$
declare uid uuid := private.require_user(); th public.threads; reason text; body text := trim(p_body);
begin
  select * into th from public.threads where id = p_thread;
  if th.id is null or not private.in_thread(uid, th, false) then raise exception 'NOT_ALLOWED'; end if;
  if th.blocked_by is not null then return jsonb_build_object('ok', false, 'reason', 'This chat is blocked'); end if;
  if body = '' then return jsonb_build_object('ok', false, 'reason', 'Empty message'); end if;
  reason := private.contact_reason(body);
  if reason is not null then
    insert into private.moderation_flags (sender_id, thread_id, reason, body) values (uid, p_thread, reason, left(body, 1000));
    return jsonb_build_object('ok', false, 'reason', reason);
  end if;
  insert into public.messages (thread_id, sender_id, body) values (p_thread, uid, left(body, 1000));
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.my_threads() returns setof jsonb language sql stable security definer
set search_path = public, private, pg_temp
as $$
  select jsonb_build_object(
    'id', th.id,
    'other_name', case when auth.uid() = th.teacher_id then sp.display_name else tp.display_name end,
    'other_role', case when auth.uid() = th.teacher_id then 'student' else 'teacher' end,
    'last_message', lm.body, 'last_at', lm.created_at,
    'next_booking_id', (select b.id from public.bookings b where b.student_id = th.student_id and b.teacher_id = th.teacher_id
                        and b.status = 'confirmed' and b.starts_at + make_interval(mins => b.duration_min) > now()
                        order by b.starts_at limit 1)
  )
  from public.threads th
  join public.profiles sp on sp.id = th.student_id
  join public.profiles tp on tp.id = th.teacher_id
  left join lateral (select m.body, m.created_at from public.messages m where m.thread_id = th.id order by m.created_at desc limit 1) lm on true
  where private.in_thread(auth.uid(), th, true)
  order by lm.created_at desc nulls last
$$;

create or replace function public.report_user(p_reason text, p_details text default '', p_thread uuid default null, p_booking uuid default null)
returns void language plpgsql security definer
set search_path = public, private, pg_temp
as $$
declare uid uuid := private.require_user(); th public.threads; b public.bookings; other uuid;
begin
  if p_thread is not null then
    select * into th from public.threads where id = p_thread;
    if th.id is null or not private.in_thread(uid, th, true) then raise exception 'NOT_ALLOWED'; end if;
    other := case when uid = th.teacher_id then th.student_id else th.teacher_id end;
  elsif p_booking is not null then
    select * into b from public.bookings where id = p_booking;
    if b.id is null or not (uid in (b.student_id, b.teacher_id) or private.is_guardian(uid, b.student_id)) then raise exception 'NOT_ALLOWED'; end if;
    other := case when uid = b.teacher_id then b.student_id else b.teacher_id end;
  end if;
  insert into public.reports (reporter_id, reported_id, thread_id, booking_id, reason, details)
  values (uid, other, p_thread, p_booking, p_reason, coalesce(p_details, ''));
end $$;

create or replace function public.block_thread(p_thread uuid) returns void language plpgsql security definer
set search_path = public, private, pg_temp
as $$
declare uid uuid := private.require_user(); th public.threads;
begin
  select * into th from public.threads where id = p_thread;
  if th.id is null or not private.in_thread(uid, th, true) then raise exception 'NOT_ALLOWED'; end if;
  update public.threads set blocked_by = uid where id = p_thread and blocked_by is null;
end $$;

-- ---------- teachers ----------
create or replace function public.submit_check(p_key text) returns public.teachers language plpgsql security definer
set search_path = public, private, pg_temp
as $$
declare uid uuid := private.require_user(); t public.teachers;
begin
  if p_key not in ('id_check', 'pan_check', 'qualification_check', 'demo_check', 'police_check') then raise exception 'BAD_CHECK'; end if;
  execute format('update public.teachers set %I = ''submitted'' where id = $1 and %I in (''todo'', ''rejected'') returning *', p_key, p_key)
    into t using uid;
  if t.id is null then select * into t from public.teachers where id = uid; end if;
  if t.id is null then raise exception 'NOT_ALLOWED'; end if;
  return t;
end $$;

create or replace function public.save_availability(p_slots jsonb) returns void language plpgsql security definer
set search_path = public, private, pg_temp
as $$
declare uid uuid := private.require_user();
begin
  if not exists (select 1 from public.teachers where id = uid) then raise exception 'NOT_ALLOWED'; end if;
  delete from public.availability where teacher_id = uid;
  insert into public.availability (teacher_id, weekday, start_min, end_min)
  select uid, (s->>'weekday')::smallint, (s->>'startMin')::smallint, (s->>'endMin')::smallint
  from jsonb_array_elements(coalesce(p_slots, '[]'::jsonb)) s;
end $$;

create or replace function public.earnings_this_week() returns jsonb language sql stable security definer
set search_path = public, private, pg_temp
as $$
  with wk as (select (date_trunc('week', now() at time zone 'Asia/Kolkata')) at time zone 'Asia/Kolkata' as start),
  rows as (
    select b.* from public.bookings b, wk where b.teacher_id = auth.uid() and b.starts_at >= wk.start
      and (b.status = 'completed' or (b.status = 'cancelled' and coalesce(b.teacher_payout, 0) > 0))
  )
  select jsonb_build_object(
    'week_start', (select start from wk),
    'classes', (select count(*) from rows where status = 'completed'),
    'fees', coalesce((select sum(price - coalesce(refund, 0)) from rows), 0),
    'payout', coalesce((select sum(teacher_payout) from rows), 0),
    'platform', coalesce((select sum(platform_fee) from rows), 0),
    'next_payout', (select start + interval '7 days 10 hours' from wk)
  )
$$;

create or replace function public.request_account_deletion() returns void language sql security definer
set search_path = public, private, pg_temp
as $$ update public.profiles set deletion_requested_at = now() where id = auth.uid() $$;

-- ---------- row-level security ----------
alter table public.profiles enable row level security;
alter table public.guardians enable row level security;
alter table public.teachers enable row level security;
alter table public.availability enable row level security;
alter table public.bookings enable row level security;
alter table public.payments enable row level security;
alter table public.threads enable row level security;
alter table public.messages enable row level security;
alter table public.ratings enable row level security;
alter table public.reports enable row level security;

create policy "aliases are public to signed-in users" on public.profiles for select to authenticated using (true);
create policy "edit own profile" on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
create policy "family links" on public.guardians for select to authenticated using (auth.uid() in (parent_id, student_id));
create policy "parents edit own settings" on public.guardians for update to authenticated using (parent_id = auth.uid()) with check (parent_id = auth.uid());
create policy "listed teachers are public" on public.teachers for select to authenticated using (is_listed or id = auth.uid());
create policy "teachers edit own listing" on public.teachers for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
create policy "availability is public" on public.availability for select to authenticated using (true);
create policy "own bookings" on public.bookings for select to authenticated
  using (auth.uid() in (student_id, teacher_id) or private.is_guardian(auth.uid(), student_id));
create policy "own payments" on public.payments for select to authenticated
  using (exists (select 1 from public.bookings b where b.id = booking_id
                 and (auth.uid() in (b.student_id, b.teacher_id) or private.is_guardian(auth.uid(), b.student_id))));
create policy "own threads" on public.threads for select to authenticated using (private.in_thread(auth.uid(), threads, true));
create policy "messages in own threads" on public.messages for select to authenticated
  using (exists (select 1 from public.threads th where th.id = thread_id and private.in_thread(auth.uid(), th, true)));
create policy "ratings I gave" on public.ratings for select to authenticated using (rater_id = auth.uid());
create policy "reports I made" on public.reports for select to authenticated using (reporter_id = auth.uid());

-- Writes go through the functions above. Only a few columns are directly editable.
revoke all on all tables in schema public from anon, authenticated;
grant select on all tables in schema public to authenticated;
grant update (display_name, languages, class_level) on public.profiles to authenticated;
grant update (subjects, classes, bio, price_60, price_30, max_per_day) on public.teachers to authenticated;
grant update (monthly_limit, new_teacher_alerts, weekly_summary) on public.guardians to authenticated;
grant usage on schema private to authenticated, service_role;
revoke all on all tables in schema private from authenticated, anon;
grant all on all tables in schema private to service_role;
grant all on all tables in schema public to service_role;

revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;
revoke execute on function public.confirm_payment(text, text, int) from authenticated;
revoke execute on function public.prepare_payment(uuid, uuid, text) from authenticated;
revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.is_minor(uuid), private.is_guardian(uuid, uuid), private.in_thread(uuid, public.threads, boolean),
  private.require_user(), private.ist_min(timestamptz), private.ist_weekday(timestamptz), private.ist_date(timestamptz),
  private.can_pay(uuid, public.bookings)
  to authenticated, service_role;

-- Live chat updates (Supabase Realtime respects the policies above).
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.messages, public.bookings;
  end if;
end $$;

-- Finish classes every 10 minutes when pg_cron is enabled (Dashboard › Database › Extensions).
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('complete-finished-classes', '*/10 * * * *', 'select private.complete_finished_classes()');
  end if;
end $$;
