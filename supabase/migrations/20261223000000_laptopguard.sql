-- LaptopGuard – PostgreSQL / Supabase schema with Row Level Security.
-- Mirrors the SQLite schema used by the Node backend (database/schema.sql + backend/src/db/migrate.js).
-- NOT YET APPLIED to any Supabase project: the backend still runs on SQLite.
-- The RLS rules are exercised by supabase/tests/rls.test.mjs against an in-process Postgres (PGlite),
-- not against a real Supabase instance.
--
-- Principles
--  * Browser clients (role "authenticated") never see token hashes, BLE identifiers or raw manufacturer data
--    except where stated, and can never set verification fields directly.
--  * Agent / detector tokens, location ingestion, verification and commands are written by the backend
--    with the service-role key. That key lives only in the server environment, never in the frontend.
--  * Admin decisions go through public.admin_review_device(), which enforces the reason, evidence and
--    owner-separation rules and writes the audit trail in the same transaction.


-- ---------------------------------------------------------------- profiles / admin
create table public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null,
  phone text,
  organization text,
  notify_in_app boolean not null default true,
  is_admin boolean not null default false,
  updated_at timestamptz not null default now()
);

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select is_admin from public.profiles where user_id = auth.uid()), false)
$$;

-- ---------------------------------------------------------------- devices
create table public.devices (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  brand text not null,
  model text not null,
  serial_number text not null,
  product_number text,
  nickname text not null,
  os text,
  processor text,
  ram text,
  storage text,
  purchase_date date,
  warranty_info text,
  status text not null default 'normal' check (status in ('normal','missing','recovered')),
  is_demo boolean not null default false,
  ble_enabled boolean not null default false,
  lost_at timestamptz, lost_note text, recovered_at timestamptz,
  verification_status text not null default 'PENDING'
    check (verification_status in ('VERIFIED','PENDING','FAILED','UNAVAILABLE','MANUAL_REVIEW','REJECTED')),
  verification_method text,
  verification_date timestamptz,
  verification_reason text,
  manufacturer_response jsonb,
  admin_reviewed_by uuid references auth.users(id),
  admin_review_date timestamptz,
  flags jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, serial_number)
);
-- One active registration per real serial, across all accounts (SQLite triggers devices_serial_*).
create unique index devices_active_serial on public.devices (lower(serial_number))
  where not is_demo and verification_status in ('VERIFIED','PENDING','MANUAL_REVIEW','UNAVAILABLE');
create index devices_owner on public.devices(owner_id);

create table public.device_documents (
  id uuid primary key default gen_random_uuid(),
  device_id uuid not null references public.devices(id) on delete cascade,
  kind text not null check (kind in ('invoice','label')),
  mime text not null,
  content bytea not null,        -- production option: move to Supabase Storage with a private bucket
  sha256 text, width int, height int,
  created_at timestamptz not null default now()
);
create index device_documents_sha on public.device_documents(sha256);

create table public.verification_checks (   -- raw manufacturer responses: admin-only
  id uuid primary key default gen_random_uuid(),
  device_id uuid not null references public.devices(id) on delete cascade,
  provider text not null, outcome text not null, reason text, http_status int,
  request_summary text, response_json jsonb,
  created_at timestamptz not null default now()
);

create table public.verification_history (  -- kept even if the device row is deleted
  id uuid primary key default gen_random_uuid(),
  device_id uuid not null, owner_id uuid not null, serial_number text not null,
  from_status text, to_status text not null, method text, reason text,
  actor_id uuid, created_at timestamptz not null default now()
);
create index verification_history_serial on public.verification_history(lower(serial_number));

