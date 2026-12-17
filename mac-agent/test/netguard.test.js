import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isLoopback, isPrivate } from '../src/netguard.js';

test('isPrivate: 허용 대역', () => {
  for (const a of ['192.168.0.5', '10.1.2.3', '172.16.0.1', '172.31.255.1', '169.254.1.1', '127.0.0.1', '::1', '::ffff:192.168.0.5']) {
    assert.equal(isPrivate(a), true, a);
  }
});

test('isPrivate: 외부 대역', () => {
  for (const a of ['172.32.0.1', '8.8.8.8', '::ffff:8.8.8.8', '2001:db8::1']) {
    assert.equal(isPrivate(a), false, a);
  }
});

test('isLoopback', () => {
  assert.equal(isLoopback('::ffff:127.0.0.1'), true);
  assert.equal(isLoopback('127.0.0.1'), true);
  assert.equal(isLoopback('::1'), true);
  assert.equal(isLoopback('192.168.0.5'), false);
});
