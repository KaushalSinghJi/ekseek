import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { api, friendlyError, type Availability } from '../data';
import { splitPayment } from '../lib/rules';
import { Button, C, ErrorNote, Loading, Note, Screen, T, useLoad } from '../ui/kit';
import { formatRupees } from '../ui/format';
import { TabBar } from '../ui/TabBar';

const DAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const BLOCKS = Array.from({ length: 16 }, (_, i) => i + 6).map((h) => ({ start: h * 60, end: (h + 1) * 60, label: `${((h + 11) % 12) + 1} ${h < 12 ? 'am' : 'pm'}` }));
const key = (d: number, b: number) => `${d}-${b}`;

function toSet(av: Availability[]): Set<string> {
  const s = new Set<string>();
  av.forEach((a) => BLOCKS.forEach((b, i) => { if (a.startMin < b.end && a.endMin > b.start) s.add(key(a.weekday, i)); }));
  return s;
}
function toAvailability(s: Set<string>): Availability[] {
  const out: Availability[] = [];
  for (let d = 0; d < 7; d++) {
    let cur: Availability | null = null;
    BLOCKS.forEach((b, i) => {
      if (s.has(key(d, i))) {
        if (cur && cur.endMin === b.start) cur.endMin = b.end;
        else { cur = { weekday: d, startMin: b.start, endMin: b.end }; out.push(cur); }
      }
    });
  }
  return out;
}

export default function AvailabilityScreen() {
  const [open, setOpen] = useState<Set<string> | null>(null);
  const [msg, setMsg] = useState<{ tone: 'safe' | 'danger'; text: string } | null>(null);
  const { data, error, reload } = useLoad(async () => {
    const av = await api.myAvailability();
    setOpen(toSet(av));
    return av;
  });
  if (!data || !open) return <Screen title="Weekly availability" bottom={<TabBar role="teacher" />}>{error ? <ErrorNote error={error} onRetry={reload} /> : <Loading />}</Screen>;
  const hours = open.size;
  const perClass = splitPayment(45000).teacher;

  return (
    <Screen title="Weekly availability" subtitle="Tap an hour to open or close it" bottom={<TabBar role="teacher" />}
      footer={<Button kind="safe" title="Save availability" onPress={async () => {
        setMsg(null);
        try { await api.saveAvailability(toAvailability(open)); setMsg({ tone: 'safe', text: 'Saved. Students now see these times.' }); } catch (e) { setMsg({ tone: 'danger', text: friendlyError(e) }); }
      }} />}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', backgroundColor: '#fff', borderRadius: 14, padding: 14 }}>
        <View><T v="h2">{hours} hours</T><T v="muted">open each week</T></View>
        <View style={{ alignItems: 'flex-end' }}><T v="h2">up to {formatRupees(hours * perClass)}</T><T v="muted">at ₹450/hr, your 85%</T></View>
      </View>
      <View style={{ gap: 4 }}>
        <View style={{ flexDirection: 'row', gap: 4 }}>
          <View style={{ width: 62 }} />
          {DAYS.map((d, i) => <Text key={i} style={{ flex: 1, textAlign: 'center', fontWeight: '700', color: C.body, fontSize: 12 }}>{d}</Text>)}
        </View>
        {BLOCKS.map((b, bi) => (
          <View key={bi} style={{ flexDirection: 'row', gap: 4, alignItems: 'center' }}>
            <Text style={{ width: 62, fontSize: 12, color: C.body }}>{b.label}</Text>
            {DAYS.map((_, d) => {
              const on = open.has(key(d, bi));
              return (
                <Pressable key={d} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={`${DAY_NAMES[d]} ${b.label}`}
                  onPress={() => { const n = new Set(open); if (on) n.delete(key(d, bi)); else n.add(key(d, bi)); setOpen(n); setMsg(null); }}
                  style={{ flex: 1, height: 30, borderRadius: 6, borderWidth: 1.5, borderColor: on ? C.safe : '#D6D3C9', backgroundColor: on ? C.safe : '#fff' }} />
              );
            })}
          </View>
        ))}
      </View>
      {msg ? <Note tone={msg.tone}>{msg.text}</Note> : null}
      <Note>Students under 18 can only book between 7 am and 9 pm, so early and late blocks are offered to adults only. There is always a 10-minute break between classes.</Note>
    </Screen>
  );
}
