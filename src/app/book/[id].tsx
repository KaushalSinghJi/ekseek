import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { api, friendlyError } from '../../data';
import { generateSlots, nextDays } from '../../lib/slots';
import { useSession } from '../../session';
import { Button, C, Chip, ErrorNote, KV, Loading, Note, Screen, T, useLoad } from '../../ui/kit';
import { formatRupees, timeLabel, whenLabel } from '../../ui/format';

const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export default function Book() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { me } = useSession();
  const [duration, setDuration] = useState<30 | 60>(60);
  const days = useMemo(() => nextDays(Date.now(), 14), []);
  const [day, setDay] = useState(days[0]);
  const [slot, setSlot] = useState<number | null>(null);
  const [subject, setSubject] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const { data, error, reload } = useLoad(async () => {
    const [teacher, availability, busy] = await Promise.all([
      api.getTeacher(id), api.getAvailability(id), api.getBusy(id, Date.now(), Date.now() + 15 * 86400_000),
    ]);
    return { teacher, availability, busy };
  }, [id]);

  // Open on the first day that still has a free slot.
  useEffect(() => {
    if (!data) return;
    const first = days.find((d) => generateSlots({ dateIso: d, durationMin: duration, availability: data.availability, busy: data.busy, isMinor: !!me?.isMinor, nowMs: Date.now() }).some((x) => x.available));
    if (first) setDay((cur) => (generateSlots({ dateIso: cur, durationMin: duration, availability: data.availability, busy: data.busy, isMinor: !!me?.isMinor, nowMs: Date.now() }).some((x) => x.available) ? cur : first));
  }, [data, duration]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!data) return <Screen title="Pick a slot">{error ? <ErrorNote error={error} onRetry={reload} /> : <Loading />}</Screen>;
  const { teacher, availability, busy } = data;
  const minor = !!me?.isMinor;
  const slots = generateSlots({ dateIso: day, durationMin: duration, availability, busy, isMinor: minor, nowMs: Date.now() });
  const open = slots.filter((s) => s.available).length;
  const price = duration === 60 ? teacher.price60 : teacher.price30;
  const subj = subject ?? teacher.subjects[0];

  return (
    <Screen title="Pick a slot" subtitle={`${teacher.displayName} · times in IST`}
      footer={
        <>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <T>{slot ? whenLabel(slot, duration) : 'No time picked yet'}</T>
            <T v="strong" style={{ fontSize: 17 }}>{formatRupees(price)}</T>
          </View>
          <Button title={slot ? (minor ? 'Send to parent for approval' : 'Book and pay') : 'Pick a time first'} disabled={!slot} onPress={async () => {
            setErr('');
            try {
              const b = await api.bookClass(id, slot!, duration, subj);
              router.replace({ pathname: '/booking/[id]', params: { id: b.id } });
            } catch (e) { setErr(friendlyError(e)); reload(); setSlot(null); }
          }} />
        </>
      }>
      <View style={{ flexDirection: 'row', backgroundColor: C.soft, borderRadius: 12, padding: 4, gap: 4 }}>
        {([60, 30] as const).map((d) => (
          <Pressable key={d} accessibilityRole="button" accessibilityState={{ selected: d === duration }} onPress={() => { setDuration(d); setSlot(null); }}
            style={{ flex: 1, height: 44, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: d === duration ? '#fff' : 'transparent' }}>
            <Text style={{ fontWeight: '600', color: d === duration ? C.ink : C.body }}>{d === 60 ? `60 min · ${formatRupees(teacher.price60)}` : `30 min trial · ${formatRupees(teacher.price30)}`}</Text>
          </Pressable>
        ))}
      </View>
      {teacher.subjects.length > 1 ? (
        <View style={{ flexDirection: 'row', gap: 8 }}>{teacher.subjects.map((s) => <Chip key={s} label={s} on={s === subj} onPress={() => setSubject(s)} />)}</View>
      ) : null}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {days.map((d) => {
          const on = d === day;
          const dt = new Date(d + 'T00:00:00Z');
          return (
            <Pressable key={d} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={d}
              onPress={() => { setDay(d); setSlot(null); }}
              style={{ width: 56, height: 66, borderRadius: 14, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: on ? C.ink : C.line, backgroundColor: on ? C.ink : '#fff' }}>
              <Text style={{ fontSize: 12, color: on ? '#fff' : C.body }}>{DOW[(dt.getUTCDay() + 6) % 7]}</Text>
              <Text style={{ fontSize: 18, fontWeight: '700', color: on ? '#fff' : C.ink }}>{dt.getUTCDate()}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <T v="h2">Open slots</T>
        <T v="muted">{slots.length ? `${open} of ${slots.length} open` : 'Not teaching this day'}</T>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {slots.map((s) => {
          const on = s.startMs === slot;
          return (
            <Pressable key={s.startMs} disabled={!s.available} accessibilityRole="button" accessibilityState={{ selected: on, disabled: !s.available }}
              accessibilityLabel={`${timeLabel(s.startMs)}${s.available ? '' : ', not available'}`}
              onPress={() => setSlot(s.startMs)}
              style={{ width: '31.5%', height: 46, borderRadius: 12, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5,
                borderColor: on ? C.accent : s.available ? C.line : C.soft, backgroundColor: on ? C.accent : s.available ? '#fff' : C.soft }}>
              <Text style={{ fontWeight: '600', color: on ? '#fff' : s.available ? C.ink : C.muted, textDecorationLine: s.available ? 'none' : 'line-through' }}>{timeLabel(s.startMs)}</Text>
            </Pressable>
          );
        })}
      </View>
      {minor ? <Note>Because you're under 18, classes run only between 7 am and 9 pm, and your parent approves each booking.</Note> : null}
      <View style={{ backgroundColor: '#fff', borderRadius: 14, padding: 14 }}>
        <T v="strong" style={{ marginBottom: 4 }}>If plans change</T>
        <KV k="Cancel 12+ hours before" v="Full refund" />
        <KV k="Cancel later" v="50% refund" />
        <KV k="Teacher cancels or doesn't join" v="Full refund" />
      </View>
      {err ? <Note tone="danger">{err}</Note> : null}
    </Screen>
  );
}
