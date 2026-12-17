import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadConfig, saveConfig, validatePages, defaultConfig, configDir } from '../src/config.js';

let dir;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ohsdeck-'));
  process.env.OHSDECK_HOME = dir;
});
afterEach(() => {
  delete process.env.OHSDECK_HOME;
  fs.rmSync(dir, { recursive: true, force: true });
});

function validButtons(n = 8, prefix = 'id') {
  return Array.from({ length: n }, (_, i) => ({ slot: i, id: `${prefix}${i}`, type: 'empty', label: '' }));
}
function page(over = {}) {
  return { id: 'p1', name: '1', rows: 2, cols: 4, buttons: validButtons(), ...over };
}
/** 버튼 8칸 한 페이지짜리 입력을 validatePages 로 검증 (예전 validateButtons 테스트 호환) */
function validateButtons(buttons) {
  const r = validatePages([page({ buttons })]);
  return r.ok ? { ok: true, buttons: r.pages[0].buttons } : r;
}

test('configDir 은 OHSDECK_HOME 을 따른다', () => {
  assert.equal(configDir(), dir);
});

test('파일이 없으면 기본값', () => {
  const cfg = loadConfig();
  assert.equal(cfg.pages.length, 1);
  assert.equal(cfg.pages[0].rows, 2);
  assert.equal(cfg.pages[0].cols, 4);
  assert.equal(cfg.pages[0].name, '1');
  assert.equal(cfg.pages[0].buttons.length, 8);
  assert.ok(cfg.pages[0].buttons.every((b) => b.type === 'empty'));
  assert.equal(cfg.buttons, undefined);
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
  assert.equal(cfg.pages[0].buttons.length, 8);
  const broken = fs.readdirSync(dir).filter((f) => f.startsWith('config.json.broken-'));
  assert.equal(broken.length, 1);
});

test('validateButtons: 정상 8칸', () => {
  const r = validateButtons(validButtons());
  assert.equal(r.ok, true);
  r.buttons.forEach((b, i) => assert.equal(b.slot, i));
});

test('validatePages: 버튼 수가 rows×cols 와 다르면 실패', () => {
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

// ---------- v2: 페이지 ----------

test('예전 형식(buttons 8칸) 설정은 페이지 1개로 옮겨지고 아무것도 잃지 않는다', () => {
  const buttons = validButtons();
  buttons[0] = { slot: 0, id: 'app0', type: 'app', label: 'A', app: { bundleId: 'com.a', name: 'A', path: '/Applications/A.app' } };
  buttons[3] = { slot: 3, id: 'sc3', type: 'shortcut', label: 'S', shortcut: { key: 't', modifiers: ['cmd'], targetBundleId: 'com.t', targetName: 'T' } };
  buttons[7] = { slot: 7, id: 'u7', type: 'url', label: 'U', url: 'https://example.com' };
  const devices = [{ id: 'd', name: 'tab', tokenHash: 'ab', pairedAt: 1 }];
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ version: 'old-v', port: 7400, buttons, devices }));
  const cfg = loadConfig();
  assert.equal(cfg.version, 'old-v');
  assert.equal(cfg.port, 7400);
  assert.deepEqual(cfg.devices, devices);
  assert.equal(cfg.pages.length, 1);
  const p = cfg.pages[0];
  assert.equal(p.name, '1');
  assert.equal(p.rows, 2);
  assert.equal(p.cols, 4);
  assert.ok(p.id);
  assert.deepEqual(p.buttons, buttons);
  assert.equal(fs.readdirSync(dir).filter((f) => f.includes('broken')).length, 0);
  // 저장하면 새 형식만 쓴다
  saveConfig(cfg);
  const raw = JSON.parse(fs.readFileSync(path.join(dir, 'config.json'), 'utf8'));
  assert.equal(raw.buttons, undefined);
  assert.deepEqual(raw.pages[0].buttons, buttons);
});

test('validatePages: 페이지 수 1..10', () => {
  assert.equal(validatePages([]).ok, false);
  assert.equal(validatePages('x').ok, false);
  const ten = Array.from({ length: 10 }, (_, i) => page({ id: `p${i}`, name: String(i + 1), buttons: validButtons(8, `p${i}b`) }));
  assert.equal(validatePages(ten).ok, true);
  const eleven = [...ten, page({ id: 'p10', name: '11', buttons: validButtons(8, 'p10b') })];
  assert.equal(validatePages(eleven).ok, false);
});

