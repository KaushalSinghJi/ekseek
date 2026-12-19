import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { TextInput, View } from 'react-native';
import { api, friendlyError, type Role } from '../data';
import { homeFor, useSession } from '../session';
import { Button, C, Card, Note, Screen, T } from '../ui/kit';

export default function SignIn() {
  const { role } = useLocalSearchParams<{ role: Role }>();
  const router = useRouter();
  const { setMe } = useSession();
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const e164 = '+91' + phone.replace(/\D/g, '').slice(-10);

  if (api.mode === 'demo') {
    const personas = api.demoPersonas().filter((p) => p.role === role);
    return (
      <Screen title="Choose a demo account" subtitle="Demo mode · no real data">
        <T>These sample accounts show each part of the app. Phone sign-in turns on once the live backend is connected.</T>
        {personas.map((p) => (
          <Card key={p.id} accessibilityLabel={`Sign in as ${p.displayName}`} onPress={async () => {
            const me = await api.signInDemo(p.id); setMe(me); router.replace(homeFor(me));
          }}>
            <T v="strong" style={{ fontSize: 16 }}>{p.displayName}</T>
            <T v="muted">{p.blurb}</T>
          </Card>
        ))}
      </Screen>
    );
  }

  return (
    <Screen title="Sign in with your phone" subtitle="We'll text you a 6-digit code">
      <Note tone="safe">Your number is used only to sign in and for masked calls. Teachers, students and other parents never see it.</Note>
      {!sent ? (
        <View style={{ gap: 10 }}>
          <T v="strong">Mobile number</T>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#fff', borderRadius: 14, borderWidth: 1.5, borderColor: C.line, paddingHorizontal: 14 }}>
            <T v="strong">+91</T>
            <TextInput accessibilityLabel="Mobile number" value={phone} onChangeText={setPhone} keyboardType="phone-pad" maxLength={14}
              placeholder="98765 43210" placeholderTextColor="#6B7185" autoComplete="tel" textContentType="telephoneNumber"
              style={{ flex: 1, height: 52, fontSize: 17, color: C.ink }} />
          </View>
          <Button title="Send code" disabled={phone.replace(/\D/g, '').length < 10} onPress={async () => {
            setError('');
            try { await api.sendOtp(e164); setSent(true); } catch (e) { setError(friendlyError(e)); }
          }} />
        </View>
      ) : (
        <View style={{ gap: 10 }}>
          <T v="strong">Code sent to {e164}</T>
          <TextInput accessibilityLabel="6-digit code" value={code} onChangeText={setCode} keyboardType="number-pad" maxLength={6}
            autoComplete="sms-otp" textContentType="oneTimeCode" placeholder="123456" placeholderTextColor="#6B7185"
            style={{ height: 56, fontSize: 24, letterSpacing: 8, textAlign: 'center', backgroundColor: '#fff', borderRadius: 14, borderWidth: 1.5, borderColor: C.line, color: C.ink }} />
          <Button title="Verify" disabled={code.length !== 6} onPress={async () => {
            setError('');
            try {
              const { needsSignup } = await api.verifyOtp(e164, code);
              if (needsSignup) router.replace({ pathname: '/setup', params: { role } });
              else { const me = await api.getMe(); setMe(me); router.replace(homeFor(me)); }
            } catch (e) { setError(friendlyError(e)); }
          }} />
          <Button kind="link" title="Use a different number" onPress={() => { setSent(false); setCode(''); }} />
        </View>
      )}
      {error ? <Note tone="danger">{error}</Note> : null}
    </Screen>
  );
}
