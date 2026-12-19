// Masked calling through Exotel. POST {threadId}: Exotel rings the caller first, then connects them to the
// other person. Both see only the EkSeEk ExoPhone. Allowed only around a confirmed class.
// Secrets: EXOTEL_SID, EXOTEL_API_KEY, EXOTEL_API_TOKEN, EXOTEL_CALLER_ID (your ExoPhone),
//          EXOTEL_HOST (default api.exotel.com; use api.in.exotel.com for the Mumbai cluster)
import { admin, handle, HttpError, json, requireUser } from '../_shared/util.ts';

const SID = Deno.env.get('EXOTEL_SID') ?? '';
const KEY = Deno.env.get('EXOTEL_API_KEY') ?? '';
const TOKEN = Deno.env.get('EXOTEL_API_TOKEN') ?? '';
const CALLER_ID = Deno.env.get('EXOTEL_CALLER_ID') ?? '';
const HOST = Deno.env.get('EXOTEL_HOST') ?? 'api.exotel.com';

Deno.serve(handle(async (req) => {
  const user = await requireUser(req);
  const { threadId } = await req.json();
  const { data: nums, error } = await admin().rpc('call_numbers', { p_thread: threadId, p_caller: user.id });
  if (error) throw error;
  if (!SID || !KEY || !TOKEN || !CALLER_ID) throw new HttpError(503, 'CALLS_NOT_CONFIGURED');
  if (!nums.from || !nums.to) throw new HttpError(400, 'NO_PHONE_ON_FILE');
  const form = new URLSearchParams({
    From: nums.from, To: nums.to, CallerId: CALLER_ID,
    TimeLimit: String(Math.min(nums.seconds_left, 5400)), Record: 'false',
  });
  const res = await fetch(`https://${HOST}/v1/Accounts/${SID}/Calls/connect`, {
    method: 'POST',
    headers: { Authorization: 'Basic ' + btoa(`${KEY}:${TOKEN}`), 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form,
  });
  if (!res.ok) { console.error(await res.text()); throw new HttpError(502, 'CALL_PROVIDER_ERROR'); }
  return json({ ok: true, message: 'Your phone will ring in a moment. Neither of you will see the other’s number.' });
}));
