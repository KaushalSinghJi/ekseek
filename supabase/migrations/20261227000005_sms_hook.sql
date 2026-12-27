-- Placeholder "Send SMS" auth hook, attached in Authentication > Auth Hooks.
-- It lets phone sign-in be switched on before an SMS provider (with TRAI DLT approval) is ready:
-- test phone numbers set under Authentication > Providers > Phone sign in with their fixed codes,
-- and every other number gets SMS_NOT_CONFIGURED. The code is never stored or logged.
-- When the SMS provider is ready, delete the hook in the dashboard and connect the provider instead.
create or replace function public.send_sms_hook(event jsonb) returns jsonb
language plpgsql set search_path = '' as $$
begin
  return jsonb_build_object('error', jsonb_build_object('http_code', 503, 'message', 'SMS_NOT_CONFIGURED'));
end $$;
revoke all on function public.send_sms_hook(jsonb) from public, anon, authenticated;
grant execute on function public.send_sms_hook(jsonb) to supabase_auth_admin;

-- Finish classes every 10 minutes so they can be rated and teachers get paid.
do $$ begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('complete-finished-classes', '*/10 * * * *', 'select private.complete_finished_classes()');
  end if;
end $$;
