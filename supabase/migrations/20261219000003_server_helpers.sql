-- Helpers used only by the server (edge functions run with the service role) and by the review team.

-- Phone numbers for a masked call, only inside the call window of a confirmed class.
create or replace function public.call_numbers(p_thread uuid, p_caller uuid) returns jsonb language plpgsql stable security definer
set search_path = public, private, pg_temp
as $$
declare th public.threads; b public.bookings; other uuid;
begin
  select * into th from public.threads where id = p_thread;
  if th.id is null or p_caller not in (th.student_id, th.teacher_id) or th.blocked_by is not null then raise exception 'NOT_ALLOWED'; end if;
  select * into b from public.bookings
   where student_id = th.student_id and teacher_id = th.teacher_id and status = 'confirmed'
     and now() between starts_at - interval '15 minutes' and starts_at + make_interval(mins => duration_min + 15)
   order by starts_at limit 1;
  if b.id is null then raise exception 'CALL_WINDOW'; end if;
  other := case when p_caller = th.teacher_id then th.student_id else th.teacher_id end;
  return jsonb_build_object(
    'from', (select phone from private.contacts where user_id = p_caller),
    'to', (select phone from private.contacts where user_id = other),
    'seconds_left', greatest(60, extract(epoch from (b.starts_at + make_interval(mins => b.duration_min + 15) - now()))::int)
  );
end $$;

-- Who may join the video room for a booking, and as which role.
create or replace function public.class_access(p_booking uuid, p_user uuid) returns jsonb language plpgsql stable security definer
set search_path = public, private, pg_temp
as $$
declare b public.bookings;
begin
  select * into b from public.bookings where id = p_booking;
  if b.id is null or p_user not in (b.student_id, b.teacher_id) then raise exception 'NOT_ALLOWED'; end if;
  if b.status <> 'confirmed' then raise exception 'NOT_CONFIRMED'; end if;
  if now() < b.starts_at - interval '15 minutes' or now() > b.starts_at + make_interval(mins => b.duration_min + 15) then
    raise exception 'CLASS_WINDOW';
  end if;
  return jsonb_build_object('role', case when p_user = b.teacher_id then 'teacher' else 'student' end,
                            'name', (select display_name from public.profiles where id = p_user));
end $$;

-- Review team: approve or reject a teacher's check (run from the SQL editor, logged).
create or replace function private.review_check(p_teacher uuid, p_key text, p_state public.check_state, p_staff_email text)
returns void language plpgsql security definer
set search_path = public, private, pg_temp
as $$
begin
  if p_key not in ('id_check', 'pan_check', 'qualification_check', 'demo_check', 'police_check') then raise exception 'BAD_CHECK'; end if;
  execute format('update public.teachers set %I = $1 where id = $2', p_key) using p_state, p_teacher;
  insert into private.staff_access_log (staff_email, subject_id, what, why) values (p_staff_email, p_teacher, 'review ' || p_key, p_state::text);
end $$;

revoke execute on function public.call_numbers(uuid, uuid), public.class_access(uuid, uuid) from public, anon, authenticated;
grant execute on function public.call_numbers(uuid, uuid), public.class_access(uuid, uuid) to service_role;
revoke execute on function private.review_check(uuid, text, public.check_state, text) from public, anon, authenticated;

-- Private storage for verification documents: a teacher can upload into their own folder,
-- nobody can read them from the app, and only the review team (service role) can open them.
do $$ begin
  if exists (select 1 from pg_namespace where nspname = 'storage') then
    insert into storage.buckets (id, name, public) values ('verification-docs', 'verification-docs', false) on conflict do nothing;
    execute $p$create policy "teachers upload own documents" on storage.objects for insert to authenticated
      with check (bucket_id = 'verification-docs' and (storage.foldername(name))[1] = auth.uid()::text)$p$;
  end if;
end $$;
