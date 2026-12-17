'use strict';
// Mac Deck 설정 페이지. 데이터는 전부 textContent / value 로만 DOM 에 넣는다.

const SPECIAL_KEYS = ['return', 'tab', 'space', 'delete', 'escape', 'left', 'right', 'down', 'up',
  'f1', 'f2', 'f3', 'f4', 'f5', 'f6', 'f7', 'f8', 'f9', 'f10', 'f11', 'f12'];
const EVENT_KEYS = { Enter: 'return', Tab: 'tab', ' ': 'space', Backspace: 'delete', Escape: 'escape',
  ArrowLeft: 'left', ArrowRight: 'right', ArrowDown: 'down', ArrowUp: 'up' };
const MODS = [['cmd', '⌘ Command'], ['shift', '⇧ Shift'], ['opt', '⌥ Option'], ['ctrl', '⌃ Control']];
const MOD_SYMBOL = { ctrl: '⌃', opt: '⌥', shift: '⇧', cmd: '⌘' };
const TYPE_LABEL = { empty: '비움', app: '앱', shortcut: '단축키', url: '사이트' };
const APP_SHOWN = 60;

const $ = (id) => document.getElementById(id);

function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (v === true) el.setAttribute(k, '');
    else if (v !== false && v != null) el.setAttribute(k, String(v));
  }
  for (const kid of kids.flat()) {
    if (kid == null || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

async function api(method, path, body) {
  const headers = {};
  if (method !== 'GET') headers['X-OhsDeck'] = '1';
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  let res;
  try {
    res = await fetch(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    return { ok: false, status: 0, json: null }; // 에이전트가 꺼져 있거나 재시작 중
  }
  let json = null;
  try { json = await res.json(); } catch { /* 본문 없음 */ }
  return { ok: res.ok, status: res.status, json };
}

/** @type {any[]} 서버에 저장된 버튼 */ let saved = [];
/** @type {any[]} 편집 중인 버튼 */ let draft = [];
let selected = 0;
let apps = null; // 앱 목록 (처음 필요할 때 불러온다)
let appsError = '';
let appQuery = '';
let recording = false;
let expiresAt = 0;
let connError = false;

const clone = (x) => JSON.parse(JSON.stringify(x));

/** 종류별로 필요한 필드만 남긴 저장용 버튼. */
function clean(b) {
  const out = { slot: b.slot, id: b.id, type: b.type, label: b.label.trim() };
  if (b.type === 'app') out.app = b.app;
  if (b.type === 'shortcut') out.shortcut = b.shortcut;
  if (b.type === 'url') out.url = b.url;
  return out;
}
const isDirty = (i) => JSON.stringify(clean(draft[i])) !== JSON.stringify(clean(saved[i]));
const anyDirty = () => draft.some((_, i) => isDirty(i));

const errText = (r) => (r.status === 0 ? '에이전트에 연결할 수 없습니다' : (r.json && r.json.error) || String(r.status));

function setStatus(text, cls) {
  const s = $('status');
  s.textContent = text;
  s.className = cls || '';
}

function shortcutText(sc) {
  if (!sc || !sc.key) return '';
  const mods = ['ctrl', 'opt', 'shift', 'cmd'].filter((m) => sc.modifiers.includes(m)).map((m) => MOD_SYMBOL[m]).join('');
  return mods + (sc.key.length === 1 ? sc.key.toUpperCase() : sc.key);
}

// ---------- 상단 정보 ----------

function renderInfo(st) {
  $('addresses').textContent = st.addresses.length ? st.addresses.map((a) => `${a}:${st.port}`).join('   ') : '(네트워크 없음)';
  $('code').textContent = st.pairing.code;
  expiresAt = st.pairing.expiresAt;
  tickCode();

  const dev = $('devices');
  dev.replaceChildren();
  if (!st.devices.length) dev.textContent = '없음';
  for (const d of st.devices) {
    dev.append(h('div', { class: 'devrow' },
      h('span', null, d.name),
      h('button', { class: 'danger', onclick: async () => {
        if (!confirm(`"${d.name}" 연결을 해제할까요?`)) return;
        const r = await api('DELETE', `/settings/devices/${encodeURIComponent(d.id)}`);
        if (!r.ok) setStatus(`기기 해제 실패: ${errText(r)}`, 'err');
        refresh();
      } }, '해제')));
  }

  perm($('permAccessibility'), st.permissions.accessibility, 'accessibility');
  perm($('permAutomation'), st.permissions.automation, 'automation');
}

function perm(el, ok, kind) {
  el.replaceChildren(...(ok
    ? [h('span', { class: 'ok' }, '허용됨')]
    : [h('span', { class: 'warn' }, '허용 안 됨 '), h('button', { onclick: async () => {
      const r = await api('POST', `/settings/privacy/${kind}`);
      if (!r.ok) setStatus(`설정을 열지 못했습니다: ${errText(r)}`, 'err');
    } }, '설정 열기')]));
}

function tickCode() {
  const left = Math.max(0, Math.round((expiresAt - Date.now()) / 1000));
  $('codeLeft').textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')} 남음`;
}

async function refresh() {
  try {
    const r = await api('GET', '/settings/state');
    if (!r.ok) throw new Error(String(r.status));
    renderInfo(r.json);
    if (connError) { connError = false; setStatus(''); }
    if (!saved.length) {
      saved = clone(r.json.buttons);
      draft = clone(r.json.buttons);
      renderGrid();
      renderEditor();
    }
  } catch {
    connError = true;
    setStatus('에이전트에 연결할 수 없습니다', 'err');
  }
}

// ---------- 칸 목록 ----------

function iconUrl(bundleId) {
  return `/settings/apps/icon?bundleId=${encodeURIComponent(bundleId)}`;
}

function renderGrid() {
  const grid = $('grid');
  grid.replaceChildren(...draft.map((b, i) => {
    const sub = b.type === 'shortcut' ? shortcutText(b.shortcut) : b.type === 'url' ? b.url : TYPE_LABEL[b.type];
    return h('button', {
      class: `cell${i === selected ? ' sel' : ''}${b.type === 'empty' ? ' empty' : ''}`,
      onclick: () => { stopRecording(); selected = i; renderGrid(); renderEditor(); },
    },
    isDirty(i) ? h('span', { class: 'mark', title: '저장 안 됨' }, '●') : null,
    b.type === 'app' && b.app ? h('img', { src: iconUrl(b.app.bundleId), alt: '' }) : null,
    h('span', { class: 'name' }, b.label || (b.type === 'empty' ? `${i + 1}` : TYPE_LABEL[b.type])),
    h('span', { class: 'sub' }, sub || ''));
  }));
}

// ---------- 칸 편집 ----------

async function loadApps() {
  if (apps || appsError) return;
  try {
    const r = await api('GET', '/settings/apps');
    if (!r.ok) throw new Error(String(r.status));
    apps = r.json;
  } catch {
    appsError = '앱 목록을 불러오지 못했습니다';
  }
  renderEditor();
}

function update(fn) {
  fn(draft[selected]);
  renderGrid();
}

function renderEditor() {
  const b = draft[selected];
  if (!b) return;
  const ed = $('editor');
  ed.replaceChildren(h('h2', null, `${selected + 1}번 칸`));

  const typeSel = h('select', { onchange: (e) => {
    stopRecording();
    update((x) => {
      x.type = e.target.value;
      if (x.type === 'shortcut' && !x.shortcut) x.shortcut = { key: '', modifiers: [] };
      if (x.type === 'url' && x.url == null) x.url = '';
    });
    renderEditor();
  } }, Object.entries(TYPE_LABEL).map(([v, t]) => h('option', { value: v, selected: b.type === v }, t)));
  ed.append(h('div', { class: 'field' }, h('label', { class: 'k' }, '종류'), typeSel));

  if (b.type === 'empty') {
    ed.append(h('p', { class: 'dim' }, '이 칸은 덱에서 비어 있게 표시됩니다.'));
    return;
  }

  ed.append(h('div', { class: 'field' }, h('label', { class: 'k' }, '라벨'),
    h('input', { type: 'text', value: b.label, maxlength: 40, placeholder: '덱에 표시될 이름', oninput: (e) => update((x) => { x.label = e.target.value; }) })));

  if (b.type === 'app') ed.append(appPicker(b));
  if (b.type === 'shortcut') ed.append(shortcutEditor(b));
  if (b.type === 'url') {
    ed.append(h('div', { class: 'field' }, h('label', { class: 'k' }, 'URL'),
      h('input', { type: 'url', value: b.url || '', placeholder: 'https://example.com', oninput: (e) => update((x) => { x.url = e.target.value; }) })));
  }

  ed.append(h('div', { class: 'field' }, h('label', { class: 'k' }, ''),
    h('button', { onclick: runNow }, '지금 실행'),
    isDirty(selected) ? h('span', { class: 'warn' }, '저장 안 된 변경이 있어 저장 후 실행합니다') : null));
}

function appPicker(b) {
  const box = h('div', null);
  const picked = b.app
    ? h('div', { class: 'picked' }, h('img', { src: iconUrl(b.app.bundleId), alt: '' }), h('span', null, b.app.name), h('span', { class: 'dim' }, b.app.bundleId))
    : h('span', { class: 'dim' }, '선택된 앱 없음');
  box.append(h('div', { class: 'field' }, h('label', { class: 'k' }, '앱'), picked));

  const list = h('div', { class: 'applist' });
  const fill = () => {
    list.replaceChildren();
    if (appsError) return list.append(h('div', { class: 'err' }, appsError));
    if (!apps) return list.append(h('div', { class: 'dim' }, '불러오는 중...'));
    const q = appQuery.trim().toLowerCase();
    const hits = apps.filter((a) => !q || a.name.toLowerCase().includes(q) || a.bundleId.toLowerCase().includes(q));
    for (const a of hits.slice(0, APP_SHOWN)) {
      list.append(h('button', { class: `appitem${b.app && b.app.bundleId === a.bundleId ? ' cur' : ''}`, onclick: () => {
        const prev = b.app ? b.app.name : '';
        update((x) => {
          x.app = { bundleId: a.bundleId, name: a.name, path: a.path };
          if (!x.label || x.label === prev) x.label = a.name;
        });
        renderEditor();
      } }, h('img', { src: iconUrl(a.bundleId), alt: '', loading: 'lazy' }), h('span', null, a.name)));
    }
    if (!hits.length) list.append(h('div', { class: 'dim' }, '검색 결과 없음'));
    else if (hits.length > APP_SHOWN) list.append(h('div', { class: 'dim' }, `외 ${hits.length - APP_SHOWN}개 — 검색어를 더 입력하세요`));
  };
  box.append(h('div', { class: 'field' }, h('label', { class: 'k' }, '앱 검색'),
    h('input', { type: 'text', value: appQuery, placeholder: '앱 이름', oninput: (e) => { appQuery = e.target.value; fill(); } })),
  list);
  fill();
  loadApps();
  return box;
}

function eventToShortcut(e) {
  let key = EVENT_KEYS[e.key];
  if (!key && /^F([1-9]|1[0-2])$/.test(e.key)) key = e.key.toLowerCase();
  if (!key) {
    // Option 을 누르면 e.key 가 다른 글자로 바뀌므로 e.code 를 우선한다.
    if (/^Key[A-Z]$/.test(e.code)) key = e.code.slice(3).toLowerCase();
    else if (/^Digit[0-9]$/.test(e.code)) key = e.code.slice(5);
    else if ([...e.key].length === 1) key = e.key.toLowerCase();
  }
  if (!key) return null;
  const modifiers = [];
  if (e.metaKey) modifiers.push('cmd');
  if (e.shiftKey) modifiers.push('shift');
  if (e.altKey) modifiers.push('opt');
  if (e.ctrlKey) modifiers.push('ctrl');
  return { key, modifiers };
}

let recordHandler = null;
function stopRecording() {
  recording = false;
  if (recordHandler) window.removeEventListener('keydown', recordHandler, true);
  recordHandler = null;
}

function shortcutEditor(b) {
  const sc = b.shortcut;
  const box = h('div', null);
  const shown = h('b', null, shortcutText(sc) || '지정 안 됨');
  const recBtn = h('button', { class: recording ? 'rec' : '', onclick: () => {
    if (recording) { stopRecording(); return renderEditor(); }
    recording = true;
    recordHandler = (e) => {
      if (['Meta', 'Shift', 'Alt', 'Control'].includes(e.key)) return;
      e.preventDefault();
      e.stopPropagation();
      const r = eventToShortcut(e);
      if (!r) return;
      stopRecording();
      update((x) => { x.shortcut = { ...x.shortcut, key: r.key, modifiers: r.modifiers }; });
      renderEditor();
    };
    window.addEventListener('keydown', recordHandler, true);
    renderEditor();
  } }, recording ? '키를 누르세요... (취소)' : '녹화');
  box.append(h('div', { class: 'field' }, h('label', { class: 'k' }, '단축키'), shown, recBtn));

  const mods = h('span', { class: 'mods' }, MODS.map(([m, t]) =>
    h('label', null, h('input', { type: 'checkbox', checked: sc.modifiers.includes(m), onchange: (e) => {
      update((x) => {
        const set = new Set(x.shortcut.modifiers);
        if (e.target.checked) set.add(m); else set.delete(m);
        x.shortcut.modifiers = MODS.map(([k]) => k).filter((k) => set.has(k));
      });
      renderEditor();
    } }), ` ${t}`)));
  box.append(h('div', { class: 'field' }, h('label', { class: 'k' }, '수동 입력'), mods));

  box.append(h('div', { class: 'field' }, h('label', { class: 'k' }, '키'),
    h('input', { type: 'text', value: sc.key, list: 'specialKeys', maxlength: 8, placeholder: '문자 1개 또는 return, tab, f1 ...', oninput: (e) => {
      update((x) => { x.shortcut.key = e.target.value; });
      shown.textContent = shortcutText(draft[selected].shortcut) || '지정 안 됨';
    } }),
  h('datalist', { id: 'specialKeys' }, SPECIAL_KEYS.map((k) => h('option', { value: k })))));

  const targetSel = h('select', { onchange: (e) => {
    const a = (apps || []).find((x) => x.bundleId === e.target.value);
    update((x) => {
      if (a) { x.shortcut.targetBundleId = a.bundleId; x.shortcut.targetName = a.name; }
      else { delete x.shortcut.targetBundleId; delete x.shortcut.targetName; }
    });
  } }, h('option', { value: '' }, '(지정 안 함 — 현재 앞에 있는 앱)'));
  const list = apps || [];
  if (sc.targetBundleId && !list.some((a) => a.bundleId === sc.targetBundleId)) {
    targetSel.append(h('option', { value: sc.targetBundleId, selected: true }, sc.targetName || sc.targetBundleId));
  }
  for (const a of list) targetSel.append(h('option', { value: a.bundleId, selected: a.bundleId === sc.targetBundleId }, a.name));
  box.append(h('div', { class: 'field' }, h('label', { class: 'k' }, '대상 앱'), targetSel));
  if (!apps) loadApps();
  return box;
}

// ---------- 저장 / 실행 ----------

async function save() {
  setStatus('저장 중...');
  const r = await api('PUT', '/settings/buttons', draft.map(clean));
  if (!r.ok) {
    setStatus(`저장 실패: ${errText(r)}`, 'err');
    return false;
  }
  const st = await api('GET', '/settings/state');
  if (!st.ok) {
    setStatus(`저장됐지만 상태를 다시 읽지 못했습니다: ${errText(st)}`, 'warn');
    return true;
  }
  saved = clone(st.json.buttons);
  draft = clone(st.json.buttons);
  renderGrid();
  renderEditor();
  setStatus('저장됨', 'ok');
  return true;
}

async function runNow() {
  const id = draft[selected].id;
  if (anyDirty() && !(await save())) return;
  const r = await api('POST', `/settings/buttons/${encodeURIComponent(id)}/run`);
  if (r.ok && r.json && r.json.ok) setStatus('실행했습니다', 'ok');
  else setStatus(`실행 실패: ${errText(r)}`, 'err');
}

$('save').addEventListener('click', save);
window.addEventListener('beforeunload', (e) => { if (anyDirty()) e.preventDefault(); });
refresh();
setInterval(refresh, 5000);
setInterval(tickCode, 1000);
