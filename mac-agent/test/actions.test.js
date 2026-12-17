import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createActions } from '../src/actions.js';

function fake(over = {}) {
  const calls = [];
  const mac = {
    openBundle: async (id) => { calls.push(['openBundle', id]); },
    openUrl: async (u) => { calls.push(['openUrl', u]); },
    sendKeys: async (s) => { calls.push(['sendKeys', s]); },
    frontmostBundleId: async () => null,
    ...over,
  };
  let t = 0;
  const clock = { now: () => t, sleep: async (ms) => { t += ms; } };
  return { calls, actions: createActions({ mac, ...clock }) };
}

test('app opens bundle', async () => {
  const { calls, actions } = fake();
  const r = await actions.run({ slot: 0, id: 'a', type: 'app', label: 'X', app: { bundleId: 'com.x', name: 'X', path: '/x' } });
  assert.deepEqual(r, { ok: true });
  assert.deepEqual(calls, [['openBundle', 'com.x']]);
});

test('url opens url', async () => {
  const { calls, actions } = fake();
  const r = await actions.run({ slot: 0, id: 'a', type: 'url', label: 'U', url: 'https://a.com' });
  assert.deepEqual(r, { ok: true });
  assert.deepEqual(calls, [['openUrl', 'https://a.com']]);
});

test('shortcut without target only sends keys', async () => {
  const { calls, actions } = fake();
  const sc = { key: 't', modifiers: ['cmd'] };
  const r = await actions.run({ slot: 0, id: 'a', type: 'shortcut', label: 'S', shortcut: sc });
  assert.deepEqual(r, { ok: true });
  assert.deepEqual(calls, [['sendKeys', sc]]);
});

test('shortcut with target activates then sends once frontmost', async () => {
  let n = 0;
  const { calls, actions } = fake({ frontmostBundleId: async () => (++n >= 3 ? 'com.t' : 'com.other') });
  const sc = { key: 't', modifiers: ['cmd'], targetBundleId: 'com.t', targetName: 'T' };
  const r = await actions.run({ slot: 0, id: 'a', type: 'shortcut', label: 'S', shortcut: sc });
  assert.deepEqual(r, { ok: true });
  assert.deepEqual(calls, [['openBundle', 'com.t'], ['sendKeys', sc]]);
});

test('target never frontmost within 1500ms: no keys sent', async () => {
  const { calls, actions } = fake({ frontmostBundleId: async () => 'com.other' });
  const sc = { key: 't', modifiers: ['cmd'], targetBundleId: 'com.t', targetName: 'MyTarget' };
  const r = await actions.run({ slot: 0, id: 'a', type: 'shortcut', label: 'S', shortcut: sc });
  assert.equal(r.ok, false);
  assert.ok(r.error.includes('MyTarget'));
  assert.ok(!calls.some((c) => c[0] === 'sendKeys'));
});

test('openBundle rejection becomes ok:false', async () => {
  const { actions } = fake({ openBundle: async () => { throw new Error('boom'); } });
  const r = await actions.run({ slot: 0, id: 'a', type: 'app', label: 'X', app: { bundleId: 'com.x', name: 'X', path: '/x' } });
  assert.equal(r.ok, false);
});

test('permission errors map to accessibility message', async () => {
  for (const msg of ['execution error: (1002)', 'osascript is not allowed to send keystrokes']) {
    const { actions } = fake({ sendKeys: async () => { throw new Error(msg); } });
    const r = await actions.run({ slot: 0, id: 'a', type: 'shortcut', label: 'S', shortcut: { key: 't', modifiers: [] } });
    assert.deepEqual(r, { ok: false, error: '손쉬운 사용 권한이 필요합니다' });
  }
});

test('empty button fails', async () => {
  const { actions } = fake();
  const r = await actions.run({ slot: 0, id: 'a', type: 'empty', label: '' });
  assert.equal(r.ok, false);
});

test('automation denial maps to automation message', async () => {
  for (const msg of ['execution error: (-1743)', 'Not authorized to send Apple events to System Events.']) {
    const { actions } = fake({ sendKeys: async () => { throw new Error(msg); } });
    const r = await actions.run({ slot: 0, id: 'a', type: 'shortcut', label: 'S', shortcut: { key: 't', modifiers: [] } });
    assert.deepEqual(r, { ok: false, error: '자동화 권한이 필요합니다' });
  }
});

test('empty error message gets generic text', async () => {
  const { actions } = fake({ openBundle: async () => { throw new Error('  '); } });
  const r = await actions.run({ slot: 0, id: 'a', type: 'app', label: 'X', app: { bundleId: 'com.x', name: 'X', path: '/x' } });
  assert.deepEqual(r, { ok: false, error: '실행하지 못했습니다' });
});
