import { MANUFACTURERS, UNAVAILABLE_MESSAGE } from '../../../shared/manufacturers.js';
import { laptopIssues, normalizeSerial } from '../../../shared/laptopRules.js';

// A provider without createLookup is manual only and never calls the network.
export function defineProvider(name, { createLookup, configured = () => false } = {}) {
  const [, label, website] = MANUFACTURERS.find(([n]) => n === name) || [name, name, ''];
  return (config) => {
    const lookup = createLookup?.(config);
    let live = false; // true only after the manufacturer has really answered
    return {
      name, label, website,
      validateSerial: (s) => laptopIssues({ brand: name, serial_number: normalizeSerial(s) }).serial_number || null,
      status: () => (!lookup ? 'Manual verification only' : !configured(config) ? 'Credentials required' : live ? 'Connected' : 'API access pending'),
      async verify(device) {
        if (!lookup) return { outcome: 'MANUAL_ONLY', reason: UNAVAILABLE_MESSAGE };
        try {
          const r = await lookup(device);
          if (['MATCH', 'MISMATCH', 'NOT_FOUND'].includes(r.outcome)) live = true;
          return r;
        } catch (e) {
          console.error(`[verify] ${name} lookup failed:`, e.message);
          return { outcome: 'UNAVAILABLE', reason: 'The manufacturer service could not be reached (timeout or error). This is never treated as verified.', raw: { error: String(e.message) } };
        }
      },
    };
  };
}
