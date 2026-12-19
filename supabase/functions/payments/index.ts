// Razorpay payments.
//   POST {action:"create", bookingId}            -> creates an order for the payer (student, or parent for a minor)
//   POST {action:"verify", orderId, paymentId, signature} -> checks the checkout signature and confirms the class
//   POST from Razorpay with X-Razorpay-Signature  -> webhook backup for payment.captured
// Secrets: RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET
// Deploy with --no-verify-jwt so Razorpay's webhook can reach it; user calls are verified in code.
import { admin, handle, hmacHex, HttpError, json, requireUser, safeEqual } from '../_shared/util.ts';

const KEY_ID = Deno.env.get('RAZORPAY_KEY_ID') ?? '';
const KEY_SECRET = Deno.env.get('RAZORPAY_KEY_SECRET') ?? '';
const WEBHOOK_SECRET = Deno.env.get('RAZORPAY_WEBHOOK_SECRET') ?? '';

Deno.serve(handle(async (req) => {
  const raw = await req.text();
  const webhookSig = req.headers.get('X-Razorpay-Signature');
  if (webhookSig) {
    if (!WEBHOOK_SECRET || !safeEqual(await hmacHex(WEBHOOK_SECRET, raw), webhookSig)) throw new HttpError(401, 'BAD_SIGNATURE');
    const event = JSON.parse(raw);
    if (event.event === 'payment.captured' || event.event === 'order.paid') {
      const p = event.payload.payment.entity;
      const { error } = await admin().rpc('confirm_payment', { p_order_id: p.order_id, p_payment_id: p.id, p_amount: p.amount });
      if (error && !/NOT_FOUND/.test(error.message)) throw error;
    }
    return json({ ok: true });
  }

  if (!KEY_ID || !KEY_SECRET) throw new HttpError(503, 'PAYMENTS_NOT_CONFIGURED');
  const user = await requireUser(req);
  const body = JSON.parse(raw || '{}');

  if (body.action === 'create') {
    const db = admin();
    const { data: booking, error } = await db.from('bookings').select('id, price, subject, status').eq('id', body.bookingId).single();
    if (error || !booking) throw new HttpError(404, 'NOT_FOUND');
    if (booking.status !== 'awaiting_payment') throw new HttpError(400, 'NOT_ALLOWED');
    const res = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Basic ' + btoa(`${KEY_ID}:${KEY_SECRET}`) },
      body: JSON.stringify({ amount: booking.price, currency: 'INR', receipt: booking.id, notes: { booking_id: booking.id } }),
    });
    if (!res.ok) { console.error(await res.text()); throw new HttpError(502, 'PAYMENT_PROVIDER_ERROR'); }
    const order = await res.json();
    const { error: prepErr } = await db.rpc('prepare_payment', { p_booking: booking.id, p_payer: user.id, p_order_id: order.id });
    if (prepErr) throw prepErr;
    return json({ orderId: order.id, keyId: KEY_ID, amount: booking.price, description: `${booking.subject} class` });
  }

  if (body.action === 'verify') {
    const expected = await hmacHex(KEY_SECRET, `${body.orderId}|${body.paymentId}`);
    if (!safeEqual(expected, String(body.signature ?? ''))) throw new HttpError(400, 'BAD_SIGNATURE');
    const db = admin();
    const { data: pay } = await db.from('payments').select('amount, payer_id').eq('provider_order_id', body.orderId).single();
    if (!pay || pay.payer_id !== user.id) throw new HttpError(403, 'NOT_ALLOWED');
    const { error } = await db.rpc('confirm_payment', { p_order_id: body.orderId, p_payment_id: body.paymentId, p_amount: pay.amount });
    if (error) throw error;
    return json({ ok: true });
  }

  throw new HttpError(400, 'BAD_REQUEST');
}));
