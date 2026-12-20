import { notFound } from '../lib/errors.js';

export function createHardwareService({ repos }) {
  const summarize = (rows) => {
    const g = new Map();
    for (const r of rows) {
      const k = [r.brand, r.model, r.os, r.firmware || '-', r.power_state].join('|');
      const x = g.get(k) || { brand: r.brand, model: r.model, os: r.os, firmware: r.firmware, power_state: r.power_state, trials: 0, successes: 0, failures: 0, records: 0 };
      x.trials += r.trials; x.successes += r.successes; x.failures += r.failures; x.records += 1; g.set(k, x);
    }
    return [...g.values()].map((x) => {
      const rate = x.trials ? x.successes / x.trials : 0;
      // Support is only declared after repeatable evidence: >= 5 trials and >= 80% successful detections.
      const verdict = x.trials < 5 ? 'INCONCLUSIVE' : rate >= 0.8 ? 'SUPPORTED' : 'NOT_SUPPORTED';
      return { ...x, success_rate: Math.round(rate * 100), verdict };
    });
  };
  return {
    list(user) { const rows = repos.hardware.list(user.id); return { results: rows, summary: summarize(rows) }; },
    create(user, data, ctx) {
      if (data.device_id && !repos.devices.getOwned(data.device_id, user.id)) throw notFound('Laptop not found');
      const id = repos.hardware.create(user.id, data);
      repos.audit.add(user.id, 'hardware.test_added', `${data.model} ${data.power_state}`, ctx.ip);
      return { id };
    },
    remove(user, id) { if (!repos.hardware.remove(id, user.id)) throw notFound('Test record not found'); },
  };
}

export function createDashboardService({ repos, config, devices }) {
  return {
    get(user) {
      const list = devices.list(user);
      const real = list.filter((d) => !d.is_demo);
      const since = new Date(Date.now() - 6 * 86400000).toISOString().slice(0, 10) + 'T00:00:00.000Z';
      const byDay = new Map(repos.locations.activityByDay(user.id, since).map((r) => [r.day, r.count]));
      const activity = Array.from({ length: 7 }, (_, i) => { const day = new Date(Date.now() - (6 - i) * 86400000).toISOString().slice(0, 10); return { day, count: byDay.get(day) || 0 }; });
      return {
        counts: {
          total: list.length,
          online: real.filter((d) => d.tracking.connection === 'ONLINE').length,
          offline: real.filter((d) => ['OFFLINE', 'NOT_PAIRED', 'REVOKED'].includes(d.tracking.connection)).length,
          lost: list.filter((d) => d.status === 'missing').length,
          recovered: list.filter((d) => d.status === 'recovered').length,
          demo: list.length - real.length,
        },
        status_breakdown: ['LIVE', 'LAST_SEEN', 'NO_LOCATION', 'DEMO'].map((s) => ({ status: s, count: list.filter((d) => d.tracking.status === s).length })),
        latest_location: repos.locations.latestRealByOwner(user.id) || null,
        latest_detection: repos.ble.latestForOwner(user.id) || null,
        notifications: repos.notifications.list(user.id, 5),
        unread: repos.notifications.unread(user.id),
        activity,
        freshness_seconds: config.freshnessSeconds,
      };
    },
  };
}
