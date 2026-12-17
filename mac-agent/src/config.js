import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { normalizeKey } from './keys.js';

export const SLOT_COUNT = 8;
export const DEFAULT_PORT = 7337;
const MODIFIERS = ['cmd', 'shift', 'opt', 'ctrl'];
const TYPES = ['empty', 'app', 'shortcut', 'url'];

/**
 * @typedef {'cmd'|'shift'|'opt'|'ctrl'} Modifier
 * @typedef {Object} Button
 * @property {number} slot 0..7
 * @property {string} id
 * @property {'empty'|'app'|'shortcut'|'url'} type
 * @property {string} label
 * @property {{ bundleId: string, name: string, path: string }} [app]
 * @property {{ key: string, modifiers: Modifier[], targetBundleId?: string, targetName?: string }} [shortcut]
 * @property {string} [url]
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
 * @property {Button[]} buttons
 * @property {Device[]} devices
 */

/** 설정 폴더. 테스트에서는 OHSDECK_HOME 으로 덮어쓴다. */
export function configDir() {
  return process.env.OHSDECK_HOME || path.join(os.homedir(), 'Library', 'Application Support', 'OhsDeck');
}

function configPath() {
  return path.join(configDir(), 'config.json');
}

/** @returns {Config} */
export function defaultConfig() {
  return {
    version: crypto.randomUUID(),
    port: DEFAULT_PORT,
    buttons: Array.from({ length: SLOT_COUNT }, (_, slot) => ({
      slot,
      id: crypto.randomUUID(),
      type: 'empty',
      label: '',
    })),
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
    const v = validateButtons(parsed?.buttons);
    if (!v.ok) throw new Error(v.error);
    const def = defaultConfig();
    return {
      version: typeof parsed.version === 'string' ? parsed.version : def.version,
      port: Number.isInteger(parsed.port) ? parsed.port : DEFAULT_PORT,
      buttons: v.buttons,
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
  const next = { ...cfg, version: crypto.randomUUID() };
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

/** @param {unknown} b @param {number} i @returns {Button | string} 성공 시 정규화된 버튼, 실패 시 에러 문자열 */
function validateButton(b, i) {
  if (!isObj(b)) return `${i}번 칸이 객체가 아닙니다`;
  const type = b.type;
  if (!TYPES.includes(type)) return `${i}번 칸 type 이 올바르지 않습니다`;
  const label = isStr(b.label) ? b.label : '';
  const id = isStr(b.id) && b.id ? b.id : crypto.randomUUID();
  /** @type {Button} */
  const out = { slot: i, id, type, label };
  if (type === 'app') {
    const a = b.app;
    if (!isObj(a) || !isStr(a.bundleId) || !a.bundleId) return `${i}번 칸 app.bundleId 가 필요합니다`;
    out.app = { bundleId: a.bundleId, name: isStr(a.name) ? a.name : '', path: isStr(a.path) ? a.path : '' };
  } else if (type === 'shortcut') {
    const s = b.shortcut;
    if (!isObj(s) || !isStr(s.key) || !s.key) return `${i}번 칸 shortcut.key 가 필요합니다`;
    const mods = s.modifiers ?? [];
    if (!Array.isArray(mods) || !mods.every((m) => MODIFIERS.includes(m))) return `${i}번 칸 modifiers 가 올바르지 않습니다`;
    let key;
    try {
      key = normalizeKey(s.key);
    } catch (e) {
      return `${i}번 칸 ${e.message}`;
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
    if (!ok) return `${i}번 칸 url 은 http/https 만 허용됩니다`;
    out.url = b.url;
  }
  return out;
}

/** @param {unknown} input @returns {{ ok: true, buttons: Button[] } | { ok: false, error: string }} */
export function validateButtons(input) {
  if (!Array.isArray(input) || input.length !== SLOT_COUNT) {
    return { ok: false, error: `buttons 는 ${SLOT_COUNT}개여야 합니다` };
  }
  const buttons = [];
  for (let i = 0; i < SLOT_COUNT; i++) {
    const r = validateButton(input[i], i);
    if (typeof r === 'string') return { ok: false, error: r };
    buttons.push(r);
  }
  return { ok: true, buttons };
}
