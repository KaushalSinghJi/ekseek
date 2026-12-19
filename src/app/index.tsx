import { Redirect } from 'expo-router';
import { View } from 'react-native';
import { homeFor, useSession } from '../session';
import { Loading } from '../ui/kit';

export default function Index() {
  const { me, ready } = useSession();
  if (!ready) return <View style={{ flex: 1, justifyContent: 'center' }}><Loading /></View>;
  return <Redirect href={homeFor(me)} />;
}
