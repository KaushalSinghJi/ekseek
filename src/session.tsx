import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, type Me } from './data';

type Session = { me: Me | null; ready: boolean; refresh: () => Promise<Me | null>; setMe: (m: Me | null) => void };
const Ctx = createContext<Session>({ me: null, ready: false, refresh: async () => null, setMe: () => {} });

export function SessionProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [ready, setReady] = useState(false);
  const refresh = useCallback(async () => {
    try { const m = await api.getMe(); setMe(m); return m; } catch { setMe(null); return null; } finally { setReady(true); }
  }, []);
  useEffect(() => { refresh(); }, [refresh]);
  return <Ctx.Provider value={{ me, ready, refresh, setMe }}>{children}</Ctx.Provider>;
}

export const useSession = () => useContext(Ctx);

export function homeFor(me: Me | null): '/welcome' | '/home' | '/parent' | '/tutor' {
  if (!me) return '/welcome';
  return me.role === 'student' ? '/home' : me.role === 'parent' ? '/parent' : '/tutor';
}
