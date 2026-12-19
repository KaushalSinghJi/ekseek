import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { api } from '../data';
import { useSession } from '../session';
import { Avatar, Card, Empty, ErrorNote, Loading, Note, Screen, T, useLoad } from '../ui/kit';
import { dayLabel, timeLabel } from '../ui/format';
import { TabBar } from '../ui/TabBar';

export default function Chats() {
  const router = useRouter();
  const { me } = useSession();
  const { data, error, loading, reload } = useLoad(() => api.threads());
  return (
    <Screen back={false} title="Chats" onRefresh={reload} bottom={me ? <TabBar role={me.role} /> : undefined}>
      {me?.role === 'parent' ? <Note>You can read every chat your child has with a teacher. You can't send messages here; use Report if anything worries you.</Note> : null}
      <ErrorNote error={error} onRetry={reload} />
      {loading && !data ? <Loading /> : null}
      {data && !data.length ? <Empty title="No chats yet" body="A chat opens when a class is booked." /> : null}
      {data?.map((t) => (
        <Card key={t.id} accessibilityLabel={`Chat with ${t.otherName}`} onPress={() => router.push({ pathname: '/chat/[id]', params: { id: t.id } })}>
          <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
            <Avatar name={t.otherName} size={44} />
            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <T v="strong">{t.otherName}</T>
                {t.lastMs ? <T v="muted">{dayLabel(t.lastMs) === 'Today' ? timeLabel(t.lastMs) : dayLabel(t.lastMs)}</T> : null}
              </View>
              <T v="muted" numberOfLines={1}>{t.lastMessage ?? 'No messages yet'}</T>
              {t.nextClass ? <T v="small" style={{ marginTop: 2 }}>Next class: {dayLabel(t.nextClass.startsMs)}, {timeLabel(t.nextClass.startsMs)}</T> : null}
            </View>
          </View>
        </Card>
      ))}
    </Screen>
  );
}
