import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPairing } from '../src/pairing.js';

function setup() {
  let t = 1_000_000;
  let devices = [];
  const p = createPairing({
    getDevices: () => devices,
    setDevices: (d) => { devices = d; },
    now: () => t,
  });
  return { p, tick: (ms) => { t += ms; }, devices: () => devices };
}

function wrongCode(p) {
  const c = p.currentCode().code;
  return c === '0000' ? '1111' : '0000';
}

test('code is 4 digits and rotates after 5 minutes', () => {
  const { p, tick } = setup();
  const first = p.currentCode();
  assert.match(first.code, /^\d{4}$/);
  tick(299_999);
  assert.equal(p.currentCode().code, first.code);
  tick(1);
  assert.notEqual(p.currentCode().code, first.code);
});

test('correct code pairs, token is 64 hex, code is single-use', () => {
  const { p } = setup();
  const code = p.currentCode().code;
  const r = p.tryPair(code, 'iPhone');
  assert.equal(r.ok, true);
  assert.match(r.token, /^[0-9a-f]{64}$/);
  assert.deepEqual(p.tryPair(code, 'again'), { ok: false, error: 'bad_code' });
});

test('verifyToken returns device; token stored hashed; wrong token null', () => {
  const { p, devices } = setup();
  const r = p.tryPair(p.currentCode().code, 'iPhone');
  const dev = p.verifyToken(r.token);
  assert.equal(dev.name, 'iPhone');
  assert.notEqual(devices()[0].tokenHash, r.token);
  assert.equal(p.verifyToken('f'.repeat(64)), null);
  assert.equal(p.verifyToken(''), null);
});

test('5 wrong codes rotate code and lock for 60s', () => {
  const { p, tick } = setup();
  const before = p.currentCode().code;
  for (let i = 0; i < 5; i++) {
    assert.deepEqual(p.tryPair(wrongCode(p), 'x'), { ok: false, error: 'bad_code' });
  }
  assert.notEqual(p.currentCode().code, before);
  assert.deepEqual(p.tryPair(p.currentCode().code, 'x'), { ok: false, error: 'locked' });
  tick(60_000);
  assert.equal(p.tryPair(p.currentCode().code, 'x').ok, true);
});

test('revoke invalidates token; list hides tokenHash', () => {
  const { p } = setup();
  const r = p.tryPair(p.currentCode().code, 'iPhone');
  const [item] = p.list();
  assert.deepEqual(Object.keys(item).sort(), ['id', 'name', 'pairedAt']);
  assert.equal(p.revoke(item.id), true);
  assert.equal(p.verifyToken(r.token), null);
  assert.equal(p.revoke(item.id), false);
});

test('deviceName is sanitized: non-string, empty, over-long', () => {
  const { p, devices } = setup();
  p.tryPair(p.currentCode().code, 42);
  p.tryPair(p.currentCode().code, '   ');
  p.tryPair(p.currentCode().code, '  ' + 'a'.repeat(100) + '  ');
  assert.deepEqual(devices().map((d) => d.name), ['unknown', 'unknown', 'a'.repeat(64)]);
});

test('fail counter resets when the code expires', () => {
  const { p, tick } = setup();
  for (let i = 0; i < 4; i++) p.tryPair(wrongCode(p), 'x');
  tick(300_000);
  assert.deepEqual(p.tryPair(wrongCode(p), 'x'), { ok: false, error: 'bad_code' });
  assert.equal(p.tryPair(p.currentCode().code, 'x').ok, true);
});
