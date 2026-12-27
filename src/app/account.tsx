import { useRouter } from 'expo-router';
import { Alert, Platform, View } from 'react-native';
import { api } from '../data';
import { useSession } from '../session';
import { Avatar, Button, C, Card, Note, Screen, T, useLoad } from '../ui/kit';
import { TabBar } from '../ui/TabBar';

function ask(title: string, body: string, ok: string): Promise<boolean> {
  if (Platform.OS === 'web') return Promise.resolve(window.confirm(`${title}\n\n${body}`));
  return new Promise((res) => Alert.alert(title, body, [{ text: 'Cancel', style: 'cancel', onPress: () => res(false) }, { text: ok, style: 'destructive', onPress: () => res(true) }]));
}

export default function Account() {
  const router = useRouter();
  const { me, setMe } = useSession();
  const { data: fam } = useLoad(async () => (me?.role === 'student' ? { code: await api.myLinkCode(), linked: await api.hasParent() } : null), [me?.id]);
  const code = fam?.code;
  if (!me) return null;
  return (
    <Screen back={false} title="Account" bottom={<TabBar role={me.role} />}>
      <Card style={{ flexDirection: 'row', gap: 12, alignItems: 'center', borderWidth: 0 }}>
        <Avatar name={me.displayName} size={52} tone="ink" />
        <View style={{ flex: 1 }}>
          <T v="strong" style={{ fontSize: 16 }}>{me.displayName}</T>
          <T v="muted">{me.role === 'student' ? `Student${me.classLevel ? ' · Class ' + me.classLevel : ''}${me.isMinor ? ' · under 18' : ''}` : me.role === 'parent' ? 'Parent' : 'Teacher'}</T>
        </View>
      </Card>
      {me.suspended ? <Note tone="danger">Your account is paused while the EkSeEk team looks into a report. You can still read your history. Write to support@eksek.in if you think this is a mistake.</Note> : null}
      {me.isStaff && api.staff ? <Button kind="dark" title="Open team console" onPress={() => router.push('/staff')} /> : null}
      {me.role === 'student' && code ? (
        <Card style={{ gap: 6, borderWidth: 0 }}>
          <T v="h2">Family code</T>
          <T v="small">Give this code to your parent so they can link to your account in their EkSeEk app.</T>
          <T style={{ fontSize: 28, fontWeight: '800', letterSpacing: 6, color: C.ink, textAlign: 'center', marginVertical: 6 }}>{code}</T>
          {fam?.linked ? <Note tone="safe">Your parent's account is linked.</Note> : me.isMinor ? <Note tone="warn">You need a linked parent before your first class can be approved.</Note> : null}
        </Card>
      ) : null}
      <Card style={{ gap: 6, borderWidth: 0 }}>
        <T v="h2">Your privacy</T>
        <T v="small">Only your display name is shown to others. Your phone number{me.role === 'student' ? ' and date of birth are' : ' is'} stored separately in India and never shown to anyone. Calls go through temporary numbers. Classes are recorded and deleted after 90 days.</T>
      </Card>
      <Note>If you ever feel unsafe, use Report in any chat or class. In an emergency, call 112. For child safety concerns you can also call Childline on 1098.</Note>
      {api.mode === 'demo' ? (
        <Button kind="secondary" title="Reset demo data" onPress={async () => { if (await ask('Reset demo data?', 'All demo bookings and chats go back to the start.', 'Reset')) { await api.resetDemo(); setMe(null); router.replace('/welcome'); } }} />
      ) : null}
      <Button kind="dark" title="Sign out" onPress={async () => { await api.signOut(); setMe(null); router.replace('/welcome'); }} />
      <Button kind="link" title="Delete my account" onPress={async () => {
        if (await ask('Delete your account?', 'Your profile is hidden straight away and your personal data is erased within 30 days, except records the law requires us to keep.', 'Delete')) {
          await api.requestAccountDeletion(); setMe(null); router.replace('/welcome');
        }
      }} />
      <T v="muted" style={{ textAlign: 'center' }}>EkSeEk {api.mode === 'demo' ? '· demo mode' : ''}</T>
    </Screen>
  );
}
