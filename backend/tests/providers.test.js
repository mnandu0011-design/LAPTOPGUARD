import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BRANDS, UNAVAILABLE_MESSAGE } from '../../shared/manufacturers.js';
import { displayStatus } from '../../shared/status.js';
import { createManufacturerVerifier } from '../src/services/manufacturer.js';

test('one provider per brand; API failure is reported, not verified', async () => {
  const offline = createManufacturerVerifier({ dellClientId: 'x', dellClientSecret: 'y', fetch: async () => { throw new Error('offline'); } });
  assert.deepEqual(offline.list().map((m) => m.name), BRANDS);
  const r = await offline.verify({ brand: 'Alienware', serial_number: 'ABC1D23' });
  assert.equal(r.outcome, 'UNAVAILABLE');
  assert.match(r.reason, /never treated as verified|could not be reached/);
  assert.equal(displayStatus({ verification_status: 'UNAVAILABLE' })[1], 'Unavailable');
  assert.equal(displayStatus({ verification_status: 'MANUAL_REVIEW' })[1], 'Manual review');
  assert.equal(UNAVAILABLE_MESSAGE.includes('Manual verification'), true);
});
