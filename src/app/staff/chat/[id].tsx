import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { api, friendlyError, type StaffThread } from '../../../data';
import { Button, C, Field, Note, Screen, T } from '../../../ui/kit';
import { dayLabel, timeLabel } from '../../../ui/format';

export default function StaffChat() {
  const { id, why: suggested } = useLocalSearchParams<{ id: string; why?: string }>();
  const [why, setWhy] = useState(suggested ?? '');
  const [data, setData] = useState<StaffThread | null>(null);
  const [err, setErr] = useState('');
  if (!api.staff) return <Screen title="Chat"><Note tone="warn">Only the EkSeEk team can open this.</Note></Screen>;

  if (!data) {
    return (
      <Screen title="Read a chat" subtitle="Logged with your reason">
        <Note>Private chats are only opened to look into a report or a safety alert. Your name, the time and this reason are recorded.</Note>
        <Field label="Why are you opening this chat?" value={why} onChange={setWhy} multiline />
        <Button kind="dark" title="Open chat" disabled={why.trim().length < 5} onPress={async () => {
          setErr('');
          try { setData(await api.staff!.thread(id, why)); } catch (e) { setErr(friendlyError(e)); }
        }} />
        {err ? <Note tone="danger">{err}</Note> : null}
      </Screen>
    );
  }

  const name = (sid: string) => (sid === data.teacher.id ? `${data.teacher.name} (teacher)` : sid === data.student.id ? `${data.student.name} (student)` : 'Parent');
  return (
    <Screen title={`${data.student.name} ↔ ${data.teacher.name}`} subtitle={`${data.items.length} messages · read-only`}>
      {data.items.map((m) => (
        <View key={m.id} style={{ backgroundColor: m.blocked ? C.dangerTint : '#fff', borderRadius: 12, padding: 12, gap: 4, borderWidth: 1, borderColor: m.blocked ? C.danger : C.line }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <T v="strong">{name(m.senderId)}</T>
            <T v="muted">{dayLabel(m.createdMs)} {timeLabel(m.createdMs)}</T>
          </View>
          <T>{m.body}</T>
          {m.blocked ? <T v="small" style={{ color: C.danger, fontWeight: '700' }}>Blocked before delivery · {m.reason} (digits hidden)</T> : null}
        </View>
      ))}
      {!data.items.length ? <Note>No messages in this chat.</Note> : null}
    </Screen>
  );
}
