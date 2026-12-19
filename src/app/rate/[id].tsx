import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { api, friendlyError } from '../../data';
import { useSession } from '../../session';
import { homeFor } from '../../session';
import { Avatar, Button, C, Chip, ErrorNote, Loading, Note, Screen, T, useLoad } from '../../ui/kit';
import { whenLabel } from '../../ui/format';

const WORDS = ['', 'Poor', 'Below average', 'Good', 'Very good', 'Excellent'];
const STUDENT_TAGS = ['Clear explanations', 'Patient', 'On time', 'Good examples', 'Checked my doubts', 'Went too fast'];
const TEACHER_TAGS = ['Prepared', 'On time', 'Asks good questions', 'Attentive', 'Needs more practice'];

export default function Rate() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { me } = useSession();
  const { data: b, error, reload } = useLoad(() => api.getBooking(id), [id]);
  const [stars, setStars] = useState(0);
  const [tags, setTags] = useState<string[]>([]);
  const [comment, setComment] = useState('');
  const [err, setErr] = useState('');
  const [done, setDone] = useState(false);
  if (!b || !me) return <Screen title="Rate">{error ? <ErrorNote error={error} onRetry={reload} /> : <Loading />}</Screen>;
  const teacherView = me.id === b.teacherId;
  const other = teacherView ? b.studentName : b.teacherName;

  if (done) {
    return (
      <Screen back={false}>
        <View style={{ alignItems: 'center', gap: 12, marginTop: 60 }}>
          <View style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: C.safeTint, alignItems: 'center', justifyContent: 'center' }}><Text style={{ fontSize: 32, color: C.safe }}>✓</Text></View>
          <T v="h1">Thanks, {me.displayName}</T>
          <T style={{ textAlign: 'center' }}>{teacherView ? 'Your feedback helps the student, and stays private until they rate you too.' : `Your rating helps other students choose. ${b.teacherName}'s payment for this class is released.`}</T>
        </View>
        {!teacherView ? <Button title={`Book another class with ${b.teacherName}`} onPress={() => router.replace({ pathname: '/book/[id]', params: { id: b.teacherId } })} /> : null}
        <Button kind="secondary" title="Back to home" onPress={() => router.replace(homeFor(me))} />
      </Screen>
    );
  }

  return (
    <Screen title="Rate the class" subtitle={`${b.subject} · ${whenLabel(b.startsMs)}`}
      footer={<Button title="Submit rating" onPress={async () => {
        setErr('');
        if (!stars) { setErr('Pick a star rating first'); return; }
        try { await api.rateBooking(b.id, stars, tags, comment); setDone(true); } catch (e) { setErr(friendlyError(e)); }
      }} />}>
      <View style={{ alignItems: 'center', gap: 6 }}>
        <Avatar name={other} size={64} />
        <T v="h1" style={{ textAlign: 'center' }}>How was your class with {other}?</T>
      </View>
      <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', justifyContent: 'center', gap: 4 }}>
        {[1, 2, 3, 4, 5].map((n) => (
          <Pressable key={n} accessibilityRole="radio" accessibilityState={{ checked: n === stars }} accessibilityLabel={`${n} star${n > 1 ? 's' : ''}`}
            onPress={() => { setStars(n); setErr(''); }} style={{ width: 52, height: 52, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ fontSize: 38, color: C.accent }}>{n <= stars ? '★' : '☆'}</Text>
          </Pressable>
        ))}
      </View>
      <T v="strong" style={{ textAlign: 'center', color: C.accentDark, minHeight: 22 }}>{WORDS[stars]}</T>
      {err ? <Note tone="danger">{err}</Note> : null}
      <T v="h2">What stood out?</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {(teacherView ? TEACHER_TAGS : STUDENT_TAGS).map((t) => <Chip key={t} label={t} on={tags.includes(t)} onPress={() => setTags(tags.includes(t) ? tags.filter((x) => x !== t) : [...tags, t])} />)}
      </View>
      <T v="h2">Anything to add? <Text style={{ fontWeight: '400', fontSize: 13, color: C.muted }}>(optional)</Text></T>
      <TextInput accessibilityLabel="Comment" value={comment} onChangeText={setComment} multiline maxLength={500} placeholder="What helped, or what could be better" placeholderTextColor="#6B7185"
        style={{ minHeight: 90, padding: 14, borderRadius: 14, borderWidth: 1.5, borderColor: C.line, backgroundColor: '#fff', fontSize: 15, color: C.ink, textAlignVertical: 'top' }} />
      <Note>{`${other} sees your rating only after rating you too, or after 48 hours, so neither of you can rate in return. Shared ratings never show your name.`}</Note>
    </Screen>
  );
}
