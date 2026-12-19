import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { TextInput, View } from 'react-native';
import { api, friendlyError, type Role } from '../data';
import { homeFor, useSession } from '../session';
import { Button, C, Chip, Note, Screen, T } from '../ui/kit';

const LANGS = ['Hindi', 'English', 'Bengali', 'Marathi', 'Tamil', 'Telugu', 'Kannada', 'Gujarati', 'Malayalam', 'Urdu'];
const SUBJECTS = ['Maths', 'Physics', 'Chemistry', 'Biology', 'English', 'Hindi', 'Science', 'Computer Science'];

function Field({ label, value, onChange, placeholder, keyboard }: { label: string; value: string; onChange: (v: string) => void; placeholder: string; keyboard?: 'number-pad' }) {
  return (
    <View style={{ gap: 6 }}>
      <T v="strong">{label}</T>
      <TextInput accessibilityLabel={label} value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor="#6B7185" keyboardType={keyboard}
        style={{ height: 50, paddingHorizontal: 14, fontSize: 16, backgroundColor: '#fff', borderRadius: 14, borderWidth: 1.5, borderColor: C.line, color: C.ink }} />
    </View>
  );
}

export default function Setup() {
  const { role } = useLocalSearchParams<{ role: Role }>();
  const router = useRouter();
  const { setMe } = useSession();
  const [name, setName] = useState('');
  const [dob, setDob] = useState('');
  const [cls, setCls] = useState('');
  const [langs, setLangs] = useState<string[]>([]);
  const [subjects, setSubjects] = useState<string[]>([]);
  const [error, setError] = useState('');
  const toggle = (list: string[], set: (v: string[]) => void, v: string) => set(list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const dobOk = /^\d{4}-\d{2}-\d{2}$/.test(dob) && !Number.isNaN(Date.parse(dob));
  const valid = name.trim().length >= 2 && langs.length > 0 && (role !== 'student' || (dobOk && Number(cls) >= 1 && Number(cls) <= 12)) && (role !== 'teacher' || subjects.length > 0);

  return (
    <Screen title="About you" subtitle="Only your display name is shown to others"
      footer={<Button title="Continue" disabled={!valid} onPress={async () => {
        setError('');
        try {
          const me = await api.completeSignup({ role, displayName: name.trim(), dateOfBirth: role === 'student' ? dob : undefined, classLevel: role === 'student' ? Number(cls) : undefined, languages: langs, subjects });
          setMe(me); router.replace(homeFor(me));
        } catch (e) { setError(friendlyError(e)); }
      }} />}>
      <Note>Use a first name and initial, like “Priya S.” Never put your phone number, school or address in your name.</Note>
      <Field label="Display name" value={name} onChange={setName} placeholder="Priya S." />
      {role === 'student' ? (
        <>
          <Field label="Date of birth (YYYY-MM-DD)" value={dob} onChange={setDob} placeholder="2011-03-14" />
          <T v="muted">Students under 18 need a parent to link their account and approve classes. Your date of birth is never shown to anyone.</T>
          <Field label="Class (1–12)" value={cls} onChange={setCls} placeholder="10" keyboard="number-pad" />
        </>
      ) : null}
      {role === 'teacher' ? (
        <View style={{ gap: 8 }}>
          <T v="strong">Subjects you teach</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{SUBJECTS.map((x) => <Chip key={x} label={x} on={subjects.includes(x)} onPress={() => toggle(subjects, setSubjects, x)} />)}</View>
        </View>
      ) : null}
      <View style={{ gap: 8 }}>
        <T v="strong">Languages</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{LANGS.map((x) => <Chip key={x} label={x} on={langs.includes(x)} onPress={() => toggle(langs, setLangs, x)} />)}</View>
      </View>
      {error ? <Note tone="danger">{error}</Note> : null}
    </Screen>
  );
}
