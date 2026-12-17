import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { allButtons, validatePages } from './config.js';
import { keysLabel } from './keys.js';
import { isLoopback, isPrivate } from './netguard.js';

// 텍스트 버튼(최대 2000자)이 여러 페이지에 있어도 들어가도록 넉넉히 잡는다
const MAX_BODY = 512 * 1024;
const PERM_TTL = 5000;
const PUBLIC_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const PLACEHOLDER = '<!doctype html><meta charset="utf-8"><title>Mac Deck</title><p>설정 페이지 준비 중</p>';
// URL 에서 경로를 조합하지 않도록 고정된 파일 이름만 서빙한다.
const STATIC = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/pages.js': ['pages.js', 'text/javascript; charset=utf-8'],
  '/style.css': ['style.css', 'text/css; charset=utf-8'],
};

class HttpError extends Error {
  constructor(status, body) {
    super(String(status));
    this.status = status;
    this.body = body;
  }
}

/** bundleId 를 파일 이름으로 쓸 수 있게 정리한다. */
const safeName = (bundleId) => bundleId.replace(/[^A-Za-z0-9.-]/g, '_');

/**
 * @param {{
 *   store: { get: () => import('./config.js').Config, save: (c: import('./config.js').Config) => import('./config.js').Config },
 *   pairing: ReturnType<typeof import('./pairing.js').createPairing>,
 *   mac: ReturnType<typeof import('./mac.js').createMac>,
 *   actions: ReturnType<typeof import('./actions.js').createActions>,
 *   iconDir: string,
 *   port: number,
 *   remoteAddressOf?: (req: http.IncomingMessage) => string,
 * }} opts
 */
