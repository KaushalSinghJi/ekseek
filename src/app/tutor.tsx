import { useRouter } from 'expo-router';
import { Text, View } from 'react-native';
import { api, type CheckKey } from '../data';
import { useSession } from '../session';
import { Avatar, Badge, Button, C, Card, Empty, ErrorNote, Loading, Note, Screen, T, useLoad } from '../ui/kit';
import { dayLabel, formatRupees, timeLabel, whenLabel } from '../ui/format';
import { TabBar } from '../ui/TabBar';

const LISTING: CheckKey[] = ['id_check', 'pan_check', 'qualification_check', 'demo_check'];

export default function Tutor() {
  const router = useRouter();
  const { me } = useSession();
  const { data, error, reload } = useLoad(async () => {
    const [checks, bookings, earnings] = await Promise.all([api.myChecks(), api.myBookings(), api.earnings()]);
    const profile = LISTING.every((k) => checks[k] === 'approved') ? await api.getTeacher(me!.id) : null;
    return { checks, bookings, earnings, profile };
  }, [me?.id]);
  if (!data || !me) return <Screen back={false} bottom={<TabBar role="teacher" />}>{error ? <ErrorNote error={error} onRetry={reload} /> : <Loading />}</Screen>;
  const { checks, bookings, earnings, profile } = data;
  const listed = LISTING.every((k) => checks[k] === 'approved');
  const done = Object.values(checks).filter((v) => v === 'approved').length;
  const upcoming = bookings.filter((b) => b.status === 'confirmed' || b.status === 'pending_parent' || b.status === 'awaiting_payment');
  const share = earnings.fees ? Math.round((earnings.payout / earnings.fees) * 100) : 85;

  return (
    <Screen back={false} onRefresh={reload} bottom={<TabBar role="teacher" />}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <View><T v="muted">Namaste</T><T v="h1">{me.displayName}</T></View>
        <Badge label={listed ? (checks.police_check === 'approved' ? 'Verified' : 'Verified, adults only') : `${done} of 5 checks`} tone={listed ? 'safe' : 'warn'} />
      </View>
      {me.suspended ? <Note tone="danger">Your account is paused while the EkSeEk team looks into a report, so students can't find or book you. Write to support@eksek.in if you think this is a mistake.</Note> : null}
      {!listed ? (
        <Card style={{ gap: 8, borderColor: C.safe, borderWidth: 2 }}>
          <T v="h2">Finish verification to get students</T>
          <T v="small">Students only see teachers who have passed ID, PAN, qualification and demo-class checks. Police verification unlocks students under 18.</T>
          <Button kind="safe" title="Continue verification" onPress={() => router.push('/verify')} />
        </Card>
      ) : null}
      {listed ? <View style={{ backgroundColor: C.ink, borderRadius: 18, padding: 18 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text style={{ color: '#C9CFE2', fontSize: 13 }}>This week · {earnings.classes} classes</Text>
          <Text style={{ color: '#C9CFE2', fontSize: 13 }}>Payout {dayLabel(earnings.nextPayoutMs)}</Text>
        </View>
        <Text style={{ color: '#fff', fontSize: 32, fontWeight: '800', marginTop: 6 }}>{formatRupees(earnings.payout)}</Text>
        <Text style={{ color: '#C9CFE2', fontSize: 13 }}>yours, from {formatRupees(earnings.fees)} in class fees</Text>
        <View style={{ flexDirection: 'row', height: 10, borderRadius: 5, overflow: 'hidden', marginTop: 14, backgroundColor: '#4A5A8C' }}>
          <View style={{ width: `${share}%`, backgroundColor: '#FDBA74' }} />
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 }}>
          <Text style={{ color: '#C9CFE2', fontSize: 12 }}>You keep 85%</Text>
          <Text style={{ color: '#C9CFE2', fontSize: 12 }}>EkSeEk 15% · {formatRupees(earnings.platform)}</Text>
        </View>
      </View> : null}
      <T v="h2">Coming up</T>
      {upcoming.length ? upcoming.slice(0, 6).map((b) => (
        <Card key={b.id} onPress={() => router.push({ pathname: '/booking/[id]', params: { id: b.id } })} accessibilityLabel={`${b.studentName}, ${whenLabel(b.startsMs)}`}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ width: 70 }}>
              <T v="strong">{timeLabel(b.startsMs)}</T>
              <T v="muted">{dayLabel(b.startsMs)}</T>
            </View>
            <Avatar name={b.studentName} size={40} tone="ink" />
            <View style={{ flex: 1 }}>
              <T v="strong">{b.studentName}{b.studentClass ? ` · Class ${b.studentClass}` : ''}</T>
              <T v="muted">{b.subject} · {b.durationMin} min</T>
            </View>
            {b.status === 'confirmed' ? <Badge label="Booked" /> : <Badge label="Awaiting parent" tone="warn" />}
          </View>
        </Card>
      )) : <Empty title="No classes booked yet" body={listed ? 'Open more hours in your schedule to get more bookings.' : undefined} />}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Card style={{ flex: 1, borderWidth: 0 }} onPress={() => router.push('/availability')} accessibilityLabel="Set availability">
          <Text style={{ fontSize: 22, color: C.accent }}>▦</Text>
          <T v="strong">Set availability</T>
        </Card>
        <Card style={{ flex: 1, borderWidth: 0 }} onPress={() => router.push('/verify')} accessibilityLabel="Verification">
          <Text style={{ fontSize: 22, color: C.safe }}>✓</Text>
          <T v="strong">Verification</T>
        </Card>
        <Card style={{ flex: 1, borderWidth: 0 }} onPress={() => router.push('/payouts')} accessibilityLabel="Payouts">
          <Text style={{ fontSize: 22, color: C.ink }}>₹</Text>
          <T v="strong">Payouts</T>
        </Card>
      </View>
      {profile ? (
        <Note>{(profile.rating !== null ? `Your rating: ${profile.rating.toFixed(1)} from ${profile.ratingCount} students` : `You'll get a public rating after 5 reviews (${profile.ratingCount} so far).`) + (profile.rebookRate !== null ? ` · ${profile.rebookRate}% of students rebook` : '')}</Note>
      ) : null}
    </Screen>
  );
}
