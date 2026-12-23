import { z } from 'zod';
import { laptopIssues, normalizeSerial } from '../../shared/laptopRules.js';

import { canonicalBrand } from '../../shared/manufacturers.js';
export const POWER_STATES = ['on', 'wifi_disconnected', 'sleep', 'hibernate', 'shutdown', 'battery_empty'];
export const LOCATION_SOURCES = ['gps', 'windows-location', 'wifi', 'ip'];

const text = (min, max, label) => z.string({ error: `${label} is required` }).trim().min(min, `${label} must be at least ${min} character(s)`).max(max, `${label} must be at most ${max} characters`);
const optText = (max) => z.string().trim().max(max).optional().nullable().transform((v) => (v ? v : null));
const password = z.string({ error: 'Password is required' }).min(8, 'Password must be at least 8 characters').max(72, 'Password must be at most 72 characters')
  .regex(/[A-Za-z]/, 'Password needs at least one letter').regex(/\d/, 'Password needs at least one number');
const email = z.string({ error: 'Email is required' }).trim().toLowerCase().max(254).regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Enter a valid email address');
const isoDate = z.string().datetime({ offset: true, message: 'Must be an ISO date-time' });

export const registerSchema = z.object({ email, password, display_name: text(2, 60, 'Name') });
export const loginSchema = z.object({ email, password: z.string().min(1, 'Password is required').max(200) });
export const forgotSchema = z.object({ email });
export const resetSchema = z.object({ token: text(10, 200, 'Reset code'), password });
export const changePasswordSchema = z.object({ current_password: z.string().min(1).max(200), new_password: password });
export const deleteAccountSchema = z.object({ password: z.string().min(1).max(200) });
export const profileSchema = z.object({ display_name: text(2, 60, 'Name').optional(), phone: optText(30), organization: optText(80), notify_in_app: z.boolean().optional() });

export const IDENTITY_FIELDS = ['brand', 'model', 'serial_number', 'product_number', 'purchase_date'];
export const SPEC_FIELDS = ['processor', 'ram', 'storage', 'os', 'warranty_info'];
const field = (max) => z.string().trim().max(max, `Must be at most ${max} characters`).nullish().transform((v) => v || null);
const deviceShape = {
  brand: z.string({ error: 'Choose or type a manufacturer' }).trim().min(2, 'Choose or type a manufacturer').max(40).transform(canonicalBrand),
  model: field(80), serial_number: field(64).transform((v) => (v ? normalizeSerial(v) : v)), nickname: field(60),
  product_number: field(30), processor: field(80), ram: field(10), storage: field(30), os: field(60), purchase_date: field(10), warranty_info: field(300),
};
// Unknown keys (such as verification_status) are stripped, so clients cannot set them.
export const laptopSchema = z.object(deviceShape).superRefine((v, ctx) => {
  for (const [path, message] of Object.entries(laptopIssues(v))) ctx.addIssue({ code: 'custom', path: [path], message });
});
export const deviceSchema = laptopSchema;
export const devicePatchSchema = z.object({ ...deviceShape, nickname: text(1, 60, 'Device name') }).partial()
  .transform((v) => Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined)));
export const reviewSchema = z.object({ action: z.enum(['APPROVE', 'REJECT', 'REQUEST_INFO']), reason: text(10, 500, 'Reason') });
export const documentKindSchema = z.enum(['invoice', 'label'], { error: 'kind must be invoice or label' });
export const statusSchema = z.enum(['VERIFIED', 'PENDING', 'FAILED', 'UNAVAILABLE', 'MANUAL_REVIEW', 'REJECTED']).default('MANUAL_REVIEW');
export const lostSchema = z.object({ note: optText(500) });
export const bleToggleSchema = z.object({ enabled: z.boolean() });

export const pairSchema = z.object({
  consent: z.literal(true, { error: 'Tracking consent is required to pair an agent' }),
  platform: z.enum(['windows', 'linux', 'macos']).default('windows'),
});
export const agentPatchSchema = z.object({ paused: z.boolean() });

