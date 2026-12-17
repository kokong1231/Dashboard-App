// Runs a validated Button against the Mac adapter.

const TARGET_WAIT_MS = 1500;
const POLL_MS = 100;
const PERMISSION_RE = /1002|not allowed/i;
const AUTOMATION_RE = /-1743|not authorized to send apple events/i;
const realSleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * @param {{ mac: any, sleep?: (ms:number)=>Promise<void>, now?: ()=>number }} deps
 */
export function createActions({ mac, sleep = realSleep, now = Date.now }) {
  async function waitFront(bundleId) {
    const start = now();
    for (;;) {
      if ((await mac.frontmostBundleId()) === bundleId) return true;
      if (now() - start >= TARGET_WAIT_MS) return false;
      await sleep(POLL_MS);
    }
  }

  async function exec(button) {
    switch (button.type) {
      case 'app':
        await mac.openBundle(button.app.bundleId);
        return { ok: true };
      case 'url':
        await mac.openUrl(button.url);
        return { ok: true };
      case 'shortcut': {
        const sc = button.shortcut;
        if (sc.targetBundleId) {
          await mac.openBundle(sc.targetBundleId);
          if (!(await waitFront(sc.targetBundleId))) {
            return { ok: false, error: `${sc.targetName ?? sc.targetBundleId} 앱을 앞으로 가져오지 못했습니다` };
          }
        }
        await mac.sendKeys(sc);
        return { ok: true };
      }
      default:
        return { ok: false, error: '실행할 수 없는 버튼입니다' };
    }
  }

  return {
    async run(button) {
      try {
        return await exec(button);
      } catch (e) {
        const msg = String(e?.stderr || e?.message || e);
        if (PERMISSION_RE.test(msg)) return { ok: false, error: '손쉬운 사용 권한이 필요합니다' };
        if (AUTOMATION_RE.test(msg)) return { ok: false, error: '자동화 권한이 필요합니다' };
        return { ok: false, error: msg.trim() || '실행하지 못했습니다' };
      }
    },
  };
}
