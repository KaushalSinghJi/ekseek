// Video classes on 100ms. POST {bookingId} -> {mode:"live", url} for the student or teacher of a confirmed class,
// from 15 minutes before it starts until 15 minutes after it ends. Recording is set on the 100ms template.
// Secrets: HMS_ACCESS_KEY, HMS_SECRET, HMS_TEMPLATE_ID, HMS_SUBDOMAIN (e.g. "eksek" for eksek.app.100ms.live),
//          HMS_TEACHER_ROLE (default "host"), HMS_STUDENT_ROLE (default "guest")
import { admin, handle, hmacHex, HttpError, json, requireUser } from '../_shared/util.ts';

const ACCESS = Deno.env.get('HMS_ACCESS_KEY') ?? '';
const SECRET = Deno.env.get('HMS_SECRET') ?? '';
const TEMPLATE = Deno.env.get('HMS_TEMPLATE_ID') ?? '';
const SUBDOMAIN = Deno.env.get('HMS_SUBDOMAIN') ?? '';
const ROLES: Record<string, string> = {
  teacher: Deno.env.get('HMS_TEACHER_ROLE') ?? 'host',
  student: Deno.env.get('HMS_STUDENT_ROLE') ?? 'guest',
};

function b64url(s: string) { return btoa(s).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_'); }
function hexToB64url(hex: string) {
  const bytes = hex.match(/../g)!.map((h) => parseInt(h, 16));
  return btoa(String.fromCharCode(...bytes)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
}

/** 100ms management token: an HS256 JWT signed with the app secret, valid for 10 minutes. */
async function managementToken(): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = b64url(JSON.stringify({ access_key: ACCESS, type: 'management', version: 2, iat: now, nbf: now, exp: now + 600, jti: crypto.randomUUID() }));
  return `${header}.${payload}.${hexToB64url(await hmacHex(SECRET, `${header}.${payload}`))}`;
}

async function hms(path: string, body?: unknown) {
  const res = await fetch(`https://api.100ms.live/v2/${path}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${await managementToken()}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) { console.error(path, await res.text()); throw new HttpError(502, 'VIDEO_PROVIDER_ERROR'); }
  return res.json();
}

Deno.serve(handle(async (req) => {
  const user = await requireUser(req);
  const { bookingId } = await req.json();
  const { data: access, error } = await admin().rpc('class_access', { p_booking: bookingId, p_user: user.id });
  if (error) throw error;
  if (!ACCESS || !SECRET || !TEMPLATE || !SUBDOMAIN) return json({ mode: 'demo' });
  // Creating a room with an existing name returns that room, so both people land in the same one.
  const room = await hms('rooms', { name: `eksek-${bookingId}`, template_id: TEMPLATE, region: 'in', description: 'EkSeEk class' });
  const codes = await hms(`room-codes/room/${room.id}`);
  const code = (codes.data ?? []).find((c: { role: string; enabled: boolean }) => c.role === ROLES[access.role] && c.enabled !== false);
  if (!code) throw new HttpError(500, 'ROLE_NOT_IN_TEMPLATE');
  const url = `https://${SUBDOMAIN}.app.100ms.live/meeting/${code.code}?name=${encodeURIComponent(access.name)}`;
  return json({ mode: 'live', url });
}));
