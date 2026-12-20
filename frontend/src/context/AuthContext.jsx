import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, getToken, setToken, setUnauthorizedHandler } from '../services/api.js';

const Ctx = createContext(null);
export const useAuth = () => useContext(Ctx);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(!!getToken());

  useEffect(() => {
    setUnauthorizedHandler(() => { setToken(null); setUser(null); });
    if (!getToken()) return;
    api.get('/auth/me').then((d) => setUser(d.user)).catch(() => setToken(null)).finally(() => setLoading(false));
  }, []);

  const finish = useCallback((d) => { setToken(d.token); setUser(d.user); return d.user; }, []);
  const value = useMemo(() => ({
    user, loading,
    login: async (email, password) => finish(await api.post('/auth/login', { email, password })),
    register: async (body) => finish(await api.post('/auth/register', body)),
    logout: async () => { try { await api.post('/auth/logout'); } catch { /* token may already be invalid */ } setToken(null); setUser(null); },
    refresh: async () => setUser((await api.get('/auth/me')).user),
    clear: () => { setToken(null); setUser(null); },
  }), [user, loading, finish]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
