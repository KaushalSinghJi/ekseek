import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Linking, Pressable, Text, View } from 'react-native';
import { api, friendlyError } from '../../data';
import { useSession } from '../../session';
import { Button, C, ErrorNote, Loading, Note, Screen, Sheet, T, useLoad, useNow } from '../../ui/kit';

export default function ClassRoom() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { me } = useSession();
  const now = useNow(1000);
  const [mic, setMic] = useState(true);
  const [cam, setCam] = useState(true);
  const [hand, setHand] = useState(false);
  const [report, setReport] = useState(false);
  const [reported, setReported] = useState(false);
  const { data, error, reload } = useLoad(async () => ({ booking: await api.getBooking(id), room: await api.joinClass(id) }), [id]);

  if (!data) return <Screen title="Class" dark>{error ? <ErrorNote error={error} onRetry={reload} /> : <Loading />}</Screen>;
  const { booking: b, room } = data;
  const other = me?.id === b.teacherId ? b.studentName : b.teacherName;

  if (room.mode === 'live') {
    return (
      <Screen title={`${b.subject} class`} subtitle={`with ${other}`}>
        <Note tone="safe">The class opens in our video room (100ms, hosted in India). It is recorded and kept for 90 days, and parents of students under 18 can watch it.</Note>
        <Button title="Open video class" onPress={async () => { try { await Linking.openURL(room.url); } catch (e) { alert(friendlyError(e)); } }} />
        <Button kind="secondary" title="Back to the class page" onPress={() => router.back()} />
      </Screen>
    );
  }

  const elapsed = Math.max(0, Math.floor((now - Math.min(b.startsMs, now)) / 1000));
  const mm = String(Math.floor(elapsed / 60)).padStart(2, '0');
  const ss = String(elapsed % 60).padStart(2, '0');
  const ctl = (on: boolean, alert = false) => ({ width: 52, height: 52, borderRadius: 26, alignItems: 'center' as const, justifyContent: 'center' as const, backgroundColor: alert ? '#fff' : on ? '#2A3557' : '#fff' });

  return (
    <Screen dark title={`${b.subject} class`} subtitle={`with ${other} · ${mm}:${ss}`}
      right={<View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 16, backgroundColor: 'rgba(239,68,68,0.18)' }}>
        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: '#EF4444' }} /><Text style={{ color: '#FECACA', fontWeight: '600', fontSize: 12 }}>Recording</Text></View>}
      scroll={false}>
      <View style={{ flex: 1, margin: 12, borderRadius: 18, backgroundColor: '#FFFDF8', padding: 20, gap: 14 }}>
        <Text style={{ fontSize: 26, color: C.ink }}>x² − 5x + 6 = 0</Text>
        <Text style={{ fontSize: 20, color: C.ink }}>product 6, sum −5</Text>
        <Text style={{ fontSize: 24, color: C.accent }}>−2 and −3</Text>
        <Text style={{ fontSize: 24, color: C.ink }}>(x − 2)(x − 3) = 0</Text>
        <Text style={{ fontSize: 24, color: C.safe, borderWidth: 2, borderColor: C.safe, borderRadius: 10, padding: 8, alignSelf: 'flex-start' }}>x = 2 or x = 3</Text>
        <View style={{ position: 'absolute', right: 12, top: 12, width: 100, height: 128, borderRadius: 14, backgroundColor: '#2A3557', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
          <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: C.accentTint, alignItems: 'center', justifyContent: 'center' }}><Text style={{ fontWeight: '800', color: C.accentDark }}>{other.slice(0, 1)}</Text></View>
          <Text style={{ color: '#fff', fontSize: 12, fontWeight: '600' }}>{other}</Text>
        </View>
        <View style={{ position: 'absolute', right: 12, bottom: 12, width: 84, height: 104, borderRadius: 12, backgroundColor: C.ink, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: '#B8BFD6', fontSize: 12 }}>{cam ? 'You' : 'Camera off'}</Text>
        </View>
        {hand ? <View style={{ position: 'absolute', left: 12, bottom: 12, padding: 8, borderRadius: 10, backgroundColor: C.ink }}><Text style={{ color: '#fff', fontWeight: '600' }}>You raised your hand</Text></View> : null}
      </View>
      <View style={{ marginHorizontal: 12, padding: 10, borderRadius: 12, backgroundColor: '#1A2547' }}>
        <Text style={{ color: '#D3D8E8', fontSize: 12, lineHeight: 18 }}>Demo class screen. In the live app this is a real video room. Classes are recorded and kept for 90 days; parents can watch. Tap the flag to report anything, privately.</Text>
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16 }}>
        <Pressable accessibilityRole="button" accessibilityLabel={mic ? 'Mute' : 'Unmute'} onPress={() => setMic(!mic)} style={ctl(true, !mic)}><Text style={{ fontSize: 18, color: mic ? '#fff' : '#DC2626' }}>🎙︎</Text></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={cam ? 'Camera off' : 'Camera on'} onPress={() => setCam(!cam)} style={ctl(true, !cam)}><Text style={{ fontSize: 18, color: cam ? '#fff' : '#DC2626' }}>▶︎</Text></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Raise hand" onPress={() => setHand(!hand)} style={ctl(!hand)}><Text style={{ fontSize: 18, color: hand ? C.ink : '#fff' }}>✋︎</Text></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Report privately" onPress={() => setReport(true)} style={ctl(true)}><Text style={{ fontSize: 18, color: '#fff' }}>⚑</Text></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="End class" onPress={async () => { await api.endDemoClass(b.id); router.replace({ pathname: '/rate/[id]', params: { id: b.id } }); }}
          style={{ height: 52, paddingHorizontal: 18, borderRadius: 26, backgroundColor: '#DC2626', alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: '#fff', fontWeight: '700' }}>End</Text></Pressable>
      </View>
      <Sheet open={report} onClose={() => { setReport(false); setReported(false); }} title={reported ? 'Report sent' : 'Report during class'}>
        {reported ? <T>Our safety team has this moment of the recording. If anyone is in danger right now, call 112.</T> : (
          <>
            <T>We'll mark this moment in the recording and alert our safety team{me?.isMinor ? ' and your parent' : ''}. {other} won't be told who reported.</T>
            <Button title="Send report" onPress={async () => { await api.report({ bookingId: b.id, reason: 'uncomfortable', details: 'Reported during class' }); setReported(true); }} />
          </>
        )}
      </Sheet>
    </Screen>
  );
}