export function createServer({ store, pairing, mac, actions, iconDir, port, remoteAddressOf = (req) => req.socket.remoteAddress ?? '' }) {
  let perm = { at: 0, value: { accessibility: false, automation: false } };

  /** 권한 조회는 느려서 몇 초간 캐시한다. */
  async function permissions() {
    if (Date.now() - perm.at < PERM_TTL) return perm.value;
    let value = { accessibility: false, automation: false };
    try {
      value = await mac.permissions();
    } catch { /* 기본값 */ }
    perm = { at: Date.now(), value };
    return value;
  }
  const accessibility = async () => (await permissions()).accessibility;

  async function readJson(req) {
    const chunks = [];
    let size = 0;
    for await (const c of req) {
      size += c.length;
      if (size > MAX_BODY) throw new HttpError(413, { error: 'too_large' });
      chunks.push(c);
    }
    if (!size) return undefined;
    try {
      return JSON.parse(Buffer.concat(chunks).toString('utf8'));
    } catch {
      throw new HttpError(400, { error: 'bad_json' });
    }
  }

  /** 목록에 있는 앱의 아이콘 PNG 경로. 없으면 null. */
  async function iconFor(bundleId) {
    if (typeof bundleId !== 'string' || !bundleId) return null;
    const app = (await mac.listApplications()).find((a) => a.bundleId === bundleId);
    if (!app) return null;
    const file = path.join(iconDir, `${safeName(bundleId)}.png`);
    if (!fs.existsSync(file)) {
      fs.mkdirSync(iconDir, { recursive: true });
      const tmp = `${file}.${crypto.randomUUID()}.tmp.png`;
      try {
        await mac.exportIcon(app.path, tmp);
        fs.renameSync(tmp, file);
      } catch {
        fs.rmSync(tmp, { force: true });
        return null;
      }
    }
    return file;
  }

  const findButton = (id) => allButtons(store.get()).find((b) => b.id === id);

  async function sendIcon(res, bundleId) {
    const file = await iconFor(bundleId);
    if (!file) return send(res, 404, { error: 'no_icon' });
    res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'no-store' });
    res.end(fs.readFileSync(file));
  }

  function send(res, status, body) {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(body));
  }

  async function handleApi(req, res, method, p, auth) {
    if (p === '/api/pair' && method === 'POST') {
      const body = await readJson(req);
      const r = pairing.tryPair(String(body?.code ?? ''), body?.deviceName);
      if (r.ok) return send(res, 200, { token: r.token });
      return send(res, r.error === 'locked' ? 429 : 401, { error: r.error });
    }
    if (!pairing.verifyToken(auth)) return send(res, 401, { error: 'unauthorized' });

    const cfg = store.get();
    if (p === '/api/deck' && method === 'GET') {
      return send(res, 200, {
        version: cfg.version,
        pages: cfg.pages.map((pg) => ({
          id: pg.id,
          name: pg.name,
          rows: pg.rows,
          cols: pg.cols,
          buttons: pg.buttons.map((b) => ({
            slot: b.slot,
            id: b.id,
            type: b.type,
            label: b.label,
            ...(b.type === 'shortcut' ? { keysLabel: keysLabel(b.shortcut) } : {}),
            hasIcon: b.type === 'app',
          })),
        })),
      });
    }
    if (p === '/api/status' && method === 'GET') {
      let ids = [];
      try {
        ids = await mac.runningBundleIds();
      } catch { /* 빈 목록 */ }
      const running = allButtons(cfg).filter((b) => b.type === 'app' && ids.includes(b.app.bundleId)).map((b) => b.id);
      return send(res, 200, { version: cfg.version, running, accessibility: await accessibility() });
    }
    // 덱에서 Mac 의 설정 페이지를 바로 띄운다 — 고정된 localhost 주소만 연다 (요청 값은 쓰지 않음)
    if (p === '/api/open-settings' && method === 'POST') {
      try {
        await mac.openUrl(`http://localhost:${server.address()?.port ?? port}/`);
        return send(res, 200, { ok: true });
      } catch {
        return send(res, 200, { ok: false, error: '설정창을 열지 못했습니다' });
      }
    }
    let m;
    if ((m = /^\/api\/buttons\/([^/]+)\/run$/.exec(p)) && method === 'POST') return runButton(res, m[1]);
    if ((m = /^\/api\/icons\/([^/]+)\.png$/.exec(p)) && method === 'GET') {
      const b = findButton(m[1]);
      if (!b || b.type !== 'app') return send(res, 404, { error: 'no_icon' });
      return sendIcon(res, b.app.bundleId);
    }
    return send(res, 404, { error: 'not_found' });
  }

  async function runButton(res, id) {
    const b = findButton(id);
    if (!b) return send(res, 404, { ok: false, error: '버튼 구성이 바뀌었습니다' });
    return send(res, 200, await actions.run(b));
  }

  async function handleSettings(req, res, method, p, url) {
    const cfg = store.get();
    if (method === 'GET' && STATIC[p]) {
      const [name, type] = STATIC[p];
      let body;
      try {
        body = fs.readFileSync(path.join(PUBLIC_DIR, name));
      } catch {
        if (p !== '/') return send(res, 404, { error: 'not_found' });
        body = PLACEHOLDER;
      }
      res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store' });
      return res.end(body);
    }
    if (p === '/settings/state' && method === 'GET') {
      const addresses = Object.values(os.networkInterfaces())
        .flat()
        .filter((i) => i && i.family === 'IPv4' && !i.internal)
        .map((i) => i.address);
      return send(res, 200, {
        addresses,
        port: server.address()?.port ?? port,
        pairing: pairing.currentCode(),
        devices: pairing.list(),
        permissions: await permissions(),
        pages: cfg.pages,
      });
    }
    if (p === '/settings/pages' && method === 'PUT') {
      const v = validatePages(await readJson(req));
      if (!v.ok) return send(res, 400, { error: v.error });
      const saved = store.save({ ...store.get(), pages: v.pages });
      return send(res, 200, { version: saved.version });
    }
    if (p === '/settings/apps' && method === 'GET') return send(res, 200, await mac.listApplications());
    if (p === '/settings/apps/icon' && method === 'GET') return sendIcon(res, url.searchParams.get('bundleId'));
    let m;
    if ((m = /^\/settings\/buttons\/([^/]+)\/run$/.exec(p)) && method === 'POST') return runButton(res, m[1]);
    if ((m = /^\/settings\/devices\/([^/]+)$/.exec(p)) && method === 'DELETE') {
      return pairing.revoke(m[1]) ? send(res, 200, { ok: true }) : send(res, 404, { ok: false, error: 'unknown_device' });
    }
    if ((m = /^\/settings\/privacy\/([^/]+)$/.exec(p)) && method === 'POST') {
      try {
        await mac.openPrivacyPane(m[1]);
      } catch {
        return send(res, 400, { ok: false, error: 'bad_kind' });
      }
      return send(res, 200, { ok: true });
    }
    return send(res, 404, { error: 'not_found' });
  }

  const server = http.createServer(async (req, res) => {
    try {
      const addr = remoteAddressOf(req);
      if (!isPrivate(addr)) return send(res, 403, { error: 'forbidden' });
      const url = new URL(req.url ?? '/', 'http://x');
      const p = url.pathname;
      const method = req.method ?? 'GET';

      if (p.startsWith('/api/')) {
        const m = /^Bearer (.+)$/.exec(req.headers.authorization ?? '');
        return await handleApi(req, res, method, p, m?.[1]);
      }
      if (STATIC[p] || p.startsWith('/settings/')) {
        const actual = server.address()?.port ?? port;
        const host = req.headers.host;
        if (!isLoopback(addr) || (host !== `localhost:${actual}` && host !== `127.0.0.1:${actual}`)) {
          return send(res, 403, { error: 'forbidden' });
        }
        if (method !== 'GET' && req.headers['x-ohsdeck'] !== '1') return send(res, 403, { error: 'forbidden' });
        return await handleSettings(req, res, method, p, url);
      }
      return send(res, 404, { error: 'not_found' });
    } catch (e) {
      if (res.headersSent) return res.end();
      if (e instanceof HttpError) {
        res.setHeader('Connection', 'close');
        return send(res, e.status, e.body);
      }
      return send(res, 500, { error: 'internal' });
    }
  });
  return server;
}
