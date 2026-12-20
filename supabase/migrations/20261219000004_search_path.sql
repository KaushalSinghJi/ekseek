-- Pin search_path on helper functions (Supabase security advisor 0011).
alter function private.ist_min(timestamptz) set search_path = '';
alter function private.ist_weekday(timestamptz) set search_path = '';
alter function private.ist_date(timestamptz) set search_path = '';
alter function private.require_user() set search_path = '';
alter function private.contact_reason(text) set search_path = '';
alter function private.in_thread(uuid, public.threads, boolean) set search_path = '';
alter function private.can_pay(uuid, public.bookings) set search_path = '';
