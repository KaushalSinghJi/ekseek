import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, Pressable, Text, TextInput, View } from 'react-native';
import { api, friendlyError, type Message, type ReportReason } from '../../data';
import { checkMessage } from '../../lib/contactFilter';
import { useSession } from '../../session';
import { Button, C, Loading, Note, Screen, Sheet, T, useLoad } from '../../ui/kit';
import { dayLabel, timeLabel } from '../../ui/format';

const REASONS: { key: ReportReason; label: string }[] = [
  { key: 'contact_request', label: 'Asked for my number or to chat elsewhere' },
  { key: 'uncomfortable', label: 'Made me uncomfortable' },
  { key: 'off_platform_payment', label: 'Asked to be paid outside the app' },
  { key: 'no_show', label: "Didn't turn up for class" },
  { key: 'other', label: 'Something else' },
];

export default function Chat() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { me } = useSession();
  const [text, setText] = useState('');
  const [msgs, setMsgs] = useState<Message[]>([]);
  const [sheet, setSheet] = useState<null | 'call' | 'report' | 'done'>(null);
  const [notice, setNotice] = useState('');
  const [info, setInfo] = useState('');
  const [serverBlock, setServerBlock] = useState('');
  const list = useRef<FlatList<Message>>(null);
  const { data: thread } = useLoad(async () => (await api.threads()).find((t) => t.id === id) ?? null, [id]);
  const { loading } = useLoad(async () => { const m = await api.messages(id); setMsgs(m); return m; }, [id]);
  useEffect(() => api.onMessage(id, (m) => setMsgs((prev) => (prev.some((x) => x.id === m.id) ? prev : [...prev, m]))), [id]);

  const readOnly = me?.role === 'parent';
  const local = checkMessage(text);
  const blockedReason = local.blocked ? local.reason : '';
  const canSend = !readOnly && text.trim().length > 0 && !local.blocked;

  return (
    <Screen scroll={false} title={thread?.otherName ?? 'Chat'} subtitle={readOnly ? 'Read-only for parents' : 'Number hidden'}
      right={!readOnly ? (
        <View style={{ flexDirection: 'row' }}>
          <Pressable accessibilityRole="button" accessibilityLabel="Call through a private number" onPress={() => setSheet('call')} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}><Text style={{ fontSize: 20 }}>☏</Text></Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Report or block" onPress={() => setSheet('report')} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}><Text style={{ fontSize: 20 }}>⚑</Text></Pressable>
        </View>
      ) : <Pressable accessibilityRole="button" accessibilityLabel="Report a concern" onPress={() => setSheet('report')} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}><Text style={{ fontSize: 20 }}>⚑</Text></Pressable>}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {thread?.nextClass ? (
          <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: '/booking/[id]', params: { id: thread.nextClass!.id } })}
            style={{ marginHorizontal: 12, padding: 12, borderRadius: 14, backgroundColor: C.ink, flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={{ color: '#fff', fontSize: 13 }}><Text style={{ fontWeight: '700' }}>Class booked</Text> · {dayLabel(thread.nextClass.startsMs)}, {timeLabel(thread.nextClass.startsMs)}</Text>
            <Text style={{ color: '#FDBA74', fontWeight: '700', fontSize: 13 }}>Open ›</Text>
          </Pressable>
        ) : null}
        {loading ? <Loading /> : null}
        <FlatList ref={list} data={msgs} keyExtractor={(m) => m.id}
          onContentSizeChange={() => list.current?.scrollToEnd({ animated: false })}
          contentContainerStyle={{ padding: 12, gap: 8 }}
          ListHeaderComponent={<Note tone="safe" style={{ marginBottom: 4 }}>Phone numbers, emails, UPI IDs, links and other apps' handles can't be shared here. Parents can read chats with students under 18.</Note>}
          renderItem={({ item }) => {
            const mine = item.senderId === me?.id;
            return (
              <View style={{ alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '80%', alignItems: mine ? 'flex-end' : 'flex-start' }}>
                <View style={{ paddingHorizontal: 13, paddingVertical: 10, borderRadius: 16, backgroundColor: mine ? C.ink : '#fff', borderBottomRightRadius: mine ? 4 : 16, borderBottomLeftRadius: mine ? 16 : 4 }}>
                  <Text style={{ color: mine ? '#fff' : C.ink, fontSize: 15, lineHeight: 21 }}>{item.body}</Text>
                </View>
                <Text style={{ fontSize: 11, color: C.muted, marginTop: 3 }}>{timeLabel(item.createdMs)}</Text>
              </View>
            );
          }} />
        {!readOnly ? (
          <View style={{ padding: 12, gap: 8, backgroundColor: '#fff', borderTopWidth: 1, borderTopColor: C.line }}>
            {blockedReason || serverBlock ? <Note tone="warn">{`${blockedReason || serverBlock} can't be sent. Keep contact on EkSeEk so both of you stay protected.`}</Note> : null}
            {notice ? <Note tone="danger">{notice}</Note> : null}
            {info ? <Note tone="safe">{info}</Note> : null}
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
              <TextInput accessibilityLabel="Message" value={text} onChangeText={(v) => { setText(v); setServerBlock(''); setNotice(''); }}
                placeholder="Message" placeholderTextColor="#6B7185" multiline maxLength={1000}
                style={{ flex: 1, minHeight: 46, maxHeight: 120, paddingHorizontal: 14, paddingVertical: 12, borderRadius: 23, borderWidth: 1.5, borderColor: C.line, backgroundColor: C.ground, fontSize: 15, color: C.ink }} />
              <Pressable accessibilityRole="button" accessibilityLabel="Send" disabled={!canSend}
                onPress={async () => {
                  const body = text;
                  try {
                    const r = await api.sendMessage(id, body);
                    if (r.ok) { setText(''); setMsgs(await api.messages(id)); } else setServerBlock(r.reason);
                  } catch (e) { setNotice(friendlyError(e)); }
                }}
                style={{ width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: canSend ? C.accent : C.disabled }}>
                <Text style={{ color: '#fff', fontSize: 18, fontWeight: '700' }}>➤</Text>
              </Pressable>
            </View>
          </View>
        ) : null}
      </KeyboardAvoidingView>

      <Sheet open={sheet === 'call'} onClose={() => setSheet(null)} title="Call privately">
        <T>We connect you through a temporary EkSeEk number. Neither of you sees the other's real number, and calls only work around a booked class.</T>
        <Button title="Call now" onPress={async () => {
          try { const r = await api.maskedCall(id); setSheet(null); if (r.ok) setInfo(r.message); else setNotice(r.message); }
          catch (e) { setNotice(friendlyError(e)); setSheet(null); }
        }} />
      </Sheet>
      <Sheet open={sheet === 'report'} onClose={() => setSheet(null)} title="What's wrong?">
        <T v="small">They won't be told who reported. Our safety team replies within 24 hours{readOnly ? '' : ', and your parent is told if you are under 18'}.</T>
        {REASONS.map((r) => (
          <Button key={r.key} kind="secondary" small title={r.label} onPress={async () => { await api.report({ threadId: id, reason: r.key }); setSheet('done'); }} />
        ))}
        {!readOnly ? <Button kind="danger" small title="Block this person" onPress={async () => { await api.block(id); await api.report({ threadId: id, reason: 'other', details: 'Blocked from chat' }); setSheet('done'); }} /> : null}
      </Sheet>
      <Sheet open={sheet === 'done'} onClose={() => setSheet(null)} title="Thanks. We're on it.">
        <T>Your report went to our safety team with this chat attached. If anyone is in danger right now, call 112.</T>
      </Sheet>
    </Screen>
  );
}
