import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { api } from '../../data';
import { useSession } from '../../session';
import { Badge, C, Card, ErrorNote, Loading, Note, Screen, T, useLoad } from '../../ui/kit';
import { formatRupees } from '../../ui/format';

function Tile({ label, value, tone }: { label: string; value: string; tone?: 'warn' | 'safe' }) {
  return (
    <View style={{ flex: 1, backgroundColor: '#fff', borderRadius: 14, padding: 12, borderWidth: 1.5, borderColor: tone === 'warn' ? C.accent : C.line }}>
      <T v="muted">{label}</T>
      <T v="h2" style={{ marginTop: 2 }}>{value}</T>
    </View>
  );
}

export default function StaffHome() {
  const router = useRouter();
  const { me } = useSession();
  const staff = api.staff;
  const { data: o, error, reload } = useLoad(async () => (staff && me?.isStaff ? staff.overview() : null), [me?.id]);
  if (!staff || !me?.isStaff) return <Screen title="Team console"><Note tone="warn">Only the EkSeEk team can open this.</Note></Screen>;
  if (!o) return <Screen title="Team console">{error ? <ErrorNote error={error} onRetry={reload} /> : <Loading />}</Screen>;

  const sections = [
    { title: 'Teacher checks', body: 'Open documents, approve or send back with a note', count: o.checksWaiting, path: '/staff/checks' as const },
    { title: 'Safety', body: 'Reports from users and blocked contact-sharing attempts', count: o.openReports, extra: o.flags7d ? `${o.flags7d} blocked this week` : undefined, path: '/staff/safety' as const },
    { title: 'Teacher payouts', body: "Pay each teacher's 85% by UPI every week", count: o.payoutsDue ? 1 : 0, extra: o.payoutsDue || o.payoutsReady ? `${formatRupees(o.payoutsDue + o.payoutsReady)} to pay` : undefined, path: '/staff/payouts' as const },
  ];

  return (
    <Screen title="Team console" subtitle="EkSeEk staff only · every look is logged" onRefresh={reload}>
      {o.testPayments ? <Note tone="warn">Test payments are ON: bookings are confirmed without real money. Switch them off before real students join.</Note> : null}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Tile label="Classes this week" value={String(o.weekBookings)} />
        <Tile label="Fees this week" value={formatRupees(o.weekFees)} />
        <Tile label="EkSeEk 15%" value={formatRupees(o.weekPlatform)} tone="safe" />
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Tile label="Students" value={String(o.students)} />
        <Tile label="Parents" value={String(o.parents)} />
        <Tile label="Teachers live" value={`${o.listedTeachers}/${o.teachers}`} />
      </View>
      {sections.map((x) => (
        <Card key={x.path} onPress={() => router.push(x.path)} accessibilityLabel={x.title}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <View style={{ flex: 1 }}>
              <T v="strong" style={{ fontSize: 16 }}>{x.title}</T>
              <T v="muted">{x.body}</T>
              {x.extra ? <T v="small" style={{ marginTop: 4, fontWeight: '700' }}>{x.extra}</T> : null}
            </View>
            {x.count ? <Badge label={x.path === '/staff/payouts' ? 'To pay' : `${x.count} waiting`} tone="warn" /> : <Badge label="All clear" />}
          </View>
        </Card>
      ))}
      {o.suspended ? <T v="muted">{o.suspended} account{o.suspended === 1 ? '' : 's'} paused.</T> : null}
      <Note>Opening a teacher's document or reading a chat is recorded with your name and reason (DPDP Act). Only open what you need for the case in front of you.</Note>
    </Screen>
  );
}
