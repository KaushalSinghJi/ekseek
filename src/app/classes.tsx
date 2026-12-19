import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { api, type Booking } from '../data';
import { useSession } from '../session';
import { Avatar, Badge, Card, Empty, ErrorNote, Loading, Screen, T, useLoad } from '../ui/kit';
import { formatRupees, STATUS_TEXT, whenLabel } from '../ui/format';
import { TabBar } from '../ui/TabBar';

export default function Classes() {
  const router = useRouter();
  const { me } = useSession();
  const { data, error, loading, reload } = useLoad(() => api.myBookings());
  const now = Date.now();
  const upcoming = (data ?? []).filter((b) => ['pending_parent', 'awaiting_payment', 'confirmed'].includes(b.status));
  const past = (data ?? []).filter((b) => !upcoming.includes(b)).reverse();
  const row = (b: Booking) => (
    <Card key={b.id} accessibilityLabel={`${b.subject} with ${b.teacherName}, ${whenLabel(b.startsMs)}`} onPress={() => router.push({ pathname: '/booking/[id]', params: { id: b.id } })}>
      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
        <Avatar name={me?.role === 'teacher' ? b.studentName : b.teacherName} size={44} />
        <View style={{ flex: 1 }}>
          <T v="strong">{b.subject} · {me?.role === 'teacher' ? b.studentName : b.teacherName}{me?.role === 'parent' ? ` (${b.studentName})` : ''}</T>
          <T v="muted">{whenLabel(b.startsMs, b.durationMin)} · {formatRupees(b.price)}</T>
        </View>
        <Badge label={b.status === 'completed' && !b.myRating && me?.role !== 'parent' && now - b.startsMs < 7 * 86400_000 ? 'Rate' : STATUS_TEXT[b.status]}
          tone={b.status === 'confirmed' ? 'safe' : b.status === 'completed' ? 'muted' : 'warn'} />
      </View>
    </Card>
  );
  return (
    <Screen back={false} title="Classes" onRefresh={reload} bottom={me ? <TabBar role={me.role} /> : undefined}>
      <ErrorNote error={error} onRetry={reload} />
      {loading && !data ? <Loading /> : null}
      <T v="h2">Upcoming</T>
      {upcoming.length ? upcoming.map(row) : <Empty title="No upcoming classes" body={me?.role === 'student' ? 'Find a teacher and pick a slot to book one.' : undefined} />}
      {past.length ? <T v="h2" style={{ marginTop: 8 }}>Past</T> : null}
      {past.map(row)}
    </Screen>
  );
}
