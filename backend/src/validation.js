import { z } from 'zod';

export const BRANDS = ['HP', 'Dell', 'ASUS', 'Lenovo', 'Acer', 'MSI', 'Apple', 'Samsung', 'Microsoft', 'Other'];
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

export const deviceSchema = z.object({
  brand: z.enum(BRANDS, { error: 'Choose a brand from the list' }),
  model: text(1, 80, 'Model'),
  serial_number: text(3, 64, 'Serial number'),
  nickname: text(1, 60, 'Device name'),
  os: optText(60),
});
export const devicePatchSchema = deviceSchema.partial();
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
