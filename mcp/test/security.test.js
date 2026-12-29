import test from 'node:test';
import assert from 'node:assert/strict';
import { safeTokenEqual, validateDateRange } from '../src/security.js';

test('token comparison accepts the exact token', () => {
  assert.equal(safeTokenEqual('a'.repeat(48), 'a'.repeat(48)), true);
});

test('token comparison rejects different or missing tokens', () => {
  assert.equal(safeTokenEqual('a'.repeat(48), 'b'.repeat(48)), false);
  assert.equal(safeTokenEqual(undefined, 'a'.repeat(48)), false);
  assert.equal(safeTokenEqual('short', 'a'.repeat(48)), false);
});

test('date range accepts a valid bounded interval', () => {
  assert.doesNotThrow(() => validateDateRange('2026-01-01', '2026-02-01', 93));
});

test('date range rejects missing, malformed, impossible and reversed dates', () => {
  assert.throws(() => validateDateRange(undefined, '2026-02-01'));
  assert.throws(() => validateDateRange('2026-1-01', '2026-02-01'));
  assert.throws(() => validateDateRange('2026-02-30', '2026-03-01'));
  assert.throws(() => validateDateRange('2026-02-01', '2026-01-01'));
});

test('date range rejects requests wider than the configured maximum', () => {
  assert.throws(() => validateDateRange('2026-01-01', '2026-05-01', 93));
});
