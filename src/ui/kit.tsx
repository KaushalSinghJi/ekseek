import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ActivityIndicator, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, Switch, Text, TextInput, View,
  type StyleProp, type TextStyle, type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { friendlyError } from '../data/api';

export const C = {
  ground: '#F7F6F2', card: '#FFFFFF', ink: '#16213E', body: '#4A5168', muted: '#5B6275', line: '#E4E2DA', soft: '#EEECE6',
  accent: '#C2410C', accentDark: '#9A3412', accentTint: '#FFF1E6',
  safe: '#0F766E', safeDark: '#0B4F4A', safeTint: '#E6F4F1',
  info: '#EEF0F6', infoInk: '#2A3557', danger: '#B91C1C', dangerTint: '#FEE2E2', disabled: '#A4A8B5',
};

export function T({ v = 'body', style, children, ...rest }: {
  v?: 'title' | 'h1' | 'h2' | 'body' | 'small' | 'muted' | 'label' | 'strong';
  style?: StyleProp<TextStyle>; children: ReactNode; numberOfLines?: number; accessibilityRole?: 'header';
}) {
  return <Text style={[s[v], style]} accessibilityRole={v === 'h1' || v === 'title' ? 'header' : rest.accessibilityRole} {...rest}>{children}</Text>;
}

export function Screen({ title, subtitle, back = true, right, children, footer, bottom, scroll = true, onRefresh, dark }: {
  title?: string; subtitle?: string; back?: boolean; right?: ReactNode; children: ReactNode; footer?: ReactNode; bottom?: ReactNode;
  scroll?: boolean; onRefresh?: () => Promise<void> | void; dark?: boolean;
}) {
  const router = useRouter();
  const [refreshing, setRefreshing] = useState(false);
  const header = (title || back || right) ? (
    <View style={s.header}>
      {back ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Back" hitSlop={8} onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} style={s.iconBtn}>
          <Text style={[s.backArrow, dark && { color: '#fff' }]}>‹</Text>
        </Pressable>
      ) : null}
      <View style={{ flex: 1, paddingLeft: back ? 0 : 8 }}>
        {title ? <T v="h1" style={[{ fontSize: 22 }, dark && { color: '#fff' }]} numberOfLines={1}>{title}</T> : null}
        {subtitle ? <T v="muted" style={dark ? { color: '#B8BFD6' } : undefined} numberOfLines={1}>{subtitle}</T> : null}
      </View>
      {right}
    </View>
  ) : null;
  const body = scroll ? (
    <ScrollView
      contentContainerStyle={{ padding: 20, paddingTop: 8, gap: 14, paddingBottom: 32 }}
      keyboardShouldPersistTaps="handled"
      refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); try { await onRefresh(); } finally { setRefreshing(false); } }} /> : undefined}
    >{children}</ScrollView>
  ) : <View style={{ flex: 1 }}>{children}</View>;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: dark ? '#0E1530' : C.ground }} edges={footer || bottom ? ['top', 'left', 'right'] : ['top', 'left', 'right', 'bottom']}>
      {header}
      <View style={{ flex: 1 }}>{body}</View>
      {footer ? <SafeAreaView edges={bottom ? [] : ['bottom']} style={s.footer}>{footer}</SafeAreaView> : null}
      {bottom}
    </SafeAreaView>
  );
}

export function Button({ title, onPress, kind = 'primary', disabled, loading, style, small, accessibilityLabel }: {
  title: string; onPress: () => void | Promise<void>; kind?: 'primary' | 'secondary' | 'safe' | 'dark' | 'danger' | 'link';
  disabled?: boolean; loading?: boolean; style?: StyleProp<ViewStyle>; small?: boolean; accessibilityLabel?: string;
}) {
  const [busy, setBusy] = useState(false);
  const off = disabled || loading || busy;
  const bg = { primary: C.accent, secondary: C.card, safe: C.safe, dark: C.ink, danger: C.danger, link: 'transparent' }[kind];
  const fg = kind === 'secondary' ? C.ink : kind === 'link' ? C.accent : '#fff';
  return (
    <Pressable
      accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? title} accessibilityState={{ disabled: off, busy: loading || busy }}
      disabled={off}
      onPress={async () => { setBusy(true); try { await onPress(); } finally { setBusy(false); } }}
      style={({ pressed }) => [
        s.btn, small && s.btnSmall, { backgroundColor: off && kind !== 'link' && kind !== 'secondary' ? C.disabled : bg },
        kind === 'secondary' && { borderWidth: 1.5, borderColor: C.line }, pressed && { opacity: 0.85 }, style,
      ]}
    >
      {loading || busy ? <ActivityIndicator color={fg} /> : <Text style={[s.btnText, small && { fontSize: 14 }, { color: off && kind === 'secondary' ? C.disabled : fg }]}>{title}</Text>}
    </Pressable>
  );
}

