import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMac } from '../src/mac.js';
import { buildKeystrokeScript } from '../src/keys.js';

/** run/pipe 호출을 순서대로 기록하는 가짜 프로세스 실행기 */
function fakeProc({ clipboard = '', keysFail = false } = {}) {
  const log = [];
  const sleeps = [];
  const run = async (cmd, args, opts) => {
    log.push(['run', cmd, args]);
    if (cmd === 'pbpaste') {
      assert.match(opts?.env?.LANG ?? '', /UTF-8/);
      return { stdout: clipboard, stderr: '' };
    }
    if (cmd === 'osascript' && keysFail) throw new Error('execution error: (1002)');
    return { stdout: '', stderr: '' };
  };
  const pipe = async (cmd, args, input, opts) => {
    log.push(['pipe', cmd, args, input]);
    assert.match(opts?.env?.LANG ?? '', /UTF-8/);
  };
  const sleep = async (ms) => { sleeps.push(ms); log.push(['sleep', ms]); };
  return { log, sleeps, mac: createMac(run, { pipe, sleep }) };
}

const CMD_V = buildKeystrokeScript({ key: 'v', modifiers: ['cmd'] });

test('pasteText: 텍스트는 stdin 으로만 넘기고 ⌘V 후 이전 클립보드를 되돌린다', async () => {
  const text = '안녕 "세상"\n$(rm -rf ~)';
  const f = fakeProc({ clipboard: 'previous' });
  await f.mac.pasteText(text);
  assert.deepEqual(f.log, [
    ['run', 'pbpaste', []],
    ['pipe', 'pbcopy', [], text],
    ['run', 'osascript', ['-e', CMD_V]],
    ['sleep', 400],
    ['pipe', 'pbcopy', [], 'previous'],
  ]);
  // 텍스트는 어떤 인자 배열에도 들어가지 않는다
  assert.ok(f.log.every((e) => typeof e[2] !== 'object' || !e[2].some((a) => a.includes(text))));
});

test('pasteText: 이전 클립보드가 비었으면(텍스트 아님) 되돌리지 않는다', async () => {
  const f = fakeProc({ clipboard: '' });
  await f.mac.pasteText('x');
  assert.deepEqual(f.log.map((e) => e[1]), ['pbpaste', 'pbcopy', 'osascript', 400]);
});

test('pasteText: ⌘V 가 실패해도 클립보드는 되돌리고 오류는 던진다', async () => {
  const f = fakeProc({ clipboard: 'prev', keysFail: true });
  await assert.rejects(f.mac.pasteText('x'), /1002/);
  assert.deepEqual(f.log.at(-1), ['pipe', 'pbcopy', [], 'prev']);
});