-- ---------------------------------------------------------------- agents, tracking
create table public.device_agents (
  id uuid primary key default gen_random_uuid(),
  device_id uuid not null references public.devices(id) on delete cascade,
  agent_token_hash text not null unique,
  platform text not null default 'windows', agent_version text,
  consent_given_at timestamptz not null,
  tracking_paused boolean not null default false,
  last_seen_at timestamptz, revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.location_reports (
  id uuid primary key default gen_random_uuid(),
  device_id uuid not null references public.devices(id) on delete cascade,
  agent_id uuid references public.device_agents(id) on delete set null,
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  accuracy_m double precision check (accuracy_m is null or accuracy_m >= 0),
  source text not null check (source in ('gps','windows-location','wifi','ip','demo')),
  is_demo boolean not null default false,
  recorded_at timestamptz not null, received_at timestamptz not null default now()
);
create index location_reports_device on public.location_reports(device_id, recorded_at desc);

create table public.device_diagnostics (
  id uuid primary key default gen_random_uuid(),
  device_id uuid not null references public.devices(id) on delete cascade,
  agent_id uuid references public.device_agents(id) on delete set null,
  collected_at timestamptz not null, received_at timestamptz not null default now(),
  bluetooth_state text, bluetooth_detail text, ble_advertising text,
  wifi_adapter text, wifi_state text, internet boolean, server_reachable boolean,
  network_changed boolean not null default false, connection_failures int, last_internet_ok_at timestamptz,
  audio_available boolean, audio_detail text, location_provider text, raw_json jsonb
);
create index device_diagnostics_device on public.device_diagnostics(device_id, collected_at desc);

create table public.sound_commands (
  id uuid primary key default gen_random_uuid(),
  device_id uuid not null references public.devices(id) on delete cascade,
  agent_id uuid not null references public.device_agents(id) on delete cascade,
  requested_by uuid not null references auth.users(id) on delete cascade,
  command text not null check (command in ('play','stop')),
  status text not null default 'sent' check (status in ('sent','received','playing','stopped','expired','failed')),
  source text not null default 'web' check (source in ('web','voice')),
  error text,
  created_at timestamptz not null default now(), expires_at timestamptz not null,
  delivered_at timestamptz, acknowledged_at timestamptz
);
create index sound_commands_device on public.sound_commands(device_id, created_at desc);

-- ---------------------------------------------------------------- bluetooth detectors
create table public.ble_identifiers (       -- no client policy: backend only
  id uuid primary key default gen_random_uuid(),
  device_id uuid not null references public.devices(id) on delete cascade,
  identifier_hash text not null unique,
  valid_from timestamptz not null, valid_until timestamptz not null
);
create table public.detectors (
  id uuid primary key default gen_random_uuid(),
  registered_by uuid not null references auth.users(id) on delete cascade,
  label text not null,
  token_hash text not null unique,
  consent_given_at timestamptz not null,
  last_seen_at timestamptz, revoked_at timestamptz,
  created_at timestamptz not null default now()
);
create table public.ble_detections (
  id uuid primary key default gen_random_uuid(),
  identifier_hash text not null,
  device_id uuid not null references public.devices(id) on delete cascade,
  detector_id uuid not null references public.detectors(id) on delete cascade,
  latitude double precision check (latitude is null or latitude between -90 and 90),
  longitude double precision check (longitude is null or longitude between -180 and 180),
  accuracy_m double precision, rssi int,
  detected_at timestamptz not null, received_at timestamptz not null default now(),
  unique (identifier_hash, detector_id, detected_at)   -- replay protection
);
create index ble_detections_device on public.ble_detections(device_id, detected_at desc);

-- ---------------------------------------------------------------- user-facing records
create table public.alerts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  device_id uuid references public.devices(id) on delete cascade,
  type text not null, message text not null,
  created_at timestamptz not null default now(), read_at timestamptz
);
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  type text not null, title text not null, body text,
  created_at timestamptz not null default now(), read_at timestamptz
);
create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  action text not null, detail text, ip text,
  created_at timestamptz not null default now()
);
create table public.hardware_test_results (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  device_id uuid references public.devices(id) on delete set null,
  brand text not null, model text not null, os text not null, firmware text, bluetooth_adapter text,
  power_state text not null check (power_state in ('on','wifi_disconnected','sleep','hibernate','shutdown','battery_empty')),
  tested_at timestamptz not null,
  trials int not null check (trials >= 1),
  successes int not null check (successes >= 0),
  failures int not null check (failures >= 0),
  observations text, created_at timestamptz not null default now(),
  check (successes + failures <= trials)
);
-- revoked_tokens / password_resets from SQLite are not needed: Supabase Auth manages sessions and resets.