export function Card({ children, style, onPress, accessibilityLabel }: { children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void; accessibilityLabel?: string }) {
  if (onPress) {
    return <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} onPress={onPress} style={({ pressed }) => [s.card, style, pressed && { borderColor: C.ink }]}>{children}</Pressable>;
  }
  return <View style={[s.card, style]}>{children}</View>;
}

export function Note({ children, tone = 'info', style }: { children: ReactNode; tone?: 'info' | 'safe' | 'warn' | 'danger'; style?: StyleProp<ViewStyle> }) {
  const bg = { info: C.info, safe: C.safeTint, warn: C.accentTint, danger: C.dangerTint }[tone];
  const fg = { info: C.infoInk, safe: C.safeDark, warn: '#7C2D12', danger: '#7F1D1D' }[tone];
  return <View style={[{ backgroundColor: bg, borderRadius: 14, padding: 14 }, style]}>{typeof children === 'string' ? <Text style={{ color: fg, fontSize: 13, lineHeight: 19 }}>{children}</Text> : children}</View>;
}

export function Chip({ label, on, onPress }: { label: string; on?: boolean; onPress?: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: !!on }} onPress={onPress}
      style={[s.chip, on ? { backgroundColor: C.ink, borderColor: C.ink } : null]}>
      <Text style={{ fontWeight: '600', fontSize: 14, color: on ? '#fff' : C.ink }}>{label}</Text>
    </Pressable>
  );
}

export function Badge({ label, tone = 'safe' }: { label: string; tone?: 'safe' | 'info' | 'warn' | 'muted' }) {
  const bg = { safe: C.safeTint, info: C.info, warn: C.accentTint, muted: C.soft }[tone];
  const fg = { safe: C.safeDark, info: C.ink, warn: C.accentDark, muted: C.body }[tone];
  return <View style={{ backgroundColor: bg, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 7, alignSelf: 'flex-start' }}><Text style={{ color: fg, fontSize: 12, fontWeight: '600' }}>{label}</Text></View>;
}

export function Avatar({ name, size = 48, tone = 'accent' }: { name: string; size?: number; tone?: 'accent' | 'safe' | 'ink' }) {
  const initials = name.replace(/[^A-Za-z ]/g, '').split(/\s+/).filter(Boolean).map((w) => w[0]).join('').slice(0, 2).toUpperCase() || '?';
  const bg = { accent: C.accentTint, safe: C.safeTint, ink: C.info }[tone];
  const fg = { accent: C.accentDark, safe: C.safeDark, ink: C.ink }[tone];
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: size, height: size, borderRadius: size * 0.28, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: fg, fontWeight: '800', fontSize: size * 0.36 }}>{initials}</Text>
    </View>
  );
}

export function Toggle({ label, value, onChange, disabled }: { label: string; value: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <View style={s.row}>
      <Text style={{ flex: 1, fontSize: 15, color: C.ink }}>{label}</Text>
      <Switch accessibilityLabel={label} value={value} onValueChange={onChange} disabled={disabled} trackColor={{ true: C.safe, false: C.disabled }} thumbColor="#fff" />
    </View>
  );
}

export function KV({ k, v, bold }: { k: string; v: string; bold?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 3 }}>
      <Text style={{ color: C.body, fontSize: 14, flexShrink: 1 }}>{k}</Text>
      <Text style={{ color: C.ink, fontSize: bold ? 16 : 14, fontWeight: bold ? '700' : '500' }}>{v}</Text>
    </View>
  );
}

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable accessibilityLabel="Close" style={{ flex: 1, backgroundColor: 'rgba(22,33,62,0.45)' }} onPress={onClose} />
      <SafeAreaView edges={['bottom']} style={{ backgroundColor: '#fff', borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 20, gap: 12 }}>
        <T v="h2" style={{ fontSize: 18 }}>{title}</T>
        {children}
        <Button kind="link" title="Close" onPress={onClose} />
      </SafeAreaView>
    </Modal>
  );
}

