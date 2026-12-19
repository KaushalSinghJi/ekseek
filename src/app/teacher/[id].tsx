import { useLocalSearchParams, useRouter } from 'expo-router';
import { Text, View } from 'react-native';
import { api, type CheckKey } from '../../data';
import { Avatar, Button, C, Card, ErrorNote, Loading, Screen, T, useLoad } from '../../ui/kit';
import { dayLabel, formatRupees } from '../../ui/format';

const CHECKS: { key: CheckKey; label: string }[] = [
  { key: 'id_check', label: 'ID checked' },
  { key: 'police_check', label: 'Police verified' },
  { key: 'qualification_check', label: 'Qualifications checked' },
  { key: 'demo_check', label: 'Demo class passed' },
];

export default function TeacherProfile() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { data: t, error, reload } = useLoad(() => api.getTeacher(id), [id]);
  if (!t) return <Screen title="Teacher">{error ? <ErrorNote error={error} onRetry={reload} /> : <Loading />}</Screen>;

  return (
    <Screen footer={
      <>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text style={{ fontSize: 18, fontWeight: '700', color: C.ink }}>{formatRupees(t.price60)}<Text style={{ fontSize: 13, fontWeight: '400', color: C.muted }}> / 60 min</Text></Text>
          <Text style={{ fontSize: 13, fontWeight: '600', color: C.accentDark, backgroundColor: C.accentTint, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8 }}>Trial {formatRupees(t.price30)} · 30 min</Text>
        </View>
        <Button title="Choose a slot" onPress={() => router.push({ pathname: '/book/[id]', params: { id: t.id } })} />
        <T v="muted" style={{ textAlign: 'center' }}>You'll never see each other's phone number</T>
      </>
    }>
      <View style={{ flexDirection: 'row', gap: 16, alignItems: 'center' }}>
        <Avatar name={t.displayName} size={76} />
        <View style={{ flex: 1 }}>
          <T v="h1">{t.displayName}</T>
          <T v="small">{t.subjects.join(', ')} · {t.classes}</T>
          <T v="muted">Teaches in {t.languages.join(' and ')}</T>
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {[
          [t.rating !== null ? t.rating.toFixed(1) : 'New', t.rating !== null ? `${t.ratingCount} reviews` : `${t.ratingCount} of 5 ratings`],
          [String(t.classesTaught), 'classes taught'],
          [t.rebookRate !== null ? `${t.rebookRate}%` : '–', 'students rebook'],
        ].map(([a, b]) => (
          <View key={b} style={{ flex: 1, backgroundColor: '#fff', borderRadius: 12, padding: 10, alignItems: 'center' }}>
            <Text style={{ fontWeight: '700', fontSize: 17, color: C.ink }}>{a}</Text>
            <T v="muted" style={{ textAlign: 'center' }}>{b}</T>
          </View>
        ))}
      </View>
      <View style={{ backgroundColor: C.safeTint, borderRadius: 16, padding: 14, gap: 8 }}>
        <Text style={{ fontWeight: '700', fontSize: 15, color: C.safeDark }}>Checked by EkSeEk</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 6 }}>
          {CHECKS.map((c) => (
            <Text key={c.key} style={{ width: '50%', fontSize: 13, color: t.checks[c.key] === 'approved' ? C.safeDark : C.muted }}>
              {t.checks[c.key] === 'approved' ? '✓' : '○'} {c.label}
            </Text>
          ))}
        </View>
        {t.checks.police_check !== 'approved' ? <T v="muted">Police verification pending, so this teacher can only teach students aged 18 and over.</T> : null}
      </View>
      {t.bio ? <View style={{ gap: 4 }}><T v="h2">About</T><T>{t.bio}</T></View> : null}
      {t.tagAverages.length ? (
        <View style={{ gap: 8 }}>
          <T v="h2">What students say</T>
          {t.tagAverages.map((x) => (
            <View key={x.label} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Text style={{ width: 130, fontSize: 13, color: C.body }}>{x.label}</Text>
              <View style={{ flex: 1, height: 8, borderRadius: 4, backgroundColor: C.line }}><View style={{ width: `${Math.round(x.value * 100)}%`, height: 8, borderRadius: 4, backgroundColor: C.accent }} /></View>
              <Text style={{ width: 40, textAlign: 'right', fontSize: 13, fontWeight: '600', color: C.ink }}>{Math.round(x.value * 100)}%</Text>
            </View>
          ))}
        </View>
      ) : null}
      {t.reviews.map((r) => (
        <Card key={r.id} style={{ borderWidth: 0 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <T v="muted">{r.context} · {'★'.repeat(r.stars)}</T>
            <T v="muted">{dayLabel(r.createdMs)}</T>
          </View>
          <T style={{ color: C.ink, marginTop: 4 }}>{r.text}</T>
        </Card>
      ))}
      <T v="muted">Only students who finished a paid class can review.</T>
    </Screen>
  );
}
