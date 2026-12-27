import * as DocumentPicker from 'expo-document-picker';
import { useState } from 'react';
import { View } from 'react-native';
import { api, friendlyError, type CheckKey, type CheckState } from '../data';
import { Button, C, ErrorNote, Loading, Note, Screen, T, useLoad } from '../ui/kit';

const STEPS: { key: CheckKey; title: string; detail: string; action: string; doc: boolean }[] = [
  { key: 'id_check', title: 'Photo ID', detail: 'Upload Aadhaar with the first 8 digits covered, a PAN card, passport or driving licence. We never store a full Aadhaar number.', action: 'Upload ID', doc: true },
  { key: 'pan_check', title: 'PAN for payouts', detail: 'Needed to send your weekly earnings to your bank and for tax records.', action: 'Upload PAN card', doc: true },
  { key: 'qualification_check', title: 'Qualifications', detail: 'Upload your degree, B.Ed. or teaching certificate.', action: 'Upload certificate', doc: true },
  { key: 'demo_check', title: '15-minute demo class', detail: 'Teach one topic to our reviewer by video. We will message you a time.', action: 'Request demo class', doc: false },
  { key: 'police_check', title: 'Police verification', detail: 'Required to teach students under 18. Upload your police clearance certificate (PCC).', action: 'Upload police certificate', doc: true },
];
const STATE_TEXT: Record<CheckState, string> = { todo: 'To do', submitted: 'Under review', approved: 'Done', rejected: 'Needs a fix' };

export default function Verify() {
  const { data: checks, error, reload, setData } = useLoad(() => api.myChecks());
  const { data: notes } = useLoad(() => api.checkNotes(), [checks]);
  const [err, setErr] = useState('');
  if (!checks) return <Screen title="Verification">{error ? <ErrorNote error={error} onRetry={reload} /> : <Loading />}</Screen>;
  const done = Object.values(checks).filter((v) => v === 'approved').length;

  return (
    <Screen title="Get verified" subtitle={`${done} of 5 done`} onRefresh={reload}>
      <T>Parents choose verified teachers. Your documents are stored privately in India, only our review team can open them, and they are never shown to students.</T>
      <View style={{ height: 8, borderRadius: 4, backgroundColor: C.line }}><View style={{ width: `${(done / 5) * 100}%`, height: 8, borderRadius: 4, backgroundColor: C.safe }} /></View>
      {STEPS.map((s, i) => {
        const st = checks[s.key];
        const can = st === 'todo' || st === 'rejected';
        return (
          <View key={s.key} style={{ backgroundColor: '#fff', borderRadius: 14, padding: 14, gap: 6, borderWidth: can ? 2 : 1.5, borderColor: st === 'approved' ? C.line : can ? C.safe : C.line }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <T v="strong">{i + 1}. {s.title}</T>
              <T v="small" style={{ fontWeight: '700', color: st === 'approved' ? C.safe : st === 'rejected' ? C.danger : st === 'submitted' ? C.accentDark : C.muted }}>{STATE_TEXT[st]}</T>
            </View>
            <T v="small">{s.detail}</T>
            {st === 'rejected' && notes?.[s.key] ? <Note tone="warn">{`From the review team: ${notes[s.key]}`}</Note> : null}
            {can ? (
              <Button kind="safe" small title={s.action} onPress={async () => {
                setErr('');
                try {
                  let doc: { uri: string; name: string; mimeType?: string } | undefined;
                  if (s.doc && api.mode === 'live') {
                    const r = await DocumentPicker.getDocumentAsync({ type: ['image/*', 'application/pdf'], copyToCacheDirectory: true });
                    if (r.canceled || !r.assets?.[0]) return;
                    const a = r.assets[0];
                    if ((a.size ?? 0) > 10 * 1024 * 1024) { setErr('Please choose a file under 10 MB.'); return; }
                    doc = { uri: a.uri, name: a.name, mimeType: a.mimeType };
                  }
                  setData(await api.submitCheck(s.key, doc));
                } catch (e) { setErr(friendlyError(e)); }
              }} />
            ) : null}
          </View>
        );
      })}
      {err ? <Note tone="danger">{err}</Note> : null}
      {api.mode === 'demo' ? <Note>Demo mode approves each step straight away. In the live app our review team checks each document, usually within 2 working days.</Note> : null}
    </Screen>
  );
}
