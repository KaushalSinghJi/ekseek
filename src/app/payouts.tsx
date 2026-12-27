import { useState } from 'react';
import { View } from 'react-native';
import { api, friendlyError } from '../data';
import { Badge, Button, C, Card, Empty, ErrorNote, Field, KV, Loading, Note, Screen, T, useLoad } from '../ui/kit';
import { dayLabel, formatRupees } from '../ui/format';

export default function Payouts() {
  const { data, error, reload } = useLoad(() => api.payoutInfo());
  const [upi, setUpi] = useState('');
  const [editing, setEditing] = useState(false);
  const [err, setErr] = useState('');
  if (!data) return <Screen title="Payouts">{error ? <ErrorNote error={error} onRetry={reload} /> : <Loading />}</Screen>;
  const showForm = editing || !data.upiMasked;

  return (
    <Screen title="Payouts" subtitle="Your 85%, paid every week by UPI" onRefresh={reload}>
      <Card style={{ gap: 8 }}>
        <T v="h2">Where we send your money</T>
        {data.upiMasked && !editing ? (
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <T v="strong" style={{ fontSize: 16 }}>{data.upiMasked}</T>
            <Button kind="link" small title="Change" onPress={() => setEditing(true)} />
          </View>
        ) : null}
        {showForm ? (
          <>
            <Field label="Your UPI ID" value={upi} onChange={setUpi} autoCapitalize="none" keyboardType="email-address" placeholder="yourname@okhdfcbank" />
            <T v="muted">Use a UPI ID in your own name. It's stored privately and only the EkSeEk payouts team can see it, never students or parents.</T>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {editing ? <Button style={{ flex: 1 }} kind="secondary" small title="Cancel" onPress={() => { setEditing(false); setUpi(''); }} /> : null}
              <Button style={{ flex: 1 }} kind="safe" small title="Save UPI ID" disabled={!upi.includes('@')} onPress={async () => {
                setErr('');
                try { await api.setPayoutUpi(upi); setEditing(false); setUpi(''); await reload(); } catch (e) { setErr(friendlyError(e)); }
              }} />
            </View>
          </>
        ) : null}
        {err ? <Note tone="danger">{err}</Note> : null}
      </Card>
      {data.ready ? <Note tone="safe">{`${formatRupees(data.ready)} from finished weeks is in the next payout.`}</Note> : null}
      <T v="h2">History</T>
      {data.payouts.length ? (
        <Card style={{ gap: 6 }}>
          {data.payouts.map((p) => (
            <View key={p.id} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8, paddingVertical: 6, borderBottomWidth: 1, borderColor: C.line }}>
              <View style={{ flex: 1 }}>
                <T v="strong">{formatRupees(p.amount)} · {p.classes} classes</T>
                <T v="muted">Up to {p.periodEnd}{p.paidMs ? ` · paid ${dayLabel(p.paidMs)}` : ''}{p.reference ? ` · ref ${p.reference}` : ''}</T>
              </View>
              <Badge label={p.status === 'paid' ? 'Paid' : 'Sending'} tone={p.status === 'paid' ? 'safe' : 'warn'} />
            </View>
          ))}
        </Card>
      ) : <Empty title="No payouts yet" body="Payouts go out every Monday for the week before." />}
      <KV k="Your share" v="85% of each class fee" />
      <KV k="Late cancellations" v="You get 85% of the half the student pays" />
      {api.mode === 'demo' ? <Note>Demo mode doesn't send real payouts.</Note> : null}
    </Screen>
  );
}
