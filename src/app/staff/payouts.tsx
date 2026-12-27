import { useState } from 'react';
import { View } from 'react-native';
import { api, friendlyError, type StaffPayouts } from '../../data';
import { Badge, Button, C, Card, Empty, ErrorNote, Field, KV, Loading, Note, Screen, T, useLoad } from '../../ui/kit';
import { dayLabel, formatRupees } from '../../ui/format';

function DueCard({ p, onDone }: { p: StaffPayouts['due'][number]; onDone: () => void }) {
  const [ref, setRef] = useState('');
  const [err, setErr] = useState('');
  return (
    <Card style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <T v="strong" style={{ fontSize: 16 }}>{p.name}</T>
        <T v="h2">{formatRupees(p.amount)}</T>
      </View>
      <KV k="UPI ID" v={p.upi} bold />
      <KV k="Classes" v={`${p.classes} · up to ${p.periodEnd}`} />
      <T v="small">Send this amount from EkSeEk's bank account to the UPI ID above, then enter the UPI reference number from your bank app.</T>
      <Field label="UPI reference (UTR)" value={ref} onChange={setRef} autoCapitalize="none" placeholder="e.g. 436712889012" />
      <Button kind="safe" small title="Mark as paid" disabled={ref.trim().length < 6} onPress={async () => {
        setErr('');
        try { await api.staff!.markPaid(p.id, ref); onDone(); } catch (e) { setErr(friendlyError(e)); }
      }} />
      {err ? <Note tone="danger">{err}</Note> : null}
    </Card>
  );
}

export default function StaffPayoutsScreen() {
  const staff = api.staff;
  const { data, error, reload } = useLoad(async () => (staff ? staff.payouts() : null));
  const [msg, setMsg] = useState('');
  if (!staff) return <Screen title="Payouts"><Note tone="warn">Only the EkSeEk team can open this.</Note></Screen>;
  if (!data) return <Screen title="Payouts">{error ? <ErrorNote error={error} onRetry={reload} /> : <Loading />}</Screen>;
  const readyTotal = data.ready.filter((r) => r.upi).reduce((a, r) => a + r.amount, 0);
  const noUpi = data.ready.filter((r) => !r.upi);

  return (
    <Screen title="Teacher payouts" subtitle="Weekly, for classes up to last Sunday" onRefresh={reload}>
      <T v="h2">Ready to prepare</T>
      {data.ready.length ? (
        <Card style={{ gap: 6 }}>
          {data.ready.map((r) => (
            <View key={r.teacherId} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <T style={{ flex: 1 }}>{r.name} · {r.classes} classes</T>
              {r.upi ? <T v="strong">{formatRupees(r.amount)}</T> : <Badge label="No UPI ID yet" tone="warn" />}
            </View>
          ))}
          {readyTotal ? (
            <Button kind="dark" title={`Prepare ${formatRupees(readyTotal)} in payouts`} onPress={async () => {
              setMsg('');
              try { const r = await staff.preparePayouts(); setMsg(`${r.count} payout${r.count === 1 ? '' : 's'} ready to send.`); await reload(); } catch (e) { setMsg(friendlyError(e)); }
            }} />
          ) : null}
          {noUpi.length ? <T v="muted">Teachers without a UPI ID are skipped until they add one in their app.</T> : null}
        </Card>
      ) : <Empty title="Nothing new to pay" body="Earnings from finished weeks will appear here every Monday." />}
      {msg ? <Note tone="safe">{msg}</Note> : null}

      <T v="h2">To send</T>
      {data.due.length ? data.due.map((p) => <DueCard key={p.id} p={p} onDone={reload} />) : <Empty title="No payouts waiting" />}

      <T v="h2">Paid recently</T>
      {data.paid.length ? (
        <Card style={{ gap: 6 }}>
          {data.paid.map((p) => (
            <View key={p.id} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8, paddingVertical: 4, borderBottomWidth: 1, borderColor: C.line }}>
              <View style={{ flex: 1 }}><T v="strong">{p.name}</T><T v="muted">{dayLabel(p.paidMs)} · {p.reference}</T></View>
              <T v="strong">{formatRupees(p.amount)}</T>
            </View>
          ))}
        </Card>
      ) : <Empty title="No payouts yet" />}
      <Note>Every payout is linked to the classes it covers, so no class is ever paid twice. Refunded classes are never included.</Note>
    </Screen>
  );
}
