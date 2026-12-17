import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadConfig, saveConfig, validateButtons, defaultConfig, configDir } from '../src/config.js';

let dir;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ohsdeck-'));
  process.env.OHSDECK_HOME = dir;
});
afterEach(() => {
  delete process.env.OHSDECK_HOME;
  fs.rmSync(dir, { recursive: true, force: true });
});

function validButtons() {
  return Array.from({ length: 8 }, (_, i) => ({ slot: i, id: `id${i}`, type: 'empty', label: '' }));
}

test('configDir 은 OHSDECK_HOME 을 따른다', () => {
  assert.equal(configDir(), dir);
});

test('파일이 없으면 기본값', () => {
  const cfg = loadConfig();
  assert.equal(cfg.buttons.length, 8);
  assert.ok(cfg.buttons.every((b) => b.type === 'empty'));
  assert.equal(cfg.port, 7337);
  assert.deepEqual(cfg.devices, []);
});

test('saveConfig 후 loadConfig 는 같은 내용, version 은 바뀐다', () => {
  const cfg = defaultConfig();
  const saved = saveConfig(cfg);
  assert.notEqual(saved.version, cfg.version);
  const loaded = loadConfig();
  assert.deepEqual(loaded, saved);
  assert.equal(fs.readdirSync(dir).filter((f) => f.includes('.tmp')).length, 0);
});

test('깨진 JSON 은 기본값 + 백업 파일', () => {
  fs.writeFileSync(path.join(dir, 'config.json'), '{oops');
  const cfg = loadConfig();
  assert.equal(cfg.buttons.length, 8);
  const broken = fs.readdirSync(dir).filter((f) => f.startsWith('config.json.broken-'));
  assert.equal(broken.length, 1);
});

test('validateButtons: 정상 8칸', () => {
  const r = validateButtons(validButtons());
  assert.equal(r.ok, true);
  r.buttons.forEach((b, i) => assert.equal(b.slot, i));
});

test('validateButtons: 길이 7', () => {
  assert.equal(validateButtons(validButtons().slice(0, 7)).ok, false);
  assert.equal(validateButtons('x').ok, false);
});

test('validateButtons: url 스킴', () => {
  for (const url of ['javascript:alert(1)', 'ftp://x']) {
    const b = validButtons();
    b[0] = { slot: 0, id: 'a', type: 'url', label: 'u', url };
    assert.equal(validateButtons(b).ok, false, url);
  }
  const b = validButtons();
  b[0] = { slot: 0, id: 'a', type: 'url', label: 'u', url: 'https://example.com' };
  assert.equal(validateButtons(b).ok, true);
});

test('validateButtons: shortcut modifier', () => {
  const b = validButtons();
  b[1] = { slot: 1, id: 'a', type: 'shortcut', label: 's', shortcut: { key: 'k', modifiers: ['fn'] } };
  assert.equal(validateButtons(b).ok, false);
  b[1].shortcut.modifiers = ['cmd', 'shift'];
  assert.equal(validateButtons(b).ok, true);
});

test('validateButtons: app 에 bundleId 없음', () => {
  const b = validButtons();
  b[2] = { slot: 2, id: 'a', type: 'app', label: 'x', app: { name: 'X', path: '/Applications/X.app' } };
  assert.equal(validateButtons(b).ok, false);
});

test('config 파일은 0600 권한으로 저장되고 .tmp 가 남지 않는다', () => {
  saveConfig(defaultConfig());
  const mode = fs.statSync(path.join(dir, 'config.json')).mode & 0o777;
  assert.equal(mode, 0o600);
  assert.deepEqual(fs.readdirSync(dir).filter((f) => f.endsWith('.tmp')), []);
});

test('쓰기 실패 시 .tmp 를 지운다', () => {
  fs.mkdirSync(path.join(dir, 'config.json')); // rename 대상이 디렉터리라 실패
  assert.throws(() => saveConfig(defaultConfig()));
  assert.deepEqual(fs.readdirSync(dir).filter((f) => f.endsWith('.tmp')), []);
});

test('불러올 때 형식이 맞지 않는 devices 항목은 버린다', () => {
  const cfg = defaultConfig();
  const good = { id: 'a', name: 'n', tokenHash: 'ab', pairedAt: 1 };
  cfg.devices = [good, { id: 'b', name: 'n', pairedAt: 1 }, { id: 'c', name: 'n', tokenHash: 'x' }, null, 'x', { id: 1, name: 'n', tokenHash: 'x', pairedAt: 1 }];
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(cfg));
  assert.deepEqual(loadConfig().devices, [good]);
});

test('validateButtons: shortcut key 정규화/검증', () => {
  const mk = (key) => {
    const b = validButtons();
    b[1] = { slot: 1, id: 'a', type: 'shortcut', label: 's', shortcut: { key, modifiers: ['cmd'] } };
    return validateButtons(b);
  };
  assert.equal(mk('T').buttons[1].shortcut.key, 't');
  assert.equal(mk(' ').buttons[1].shortcut.key, 'space');
  assert.equal(mk('Escape').buttons[1].shortcut.key, 'escape');
  const bad = mk('enter');
  assert.equal(bad.ok, false);
  assert.match(bad.error, /지원하지 않는 키입니다: enter/);
});