test('validatePages: rows 1..4, cols 2..6', () => {
  const mk = (rows, cols) => validatePages([page({ rows, cols, buttons: validButtons(Math.max(0, rows * cols)) })]);
  assert.equal(mk(1, 2).ok, true);
  assert.equal(mk(4, 6).ok, true);
  assert.equal(mk(0, 4).ok, false);
  assert.equal(mk(5, 4).ok, false);
  assert.equal(mk(2, 1).ok, false);
  assert.equal(mk(2, 7).ok, false);
  assert.equal(mk(2.5, 4).ok, false);
});

test('validatePages: 크기와 버튼 수가 다르면 한국어 오류', () => {
  const r = validatePages([page(), page({ id: 'p2', name: '2', rows: 3, cols: 4, buttons: validButtons(8, 'x') })]);
  assert.equal(r.ok, false);
  assert.match(r.error, /^2페이지/);
});

test('validatePages: 칸 오류는 "N페이지 M번 칸" 으로 알려준다', () => {
  const b = validButtons(8, 'x');
  b[2] = { slot: 2, id: 'u', type: 'url', label: 'u', url: 'ftp://x' };
  const r = validatePages([page(), page({ id: 'p2', name: '2', buttons: b })]);
  assert.equal(r.ok, false);
  assert.match(r.error, /^2페이지 3번 칸/);
});

test('validatePages: 이름은 1..12자, 비어 있으면 페이지 번호', () => {
  const r = validatePages([page({ name: '' }), page({ id: 'p2', name: '  ', buttons: validButtons(8, 'x') })]);
  assert.equal(r.ok, true);
  assert.equal(r.pages[0].name, '1');
  assert.equal(r.pages[1].name, '2');
  assert.equal(validatePages([page({ name: '가나다라마바사아자차카타' })]).ok, true);
  assert.equal(validatePages([page({ name: '가나다라마바사아자차카타파' })]).ok, false);
});

test('validatePages: 버튼/페이지 id 중복은 새 id 로 바꾼다', () => {
  const a = validButtons(8, 'same');
  const b = validButtons(8, 'same');
  const r = validatePages([page({ id: 'dup', buttons: a }), page({ id: 'dup', name: '2', buttons: b })]);
  assert.equal(r.ok, true);
  const ids = r.pages.flatMap((p) => p.buttons.map((x) => x.id));
  assert.equal(new Set(ids).size, 16);
  assert.deepEqual(r.pages[0].buttons.map((x) => x.id), a.map((x) => x.id));
  assert.notEqual(r.pages[0].id, r.pages[1].id);
});

test('validatePages: slot 은 페이지 안 위치로 다시 매긴다', () => {
  const b = validButtons(6);
  b.forEach((x) => { x.slot = 99; });
  const r = validatePages([page({ rows: 2, cols: 3, buttons: b })]);
  assert.deepEqual(r.pages[0].buttons.map((x) => x.slot), [0, 1, 2, 3, 4, 5]);
});

test('validatePages: text 버튼 (한국어, 줄바꿈, 대상 앱, 2000자 제한)', () => {
  const mk = (text) => {
    const b = validButtons();
    b[0] = { slot: 0, id: 't', type: 'text', label: 'T', text };
    return validateButtons(b);
  };
  const ok = mk({ text: '안녕하세요\n두 번째 줄', targetBundleId: 'com.t', targetName: 'T' });
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.buttons[0].text, { text: '안녕하세요\n두 번째 줄', targetBundleId: 'com.t', targetName: 'T' });
  assert.deepEqual(mk({ text: 'x' }).buttons[0].text, { text: 'x' });
  assert.equal(mk({ text: '가'.repeat(2000) }).ok, true);
  assert.equal(mk({ text: '가'.repeat(2001) }).ok, false);
  assert.equal(mk({ text: '' }).ok, false);
  assert.equal(mk({}).ok, false);
  assert.equal(mk('plain').ok, false);
});
