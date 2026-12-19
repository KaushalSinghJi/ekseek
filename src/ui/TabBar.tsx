import { usePathname, useRouter } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Role } from '../data';
import { C } from './kit';

const TABS: Record<Role, { href: string; label: string; glyph: string }[]> = {
  student: [
    { href: '/home', label: 'Find', glyph: '⌕' },
    { href: '/classes', label: 'Classes', glyph: '▤' },
    { href: '/chats', label: 'Chat', glyph: '✉' },
    { href: '/account', label: 'Account', glyph: '◎' },
  ],
  parent: [
    { href: '/parent', label: 'Home', glyph: '⌂' },
    { href: '/classes', label: 'Classes', glyph: '▤' },
    { href: '/chats', label: 'Chats', glyph: '✉' },
    { href: '/account', label: 'Account', glyph: '◎' },
  ],
  teacher: [
    { href: '/tutor', label: 'Home', glyph: '⌂' },
    { href: '/availability', label: 'Schedule', glyph: '▦' },
    { href: '/chats', label: 'Chat', glyph: '✉' },
    { href: '/account', label: 'Account', glyph: '◎' },
  ],
};

export function TabBar({ role }: { role: Role }) {
  const router = useRouter();
  const path = usePathname();
  return (
    <SafeAreaView edges={['bottom']} style={{ backgroundColor: '#fff', borderTopWidth: 1, borderTopColor: C.line }}>
      <View accessibilityRole="tablist" style={{ flexDirection: 'row', height: 62 }}>
        {TABS[role].map((t) => {
          const on = path === t.href;
          return (
            <Pressable key={t.href} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={t.label}
              onPress={() => { if (!on) router.replace(t.href as never); }}
              style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2 }}>
              <Text style={{ fontSize: 20, color: on ? C.accent : C.muted }}>{t.glyph}</Text>
              <Text style={{ fontSize: 11, fontWeight: on ? '700' : '500', color: on ? C.accent : C.muted }}>{t.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </SafeAreaView>
  );
}
