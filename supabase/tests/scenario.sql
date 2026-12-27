-- End-to-end checks of the rules and the privacy model. Run on a fresh database after the migrations:
--   psql -f tests/supabase_stub.sql -f migrations/*.sql -f tests/scenario.sql
\set ON_ERROR_STOP 1
create schema t;
create function t.act(uid uuid) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', coalesce(uid::text, ''), false); end $$;
create function t.expect_error(stmt text, needle text) returns void language plpgsql as $$
begin
  begin execute stmt; exception when others then
    if position(needle in sqlerrm) = 0 then raise exception 'expected % but got: %', needle, sqlerrm; end if;
    return;
  end;
  raise exception 'expected error % from: %', needle, stmt;
end $$;
create function t.ok(cond boolean, what text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FAILED: %', what; end if; raise notice 'ok - %', what; end $$;
grant usage on schema t to authenticated; grant execute on all functions in schema t to authenticated;

-- people
insert into auth.users values
 ('00000000-0000-0000-0000-00000000000a', '+919800000001', null),  -- minor student
 ('00000000-0000-0000-0000-00000000000b', '+919800000002', null),  -- adult student
 ('00000000-0000-0000-0000-00000000000c', '+919800000003', null),  -- parent
 ('00000000-0000-0000-0000-00000000000d', '+919800000004', null),  -- teacher, fully verified
 ('00000000-0000-0000-0000-00000000000e', '+919800000005', null),  -- teacher without police verification
 ('00000000-0000-0000-0000-00000000000f', '+919800000006', null);  -- stranger
create temp table ids as select
 '00000000-0000-0000-0000-00000000000a'::uuid s, '00000000-0000-0000-0000-00000000000b'::uuid a,
 '00000000-0000-0000-0000-00000000000c'::uuid p, '00000000-0000-0000-0000-00000000000d'::uuid tch,
 '00000000-0000-0000-0000-00000000000e'::uuid t2, '00000000-0000-0000-0000-00000000000f'::uuid x,
 -- next Monday, 6 pm IST
 ((date_trunc('week', now() at time zone 'Asia/Kolkata') + interval '7 days 18 hours') at time zone 'Asia/Kolkata') mon6;
grant select on ids to authenticated;

set role authenticated;
select t.act(s) from ids; select complete_signup('student', 'Aarav', '2011-03-14', 10::smallint, '{Hindi,English}');
select t.act(a) from ids; select complete_signup('student', 'Neha', '2005-08-02', 12::smallint, '{English}');
select t.act(p) from ids; select complete_signup('parent', 'Meera');
select t.act(tch) from ids; select complete_signup('teacher', 'Priya S.', null, null, '{Hindi,English}', '{Maths}');
select save_availability('[{"weekday":0,"startMin":1020,"endMin":1320}]');
select t.act(t2) from ids; select complete_signup('teacher', 'Ananya R.', null, null, '{English}', '{English}');
select save_availability('[{"weekday":0,"startMin":1020,"endMin":1320}]');
select t.act(x) from ids; select complete_signup('student', 'Stranger', '2000-01-01', null, '{}');
select t.ok((select is_minor from (select (my_status()->>'is_minor')::boolean is_minor) q) = false, 'adult is not a minor');
reset role;

-- review team approves the checks
update public.teachers set id_check = 'approved', pan_check = 'approved', qualification_check = 'approved', demo_check = 'approved', police_check = 'approved' where id = (select tch from ids);
update public.teachers set id_check = 'approved', pan_check = 'approved', qualification_check = 'approved', demo_check = 'approved' where id = (select t2 from ids);

set role authenticated;
-- privacy
select t.act(s) from ids;
select t.expect_error('select * from private.contacts', 'permission denied');
select t.expect_error('select * from private.students', 'permission denied');
select t.expect_error($$insert into public.bookings (student_id, teacher_id, subject, starts_at, duration_min, price, status, student_is_minor, block_start, block_end)
  values (auth.uid(), (select tch from ids), 'x', now(), 60, 1, 'confirmed', false, now(), now())$$, 'permission denied');
select t.expect_error($$update public.teachers set police_check = 'approved' where id = auth.uid()$$, 'permission denied');
select t.ok((select (my_status()->>'is_minor')::boolean), 'Aarav is a minor');
select t.ok((select count(*) from list_teachers()) = 1, 'minor sees only police-verified teachers');
select t.act(a) from ids;
select t.ok((select count(*) from list_teachers()) = 2, 'adult sees both listed teachers');

-- booking rules
select t.act(s) from ids;
select t.expect_error(format('select book_class(%L, %L, 60, %L)', t2, mon6, 'English'), 'TEACHER_NOT_CLEARED_FOR_MINORS') from ids;
select t.expect_error(format('select book_class(%L, %L, 60, %L)', tch, mon6 + interval '150 minutes', 'Maths'), 'OUTSIDE_MINOR_HOURS') from ids;
select t.expect_error(format('select book_class(%L, %L, 60, %L)', tch, mon6 - interval '3 hours', 'Maths'), 'NOT_AVAILABLE') from ids;
select t.ok((select (book_class(tch, mon6, 60, 'Maths')).status = 'pending_parent' from ids), 'minor booking waits for parent');
select t.act(a) from ids;
select t.expect_error(format('select book_class(%L, %L, 60, %L)', tch, mon6, 'Maths'), 'SLOT_TAKEN') from ids;
select t.expect_error(format('select book_class(%L, %L, 60, %L)', tch, mon6 + interval '1 hour', 'Maths'), 'SLOT_TAKEN') from ids;
select t.ok((select (book_class(tch, mon6 + interval '90 minutes', 30, 'Maths')).status = 'awaiting_payment' from ids), 'adult books 7:30 pm trial, pays herself');
select t.ok((select count(*) from teacher_busy((select tch from ids), now(), now() + interval '30 days')) = 2, 'busy times visible without names');
select t.act(x) from ids;
select t.ok((select count(*) from public.bookings) = 0, 'stranger sees no bookings');

-- parent approval and payment
select t.act(s) from ids;
create temp table code as select my_link_code() c; grant select on code to authenticated;
select t.act(p) from ids;
select t.expect_error($$select link_child('ZZZZZZ')$$, 'CODE_NOT_FOUND');
select link_child((select c from code));
select t.ok((select count(*) from public.bookings) = 1, 'parent sees child booking');
select t.ok((select (respond_as_parent(b.id, true)).status = 'awaiting_payment' from public.bookings b), 'parent approves');
select t.expect_error(format('select demo_pay(%L)', (select id from public.bookings limit 1)), 'PAYMENTS_NOT_CONFIGURED');
reset role; update private.settings set value = 'true' where key = 'demo_payments'; set role authenticated;
select t.act(s) from ids;
select t.expect_error(format('select demo_pay(%L)', (select id from public.bookings where student_is_minor limit 1)), 'NOT_ALLOWED');
select t.act(p) from ids;
select t.ok((select (demo_pay(b.id)).status = 'confirmed' from public.bookings b), 'parent pays, class confirmed');
select t.ok(month_spend((select s from ids)) = (select case when date_trunc('month', mon6 at time zone 'Asia/Kolkata') = date_trunc('month', now() at time zone 'Asia/Kolkata') then 45000 else 0 end from ids), 'month spend counts the class in the month it happens');

-- chat filter, server side
select t.act(s) from ids;
create temp table th as select id from public.threads limit 1; grant select on th to authenticated;
select t.ok((select (send_message(id, 'call me on 98765 43210')->>'ok')::boolean = false from th), 'phone number blocked');
select t.ok((select send_message(id, 'nine eight seven six five four three two one zero')->>'reason' from th) = 'A phone number', 'spelled number blocked');
select t.ok((select send_message(id, 'pay me at priya@okhdfcbank')->>'reason' from th) = 'A UPI ID', 'UPI blocked');
select t.ok((select send_message(id, 'add me on whatsapp')->>'ok' from th) = 'false', 'whatsapp blocked');
select t.ok((select send_message(id, 'Can we do chapter 4 questions 1 to 12?')->>'ok' from th) = 'true', 'normal message sent');
select t.expect_error($$insert into public.messages (thread_id, sender_id, body) select id, auth.uid(), '9876543210' from th$$, 'permission denied');
select t.act(p) from ids;
select t.ok((select count(*) from public.messages) = 1, 'parent can read the chat');
select t.expect_error($$select send_message((select id from th), 'hello')$$, 'NOT_ALLOWED');
select t.act(x) from ids;
select t.ok((select count(*) from public.messages) = 0, 'stranger cannot read the chat');
reset role;
select t.ok((select count(*) from private.moderation_flags) = 4, 'blocked attempts logged for the safety team');
set role authenticated;

-- class finishes, payout fixed, double-blind ratings
select t.act(s) from ids;
select t.expect_error(format('select rate_booking(%L, 5, %L, %L)', (select id from public.bookings limit 1), '{}', ''), 'CANNOT_RATE');
reset role;
update public.bookings set starts_at = now() - interval '2 hours', block_start = now() - interval '130 minutes', block_end = now() - interval '50 minutes' where student_is_minor;
set role authenticated;
select t.act(s) from ids;
select rate_booking((select id from public.bookings where student_is_minor), 5, '{Patient}', 'Very clear');
select t.expect_error(format('select rate_booking(%L, 4, %L, %L)', (select id from public.bookings where student_is_minor), '{}', ''), 'ALREADY_RATED');
select t.ok((select status = 'completed' and teacher_payout = 38250 and platform_fee = 6750 from public.bookings where student_is_minor), '85/15 split fixed');
select t.ok((select (get_teacher(tch)->>'rating_count')::int = 0 from ids), 'rating hidden until teacher rates too');
select t.act(tch) from ids;
select rate_booking((select id from public.bookings where student_is_minor), 5, '{Prepared}', '');
select t.act(s) from ids;
select t.ok((select (get_teacher(tch)->>'rating_count')::int = 1 from ids), 'rating revealed once both rated');
select t.ok((select get_teacher(tch)->'rating' = 'null'::jsonb from ids), 'no average shown before 5 ratings');

-- late cancellation by student: 50% refund, teacher gets 85% of the rest
select t.act(a) from ids;
select demo_pay(id) from public.bookings where student_id = auth.uid();
reset role;
update public.bookings set starts_at = now() + interval '2 hours', block_start = now() + interval '110 minutes', block_end = now() + interval '160 minutes' where not student_is_minor;
set role authenticated;
select t.act(a) from ids;
select t.ok((select c.refund = 7450 and c.teacher_payout = 6333 and c.platform_fee = 1117 from public.bookings b, lateral cancel_booking(b.id) c where b.student_id = auth.uid()), 'late cancel splits 50/50, then 85/15');

-- earnings
select t.act(tch) from ids;
select t.ok((select (earnings_this_week()->>'payout')::int >= 38250 + 6333 or (select (date_trunc('week', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata') > now() - interval '2 hours')), 'earnings include completed and late-cancelled classes');
reset role;
\echo ALL SCENARIO CHECKS PASSED

-- The server filter agrees with the app filter (src/lib/lib.test.ts uses the same lists).
select t.ok(bool_and(private.contact_reason(m) is not null), 'server blocks every disguised contact') from unnest(array[
  'call me 9876543210', '98765 43210', '+91-98765-43210', 'nine eight seven six five four three two one zero', '९८७६५४३२१०',
  'mail me at priya.s@gmail.com', 'priya dot s at gmail dot com', 'pay on priya@okhdfcbank', 'add me on whatsapp',
  'msg me on insta', 'send your number', 'join www.example.com', 'nau aath saat chhe paanch char teen ek']) m;
select t.ok(bool_and(private.contact_reason(m) is null), 'server allows normal study chat') from unnest(array[
  'Please do questions 4 to 12 from chapter 3', 'x² − 5x + 6 = 0 so x = 2 or 3', 'See you on 21/12 at 6 pm',
  'The answer is 3.14159', 'Can we do ek aur sawaal?', 'I scored 45 out of 50!']) m;
\echo FILTER CHECKS PASSED

-- server helpers
select t.ok(not has_function_privilege('authenticated', 'public.call_numbers(uuid, uuid)', 'execute'), 'app users cannot fetch phone numbers');
select t.ok(not has_function_privilege('authenticated', 'public.confirm_payment(text, text, int)', 'execute'), 'app users cannot mark payments paid');
select t.expect_error(format('select call_numbers(%L, %L)', (select id from public.threads limit 1), (select s from ids)), 'CALL_WINDOW');
select private.review_check((select t2 from ids), 'police_check', 'approved', 'reviewer@eksek.in');
select t.ok((select can_teach_minors from public.teachers where id = (select t2 from ids)), 'review team can clear a teacher for minors');
\echo SERVER HELPER CHECKS PASSED
