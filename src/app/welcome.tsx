import { useRouter } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { api } from '../data';
import { C, Note, Screen, T } from '../ui/kit';

const ROLES = [
  { role: 'student', title: "I'm a student", body: 'Find a teacher and book a class', tint: C.accentTint, glyph: '✎' },
  { role: 'parent', title: "I'm a parent", body: 'Approve classes and see every session', tint: C.safeTint, glyph: '✓' },
  { role: 'teacher', title: "I'm a teacher", body: 'Teach on your schedule, keep 85%', tint: C.info, glyph: '▣' },
] as const;

export default function Welcome() {
  const router = useRouter();
  return (
    <Screen back={false}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 8 }}>
        <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: C.ink, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: '#fff', fontWeight: '800', fontSize: 15 }}>1:1</Text>
        </View>
        <Text style={{ fontWeight: '800', fontSize: 22, color: C.ink }}>EkSeEk</Text>
      </View>
      <T v="title" style={{ marginTop: 12 }}>One teacher. One student. Safe on both sides.</T>
      <T>Learn one-to-one with verified teachers from across India. Phone numbers stay private, and every class happens inside the app.</T>
      <View style={{ gap: 10, marginTop: 4 }}>
        {ROLES.map((r) => (
          <Pressable key={r.role} accessibilityRole="button" accessibilityLabel={r.title}
            onPress={() => router.push({ pathname: '/sign-in', params: { role: r.role } })}
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, backgroundColor: '#fff', borderRadius: 16, borderWidth: 1.5, borderColor: pressed ? C.ink : C.line })}>
            <View style={{ width: 44, height: 44, borderRadius: 12, backgroundColor: r.tint, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ fontSize: 20, color: C.ink }}>{r.glyph}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <T v="strong" style={{ fontSize: 16 }}>{r.title}</T>
              <T v="muted">{r.body}</T>
            </View>
            <Text style={{ fontSize: 22, color: C.muted }}>›</Text>
          </Pressable>
        ))}
      </View>
      <Note tone="safe">
        <View style={{ gap: 6 }}>
          {['Your number is never shown to anyone', 'Every teacher is ID and police verified', 'Classes are recorded; parents can watch'].map((x) => (
            <Text key={x} style={{ color: C.safeDark, fontSize: 13 }}>✓  {x}</Text>
          ))}
        </View>
      </Note>
      {api.mode === 'demo' ? <T v="muted" style={{ textAlign: 'center' }}>Demo mode: sample accounts and data, stored only on this phone.</T> : null}
    </Screen>
  );
}
