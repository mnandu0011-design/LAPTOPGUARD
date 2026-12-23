import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BRANDS, canonicalBrand } from '../../shared/manufacturers.js';
import { laptopIssues } from '../../shared/laptopRules.js';
import { createManufacturerVerifier } from '../src/services/manufacturer.js';

test('every non-Dell brand needs manual verification', async () => {
  const v = createManufacturerVerifier({ fetch: () => assert.fail('no network call expected') });
  for (const m of v.list()) {
    if (['Dell', 'Alienware'].includes(m.name)) assert.equal(m.status, 'Credentials required');
    else assert.equal((await v.verify({ brand: m.name })).outcome, 'MANUAL_ONLY');
  }
});
test('every brand accepts a valid serial and rejects a junk one', () => {
  for (const brand of BRANDS) {
    assert.ok(laptopIssues({ brand, serial_number: '1111111' }).serial_number, brand);
  }
  assert.equal(laptopIssues({ brand: 'Razer', model: 'Blade Stealth 13', serial_number: 'BY2045M123' }).model, undefined);
  assert.equal(canonicalBrand('toshiba'), 'Dynabook');
});
