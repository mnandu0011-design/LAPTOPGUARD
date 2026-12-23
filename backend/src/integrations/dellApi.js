// Dell TechDirect lookup, shared by the Dell and Alienware providers.
const AUTH_URL = 'https://apigtwb2c.us.dell.com/auth/oauth/v2/token';
const DELL_URL = 'https://apigtwb2c.us.dell.com/PROD/sbil/eapi/v5/asset-entitlements';
const tokens = (s) => String(s || '').toLowerCase().replace(/\bdell\b/g, ' ').match(/[a-z0-9]+/g) || [];

export const dellOptions = {
  configured: (c) => !!(c.dellClientId && c.dellClientSecret),
  createLookup(config) {
    const http = config.fetch || fetch;
    const call = async (url, init) => {
      const res = await http(url, { ...init, signal: AbortSignal.timeout(8000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    };
  async function dell({ serial_number, model }) {
    const { dellClientId: id, dellClientSecret: secret } = config;
    if (!id || !secret) return { outcome: 'UNAVAILABLE', reason: 'Dell verification is not configured on this server (no API credentials).', raw: { error: 'credentials missing' } };
    const auth = await call(AUTH_URL, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString('base64')}` }, body: 'grant_type=client_credentials' });
    const list = await call(`${DELL_URL}?servicetags=${encodeURIComponent(serial_number)}`, { headers: { Authorization: `Bearer ${auth.access_token}`, Accept: 'application/json' } });
    const a = Array.isArray(list) ? list.find((x) => String(x.serviceTag).toUpperCase() === serial_number) : null;
    if (!a) return { outcome: 'UNAVAILABLE', reason: 'Dell returned an unexpected response.', raw: list };
    if (a.invalid) return { outcome: 'NOT_FOUND', reason: 'Dell has no record of this Service Tag.', data: { source: 'Dell TechDirect' }, raw: a };
    const data = {
      source: 'Dell TechDirect', product: a.systemDescription || a.productLineDescription || null, ship_date: a.shipDate || null,
      warranty: (a.entitlements || []).map((e) => ({ service: e.serviceLevelDescription, start: e.startDate, end: e.endDate })),
    };
    if (!a.systemDescription) return { outcome: 'UNAVAILABLE', reason: 'Dell did not return product details.', data, raw: a };
    const official = tokens(a.systemDescription), known = new Set([...official, ...tokens(a.productLineDescription)]);
    const mine = tokens(model);
    const same = mine.every((t) => known.has(t)) && official.filter((t) => /\d/.test(t)).every((t) => mine.includes(t));
    return same ? { outcome: 'MATCH', reason: 'Dell confirmed this Service Tag and model.', data, raw: a }
      : { outcome: 'MISMATCH', reason: `Dell lists this Service Tag as "${a.systemDescription}".`, data, raw: a };
  }
    return dell;
  },
};
