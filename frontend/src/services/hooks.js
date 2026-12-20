import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api.js';

/** Load data from the API; optional polling. `path` null disables the request. */
export function useApi(path, { interval = 0 } = {}) {
  const [state, setState] = useState({ data: null, error: null, loading: !!path });
  const alive = useRef(true);
  const load = useCallback(async (silent = false) => {
    if (!path) { setState({ data: null, error: null, loading: false }); return; }
    if (!silent) setState((s) => ({ ...s, loading: true, error: null }));
    try { const data = await api.get(path); if (alive.current) setState({ data, error: null, loading: false }); }
    catch (error) { if (alive.current) setState((s) => ({ data: silent ? s.data : null, error, loading: false })); }
  }, [path]);
  useEffect(() => {
    alive.current = true; load();
    let t; if (interval && path) t = setInterval(() => { if (!document.hidden) load(true); }, interval);
    return () => { alive.current = false; clearInterval(t); };
  }, [load, interval, path]);
  return { ...state, reload: () => load(true), reloadLoud: () => load(false) };
}

export function useDevicePicker() {
  const { data: devices, error, loading, reload } = useApi('/devices');
  const [selected, setSelected] = useState(() => { try { return sessionStorage.getItem('lg_device') || ''; } catch { return ''; } });
  const effective = devices?.find((d) => d.id === selected)?.id || devices?.[0]?.id || '';
  const select = (id) => { setSelected(id); try { sessionStorage.setItem('lg_device', id); } catch { /* ignore */ } };
  return { devices, error, loading, selectedId: effective, device: devices?.find((d) => d.id === effective) || null, select, reload };
}