-- ================================================================ ownership helper
create or replace function public.owns_device(d uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.devices where id = d and owner_id = auth.uid())
$$;

-- ================================================================ RLS
alter table public.profiles enable row level security;
alter table public.devices enable row level security;
alter table public.device_documents enable row level security;
alter table public.verification_checks enable row level security;
alter table public.verification_history enable row level security;
alter table public.device_agents enable row level security;
alter table public.location_reports enable row level security;
alter table public.device_diagnostics enable row level security;
alter table public.sound_commands enable row level security;
alter table public.ble_identifiers enable row level security;
alter table public.detectors enable row level security;
alter table public.ble_detections enable row level security;
alter table public.alerts enable row level security;
alter table public.notifications enable row level security;
alter table public.audit_logs enable row level security;
alter table public.hardware_test_results enable row level security;

-- Start from nothing: clients get only what is granted below. The service role bypasses RLS.
revoke all on all tables in schema public from anon, authenticated;
revoke all on all functions in schema public from public, anon;

-- profiles: read/update own row; is_admin can never be changed by a client
grant select on public.profiles to authenticated;
grant insert (user_id, display_name, phone, organization, notify_in_app) on public.profiles to authenticated;
grant update (display_name, phone, organization, notify_in_app, updated_at) on public.profiles to authenticated;
create policy profiles_select on public.profiles for select to authenticated using (user_id = auth.uid() or public.is_admin());
create policy profiles_insert on public.profiles for insert to authenticated with check (user_id = auth.uid());
create policy profiles_update on public.profiles for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- devices: own devices (admins can read all). Verification columns are not writable by clients.
grant select on public.devices to authenticated;
grant insert (owner_id, brand, model, serial_number, product_number, nickname, os, processor, ram, storage, purchase_date)
  on public.devices to authenticated;
grant update (nickname, os, ble_enabled, status, lost_at, lost_note, recovered_at, updated_at) on public.devices to authenticated;
grant delete on public.devices to authenticated;
create policy devices_select on public.devices for select to authenticated using (owner_id = auth.uid() or public.is_admin());
create policy devices_insert on public.devices for insert to authenticated with check (owner_id = auth.uid());
create policy devices_update on public.devices for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy devices_delete on public.devices for delete to authenticated using (owner_id = auth.uid());

-- documents (evidence): owner and admin read; uploads go through the backend (type/size/hash checks)
grant select on public.device_documents to authenticated;
create policy documents_select on public.device_documents for select to authenticated
  using (public.owns_device(device_id) or public.is_admin());

-- raw manufacturer responses: admin only
grant select on public.verification_checks to authenticated;
create policy checks_select on public.verification_checks for select to authenticated using (public.is_admin());

-- verification history: owner sees their own, admin all
grant select on public.verification_history to authenticated;
create policy vhist_select on public.verification_history for select to authenticated
  using (owner_id = auth.uid() or public.is_admin());

-- agents: owner can see metadata but never the token hash; revoking/pausing goes via the backend
grant select (id, device_id, platform, agent_version, consent_given_at, tracking_paused, last_seen_at, revoked_at, created_at)
  on public.device_agents to authenticated;
create policy agents_select on public.device_agents for select to authenticated using (public.owns_device(device_id));

-- locations / diagnostics / sound commands: owner only (not even admins: location data is personal)
grant select on public.location_reports, public.device_diagnostics, public.sound_commands to authenticated;
create policy loc_select on public.location_reports for select to authenticated using (public.owns_device(device_id));
create policy diag_select on public.device_diagnostics for select to authenticated using (public.owns_device(device_id));
create policy sound_select on public.sound_commands for select to authenticated using (public.owns_device(device_id));