export const locationSchema = z.object({
  latitude: z.number({ error: 'latitude must be a number' }).min(-90).max(90),
  longitude: z.number({ error: 'longitude must be a number' }).min(-180).max(180),
  accuracy_m: z.number().min(0).max(100000).optional().nullable(),
  source: z.enum(LOCATION_SOURCES, { error: 'source must be gps, windows-location, wifi or ip' }),
  recorded_at: isoDate.optional(),
  agent_version: z.string().max(30).optional(),
}).refine((v) => !(v.latitude === 0 && v.longitude === 0), { message: 'Coordinates 0,0 are not a valid location', path: ['latitude'] });

export const agentStatusSchema = z.object({ status: z.enum(['received', 'playing', 'stopped', 'failed']), error: z.string().max(300).optional() });

export const detectorSchema = z.object({ label: text(2, 60, 'Detector name'), consent: z.literal(true, { error: 'Detector opt-in consent is required' }) });
export const detectionSchema = z.object({
  identifier: text(16, 128, 'identifier'),
  latitude: z.number().min(-90).max(90).optional().nullable(),
  longitude: z.number().min(-180).max(180).optional().nullable(),
  accuracy_m: z.number().min(0).max(100000).optional().nullable(),
  rssi: z.number().int().min(-130).max(10).optional().nullable(),
  detected_at: isoDate,
});

export const hardwareSchema = z.object({
  device_id: z.string().uuid().optional().nullable(),
  brand: text(1, 40, 'Brand'),
  model: text(1, 80, 'Exact model'),
  os: text(1, 80, 'Operating system'),
  firmware: optText(80),
  bluetooth_adapter: optText(80),
  power_state: z.enum(POWER_STATES, { error: 'Choose a power state' }),
  tested_at: z.string().regex(/^\d{4}-\d{2}-\d{2}/, 'Use a date like 2026-12-19'),
  trials: z.number().int().min(1).max(10000),
  successes: z.number().int().min(0),
  failures: z.number().int().min(0),
  observations: optText(2000),
}).refine((v) => v.successes + v.failures <= v.trials, { message: 'Successes + failures cannot exceed the number of trials', path: ['trials'] });

const nstr = (max) => z.string().max(max).optional().nullable();
export const diagnosticsSchema = z.object({
  agent_version: nstr(30), collected_at: isoDate,
  bluetooth: z.object({ state: z.enum(['ENABLED', 'DISABLED', 'NOT_SUPPORTED', 'PERMISSION_DENIED', 'AVAILABLE', 'UNKNOWN']), adapter_name: nstr(120), detail: nstr(300), method: nstr(80) }).optional(),
  wifi: z.object({ adapter: z.enum(['PRESENT', 'ABSENT', 'UNKNOWN']), state: z.enum(['CONNECTED', 'DISCONNECTED', 'DISABLED', 'UNKNOWN']), ssid_hash: nstr(64), detail: nstr(300), method: nstr(80) }).optional(),
  network: z.object({ internet: z.boolean(), server_reachable: z.boolean(), checked_via: nstr(120) }).optional(),
  audio: z.object({ available: z.boolean().nullable(), detail: nstr(300) }).optional(),
  location: z.object({ provider: z.enum(['windows-location', 'ip', 'none', 'wifi', 'gps']), detail: nstr(300) }).optional(),
  ble_advertising: z.object({ state: z.enum(['STARTED', 'STOPPED', 'ABORTED', 'NOT_RUNNING', 'UNSUPPORTED']), detail: nstr(300) }).optional(),
  network_changed: z.boolean().optional(), connection_failures: z.number().int().min(0).max(1000000).optional().nullable(),
  last_internet_ok_at: isoDate.optional().nullable(),
});
export const voiceStatusSchema = z.object({ command: z.string().max(60), heard: z.string().max(200), outcome: z.enum(['understood', 'unsupported']) });
