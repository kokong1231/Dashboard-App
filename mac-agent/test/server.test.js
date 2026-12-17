import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { loadConfig, saveConfig } from '../src/config.js';
import { createPairing } from '../src/pairing.js';
import { createServer } from '../src/server.js';

let dir, server, pairingRef, port, remote, cfg, mac, actionResult, exportCalls, ranIds;

function makeMac() {
  return {
    runningBundleIds: async () => ['com.app.a'],
    frontmostBundleId: async () => null,
    permissions: async () => ({ accessibility: true, automation: false }),
    listApplications: async () => [{ name: 'A', bundleId: 'com.app.a', path: '/Applications/A.app' }],
    exportIcon: async (_p, out) => {
      exportCalls.push(out);
      fs.writeFileSync(out, 'PNG');
    },
    openPrivacyPane: async (kind) => {
      if (kind !== 'accessibility') throw new Error('bad');
    },
  };
}

beforeEach(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ohsdeck-srv-'));
  process.env.OHSDECK_HOME = dir;
  remote = '127.0.0.1';
  exportCalls = [];
  ranIds = [];
  actionResult = { ok: true };
  mac = makeMac();
  cfg = loadConfig();
  const p0 = cfg.pages[0];
  p0.buttons[0] = { slot: 0, id: 'b0', type: 'app', label: 'A', app: { bundleId: 'com.app.a', name: 'A', path: '/Applications/A.app' } };
  p0.buttons[1] = { slot: 1, id: 'b1', type: 'shortcut', label: 'S', shortcut: { key: 't', modifiers: ['cmd', 'shift'] } };
  // 두 번째 페이지 (1×2): 실행 중인 앱, 텍스트
  cfg.pages.push({
    id: 'pg2',
    name: '작업',
    rows: 1,
    cols: 2,
    buttons: [
      { slot: 0, id: 'p2app', type: 'app', label: 'A2', app: { bundleId: 'com.app.a', name: 'A', path: '/Applications/A.app' } },
      { slot: 1, id: 'p2text', type: 'text', label: 'T', text: { text: '안녕' } },
    ],
  });
  cfg = saveConfig(cfg);
  const store = { get: () => cfg, save: (c) => (cfg = saveConfig(c)) };
  const pairing = pairingRef = createPairing({
    getDevices: () => cfg.devices,
    setDevices: (devices) => store.save({ ...cfg, devices }),
  });
  server = createServer({
    store,
    pairing,
    mac,
    actions: { run: async (b) => { ranIds.push(b.id); return actionResult; } },
    iconDir: path.join(dir, 'icons'),
    port: 0,
    remoteAddressOf: () => remote,
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  port = server.address().port;
});
afterEach(async () => {
  await new Promise((r) => server.close(r));
  server.closeAllConnections?.();
  delete process.env.OHSDECK_HOME;
  fs.rmSync(dir, { recursive: true, force: true });
});

function req(method, url, { headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const data = body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body);
    const r = http.request({ host: '127.0.0.1', port, method, path: url, headers: { Host: `127.0.0.1:${port}`, ...headers } }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const buf = Buffer.concat(chunks);
        let json;
        try { json = JSON.parse(buf.toString()); } catch { /* not json */ }
        resolve({ status: res.statusCode, json, buf, headers: res.headers });
      });
    });
    r.on('error', reject);
    if (data !== undefined) r.write(data);
    r.end();
  });
}

async function pair() {
  const code = pairingRef.currentCode().code;
  const r = await req('POST', '/api/pair', { body: { code, deviceName: 'tab' } });
  assert.equal(r.status, 200);
  return { Authorization: `Bearer ${r.json.token}` };
}
const OWNER = { 'X-OhsDeck': '1' };

test('공인 IP 는 403', async () => {
  remote = '8.8.8.8';
  assert.equal((await req('GET', '/api/deck')).status, 403);
});

