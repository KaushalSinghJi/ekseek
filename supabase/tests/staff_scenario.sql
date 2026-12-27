-- Staff console checks. Runs after tests/scenario.sql on the same database.
\set ON_ERROR_STOP 1
insert into auth.users values ('00000000-0000-0000-0000-000000000099', '+919800000099', null);
create temp table st as select '00000000-0000-0000-0000-000000000099'::uuid id;
grant select on st to authenticated;
-- Ananya's police check was approved directly in the earlier test; start it again.
update public.teachers set police_check = 'todo' where id = (select t2 from ids);

set role authenticated;
select t.act(id) from st; select complete_signup('parent', 'EkSeEk Team');
select t.ok(not is_staff(), 'ordinary user is not staff');
select t.expect_error('select staff_overview()', 'NOT_STAFF');
select t.expect_error('select staff_payouts()', 'NOT_STAFF');
select t.expect_error('select * from private.staff', 'permission denied');
select t.expect_error($$insert into private.staff (user_id) values (auth.uid())$$, 'permission denied');
reset role;
insert into private.staff (user_id, note) select id, 'Founder' from st;
set role authenticated;
select t.act(id) from st;
select t.ok(is_staff() and (my_status()->>'is_staff')::boolean, 'staff can see they are staff');
select t.ok((staff_overview()->>'listed_teachers')::int = 2, 'overview counts listed teachers');

-- verification review
select t.act(t2) from ids; select submit_check('police_check');
select t.act(id) from st;
select t.ok(jsonb_array_length(staff_pending_checks()) = 1, 'submitted check waits for review');
select t.expect_error(format('select staff_review_check(%L, %L, false, %L)', t2, 'police_check', ''), 'NOTE_REQUIRED') from ids;
select staff_review_check(t2, 'police_check', false, 'Certificate photo is blurry, please upload a clear scan') from ids;
select t.act(t2) from ids;
select t.ok(my_check_notes()->>'police_check' like 'Certificate photo%', 'teacher sees why a check was sent back');
select t.ok((select police_check = 'rejected' from public.teachers where id = auth.uid()), 'check is marked for a fix');
select submit_check('police_check');
select t.act(id) from st;
select staff_review_check(t2, 'police_check', true) from ids;
select t.expect_error(format('select staff_review_check(%L, %L, true)', t2, 'police_check'), 'NOT_SUBMITTED') from ids;
select t.act(t2) from ids;
select t.ok((select can_teach_minors from public.teachers where id = auth.uid()) and my_check_notes() = '{}'::jsonb, 'approved check clears the note and unlocks minors');

-- reports, strikes and suspension
select t.act(a) from ids;
select report_user('uncomfortable', 'Asked for my number', (select id from public.threads where student_id = auth.uid() limit 1));
select t.act(id) from st;
select t.ok(jsonb_array_length(staff_reports()) >= 1, 'report reaches the team');
select t.expect_error(format('select staff_resolve_report(%L, %L, %L)', (select (staff_reports()->0->>'id')), 'strike', ''), 'NOTE_REQUIRED');
select staff_resolve_report((staff_reports()->0->>'id')::uuid, 'strike', 'Asked student for phone number');
select t.ok((select strikes = 1 from public.teachers where id = (select tch from ids)), 'strike recorded');
select t.ok(jsonb_array_length(staff_reports()) = 0, 'report closed');
select t.act(a) from ids;
select report_user('contact_request', 'Again asked to talk on WhatsApp', (select id from public.threads where student_id = auth.uid() limit 1));
select t.act(id) from st;
select staff_resolve_report((staff_reports()->0->>'id')::uuid, 'suspend', 'Repeated contact requests');
select t.act(tch) from ids;
select t.ok((my_status()->>'suspended')::boolean, 'teacher knows they are suspended');
select t.expect_error($$select save_availability('[]')$$, 'SUSPENDED');
select t.act(a) from ids;
select t.ok((select count(*) from list_teachers() x where x->>'id' = (select tch::text from ids)) = 0, 'suspended teacher is hidden from search');
select t.act(id) from st;
select t.expect_error(format('select staff_restore(%L, %L)', tch, 'ok'), 'REASON_REQUIRED') from ids;
select staff_restore(tch, 'Appeal accepted after call') from ids;
select t.act(a) from ids;
select t.ok((select count(*) from list_teachers() x where x->>'id' = (select tch::text from ids)) = 1, 'restored teacher is listed again');

-- blocked messages and reading a chat
select t.act(id) from st;
select t.ok(jsonb_array_length(staff_flags()) >= 1, 'blocked attempts reach the team');
select t.ok(staff_flags()->0->>'last_body' !~ '[0-9]', 'blocked text is shown with digits hidden');
select t.expect_error(format('select staff_thread(%L, %L)', (select id from public.threads limit 1), 'x'), 'REASON_REQUIRED');
select t.ok(jsonb_array_length(staff_thread((staff_flags()->0->>'thread_id')::uuid, 'Report review')->'blocked') >= 1, 'team sees blocked attempts in the chat');
reset role;
select t.ok((select count(*) from private.staff_access_log where staff_email like 'staff:%' and what like 'read chat%') >= 2, 'reading a chat is logged');
-- finished classes move into last week so they can be paid
update public.bookings set starts_at = starts_at - interval '14 days', block_start = block_start - interval '14 days', block_end = block_end - interval '14 days'
 where teacher_id = (select tch from ids) and status in ('completed', 'cancelled');
set role authenticated;

-- payouts
select t.act(tch) from ids;
select t.ok((my_payouts()->>'ready')::int > 0 and my_payouts()->>'upi' is null, 'teacher sees earnings ready to pay');
select t.expect_error($$select set_payout_upi('not a upi')$$, 'BAD_UPI');
select t.ok(set_payout_upi('Priya.S@okhdfcbank') = 'pr•••@okhdfcbank', 'UPI saved and shown masked');
select t.act(a) from ids;
select t.expect_error($$select set_payout_upi('neha@okaxis')$$, 'NOT_ALLOWED');
select t.expect_error('select staff_prepare_payouts()', 'NOT_STAFF');
select t.act(id) from st;
select t.ok((select bool_or(x->>'upi' = 'priya.s@okhdfcbank') from jsonb_array_elements(staff_payouts()->'ready') x), 'team sees full UPI to pay');
select t.ok((staff_prepare_payouts()->>'count')::int = 1, 'payout prepared');
select t.ok((staff_prepare_payouts()->>'count')::int = 0, 'the same classes are never paid twice');
select t.expect_error(format('select staff_mark_paid(%L, %L)', staff_payouts()->'due'->0->>'id', '123'), 'REFERENCE_REQUIRED');
select staff_mark_paid((staff_payouts()->'due'->0->>'id')::uuid, 'UPI-436712889012');
select t.ok(jsonb_array_length(staff_payouts()->'due') = 0 and jsonb_array_length(staff_payouts()->'paid') = 1, 'payout marked paid');
select t.act(tch) from ids;
select t.ok(my_payouts()->'payouts'->0->>'status' = 'paid' and (my_payouts()->>'ready')::int = 0, 'teacher sees the payout as paid');
reset role;
\echo STAFF CHECKS PASSED
