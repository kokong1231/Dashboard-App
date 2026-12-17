// 원격 주소가 허용된 사설망/루프백인지 판별한다.

/** `::ffff:a.b.c.d` 형태면 IPv4 부분만 꺼낸다. */
function stripV4Mapped(addr) {
  const m = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(addr);
  return m ? m[1] : addr;
}

/** @returns {number[] | null} IPv4 옥텟 4개, 아니면 null */
function parseV4(addr) {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(addr);
  if (!m) return null;
  const o = m.slice(1).map(Number);
  return o.every((n) => n <= 255) ? o : null;
}

/** @param {string} addr */
export function isLoopback(addr) {
  const a = stripV4Mapped(String(addr));
  if (a === '::1') return true;
  const o = parseV4(a);
  return o !== null && o[0] === 127;
}

/** 루프백, 10/8, 172.16/12, 192.168/16, 169.254/16 (loopback 포함) @param {string} addr */
export function isPrivate(addr) {
  if (isLoopback(addr)) return true;
  const o = parseV4(stripV4Mapped(String(addr)));
  if (!o) return false;
  const [a, b] = o;
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254);
}