test('토큰 없으면 401, 짝맺기 후 deck 200 에 페이지별 버튼', async () => {
  assert.equal((await req('GET', '/api/deck')).status, 401);
  assert.equal((await req('GET', '/api/deck', { headers: { Authorization: 'Bearer nope' } })).status, 401);
  const auth = await pair();
  const r = await req('GET', '/api/deck', { headers: auth });
  assert.equal(r.status, 200);
  assert.equal(r.json.version, cfg.version);
  assert.equal(r.json.buttons, undefined);
  assert.equal(r.json.pages.length, 2);
  const [a, b] = r.json.pages;
  assert.deepEqual([a.name, a.rows, a.cols, a.buttons.length], ['1', 2, 4, 8]);
  assert.deepEqual([b.id, b.name, b.rows, b.cols, b.buttons.length], ['pg2', '작업', 1, 2, 2]);
  assert.equal(a.buttons[0].hasIcon, true);
  assert.equal(a.buttons[1].hasIcon, false);
  assert.equal(a.buttons[1].keysLabel, '⇧⌘T');
  // 텍스트 내용/설정 세부는 내보내지 않는다
  assert.deepEqual(b.buttons[1], { slot: 1, id: 'p2text', type: 'text', label: 'T', hasIcon: false });
  assert.equal(a.buttons[0].app, undefined);
});

test('사설망 비-loopback 은 settings 403', async () => {
  remote = '192.168.0.9';
  assert.equal((await req('GET', '/settings/state')).status, 403);
  assert.equal((await req('GET', '/')).status, 403);
});

test('loopback 이어도 Host 가 다르면 403', async () => {
  const r = await req('GET', '/settings/state', { headers: { Host: 'evil.example:7337' } });
  assert.equal(r.status, 403);
  const ok = await req('GET', '/settings/state', { headers: { Host: `localhost:${port}` } });
  assert.equal(ok.status, 200);
});

test('settings 쓰기는 X-OhsDeck 필요, 저장하면 version 이 바뀐다', async () => {
  const auth = await pair();
  const before = (await req('GET', '/api/deck', { headers: auth })).json.version;
  const pages = cfg.pages;
  assert.equal((await req('PUT', '/settings/pages', { body: pages })).status, 403);
  const r = await req('PUT', '/settings/pages', { headers: OWNER, body: pages });
  assert.equal(r.status, 200);
  const after = (await req('GET', '/api/deck', { headers: auth })).json.version;
  assert.notEqual(after, before);
  assert.equal(r.json.version, after);
});

test('잘못된 pages 는 400', async () => {
  const r = await req('PUT', '/settings/pages', { headers: OWNER, body: [] });
  assert.equal(r.status, 400);
  assert.ok(r.json.error);
});

test('PUT /settings/pages 가드: LAN 기기, 다른 Host, 헤더 없음은 403 이고 저장되지 않는다', async () => {
  const before = cfg.version;
  const body = [{ id: 'n', name: 'x', rows: 1, cols: 2, buttons: [{ type: 'empty' }, { type: 'empty' }] }];
  assert.equal((await req('PUT', '/settings/pages', { body })).status, 403);
  assert.equal((await req('PUT', '/settings/pages', { headers: { ...OWNER, Host: 'evil.example:7337' }, body })).status, 403);
  remote = '192.168.0.9';
  assert.equal((await req('PUT', '/settings/pages', { headers: OWNER, body })).status, 403);
  assert.equal(cfg.version, before);
  assert.equal(cfg.pages.length, 2);
});

test('PUT /settings/pages 저장 후 state 와 deck 에 반영, 옛 /settings/buttons 는 없다', async () => {
  const auth = await pair();
  const body = [
    { id: 'n1', name: 'one', rows: 1, cols: 3, buttons: [
      { type: 'text', label: '인사', text: { text: '안녕하세요\n감사합니다' } }, { type: 'empty' }, { type: 'empty' },
    ] },
  ];
  const r = await req('PUT', '/settings/pages', { headers: OWNER, body });
  assert.equal(r.status, 200);
  const st = (await req('GET', '/settings/state')).json;
  assert.equal(st.buttons, undefined);
  assert.equal(st.pages.length, 1);
  assert.equal(st.pages[0].buttons[0].text.text, '안녕하세요\n감사합니다');
  const d = (await req('GET', '/api/deck', { headers: auth })).json;
  assert.deepEqual(d.pages.map((p) => [p.name, p.rows, p.cols]), [['one', 1, 3]]);
  assert.equal((await req('PUT', '/settings/buttons', { headers: OWNER, body: cfg.pages[0].buttons })).status, 404);
});

