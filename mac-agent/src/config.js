import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { normalizeKey } from './keys.js';

export const DEFAULT_PORT = 7337;
export const MAX_PAGES = 10;
export const ROWS = { min: 1, max: 4 };
export const COLS = { min: 2, max: 6 };
export const PAGE_NAME_MAX = 12;
export const TEXT_MAX = 2000;
const DEFAULT_ROWS = 2;
const DEFAULT_COLS = 4;
const MODIFIERS = ['cmd', 'shift', 'opt', 'ctrl'];
const TYPES = ['empty', 'app', 'shortcut', 'url', 'text'];

/**
 * @typedef {'cmd'|'shift'|'opt'|'ctrl'} Modifier
 * @typedef {Object} Button
 * @property {number} slot 페이지 안 위치 0..rows*cols-1
 * @property {string} id 모든 페이지를 통틀어 유일
 * @property {'empty'|'app'|'shortcut'|'url'|'text'} type
 * @property {string} label
 * @property {{ bundleId: string, name: string, path: string }} [app]
 * @property {{ key: string, modifiers: Modifier[], targetBundleId?: string, targetName?: string }} [shortcut]
 * @property {string} [url]
 * @property {{ text: string, targetBundleId?: string, targetName?: string }} [text]
 *
 * @typedef {Object} Page
 * @property {string} id
 * @property {string} name 1..12자
 * @property {number} rows 1..4
 * @property {number} cols 2..6
 * @property {Button[]} buttons rows*cols 개
 *
 * @typedef {Object} Device
 * @property {string} id
 * @property {string} name
 * @property {string} tokenHash
 * @property {number|string} pairedAt
 *
 * @typedef {Object} Config
 * @property {string} version
 * @property {number} port
 * @property {Page[]} pages 1..10
 * @property {Device[]} devices
 */

/** 설정 폴더. 테스트에서는 OHSDECK_HOME 으로 덮어쓴다. */
export function configDir() {
  return process.env.OHSDECK_HOME || path.join(os.homedir(), 'Library', 'Application Support', 'OhsDeck');
}

function configPath() {
  return path.join(configDir(), 'config.json');
}

/** @returns {Page} */
function emptyPage(name, rows, cols) {
  return {
    id: crypto.randomUUID(),
    name,
    rows,
    cols,
    buttons: Array.from({ length: rows * cols }, (_, slot) => ({ slot, id: crypto.randomUUID(), type: 'empty', label: '' })),
  };
}

/** @returns {Config} */
export function defaultConfig() {
  return {
    version: crypto.randomUUID(),
    port: DEFAULT_PORT,
    pages: [emptyPage('1', DEFAULT_ROWS, DEFAULT_COLS)],
    devices: [],
  };
}

/** 파일이 없거나 깨졌으면 기본값. 깨진 원본은 config.json.broken-<ts> 로 보존한다. @returns {Config} */
export function loadConfig() {
  const file = configPath();
  let raw;
  try {
    raw = fs.readFileSync(file, 'utf8');
  } catch {
    return defaultConfig();
  }
  try {
    const parsed = JSON.parse(raw);
    // v1 형식(buttons 8칸, pages 없음)은 2×4 페이지 하나로 옮긴다.
    // 저장 전까지 재시작해도 같은 페이지로 보이도록 id 는 고정값.
    const pages =
      !Array.isArray(parsed?.pages) && Array.isArray(parsed?.buttons)
        ? [{ id: 'page-1', name: '1', rows: DEFAULT_ROWS, cols: DEFAULT_COLS, buttons: parsed.buttons }]
        : parsed?.pages;
    const v = validatePages(pages);
    if (!v.ok) throw new Error(v.error);
    const def = defaultConfig();
    return {
      version: typeof parsed.version === 'string' ? parsed.version : def.version,
      port: Number.isInteger(parsed.port) ? parsed.port : DEFAULT_PORT,
      pages: v.pages,
      devices: Array.isArray(parsed.devices)
        ? parsed.devices.filter(
            (d) => isObj(d) && isStr(d.id) && isStr(d.name) && isStr(d.tokenHash) && (isStr(d.pairedAt) || Number.isFinite(d.pairedAt)),
          )
        : [],
    };
  } catch {
    try {
      fs.renameSync(file, `${file}.broken-${Date.now()}`);
    } catch {
      // 백업 실패해도 기본값으로 계속 동작
    }
    return defaultConfig();
  }
}

