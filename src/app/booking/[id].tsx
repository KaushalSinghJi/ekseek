import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert, Platform, View } from 'react-native';
import { api, friendlyError, type CheckoutOrder } from '../../data';
import { cancellationOutcome, splitPayment } from '../../lib/rules';
import { useSession } from '../../session';
import { Avatar, Badge, Button, C, ErrorNote, KV, Loading, Note, Screen, T, useLoad, useNow } from '../../ui/kit';
import { formatRupees, STATUS_TEXT, whenLabel } from '../../ui/format';
import { RazorpayCheckout } from '../../ui/RazorpayCheckout';

function confirm(title: string, body: string): Promise<boolean> {
  if (Platform.OS === 'web') return Promise.resolve(window.confirm(`${title}\n\n${body}`));
  return new Promise((res) => Alert.alert(title, body, [{ text: 'Keep class', style: 'cancel', onPress: () => res(false) }, { text: 'Cancel class', style: 'destructive', onPress: () => res(true) }]));
}

export default function BookingScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { me } = useSession();
  const now = useNow();
  const { data: b, error, reload, setData } = useLoad(() => api.getBooking(id), [id]);
  const [order, setOrder] = useState<CheckoutOrder | null>(null);
  const [msg, setMsg] = useState('');
  if (!b || !me) return <Screen title="Class">{error ? <ErrorNote error={error} onRetry={reload} /> : <Loading />}</Screen>;

  const isTeacher = me.id === b.teacherId;
  const isParent = me.role === 'parent';
  const payer = b.studentIsMinor ? isParent : me.id === b.studentId;
  const split = splitPayment(b.price);
  const minsToStart = (b.startsMs - now) / 60_000;
  const joinable = b.status === 'confirmed' && minsToStart <= 15 && now <= b.startsMs + (b.durationMin + 15) * 60_000;
  const lateCancel = cancellationOutcome(b.price, minsToStart, isTeacher ? 'teacher' : 'student');
  const act = async (fn: () => Promise<unknown>) => { setMsg(''); try { await fn(); await reload(); } catch (e) { setMsg(friendlyError(e)); } };

  const pay = () => act(async () => {
    const r = await api.payForBooking(b.id);
    if (r.status === 'checkout') setOrder(r.order);
  });

  return (
    <Screen title={`${b.subject} class`} subtitle={STATUS_TEXT[b.status]}>
      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center', backgroundColor: '#fff', borderRadius: 16, padding: 14 }}>
        <Avatar name={isTeacher ? b.studentName : b.teacherName} />
        <View style={{ flex: 1 }}>
          <T v="strong" style={{ fontSize: 16 }}>{isTeacher ? `${b.studentName}${b.studentClass ? ' · Class ' + b.studentClass : ''}` : `${b.subject} with ${b.teacherName}`}</T>
          <T v="small">{whenLabel(b.startsMs, b.durationMin)} IST</T>
        </View>
        <Badge label={STATUS_TEXT[b.status]} tone={b.status === 'confirmed' ? 'safe' : b.status === 'completed' ? 'muted' : 'warn'} />
      </View>

      <View style={{ backgroundColor: '#fff', borderRadius: 16, padding: 14 }}>
        <KV k={`Class fee (${b.durationMin} min)`} v={formatRupees(b.price)} />
        <KV k="Booking fee" v="₹0" />
        <KV k="Total" v={formatRupees(b.price)} bold />
        <T v="muted" style={{ marginTop: 4 }}>{b.teacherName} receives {formatRupees(split.teacher)} (85%) after the class.</T>
        {b.refund ? <T v="muted">Refund: {formatRupees(b.refund)}</T> : null}
        {isTeacher && b.teacherPayout ? <T v="muted">Your payout: {formatRupees(b.teacherPayout)}</T> : null}
      </View>

      {b.status === 'pending_parent' && !isParent ? <Note>We've asked your parent to approve this class. The time is held for you until they answer.</Note> : null}
      {b.status === 'pending_parent' && isParent ? (
        <View style={{ gap: 8 }}>
          <Button title="Approve" onPress={() => act(() => api.respondAsParent(b.id, true))} />
          <Button kind="secondary" title="Decline" onPress={() => act(() => api.respondAsParent(b.id, false))} />
        </View>
      ) : null}

      {b.status === 'awaiting_payment' ? (
        payer ? (
          <View style={{ gap: 10 }}>
            <Note tone="safe">
              <View style={{ gap: 6 }}>
                <T v="strong" style={{ color: C.safeDark }}>Your money is held safely</T>
                <T v="small" style={{ color: C.safeDark }}>1. You pay now. EkSeEk holds it.</T>
                <T v="small" style={{ color: C.safeDark }}>2. The class happens in the app.</T>
                <T v="small" style={{ color: C.safeDark }}>3. Only then is the teacher paid. If they don't join, you get it all back.</T>
              </View>
            </Note>
            <Button title={`Pay ${formatRupees(b.price)}`} onPress={pay} />
            <T v="muted">UPI, cards and net banking through Razorpay. Never pay a teacher directly or by a UPI ID they send you.</T>
          </View>
        ) : <Note>{b.studentIsMinor ? 'Approved. Waiting for your parent to pay.' : 'Waiting for payment.'}</Note>
      ) : null}

      {b.status === 'confirmed' ? (
        <View style={{ gap: 8 }}>
          {!isParent ? <Button title={joinable || api.mode === 'demo' ? 'Join class' : `Join opens 15 min before (${whenLabel(b.startsMs)})`}
            disabled={!(joinable || api.mode === 'demo')}
            onPress={() => router.push({ pathname: '/class/[id]', params: { id: b.id } })} /> : <Note tone="safe">Booked and paid. You can read the chat any time, and the class is recorded.</Note>}
          {b.threadId && !isParent ? <Button kind="secondary" title="Message" onPress={() => router.push({ pathname: '/chat/[id]', params: { id: b.threadId } })} /> : null}
          {!isParent || b.studentIsMinor ? (
            <Button kind="link" title="Cancel class" onPress={async () => {
              const body = isTeacher ? 'The student gets a full refund, and this counts as a strike on your profile.'
                : lateCancel.refund === b.price ? `You'll get the full ${formatRupees(b.price)} back.`
                : `It's less than 12 hours away, so you'll get ${formatRupees(lateCancel.refund)} back (50%).`;
              if (await confirm('Cancel this class?', body)) act(async () => setData(await api.cancelBooking(b.id)));
            }} />
          ) : null}
        </View>
      ) : null}
      {b.status === 'pending_parent' || b.status === 'awaiting_payment' ? (
        !isTeacher ? <Button kind="link" title="Cancel request" onPress={() => act(async () => setData(await api.cancelBooking(b.id)))} /> : null
      ) : null}

      {b.status === 'completed' && !isParent ? (
        b.myRating ? <Note tone="safe">{`You rated this class ${b.myRating} star${b.myRating > 1 ? 's' : ''}. Thanks!`}</Note>
          : <Button title={isTeacher ? 'Rate this student' : 'Rate this class'} onPress={() => router.push({ pathname: '/rate/[id]', params: { id: b.id } })} />
      ) : null}

      {msg ? <Note tone="danger">{msg}</Note> : null}
      <RazorpayCheckout order={order} onDone={async (r) => {
        setOrder(null);
        if (r.ok) await act(() => api.verifyPayment(r.orderId, r.paymentId, r.signature));
        else setMsg(r.message);
      }} />
    </Screen>
  );
}