test('너무 큰 본문은 413', async () => {
  const r = await req('PUT', '/settings/pages', { headers: OWNER, body: 'x'.repeat(600_000) }).catch((e) => ({ status: e.code }));
  assert.ok(r.status === 413 || r.status === 'ECONNRESET' || r.status === 'EPIPE');
});

test('status.running 은 모든 페이지의 실행 중 app 버튼 id', async () => {
  const auth = await pair();
  const r = await req('GET', '/api/status', { headers: auth });
  assert.deepEqual(r.json.running, ['b0', 'p2app']);
  assert.equal(r.json.accessibility, true);
  assert.equal(r.json.version, cfg.version);
});

test('없는 버튼 id 는 404 버튼 구성이 바뀌었습니다', async () => {
  const auth = await pair();
  const r = await req('POST', '/api/buttons/zzz/run', { headers: auth });
  assert.equal(r.status, 404);
  assert.deepEqual(r.json, { ok: false, error: '버튼 구성이 바뀌었습니다' });
});

test('actions 실패는 200 으로 그대로 전달', async () => {
  const auth = await pair();
  actionResult = { ok: false, error: 'x' };
  const r = await req('POST', '/api/buttons/b0/run', { headers: auth });
  assert.equal(r.status, 200);
  assert.deepEqual(r.json, { ok: false, error: 'x' });
  actionResult = { ok: true };
  assert.deepEqual((await req('POST', '/api/buttons/b0/run', { headers: auth })).json, { ok: true });
});

test('다른 페이지의 버튼도 id 로 실행·아이콘 조회', async () => {
  const auth = await pair();
  const r = await req('POST', '/api/buttons/p2text/run', { headers: auth });
  assert.deepEqual(r.json, { ok: true });
  assert.equal((await req('GET', '/api/icons/p2app.png', { headers: auth })).status, 200);
  assert.equal((await req('GET', '/api/icons/p2text.png', { headers: auth })).status, 404);
  assert.equal((await req('POST', '/settings/buttons/p2app/run', { headers: OWNER })).json.ok, true);
  assert.deepEqual(ranIds, ['p2text', 'p2app']);
});

test('잘못된 코드 5회 후 429', async () => {
  let last;
  for (let i = 0; i < 5; i++) last = await req('POST', '/api/pair', { body: { code: 'abcd', deviceName: 'x' } });
  assert.equal(last.status, 401);
  const r = await req('POST', '/api/pair', { body: { code: 'abcd', deviceName: 'x' } });
  assert.equal(r.status, 429);
  assert.deepEqual(r.json, { error: 'locked' });
});

test('아이콘은 app 버튼만, 캐시 사용', async () => {
  const auth = await pair();
  assert.equal((await req('GET', '/api/icons/b1.png', { headers: auth })).status, 404);
  assert.equal((await req('GET', '/api/icons/nope.png', { headers: auth })).status, 404);
  const a = await req('GET', '/api/icons/b0.png', { headers: auth });
  assert.equal(a.status, 200);
  assert.equal(a.headers['content-type'], 'image/png');
  assert.equal(a.buf.toString(), 'PNG');
  await req('GET', '/api/icons/b0.png', { headers: auth });
  assert.equal(exportCalls.length, 1);
  assert.ok(fs.existsSync(path.join(dir, 'icons', 'com.app.a.png')));
});

