import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { api, friendlyError, type Booking, type Child } from '../data';
import { useSession } from '../session';
import { Badge, Button, C, Card, ErrorNote, Loading, Note, Screen, T, Toggle, useLoad } from '../ui/kit';
import { formatRupees, whenLabel } from '../ui/format';
import { TabBar } from '../ui/TabBar';

function LinkChild({ onLinked }: { onLinked: (c: Child) => void }) {
  const [code, setCode] = useState('');
  const [err, setErr] = useState('');
  return (
    <Card style={{ gap: 10 }}>
      <T v="h2">Link your child's account</T>
      <T v="small">Ask your child to open Account in their EkSeEk app and read you their 6-letter family code.</T>
      <TextInput accessibilityLabel="Family code" value={code} onChangeText={(v) => setCode(v.toUpperCase())} autoCapitalize="characters" maxLength={6} placeholder="AARV42" placeholderTextColor="#6B7185"
        style={{ height: 52, fontSize: 20, letterSpacing: 6, textAlign: 'center', borderRadius: 14, borderWidth: 1.5, borderColor: C.line, color: C.ink }} />
      <Button title="Link account" disabled={code.length !== 6} onPress={async () => { setErr(''); try { onLinked(await api.linkChild(code)); setCode(''); } catch (e) { setErr(friendlyError(e)); } }} />
      {err ? <Note tone="danger">{err}</Note> : null}
    </Card>
  );
}

export default function Parent() {
  const router = useRouter();
  const { me } = useSession();
  const [msg, setMsg] = useState('');
  const [info, setInfo] = useState('');
  const { data, error, loading, reload, setData } = useLoad(async () => {
    const [children, bookings, settings] = await Promise.all([api.children(), api.myBookings(), api.parentSettings()]);
    const spend = await Promise.all(children.map((c) => api.monthSpend(c.id)));
    return { children, bookings, settings, spend };
  });
  if (!data) return <Screen back={false} title="Family" bottom={<TabBar role="parent" />}>{error ? <ErrorNote error={error} onRetry={reload} /> : <Loading />}</Screen>;

  const { children, bookings, settings, spend } = data;
  const pending = bookings.filter((b) => b.status === 'pending_parent');
  const toPay = bookings.filter((b) => b.status === 'awaiting_payment');
  const recent = bookings.filter((b) => b.status === 'completed').slice(-3).reverse();
  const act = async (fn: () => Promise<unknown>) => { setMsg(''); try { await fn(); await reload(); } catch (e) { setMsg(friendlyError(e)); } };

  const approval = (b: Booking) => (
    <View key={b.id} style={{ backgroundColor: '#fff', borderRadius: 18, borderWidth: 2, borderColor: C.accent, padding: 16, gap: 8 }}>
      <T v="label">NEEDS YOUR OK</T>
      <T v="strong" style={{ fontSize: 16 }}>{b.studentName} wants a {b.subject} class</T>
      <T v="small">with {b.teacherName} · {whenLabel(b.startsMs, b.durationMin)} · {formatRupees(b.price)}</T>
      <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}><Badge label="ID verified" /><Badge label="Police verified" /></View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button kind="secondary" small style={{ flex: 1 }} title="Decline" onPress={() => act(() => api.respondAsParent(b.id, false))} />
        <Button small style={{ flex: 1 }} title="Approve and pay" onPress={() => act(async () => {
          await api.respondAsParent(b.id, true);
          router.push({ pathname: '/booking/[id]', params: { id: b.id } });
        })} />
      </View>
    </View>
  );

  return (
    <Screen back={false} onRefresh={reload} bottom={<TabBar role="parent" />}>
      {me?.suspended ? <Note tone="danger">Your account is paused while the EkSeEk team looks into a report, so booking and messaging are off. Write to support@eksek.in if you think this is a mistake.</Note> : null}
      <View>
        <T v="muted">Namaste{me ? ', ' + me.displayName : ''}</T>
        <T v="h1">{children.length === 1 ? `${children[0].displayName}'s learning` : 'Your family'}</T>
        <T v="muted">You see every booking, chat and class for your children</T>
      </View>
      {loading ? <Loading /> : null}
      {children.length === 0 ? <LinkChild onLinked={() => reload()} /> : null}
      {msg ? <Note tone="danger">{msg}</Note> : null}
      {info ? <Note tone="safe">{info}</Note> : null}
      {pending.map(approval)}
      {toPay.map((b) => (
        <Card key={b.id} onPress={() => router.push({ pathname: '/booking/[id]', params: { id: b.id } })}>
          <T v="strong">Approved, waiting for payment</T>
          <T v="small">{b.subject} with {b.teacherName} · {whenLabel(b.startsMs)} · {formatRupees(b.price)}</T>
          <Text style={{ color: C.accent, fontWeight: '700', marginTop: 6 }}>Pay now ›</Text>
        </Card>
      ))}
      {children.map((c, i) => (
        <Card key={c.id} style={{ borderWidth: 0 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <T v="strong">{c.displayName}'s spending this month</T>
            <T v="small">{formatRupees(spend[i])} of {formatRupees(c.monthlyLimit)}</T>
          </View>
          <View style={{ height: 8, borderRadius: 4, backgroundColor: C.soft, marginTop: 8 }}>
            <View style={{ height: 8, borderRadius: 4, backgroundColor: C.ink, width: `${Math.min(100, (spend[i] / Math.max(1, c.monthlyLimit)) * 100)}%` }} />
          </View>
        </Card>
      ))}
      {recent.length ? <T v="h2">Recent classes</T> : null}
      {recent.map((b) => (
        <Card key={b.id} style={{ borderWidth: 0 }}>
          <T v="strong">{b.subject} · {b.teacherName}</T>
          <T v="muted">{whenLabel(b.startsMs, b.durationMin)}</T>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
            <Button kind="secondary" small style={{ flex: 1 }} title="Read chat" onPress={() => router.push({ pathname: '/chat/[id]', params: { id: b.threadId } })} />
            <Button kind="secondary" small style={{ flex: 1 }} title="Ask for recording" onPress={() => act(async () => {
              await api.report({ bookingId: b.id, reason: 'other', details: 'Parent requests the class recording' });
              setInfo('Request sent. Our safety team will get back to you about this recording.');
            })} />
          </View>
        </Card>
      ))}
      <T v="h2">Safety controls</T>
      <View style={{ backgroundColor: '#fff', borderRadius: 14, paddingHorizontal: 14 }}>
        <Toggle label="Approve every booking (always on for under-18s)" value onChange={() => {}} disabled />
        <Toggle label="Alert me when a new teacher is booked" value={settings.newTeacherAlerts} onChange={(v) => act(async () => setData({ ...data, settings: await api.updateParentSettings({ newTeacherAlerts: v }) }))} />
        <Toggle label="Weekly progress summary" value={settings.weeklySummary} onChange={(v) => act(async () => setData({ ...data, settings: await api.updateParentSettings({ weeklySummary: v }) }))} />
      </View>
      <Note>Classes for under-18s can only run between 7 am and 9 pm. Recordings are kept for 90 days.</Note>
      {children.length > 0 ? <LinkChild onLinked={() => reload()} /> : null}
    </Screen>
  );
}
