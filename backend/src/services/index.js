import { createAuthService } from './auth.js';
import { createDeviceService } from './devices.js';
import { createTrackingService } from './tracking.js';
import { createSoundService } from './sound.js';
import { createBleService } from './ble.js';
import { createVerificationService } from './verification.js';
import { createHardwareService, createDashboardService, createAdminService } from './misc.js';

export function createServices({ repos, config }) {
  const notify = (userId, type, title, body) => {
    const p = repos.users.byId(userId);
    if (p && p.notify_in_app) repos.notifications.create(userId, type, title, body);
  };
  const deps = { repos, config, notify };
  const devices = createDeviceService(deps);
  const extras = {
    profileGet: (id) => repos.users.byId(id),
    profileUpdate: (id, d) => repos.users.updateProfile(id, d),
    audit: (id) => repos.audit.list(id, 50),
    notifications: {
      list: (id) => ({ notifications: repos.notifications.list(id), alerts: repos.notifications.listAlerts(id), unread: repos.notifications.unread(id) }),
      readAll: (id) => repos.notifications.markAll(id),
      read: (id, nid) => repos.notifications.markRead(id, nid),
      readAlert: (id, aid) => repos.notifications.markAlertRead(id, aid),
    },
  };
  const verification = createVerificationService({ ...deps, devices });
  return {
    ...extras,
    health: () => repos.admin.dbOk(),
    admin: createAdminService({ repos, verification }),
    auth: createAuthService(deps), devices, verification, tracking: createTrackingService(deps), sound: createSoundService(deps),
    ble: createBleService(deps), hardware: createHardwareService(deps), dashboard: createDashboardService({ repos, config, devices }),
  };
}
