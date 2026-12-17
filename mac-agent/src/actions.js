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

  /** 대상 앱을 앞으로 가져온다. 실패하면 오류 결과, 성공하면 null. */
  async function focusTarget(bundleId, name) {
    if (!bundleId) return null;
    await mac.openBundle(bundleId);
    if (await waitFront(bundleId)) return null;
    return { ok: false, error: `${name ?? bundleId} 앱을 앞으로 가져오지 못했습니다` };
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
        const fail = await focusTarget(sc.targetBundleId, sc.targetName);
        if (fail) return fail;
        await mac.sendKeys(sc);
        return { ok: true };
      }
      case 'text': {
        const t = button.text;
        const fail = await focusTarget(t.targetBundleId, t.targetName);
        if (fail) return fail;
        await mac.pasteText(t.text);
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
