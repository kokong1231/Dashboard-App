import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addPage, movePage, moveToPage, resizePage, swapCells, MAX_PAGES } from '../public/pages.js';

const empty = (id) => ({ slot: 0, id, type: 'empty', label: '' });
const url = (id) => ({ slot: 0, id, type: 'url', label: id, url: 'https://x.com' });
const pg = (id, rows, cols, filled = {}) => ({
  id, name: id, rows, cols,
  buttons: Array.from({ length: rows * cols }, (_, i) => (filled[i] ? url(filled[i]) : empty(`${id}-e${i}`))),
});
const ids = (p) => p.buttons.map((b) => b.id);

test('addPage: 2×4 빈 페이지, 이름은 다음 번호, 최대 10개', () => {
  const pages = [pg('a', 2, 4)];
  assert.equal(addPage(pages).ok, true);
  assert.equal(pages.length, 2);
  assert.deepEqual([pages[1].name, pages[1].rows, pages[1].cols, pages[1].buttons.length], ['2', 2, 4, 8]);
  assert.ok(pages[1].buttons.every((b) => b.type === 'empty' && b.id));
  while (pages.length < MAX_PAGES) addPage(pages);
  const r = addPage(pages);
  assert.equal(r.ok, false);
  assert.ok(r.error);
  assert.equal(pages.length, MAX_PAGES);
});

test('movePage: 좌우 이동, 끝에서는 그대로', () => {
  const pages = [pg('a', 1, 2), pg('b', 1, 2), pg('c', 1, 2)];
  assert.equal(movePage(pages, 0, -1), 0);
  assert.equal(movePage(pages, 0, 1), 1);
  assert.deepEqual(pages.map((p) => p.id), ['b', 'a', 'c']);
  assert.equal(movePage(pages, 2, 1), 2);
});

test('resizePage: 늘리면 순서 유지 + 빈 칸 추가', () => {
  const p = pg('a', 1, 2, { 0: 'x', 1: 'y' });
  assert.equal(resizePage(p, 2, 3).ok, true);
  assert.deepEqual([p.rows, p.cols, p.buttons.length], [2, 3, 6]);
  assert.deepEqual(ids(p).slice(0, 2), ['x', 'y']);
  assert.ok(p.buttons.slice(2).every((b) => b.type === 'empty'));
});

test('resizePage: 줄일 때 빈 칸만 잘리면 허용, 버튼이 잘리면 막는다', () => {
  const p = pg('a', 2, 4, { 0: 'x', 5: 'y' });
  const r = resizePage(p, 1, 4);
  assert.equal(r.ok, false);
  assert.match(r.error, /6번 칸/);
  assert.deepEqual([p.rows, p.cols, p.buttons.length], [2, 4, 8]);
  assert.equal(resizePage(p, 2, 3).ok, true);
  assert.deepEqual(ids(p).filter((i) => !i.includes('-e')), ['x', 'y']);
  assert.equal(p.buttons.length, 6);
});

test('swapCells: 같은 페이지 두 칸 맞바꿈', () => {
  const p = pg('a', 1, 3, { 0: 'x' });
  swapCells(p, 0, 2);
  assert.equal(p.buttons[2].id, 'x');
  assert.equal(p.buttons[0].type, 'empty');
});

test('moveToPage: 대상 페이지 첫 빈 칸으로, 원래 칸은 빈 칸', () => {
  const a = pg('a', 1, 2, { 1: 'x' });
  const b = pg('b', 1, 3, { 0: 'y' });
  const r = moveToPage(a, 1, b);
  assert.deepEqual(r, { ok: true, index: 1 });
  assert.deepEqual(ids(b).slice(0, 2), ['y', 'x']);
  assert.equal(a.buttons[1].type, 'empty');
  assert.notEqual(a.buttons[1].id, 'x');
});

test('moveToPage: 대상이 가득 차면 메시지, 아무것도 바뀌지 않는다', () => {
  const a = pg('a', 1, 2, { 0: 'x' });
  const b = pg('b', 1, 2, { 0: 'y', 1: 'z' });
  const r = moveToPage(a, 0, b);
  assert.equal(r.ok, false);
  assert.ok(r.error);
  assert.equal(a.buttons[0].id, 'x');
});
