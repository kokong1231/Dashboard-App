// AppleScript keystroke builder. Pure functions, no process execution.

/** @type {Record<string, number>} */
export const SPECIAL_KEYS = {
  return: 36, tab: 48, space: 49, delete: 51, escape: 53,
  left: 123, right: 124, down: 125, up: 126,
  f1: 122, f2: 120, f3: 99, f4: 118, f5: 96, f6: 97,
  f7: 98, f8: 100, f9: 101, f10: 109, f11: 103, f12: 111,
};

const MOD_SCRIPT = { cmd: 'command down', shift: 'shift down', opt: 'option down', ctrl: 'control down' };
const MOD_LABEL = { ctrl: '⌃', opt: '⌥', shift: '⇧', cmd: '⌘' };
const MOD_ORDER = ['ctrl', 'opt', 'shift', 'cmd'];

const escapeAs = (s) => s.replace(/\\/g, '\\\\').replace(/"/g, '\\"');

/** 저장용 키 정규화. 지원하지 않는 키면 한국어 에러 문자열을 던진다. @param {string} key @returns {string} */
export function normalizeKey(key) {
  if (key === ' ') return 'space';
  const lower = key.toLowerCase();
  if ([...lower].length === 1) return lower;
  if (Object.hasOwn(SPECIAL_KEYS, lower)) return lower;
  throw new Error(`지원하지 않는 키입니다: ${key}`);
}

/** @param {{ key: string, modifiers: string[] }} spec */
export function buildKeystrokeScript({ key, modifiers }) {
  const mods = (modifiers ?? []).map((m) => {
    if (!Object.hasOwn(MOD_SCRIPT, m)) throw new Error(`unknown modifier: ${m}`);
    return MOD_SCRIPT[m];
  });
  const using = mods.length ? ` using {${mods.join(', ')}}` : '';
  const lower = key.toLowerCase();
  const special = Object.hasOwn(SPECIAL_KEYS, lower) ? SPECIAL_KEYS[lower] : undefined;
  let body;
  if (special !== undefined && key.length > 1) body = `key code ${special}${using}`;
  else if ([...key].length === 1) body = `keystroke "${escapeAs(key)}"${using}`;
  else throw new Error(`unsupported key: ${key}`);
  return `tell application "System Events" to ${body}`;
}

/** @param {{ key: string, modifiers: string[] }} spec */
export function keysLabel({ key, modifiers }) {
  const mods = MOD_ORDER.filter((m) => (modifiers ?? []).includes(m)).map((m) => MOD_LABEL[m]).join('');
  const k = key.length === 1 ? key.toUpperCase() : key.charAt(0).toUpperCase() + key.slice(1);
  return mods + k;
}