export function Loading() {
  return <View style={{ padding: 40, alignItems: 'center' }}><ActivityIndicator color={C.accent} /></View>;
}

export function ErrorNote({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  if (!error) return null;
  return (
    <Note tone="danger">
      <Text style={{ color: '#7F1D1D', fontSize: 14, lineHeight: 20 }}>{friendlyError(error)}</Text>
      {onRetry ? <Button kind="link" small title="Try again" onPress={onRetry} /> : null}
    </Note>
  );
}

export function Empty({ title, body }: { title: string; body?: string }) {
  return (
    <View style={{ padding: 24, borderRadius: 16, borderWidth: 1.5, borderStyle: 'dashed', borderColor: '#D6D3C9', alignItems: 'center', gap: 6 }}>
      <T v="strong" style={{ textAlign: 'center' }}>{title}</T>
      {body ? <T v="muted" style={{ textAlign: 'center', lineHeight: 19 }}>{body}</T> : null}
    </View>
  );
}

/** Load data when the screen comes into focus; returns data, error, loading and reload. */
export function useLoad<V>(fn: () => Promise<V>, deps: unknown[] = []) {
  const [data, setData] = useState<V | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const fnRef = useRef(fn);
  fnRef.current = fn;
  const reload = useCallback(async () => {
    setError(null);
    try { setData(await fnRef.current()); } catch (e) { setError(e); } finally { setLoading(false); }
  }, []);
  useFocusEffect(useCallback(() => { reload(); }, [reload, ...deps])); // eslint-disable-line react-hooks/exhaustive-deps
  return { data, error, loading, reload, setData };
}

export function useNow(intervalMs = 30_000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), intervalMs); return () => clearInterval(t); }, [intervalMs]);
  return now;
}

const s = StyleSheet.create({
  title: { fontSize: 28, fontWeight: '800', color: C.ink, letterSpacing: -0.5, lineHeight: 33 },
  h1: { fontSize: 24, fontWeight: '800', color: C.ink, letterSpacing: -0.4 },
  h2: { fontSize: 17, fontWeight: '700', color: C.ink },
  body: { fontSize: 15, color: C.body, lineHeight: 22 },
  strong: { fontSize: 15, color: C.ink, fontWeight: '600' },
  small: { fontSize: 13, color: C.body, lineHeight: 18 },
  muted: { fontSize: 13, color: C.muted, lineHeight: 18 },
  label: { fontSize: 12, color: C.accentDark, fontWeight: '700', letterSpacing: 0.4 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingTop: 8, paddingBottom: 6, gap: 4, minHeight: 56 },
  iconBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  backArrow: { fontSize: 34, lineHeight: 36, color: C.ink, marginTop: -4 },
  footer: { backgroundColor: '#fff', borderTopWidth: 1, borderTopColor: C.line, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 12, gap: 8 },
  btn: { minHeight: 52, borderRadius: 14, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18 },
  btnSmall: { minHeight: 44, borderRadius: 12, paddingHorizontal: 14 },
  btnText: { fontSize: 16, fontWeight: '600' },
  card: { backgroundColor: C.card, borderRadius: 16, padding: 14, borderWidth: 1.5, borderColor: C.line },
  chip: { height: 40, paddingHorizontal: 16, borderRadius: 20, borderWidth: 1.5, borderColor: C.line, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 52, gap: 12 },
});

/** A labelled text box. */
export function Field({ label, value, onChange, placeholder, multiline, autoCapitalize = 'sentences', keyboardType }: {
  label: string; value: string; onChange: (v: string) => void; placeholder?: string; multiline?: boolean;
  autoCapitalize?: 'none' | 'sentences'; keyboardType?: 'default' | 'email-address';
}) {
  return (
    <View style={{ gap: 6 }}>
      <T v="label">{label}</T>
      <TextInput
        accessibilityLabel={label} value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor="#6B7185"
        multiline={multiline} autoCapitalize={autoCapitalize} autoCorrect={autoCapitalize !== 'none'} keyboardType={keyboardType}
        style={{ minHeight: multiline ? 84 : 48, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, color: C.ink, backgroundColor: '#fff',
          borderRadius: 12, borderWidth: 1.5, borderColor: C.line, textAlignVertical: multiline ? 'top' : 'center' }}
      />
    </View>
  );
}
