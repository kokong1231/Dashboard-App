import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import net from 'node:net';
import { fileURLToPath } from 'node:url';
import { LABEL, buildPlist } from './plist.js';

const mainPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src/main.js');
const logDir = path.join(os.homedir(), 'Library/Logs/OhsDeck');
const plistPath = path.join(os.homedir(), 'Library/LaunchAgents', `${LABEL}.plist`);
const domain = `gui/${process.getuid()}`;

fs.mkdirSync(logDir, { recursive: true });
fs.mkdirSync(path.dirname(plistPath), { recursive: true });
fs.writeFileSync(plistPath, buildPlist({ nodePath: process.execPath, mainPath, logDir }));

try {
  execFileSync('launchctl', ['bootout', `${domain}/${LABEL}`], { stdio: 'ignore' });
} catch {}
execFileSync('launchctl', ['bootstrap', domain, plistPath], { stdio: 'inherit' });

console.log(`설치 완료: ${plistPath}`);
console.log(`로그: ${logDir}`);
function portOpen(port) {
  return new Promise((resolve) => {
    const sock = net.connect({ port, host: '127.0.0.1' });
    sock.once('connect', () => { sock.destroy(); resolve(true); });
    sock.once('error', () => { sock.destroy(); resolve(false); });
  });
}

if (!process.env.OHSDECK_NO_OPEN) {
  const port = Number(process.env.OHSDECK_PORT || 7337);
  for (let i = 0; i < 15 && !(await portOpen(port)); i++) {
    await new Promise((r) => setTimeout(r, 200));
  }
  execFileSync('open', [`http://localhost:${port}`]);
}
