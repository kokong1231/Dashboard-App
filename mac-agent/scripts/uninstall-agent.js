import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { LABEL } from './plist.js';

const plistPath = path.join(os.homedir(), 'Library/LaunchAgents', `${LABEL}.plist`);
try {
  execFileSync('launchctl', ['bootout', `gui/${process.getuid()}/${LABEL}`], { stdio: 'ignore' });
} catch {}
fs.rmSync(plistPath, { force: true });
console.log('제거 완료');
