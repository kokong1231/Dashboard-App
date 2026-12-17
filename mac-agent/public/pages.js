// 설정 페이지의 페이지/칸 편집 규칙 (DOM 없음 — node 테스트에서도 불러온다).
// 함수들은 넘겨받은 페이지 객체를 직접 고친다.

export const MAX_PAGES = 10;
export const ROW_OPTIONS = [1, 2, 3, 4];
export const COL_OPTIONS = [2, 3, 4, 5, 6];
export const NAME_MAX = 12;

const newId = () => globalThis.crypto.randomUUID();
export const emptyButton = () => ({ slot: 0, id: newId(), type: 'empty', label: '' });

/** 2×4 빈 페이지를 끝에 붙인다. */
export function addPage(pages) {
  if (pages.length >= MAX_PAGES) return { ok: false, error: `페이지는 ${MAX_PAGES}개까지 만들 수 있습니다` };
  const used = new Set(pages.map((p) => p.name));
  let n = pages.length + 1;
  while (used.has(String(n))) n++;
  pages.push({ id: newId(), name: String(n), rows: 2, cols: 4, buttons: Array.from({ length: 8 }, emptyButton) });
  return { ok: true };
}

/** index 페이지를 dir(-1/+1) 만큼 옮기고 새 위치를 돌려준다. */
export function movePage(pages, index, dir) {
  const to = index + dir;
  if (to < 0 || to >= pages.length) return index;
  const [p] = pages.splice(index, 1);
  pages.splice(to, 0, p);
  return to;
}

/** 칸 순서(읽는 순서)를 유지한 채 크기를 바꾼다. 버튼이 잘리면 바꾸지 않고 오류. */
export function resizePage(page, rows, cols) {
  const size = rows * cols;
  const dropped = page.buttons.findIndex((b, i) => i >= size && b.type !== 'empty');
  if (dropped >= 0) {
    return { ok: false, error: `${dropped + 1}번 칸의 버튼이 잘리므로 줄일 수 없습니다. 먼저 옮기거나 비우세요` };
  }
  const buttons = page.buttons.slice(0, size);
  while (buttons.length < size) buttons.push(emptyButton());
  Object.assign(page, { rows, cols, buttons });
  return { ok: true };
}

export function swapCells(page, a, b) {
  const bs = page.buttons;
  [bs[a], bs[b]] = [bs[b], bs[a]];
}

/** from 페이지의 index 칸을 to 페이지의 첫 빈 칸으로 옮긴다. */
export function moveToPage(from, index, to) {
  const target = to.buttons.findIndex((b) => b.type === 'empty');
  if (target < 0) return { ok: false, error: `"${to.name}" 페이지에 빈 칸이 없습니다` };
  to.buttons[target] = from.buttons[index];
  from.buttons[index] = emptyButton();
  return { ok: true, index: target };
}