test('같은 아이콘을 동시에 요청해도 둘 다 성공', async () => {
  mac.exportIcon = async (_p, out) => {
    exportCalls.push(out);
    await new Promise((r) => setTimeout(r, 30));
    fs.writeFileSync(out, 'PNG');
  };
  const [a, b] = await Promise.all([
    req('GET', '/settings/apps/icon?bundleId=com.app.a'),
    req('GET', '/settings/apps/icon?bundleId=com.app.a'),
  ]);
  assert.equal(a.status, 200);
  assert.equal(b.status, 200);
  assert.equal(new Set(exportCalls).size, exportCalls.length);
  assert.deepEqual(fs.readdirSync(path.join(dir, 'icons')), ['com.app.a.png']);
});

test('settings/state 의 권한 조회는 캐시', async () => {
  let n = 0;
  mac.permissions = async () => (n++, { accessibility: true, automation: true });
  await req('GET', '/settings/state');
  const s = await req('GET', '/settings/state');
  assert.equal(n, 1);
  assert.equal(s.json.permissions.automation, true);
});

test('settings/apps/icon 은 목록에 있는 앱만, 경로 문자는 거부', async () => {
  assert.equal((await req('GET', '/settings/apps/icon?bundleId=com.app.a')).status, 200);
  assert.equal((await req('GET', '/settings/apps/icon?bundleId=..%2F..%2Fetc')).status, 404);
  assert.equal((await req('GET', '/settings/apps/icon?bundleId=com.other')).status, 404);
});

test('settings state / apps / devices 삭제 / privacy', async () => {
  const auth = await pair();
  const s = await req('GET', '/settings/state');
  assert.equal(s.status, 200);
  assert.equal(s.json.port, port);
  assert.match(s.json.pairing.code, /^\d{4}$/);
  assert.equal(s.json.devices.length, 1);
  assert.equal(s.json.devices[0].tokenHash, undefined);
  assert.equal(s.json.permissions.accessibility, true);
  assert.ok(Array.isArray(s.json.addresses));
  assert.equal((await req('GET', '/settings/apps')).json[0].bundleId, 'com.app.a');
  assert.equal((await req('POST', '/settings/buttons/b0/run', { headers: OWNER })).json.ok, true);
  assert.equal((await req('POST', '/settings/privacy/accessibility', { headers: OWNER })).status, 200);
  assert.equal((await req('POST', '/settings/privacy/evil', { headers: OWNER })).status, 400);
  assert.equal((await req('DELETE', '/settings/devices/nope', { headers: OWNER })).status, 404);
  const id = s.json.devices[0].id;
  assert.equal((await req('DELETE', `/settings/devices/${id}`, { headers: OWNER })).status, 200);
  assert.equal((await req('GET', '/api/deck', { headers: auth })).status, 401);
});

test('GET / 은 HTML, 모듈 스크립트 /app.js /pages.js 는 JS', async () => {
  const r = await req('GET', '/');
  assert.equal(r.status, 200);
  assert.match(r.headers['content-type'], /text\/html/);
  assert.match(r.buf.toString(), /type="module" src="\/app.js"/);
  for (const f of ['/app.js', '/pages.js']) {
    const js = await req('GET', f);
    assert.equal(js.status, 200, f);
    assert.match(js.headers['content-type'], /javascript/);
  }
  remote = '192.168.0.9';
  assert.equal((await req('GET', '/pages.js')).status, 403);
});

test('덱에서 설정창 열기: 토큰 필요, Mac 에서 localhost 설정 페이지를 연다', async () => {
  const opened = [];
  mac.openUrl = async (u) => { opened.push(u); };
  assert.equal((await req('POST', '/api/open-settings')).status, 401);
  const auth = await pair();
  const r = await req('POST', '/api/open-settings', { headers: auth });
  assert.equal(r.status, 200);
  assert.deepEqual(r.json, { ok: true });
  assert.deepEqual(opened, [`http://localhost:${port}/`]);
});

test('설정창 열기 실패는 ok:false 와 한국어 메시지', async () => {
  mac.openUrl = async () => { throw new Error('boom'); };
  const auth = await pair();
  const r = await req('POST', '/api/open-settings', { headers: auth });
  assert.equal(r.status, 200);
  assert.deepEqual(r.json, { ok: false, error: '설정창을 열지 못했습니다' });
});
