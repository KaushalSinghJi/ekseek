import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { api, friendlyError, type ReportAction, type StaffFlag, type StaffReport } from '../../data';
import { Badge, Button, C, Card, Chip, Empty, ErrorNote, Field, Loading, Note, Screen, T, useLoad } from '../../ui/kit';
import { dayLabel, timeLabel } from '../../ui/format';

const REASON: Record<string, string> = {
  contact_request: 'Asked for contact details', uncomfortable: 'Made them uncomfortable', off_platform_payment: 'Asked to pay outside EkSeEk',
  no_show: "Didn't turn up", other: 'Something else',
};
const ACTIONS: { key: ReportAction; label: string; help: string }[] = [
  { key: 'dismiss', label: 'Dismiss', help: 'Nothing wrong happened.' },
  { key: 'warn', label: 'Warn', help: 'Note it on record. Message them yourself if needed.' },
  { key: 'strike', label: 'Strike', help: 'Teachers: 3 strikes pause the account automatically.' },
  { key: 'suspend', label: 'Pause account', help: 'Hidden from search; cannot book, message or call until restored.' },
];

function ReportCard({ r, onDone }: { r: StaffReport; onDone: () => void }) {
  const router = useRouter();
  const [action, setAction] = useState<ReportAction | null>(null);
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');
  const urgent = r.reason === 'uncomfortable' || (r.reportedRole === 'teacher' && r.reporterRole !== 'teacher');
  return (
    <Card style={{ gap: 8, borderColor: urgent ? C.danger : C.line, borderWidth: urgent ? 2 : 1.5 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
        <T v="strong" style={{ flex: 1 }}>{REASON[r.reason] ?? r.reason}</T>
        <T v="muted">{dayLabel(r.createdMs)} {timeLabel(r.createdMs)}</T>
      </View>
      <T v="small">{r.reporterName} ({r.reporterRole}) reported {r.reportedName ? `${r.reportedName} (${r.reportedRole})` : 'a class'}</T>
      {r.details ? <Note>{r.details}</Note> : null}
      {r.reportedId ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {r.reportedSuspended ? <Badge label="Paused" tone="warn" /> : null}
          <Badge label={`${r.reportedReportCount} report${r.reportedReportCount === 1 ? '' : 's'} in total`} tone={r.reportedReportCount > 1 ? 'warn' : 'muted'} />
          {r.reportedRole === 'teacher' ? <Badge label={`${r.reportedStrikes} strike${r.reportedStrikes === 1 ? '' : 's'}`} tone={r.reportedStrikes ? 'warn' : 'muted'} /> : null}
          {r.reportedFlags30d ? <Badge label={`${r.reportedFlags30d} blocked messages in 30 days`} tone="warn" /> : null}
        </View>
      ) : null}
      {r.threadId ? <Button kind="secondary" small title="Read the chat" onPress={() => router.push({ pathname: '/staff/chat/[id]', params: { id: r.threadId!, why: `Report ${r.id.slice(0, 8)}: ${REASON[r.reason] ?? r.reason}` } })} /> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {ACTIONS.filter((a) => r.reportedId || a.key === 'dismiss' || a.key === 'warn').map((a) => (
          <Chip key={a.key} label={a.label} on={action === a.key} onPress={() => setAction(action === a.key ? null : a.key)} />
        ))}
      </View>
      {action ? (
        <>
          <T v="muted">{ACTIONS.find((a) => a.key === action)!.help}</T>
          <Field label="Your note (kept on record)" value={note} onChange={setNote} multiline placeholder="What you found and why you chose this" />
          <Button kind={action === 'suspend' || action === 'strike' ? 'danger' : 'dark'} small title={`${ACTIONS.find((a) => a.key === action)!.label} and close`} disabled={note.trim().length < 5} onPress={async () => {
            setErr('');
            try { await api.staff!.resolveReport(r.id, action, note); onDone(); } catch (e) { setErr(friendlyError(e)); }
          }} />
        </>
      ) : null}
      {err ? <Note tone="danger">{err}</Note> : null}
    </Card>
  );
}

function FlagCard({ f, onDone }: { f: StaffFlag; onDone: () => void }) {
  const router = useRouter();
  const [pausing, setPausing] = useState(false);
  const [reason, setReason] = useState('');
  const [err, setErr] = useState('');
  return (
    <Card style={{ gap: 6, borderColor: f.count30d >= 3 ? C.accent : C.line }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
        <T v="strong" style={{ flex: 1 }}>{f.senderName} ({f.senderRole})</T>
        <Badge label={`${f.count30d} in 30 days`} tone={f.count30d >= 3 ? 'warn' : 'muted'} />
      </View>
      <T v="small">Tried to share: {f.reasons.join(', ')} · last {dayLabel(f.lastMs)} {timeLabel(f.lastMs)}</T>
      <Note>{`“${f.lastBody}”`}</Note>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button style={{ flex: 1 }} kind="secondary" small title="Read the chat" onPress={() => router.push({ pathname: '/staff/chat/[id]', params: { id: f.threadId, why: `Blocked contact sharing by ${f.senderName}` } })} />
        {f.suspended ? <Badge label="Paused" tone="warn" /> : <Button style={{ flex: 1 }} kind="secondary" small title="Pause account" onPress={() => setPausing(!pausing)} />}
      </View>
      {pausing ? (
        <>
          <Field label="Why (kept on record)" value={reason} onChange={setReason} multiline />
          <Button kind="danger" small title="Pause this account" disabled={reason.trim().length < 5} onPress={async () => {
            setErr('');
            try { await api.staff!.suspend(f.senderId, reason); onDone(); } catch (e) { setErr(friendlyError(e)); }
          }} />
        </>
      ) : null}
      {err ? <Note tone="danger">{err}</Note> : null}
    </Card>
  );
}

export default function StaffSafety() {
  const staff = api.staff;
  const { data, error, reload } = useLoad(async () => (staff ? { reports: await staff.reports(), flags: await staff.flags() } : null));
  if (!staff) return <Screen title="Safety"><Note tone="warn">Only the EkSeEk team can open this.</Note></Screen>;
  if (!data) return <Screen title="Safety">{error ? <ErrorNote error={error} onRetry={reload} /> : <Loading />}</Screen>;
  return (
    <Screen title="Safety" subtitle={`${data.reports.length} open report${data.reports.length === 1 ? '' : 's'}`} onRefresh={reload}>
      <Note tone="danger">If a child may be in danger, call 112 now. For child sexual abuse, report to the police or the NCPCR (POCSO e-Box) — this is required by law, not optional.</Note>
      <T v="h2">Reports</T>
      {data.reports.length ? data.reports.map((r) => <ReportCard key={r.id} r={r} onDone={reload} />) : <Empty title="No open reports" />}
      <T v="h2">Blocked contact sharing · 30 days</T>
      {data.flags.length ? data.flags.map((f) => <FlagCard key={f.senderId} f={f} onDone={reload} />) : <Empty title="No blocked messages" />}
    </Screen>
  );
}