/** version 을 새 값으로 바꿔 임시 파일 → rename 으로 저장한다. @param {Config} cfg @returns {Config} */
export function saveConfig(cfg) {
  const { buttons: _legacy, ...rest } = /** @type {any} */ (cfg);
  const next = { ...rest, version: crypto.randomUUID() };
  fs.mkdirSync(configDir(), { recursive: true });
  const file = configPath();
  const tmp = `${file}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(tmp, JSON.stringify(next, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, file);
  } catch (e) {
    fs.rmSync(tmp, { force: true });
    throw e;
  }
  return next;
}

const isStr = (v) => typeof v === 'string';
const isObj = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * @param {unknown} b @param {number} slot 페이지 안 위치 @param {string} at 오류 메시지 앞머리 (예: '2페이지 3번 칸')
 * @returns {Button | string} 성공 시 정규화된 버튼, 실패 시 에러 문자열
 */
function validateButton(b, slot, at) {
  if (!isObj(b)) return `${at}이 객체가 아닙니다`;
  const type = b.type;
  if (!TYPES.includes(type)) return `${at} type 이 올바르지 않습니다`;
  const label = isStr(b.label) ? b.label : '';
  const id = isStr(b.id) && b.id ? b.id : crypto.randomUUID();
  /** @type {Button} */
  const out = { slot, id, type, label };
  if (type === 'app') {
    const a = b.app;
    if (!isObj(a) || !isStr(a.bundleId) || !a.bundleId) return `${at} app.bundleId 가 필요합니다`;
    out.app = { bundleId: a.bundleId, name: isStr(a.name) ? a.name : '', path: isStr(a.path) ? a.path : '' };
  } else if (type === 'shortcut') {
    const s = b.shortcut;
    if (!isObj(s) || !isStr(s.key) || !s.key) return `${at} shortcut.key 가 필요합니다`;
    const mods = s.modifiers ?? [];
    if (!Array.isArray(mods) || !mods.every((m) => MODIFIERS.includes(m))) return `${at} modifiers 가 올바르지 않습니다`;
    let key;
    try {
      key = normalizeKey(s.key);
    } catch (e) {
      return `${at} ${e.message}`;
    }
    out.shortcut = { key, modifiers: mods };
    if (isStr(s.targetBundleId) && s.targetBundleId) out.shortcut.targetBundleId = s.targetBundleId;
    if (isStr(s.targetName) && s.targetName) out.shortcut.targetName = s.targetName;
  } else if (type === 'url') {
    let ok = false;
    if (isStr(b.url)) {
      try {
        const p = new URL(b.url).protocol;
        ok = p === 'http:' || p === 'https:';
      } catch {
        ok = false;
      }
    }
    if (!ok) return `${at} url 은 http/https 만 허용됩니다`;
    out.url = b.url;
  } else if (type === 'text') {
    const t = b.text;
    if (!isObj(t) || !isStr(t.text) || !t.text) return `${at} 붙여넣을 텍스트가 필요합니다`;
    if ([...t.text].length > TEXT_MAX) return `${at} 텍스트는 ${TEXT_MAX}자까지입니다`;
    out.text = { text: t.text };
    if (isStr(t.targetBundleId) && t.targetBundleId) out.text.targetBundleId = t.targetBundleId;
    if (isStr(t.targetName) && t.targetName) out.text.targetName = t.targetName;
  }
  return out;
}

const inRange = (v, r) => Number.isInteger(v) && v >= r.min && v <= r.max;

/**
 * 설정 페이지에서 받은 전체 페이지 목록을 검증·정규화한다.
 * 페이지/버튼 id 가 비었거나 겹치면 새 id 를 준다(먼저 나온 쪽이 원래 id 를 유지).
 * @param {unknown} input @returns {{ ok: true, pages: Page[] } | { ok: false, error: string }}
 */
export function validatePages(input) {
  if (!Array.isArray(input) || input.length < 1 || input.length > MAX_PAGES) {
    return { ok: false, error: `페이지는 1~${MAX_PAGES}개여야 합니다` };
  }
  const pageIds = new Set();
  const buttonIds = new Set();
  /** @type {Page[]} */
  const pages = [];
  for (let p = 0; p < input.length; p++) {
    const pg = input[p];
    const at = `${p + 1}페이지`;
    if (!isObj(pg)) return { ok: false, error: `${at}가 객체가 아닙니다` };
    const name = isStr(pg.name) && pg.name.trim() ? pg.name.trim() : String(p + 1);
    if ([...name].length > PAGE_NAME_MAX) return { ok: false, error: `${at} 이름은 ${PAGE_NAME_MAX}자까지입니다` };
    if (!inRange(pg.rows, ROWS)) return { ok: false, error: `${at} 행 수는 ${ROWS.min}~${ROWS.max} 이어야 합니다` };
    if (!inRange(pg.cols, COLS)) return { ok: false, error: `${at} 열 수는 ${COLS.min}~${COLS.max} 이어야 합니다` };
    const size = pg.rows * pg.cols;
    if (!Array.isArray(pg.buttons) || pg.buttons.length !== size) {
      return { ok: false, error: `${at} 버튼은 ${pg.rows}×${pg.cols}=${size}개여야 합니다` };
    }
    let id = isStr(pg.id) && pg.id ? pg.id : crypto.randomUUID();
    if (pageIds.has(id)) id = crypto.randomUUID();
    pageIds.add(id);
    const buttons = [];
    for (let i = 0; i < size; i++) {
      const r = validateButton(pg.buttons[i], i, `${at} ${i + 1}번 칸`);
      if (typeof r === 'string') return { ok: false, error: r };
      if (buttonIds.has(r.id)) r.id = crypto.randomUUID();
      buttonIds.add(r.id);
      buttons.push(r);
    }
    pages.push({ id, name, rows: pg.rows, cols: pg.cols, buttons });
  }
  return { ok: true, pages };
}

/** 모든 페이지의 버튼을 한 줄로. @param {Config} cfg @returns {Button[]} */
export function allButtons(cfg) {
  return cfg.pages.flatMap((p) => p.buttons);
}
