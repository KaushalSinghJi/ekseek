import { useState } from 'react';
import { Linking, View } from 'react-native';
import { api, friendlyError, type CheckKey, type PendingTeacher } from '../../data';
import { Badge, Button, C, Card, Empty, ErrorNote, Field, Loading, Note, Screen, T, useLoad } from '../../ui/kit';
import { dayLabel } from '../../ui/format';

const NAMES: Record<CheckKey, string> = {
  id_check: 'Photo ID', pan_check: 'PAN', qualification_check: 'Qualifications', demo_check: 'Demo class', police_check: 'Police verification',
};
const GUIDE: Record<CheckKey, string> = {
  id_check: 'Name matches the account. If Aadhaar, the first 8 digits must be covered.',
  pan_check: 'Name matches the ID. Needed for payouts and tax.',
  qualification_check: 'Degree, B.Ed. or teaching certificate for the subjects they listed.',
  demo_check: 'Hold a 15-minute video demo. Approve if the explanation was clear and they were respectful.',
  police_check: 'Police clearance certificate, issued in the last 12 months. Required for students under 18.',
};

function CheckRow({ t, k, onDone }: { t: PendingTeacher; k: CheckKey; onDone: () => void }) {
  const staff = api.staff!;
  const [note, setNote] = useState('');
  const [rejecting, setRejecting] = useState(false);
  const [err, setErr] = useState('');
  const docs = t.docs.filter((d) => d.key === k);
  return (
    <View style={{ gap: 8, paddingTop: 10, borderTopWidth: 1, borderColor: C.line }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <T v="strong">{NAMES[k]}</T>
        <Badge label="Waiting" tone="warn" />
      </View>
      <T v="small">{GUIDE[k]}</T>
      {docs.map((d, i) => (
        <Button key={d.path} kind="secondary" small title={`Open document${docs.length > 1 ? ` ${i + 1}` : ''} · uploaded ${dayLabel(d.uploadedMs)}`} onPress={async () => {
          setErr('');
          try { await Linking.openURL(await staff.documentLink(t.teacherId, d.path)); } catch (e) { setErr(friendlyError(e)); }
        }} />
      ))}
      {k !== 'demo_check' && !docs.length ? <Note tone="warn">No file found for this check. Send it back and ask them to upload again.</Note> : null}
      {rejecting ? (
        <>
          <Field label="What should they fix? (the teacher sees this)" value={note} onChange={setNote} multiline placeholder="e.g. The photo is blurry. Please upload a clear scan." />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button style={{ flex: 1 }} kind="secondary" small title="Cancel" onPress={() => { setRejecting(false); setNote(''); }} />
            <Button style={{ flex: 1 }} kind="danger" small title="Send back" disabled={note.trim().length < 5} onPress={async () => {
              setErr('');
              try { await staff.reviewCheck(t.teacherId, k, false, note); onDone(); } catch (e) { setErr(friendlyError(e)); }
            }} />
          </View>
        </>
      ) : (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button style={{ flex: 1 }} kind="secondary" small title="Send back" onPress={() => setRejecting(true)} />
          <Button style={{ flex: 1 }} kind="safe" small title="Approve" onPress={async () => {
            setErr('');
            try { await staff.reviewCheck(t.teacherId, k, true); onDone(); } catch (e) { setErr(friendlyError(e)); }
          }} />
        </View>
      )}
      {err ? <Note tone="danger">{err}</Note> : null}
    </View>
  );
}

export default function StaffChecks() {
  const staff = api.staff;
  const { data, error, reload } = useLoad(async () => (staff ? staff.pendingChecks() : []));
  if (!staff) return <Screen title="Teacher checks"><Note tone="warn">Only the EkSeEk team can open this.</Note></Screen>;
  if (!data) return <Screen title="Teacher checks">{error ? <ErrorNote error={error} onRetry={reload} /> : <Loading />}</Screen>;
  return (
    <Screen title="Teacher checks" subtitle={`${data.length} teacher${data.length === 1 ? '' : 's'} waiting`} onRefresh={reload}>
      {data.length ? data.map((t) => (
        <Card key={t.teacherId} style={{ gap: 6 }}>
          <T v="h2">{t.name}</T>
          <T v="muted">{[t.subjects.join(', '), t.classes].filter(Boolean).join(' · ')} · joined {dayLabel(t.joinedMs)}</T>
          {t.bio ? <T v="small">{t.bio}</T> : null}
          <T v="small">
            Done: {(Object.keys(NAMES) as CheckKey[]).filter((k) => t.checks[k] === 'approved').map((k) => NAMES[k]).join(', ') || 'none yet'}
          </T>
          {(Object.keys(NAMES) as CheckKey[]).filter((k) => t.checks[k] === 'submitted').map((k) => (
            <CheckRow key={k} t={t} k={k} onDone={reload} />
          ))}
        </Card>
      )) : <Empty title="Nothing to review" body="New teacher documents will appear here." />}
      <Note>Teachers appear to students once ID, PAN, qualifications and the demo class are approved. Police verification also unlocks students under 18.</Note>
    </Screen>
  );
}
