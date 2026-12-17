import os from 'node:os';
import path from 'node:path';
import { configDir, loadConfig, saveConfig } from './config.js';
import { createPairing } from './pairing.js';
import { createMac } from './mac.js';
import { createActions } from './actions.js';
import { createServer } from './server.js';

let cfg = loadConfig();
const store = {
  get: () => cfg,
  save: (next) => (cfg = saveConfig(next)),
};
const mac = createMac();
const pairing = createPairing({
  getDevices: () => cfg.devices,
  setDevices: (devices) => store.save({ ...cfg, devices }),
});
const actions = createActions({ mac });
const port = Number(process.env.OHSDECK_PORT) || cfg.port;

const server = createServer({ store, pairing, mac, actions, iconDir: path.join(configDir(), 'icons'), port });
server.on('error', (e) => {
  console.error(`서버를 시작하지 못했습니다: ${e.message}`);
  process.exit(1);
});
server.listen(port, '0.0.0.0', () => {
  console.log(`Mac Deck: http://localhost:${port}`);
  for (const list of Object.values(os.networkInterfaces())) {
    for (const i of list ?? []) {
      if (i.family === 'IPv4' && !i.internal) console.log(`  LAN: http://${i.address}:${port}`);
    }
  }
});
