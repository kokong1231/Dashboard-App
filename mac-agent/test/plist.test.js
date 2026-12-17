import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPlist } from '../scripts/plist.js';

test('buildPlist 는 라벨, 실행 인자, 자동 실행, 로그 경로를 담는다', () => {
  const xml = buildPlist({ nodePath: '/n/bin/node', mainPath: '/a/src/main.js', logDir: '/l' });
  assert.match(xml, /<string>com\.ohs\.deck-agent<\/string>/);
  assert.match(xml, /<array>\s*<string>\/n\/bin\/node<\/string>\s*<string>\/a\/src\/main\.js<\/string>\s*<\/array>/);
  assert.match(xml, /<key>RunAtLoad<\/key>\s*<true\/>/);
  assert.match(xml, /<key>KeepAlive<\/key>\s*<true\/>/);
  assert.match(xml, /<string>\/l\/agent\.log<\/string>/);
  assert.match(xml, /<string>\/l\/agent\.err\.log<\/string>/);
});

test('buildPlist 는 경로를 XML 이스케이프한다', () => {
  const xml = buildPlist({ nodePath: '/n/node', mainPath: '/a&b/<x>/main.js', logDir: '/l' });
  assert.ok(xml.includes('/a&amp;b/&lt;x&gt;/main.js'));
});