-- detectors: owner sees their own registration, never the token hash
grant select (id, registered_by, label, consent_given_at, last_seen_at, revoked_at, created_at) on public.detectors to authenticated;
create policy detectors_select on public.detectors for select to authenticated using (registered_by = auth.uid());

-- detections: only the laptop owner (detector location was shared with consent for this purpose)
grant select (id, device_id, detector_id, latitude, longitude, accuracy_m, rssi, detected_at, received_at)
  on public.ble_detections to authenticated;
create policy detections_select on public.ble_detections for select to authenticated using (public.owns_device(device_id));
-- ble_identifiers: no grant, no policy -> unreachable for clients

-- alerts / notifications: own; may mark as read only
grant select on public.alerts, public.notifications to authenticated;
grant update (read_at) on public.alerts, public.notifications to authenticated;
create policy alerts_select on public.alerts for select to authenticated using (owner_id = auth.uid());
create policy alerts_update on public.alerts for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy notif_select on public.notifications for select to authenticated using (user_id = auth.uid());
create policy notif_update on public.notifications for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- audit log: append-only from the backend; users read their own, admins read all
grant select on public.audit_logs to authenticated;
create policy audit_select on public.audit_logs for select to authenticated using (user_id = auth.uid() or public.is_admin());

-- hardware test results: own, full CRUD
grant select, insert, update, delete on public.hardware_test_results to authenticated;
create policy hw_all on public.hardware_test_results for all to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());

-- ================================================================ admin decision function
-- Mirrors backend/src/services/verification.js#review. Run as security definer so that admins
-- need no direct write access to devices.
create or replace function public.admin_review_device(p_device uuid, p_decision text, p_reason text)
returns text language plpgsql security definer set search_path = public as $$
declare d public.devices; new_status text;
begin
  if not public.is_admin() then raise exception 'admin only' using errcode = '42501'; end if;
  if p_decision not in ('APPROVE','REJECT','REQUEST_INFO') then raise exception 'invalid decision'; end if;
  if p_reason is null or length(trim(p_reason)) < 10 then raise exception 'a reason of at least 10 characters is required'; end if;
  select * into d from public.devices where id = p_device for update;
  if not found then raise exception 'device not found'; end if;
  if d.owner_id = auth.uid() then raise exception 'an admin cannot review their own device' using errcode = '42501'; end if;
  if p_decision = 'APPROVE' then
    if not exists (select 1 from public.device_documents where device_id = d.id and kind = 'invoice')
       or not exists (select 1 from public.device_documents where device_id = d.id and kind = 'label') then
      raise exception 'approval requires both an invoice and a label photograph on file';
    end if;
    new_status := 'VERIFIED';
  elsif p_decision = 'REJECT' then new_status := 'REJECTED';
  else new_status := 'PENDING'; end if;

  update public.devices set verification_status = new_status,
    verification_method = case when p_decision = 'APPROVE' then 'MANUAL_ADMIN_REVIEW' else verification_method end,
    verification_date = now(), verification_reason = p_reason,
    admin_reviewed_by = auth.uid(), admin_review_date = now(), updated_at = now()
  where id = d.id;
  insert into public.verification_history(device_id, owner_id, serial_number, from_status, to_status, method, reason, actor_id)
    values (d.id, d.owner_id, d.serial_number, d.verification_status, new_status, 'MANUAL_ADMIN_REVIEW', p_reason, auth.uid());
  insert into public.audit_logs(user_id, action, detail)
    values (auth.uid(), 'admin.verification.' || lower(p_decision), d.id::text || ': ' || p_reason);
  return new_status;
end $$;
revoke all on function public.admin_review_device(uuid, text, text) from public, anon;
grant execute on function public.admin_review_device(uuid, text, text) to authenticated;
grant execute on function public.is_admin(), public.owns_device(uuid) to authenticated;
