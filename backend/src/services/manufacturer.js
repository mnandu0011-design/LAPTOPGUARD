// Dispatches to one provider per manufacturer (see ../integrations).
import { generic, providers } from '../integrations/index.js';

export function createManufacturerVerifier(config) {
  const all = providers.map((make) => make(config));
  const fallback = generic(config);
  return {
    list: () => all.map((p) => ({ name: p.name, label: p.label, website: p.website, status: p.status() })),
    verify: (device) => (all.find((p) => p.name === device.brand) || fallback).verify(device),
  };
}
