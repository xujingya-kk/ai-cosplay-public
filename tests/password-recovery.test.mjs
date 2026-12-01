import assert from 'node:assert/strict';
import test from 'node:test';
import { verifyRecoveryCode } from '../backend/password-recovery.mjs';
const email = 'test@example.invalid';
function fixture(overrides = {}) {
  return new Map([[`recovery:${email}`, { code: '123456', purpose: 'account-recovery', expiresAt: 2000, attempts: 0, ...overrides }]]);
}
test('valid recovery code is single use and bound to its email', () => {
  const records = fixture();
  assert.equal(verifyRecoveryCode(records, 'other@example.invalid', '123456', 1000), false);
  assert.equal(verifyRecoveryCode(records, email, '123456', 1000), true);
  assert.equal(verifyRecoveryCode(records, email, '123456', 1000), false);
});
test('expired and wrong-purpose codes cannot reset passwords', () => {
  assert.equal(verifyRecoveryCode(fixture(), email, '123456', 2000), false);
  for (const purpose of ['register', 'password-reset']) assert.equal(verifyRecoveryCode(fixture({ purpose }), email, '123456', 1000), false);
});
test('five incorrect attempts invalidate the code', () => {
  const records = fixture();
  for (let i = 0; i < 5; i++) assert.equal(verifyRecoveryCode(records, email, '000000', 1000), false);
  assert.equal(verifyRecoveryCode(records, email, '123456', 1000), false);
  assert.equal(records.size, 0);
});
