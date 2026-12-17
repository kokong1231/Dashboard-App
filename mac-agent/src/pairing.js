import crypto from 'node:crypto';

/** @typedef {import('./config.js').Device} Device */

const CODE_TTL_MS = 300_000;
const MAX_FAILS = 5;
const LOCK_MS = 60_000;

const MAX_NAME = 64;

function sanitizeName(name) {
  if (typeof name !== 'string') return 'unknown';
  const n = name.trim().slice(0, MAX_NAME).trim();
  return n || 'unknown';
}

const sha256 = (s) => crypto.createHash('sha256').update(s).digest();

/**
 * @param {{ getDevices: () => Device[], setDevices: (d: Device[]) => void, now?: () => number }} opts
 */
export function createPairing({ getDevices, setDevices, now = Date.now }) {
  let code = '';
  let expiresAt = 0;
  let fails = 0;
  let lockedUntil = 0;

  function rotate() {
    fails = 0;
    code = String(crypto.randomInt(0, 10000)).padStart(4, '0');
    expiresAt = now() + CODE_TTL_MS;
  }
  rotate();

  function currentCode() {
    if (now() >= expiresAt) rotate();
    return { code, expiresAt };
  }

  function tryPair(input, deviceName) {
    if (now() < lockedUntil) return { ok: false, error: 'locked' };
    const cur = currentCode().code;
    const a = Buffer.from(String(input));
    const b = Buffer.from(cur);
    const match = a.length === b.length && crypto.timingSafeEqual(a, b);
    if (!match) {
      fails += 1;
      if (fails >= MAX_FAILS) {
        fails = 0;
        lockedUntil = now() + LOCK_MS;
        rotate();
      }
      return { ok: false, error: 'bad_code' };
    }
    fails = 0;
    rotate();
    const token = crypto.randomBytes(32).toString('hex');
    const device = {
      id: crypto.randomUUID(),
      name: sanitizeName(deviceName),
      tokenHash: sha256(token).toString('hex'),
      pairedAt: now(),
    };
    setDevices([...getDevices(), device]);
    return { ok: true, token };
  }

  function verifyToken(token) {
    if (typeof token !== 'string' || !token) return null;
    const hash = sha256(token);
    for (const d of getDevices()) {
      const stored = Buffer.from(d.tokenHash, 'hex');
      if (stored.length === hash.length && crypto.timingSafeEqual(stored, hash)) return d;
    }
    return null;
  }

  function revoke(id) {
    const devices = getDevices();
    const next = devices.filter((d) => d.id !== id);
    if (next.length === devices.length) return false;
    setDevices(next);
    return true;
  }

  function list() {
    return getDevices().map(({ id, name, pairedAt }) => ({ id, name, pairedAt }));
  }

  return { currentCode, tryPair, verifyToken, revoke, list };
}
