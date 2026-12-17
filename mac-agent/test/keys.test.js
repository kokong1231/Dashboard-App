import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildKeystrokeScript, keysLabel, SPECIAL_KEYS } from '../src/keys.js';

test('keystroke with modifiers', () => {
  const s = buildKeystrokeScript({ key: 't', modifiers: ['cmd', 'shift'] });
  assert.ok(s.includes('keystroke "t" using {command down, shift down}'));
});

test('special key uses key code and no using clause', () => {
  const s = buildKeystrokeScript({ key: 'escape', modifiers: [] });
  assert.ok(s.includes('key code 53'));
  assert.ok(!s.includes('using'));
});

test('quote is escaped', () => {
  const s = buildKeystrokeScript({ key: '"', modifiers: [] });
  assert.ok(s.includes('keystroke "\\""'));
});

test('backslash is escaped', () => {
  const s = buildKeystrokeScript({ key: '\\', modifiers: [] });
  assert.ok(s.includes('keystroke "\\\\"'));
});

test('multi-char non-special key throws', () => {
  assert.throws(() => buildKeystrokeScript({ key: 'ab', modifiers: [] }));
});

test('special key codes', () => {
  assert.equal(SPECIAL_KEYS.return, 36);
  assert.equal(SPECIAL_KEYS.up, 126);
  assert.equal(SPECIAL_KEYS.f1, 122);
  assert.equal(SPECIAL_KEYS.f12, 111);
});

test('keysLabel orders modifiers', () => {
  assert.equal(keysLabel({ key: 't', modifiers: ['cmd', 'shift'] }), '⇧⌘T');
  assert.equal(keysLabel({ key: 'a', modifiers: ['cmd', 'ctrl', 'opt', 'shift'] }), '⌃⌥⇧⌘A');
});

test('inherited Object.prototype names are rejected as key and modifier', () => {
  for (const name of ['constructor', '__proto__', 'toString']) {
    assert.throws(() => buildKeystrokeScript({ key: name, modifiers: [] }));
    assert.throws(() => buildKeystrokeScript({ key: 't', modifiers: [name] }));
  }
});
