import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, Text, TextInput, View } from 'react-native';
import { api } from '../data';
import { useSession } from '../session';
import { Avatar, Badge, C, Card, Chip, Empty, ErrorNote, Loading, Note, Screen, T, useLoad } from '../ui/kit';
import { formatRupees, whenLabel } from '../ui/format';
import { TabBar } from '../ui/TabBar';

const SUBJECTS = ['All', 'Maths', 'Physics', 'Chemistry', 'English', 'Science'];

export default function Home() {
  const router = useRouter();
  const { me } = useSession();
  const [subject, setSubject] = useState('All');
  const [query, setQuery] = useState('');
  const { data, error, loading, reload } = useLoad(() => api.listTeachers({ subject, query }), [subject, query]);

  return (
    <Screen back={false} onRefresh={reload} bottom={<TabBar role="student" />}>
      {me?.suspended ? <Note tone="danger">Your account is paused while the EkSeEk team looks into a report, so booking and messaging are off. Write to support@eksek.in if you think this is a mistake.</Note> : null}
      <View>
        <T v="muted">Namaste{me ? ', ' + me.displayName : ''}</T>
        <T v="h1">Find your teacher</T>
      </View>
      <TextInput accessibilityLabel="Search teachers" value={query} onChangeText={setQuery} onSubmitEditing={reload} returnKeyType="search"
        placeholder="Subject, topic, class or language" placeholderTextColor="#6B7185"
        style={{ height: 50, backgroundColor: '#fff', borderRadius: 14, borderWidth: 1.5, borderColor: C.line, paddingHorizontal: 14, fontSize: 15, color: C.ink }} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {SUBJECTS.map((s) => <Chip key={s} label={s} on={s === subject} onPress={() => setSubject(s)} />)}
      </ScrollView>
      {me?.isMinor ? <T v="muted">Showing teachers who are police verified to teach under-18s.</T> : null}
      <ErrorNote error={error} onRetry={reload} />
      {loading && !data ? <Loading /> : null}
      {data && data.length === 0 ? <Empty title={`No ${subject === 'All' ? '' : subject + ' '}teachers yet`} body="We only list teachers who pass ID, qualification and demo-class checks." /> : null}
      {data?.map((t) => (
        <Card key={t.id} accessibilityLabel={`${t.displayName}, ${t.subjects.join(', ')}, ${formatRupees(t.price60)} per hour`} onPress={() => router.push({ pathname: '/teacher/[id]', params: { id: t.id } })}>
          <View style={{ flexDirection: 'row', gap: 12 }}>
            <Avatar name={t.displayName} size={52} tone={t.subjects[0] === 'Physics' ? 'safe' : 'accent'} />
            <View style={{ flex: 1, gap: 2 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <T v="strong" style={{ fontSize: 16 }}>{t.displayName}</T>
                <Text style={{ fontWeight: '700', color: C.ink, fontSize: 15 }}>{formatRupees(t.price60)}<Text style={{ fontWeight: '400', fontSize: 12, color: C.muted }}>/hr</Text></Text>
              </View>
              <T v="small">{t.subjects.join(', ')} · {t.classes}</T>
              <T v="muted">{t.languages.join(', ')}</T>
              <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center', marginTop: 2 }}>
                {t.rating !== null ? <Text style={{ fontSize: 13, color: C.ink }}><Text style={{ color: C.accent }}>★</Text> <Text style={{ fontWeight: '700' }}>{t.rating.toFixed(1)}</Text> ({t.ratingCount} reviews)</Text> : <Badge label="New teacher" tone="info" />}
              </View>
            </View>
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: C.soft }}>
            <Text style={{ fontSize: 12, color: C.safeDark, fontWeight: '600' }}>✓ {t.policeVerified ? 'ID + police verified' : 'ID verified'}</Text>
            {t.nextFreeMs ? <Text style={{ fontSize: 12, color: C.body }}>Next free: <Text style={{ fontWeight: '700', color: C.ink }}>{whenLabel(t.nextFreeMs)}</Text></Text> : null}
          </View>
        </Card>
      ))}
    </Screen>
  );
}
