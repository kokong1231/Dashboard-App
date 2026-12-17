// The only module that touches macOS. All processes via execFile (no shell).
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { readdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { buildKeystrokeScript } from './keys.js';

const execFileAsync = promisify(execFile);
const OSA_TIMEOUT = 5000;
const APP_DIRS = ['/Applications', '/Applications/Utilities', '/System/Applications', '/System/Applications/Utilities', path.join(homedir(), 'Applications')];
const APPS_TTL = 60_000;
const RUNNING_TTL = 2000;
const PASTE_SETTLE_MS = 400;
// launchd 로 뜨면 LANG 이 없어 pbcopy/pbpaste 가 한글을 깨뜨리므로 UTF-8 을 명시한다
const UTF8_ENV = () => ({ ...process.env, LANG: 'en_US.UTF-8', LC_CTYPE: 'en_US.UTF-8' });

/** 셸 없이 프로세스를 띄워 input 을 stdin 으로 넘긴다. */
function pipeIn(cmd, args, input, opts = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { ...opts, stdio: ['pipe', 'ignore', 'pipe'] });
    let stderr = '';
    child.stderr.on('data', (c) => { stderr += c; });
    child.on('error', reject);
    child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(stderr.trim() || `${cmd} exited ${code}`))));
    child.stdin.end(input, 'utf8');
  });
}
const realSleep = (ms) => new Promise((r) => setTimeout(r, ms));

const PANES = {
  accessibility: 'x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility',
  automation: 'x-apple.systempreferences:com.apple.preference.security?Privacy_Automation',
};

const JXA_RUNNING = `ObjC.import('AppKit');
const apps = $.NSWorkspace.sharedWorkspace.runningApplications;
const out = [];
for (let i = 0; i < apps.count; i++) {
  const a = apps.objectAtIndex(i);
  if (Number(a.activationPolicy) !== 0) continue;
  const id = ObjC.unwrap(a.bundleIdentifier);
  if (id) out.push(id);
}
JSON.stringify(out);`;

const JXA_FRONT = `ObjC.import('AppKit');
const a = $.NSWorkspace.sharedWorkspace.frontmostApplication;
a && a.bundleIdentifier ? ObjC.unwrap(a.bundleIdentifier) : '';`;

const JXA_TRUSTED = `ObjC.import('ApplicationServices'); $.AXIsProcessTrusted() ? 'true' : 'false';`;

// argv[0] = app path, argv[1] = output png path
const JXA_ICON = `ObjC.import('AppKit');
function run(argv) {
  const icon = $.NSWorkspace.sharedWorkspace.iconForFile(argv[0]);
  const rep = $.NSBitmapImageRep.imageRepWithData(icon.TIFFRepresentation);
  const png = rep.representationUsingTypeProperties($.NSBitmapImageFileTypePNG, $());
  if (!png.writeToFileAtomically(argv[1], true)) throw new Error('icon write failed');
}`;

/**
 * @param {typeof execFileAsync} run
 * @param {{ pipe?: typeof pipeIn, sleep?: (ms: number) => Promise<void> }} [deps]
 */
export function createMac(run = execFileAsync, { pipe = pipeIn, sleep = realSleep } = {}) {
  const osa = async (args) => (await run('osascript', args, { timeout: OSA_TIMEOUT })).stdout.trim();
  const jxa = (script, argv = []) => osa(['-l', 'JavaScript', '-e', script, ...argv]);

  let running = { at: 0, value: /** @type {string[]} */ ([]) };
  let apps = { at: 0, value: /** @type {any[]|null} */ (null) };
  let scanning = /** @type {Promise<any[]>|null} */ (null);

  async function scanApps() {
    const found = new Map();
    for (const dir of APP_DIRS) {
      let names;
      try { names = await readdir(dir); } catch { continue; }
      for (const n of names.filter((x) => x.endsWith('.app'))) {
        const appPath = path.join(dir, n);
        try {
          const { stdout } = await run('plutil', ['-extract', 'CFBundleIdentifier', 'raw', path.join(appPath, 'Contents/Info.plist')]);
          const bundleId = stdout.trim();
          if (bundleId && !found.has(bundleId)) found.set(bundleId, { name: n.slice(0, -4), bundleId, path: appPath });
        } catch { /* skip apps without readable Info.plist */ }
      }
    }
    return [...found.values()].sort((a, b) => a.name.localeCompare(b.name));
  }

  return {
    async openBundle(bundleId) { await run('open', ['-b', bundleId]); },
    async openUrl(url) { await run('open', [url]); },
    async sendKeys(spec) { await osa(['-e', buildKeystrokeScript(spec)]); },

    /**
     * 클립보드를 거쳐 텍스트를 붙여넣는다. 이전 클립보드가 텍스트였으면 되돌리고,
     * 비었거나 텍스트가 아니었으면(pbpaste 결과가 빈 문자열) 붙여넣은 텍스트를 그대로 둔다.
     */
    async pasteText(text) {
      const env = UTF8_ENV();
      let prev = '';
      try { prev = (await run('pbpaste', [], { env })).stdout; } catch { /* 읽지 못하면 되돌리지 않는다 */ }
      await pipe('pbcopy', [], text, { env });
      try {
        await osa(['-e', buildKeystrokeScript({ key: 'v', modifiers: ['cmd'] })]);
        await sleep(PASTE_SETTLE_MS);
      } finally {
        if (prev) await pipe('pbcopy', [], prev, { env }).catch(() => {});
      }
    },

    async runningBundleIds() {
      if (Date.now() - running.at < RUNNING_TTL) return running.value;
      const value = JSON.parse(await jxa(JXA_RUNNING));
      running = { at: Date.now(), value };
      return value;
    },

    async frontmostBundleId() {
      return (await jxa(JXA_FRONT)) || null;
    },

    async permissions() {
      let accessibility = false;
      let automation = false;
      try { accessibility = (await jxa(JXA_TRUSTED)) === 'true'; } catch { /* false */ }
      try {
        await osa(['-e', 'tell application "System Events" to get name of first process']);
        automation = true;
      } catch { /* -1743, timeout or other: not granted */ }
      return { accessibility, automation };
    },

    async listApplications() {
      if (apps.value && Date.now() - apps.at < APPS_TTL) return apps.value;
      scanning ??= scanApps()
        .then((value) => {
          apps = { at: Date.now(), value };
          return value;
        })
        .finally(() => { scanning = null; });
      return scanning;
    },

    async exportIcon(appPath, outPng) { await jxa(JXA_ICON, [appPath, outPng]); },

    async openPrivacyPane(kind) {
      if (!PANES[kind]) throw new Error(`unknown pane: ${kind}`);
      await run('open', [PANES[kind]]);
    },
  };
}
