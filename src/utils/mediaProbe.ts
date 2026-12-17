// WebView 안에서 지금 무엇이 재생 중인지 감지해 RN 으로 알려주는 주입 스크립트

export interface ProbeMessage {
  type: 'media';
  playing: boolean;
  title: string;
  artist: string;
  album: string;
  docTitle: string;
  /** 플레이어 화면에 표시된 제목 — 문서 제목·Media Session 이 없는 서비스(쿠팡플레이)용 */
  domTitle?: string;
  url: string;
}

/**
 * 1.5초마다 <video>/<audio> 의 재생 여부와 Media Session 메타데이터를 읽어
 * 바뀐 경우에만 postMessage 한다. play/pause 이벤트에는 즉시 반응.
 */
export const MEDIA_PROBE_JS = `(function(){
  if (window.__mediaProbe) return; window.__mediaProbe = 1;
  var last = '';
  // 문서 제목·Media Session 으로 제목을 알 수 없는 서비스는 플레이어 화면의 제목 글자를 읽는다.
  //  - 쿠팡플레이: 문서 제목이 늘 '쿠팡플레이' → 좌상단 뒤로가기 옆 제목·회차
  //  - wavve: 실시간은 문서 제목이 늘 'Wavve(웨이브)' → 상단 제목 영역 (VOD 는 회차까지 나온다)
  // 컨트롤이 숨으면 요소가 사라질 수 있어 같은 주소에선 마지막 값을 유지한다.
  var domKey = '', domLast = '';
  function domTitle(){
    var t = document.querySelector('.back-button .title');
    var sub = document.querySelector('.back-button .subtitle');
    var other = document.querySelector('.top-area-hd .text-info') || document.querySelector('.vjs-title-bar-title');
    var v = t ? (t.textContent || '') + (sub ? (sub.textContent || '') : '') : (other ? other.textContent || '' : '');
    v = v.replace(/\\s+/g, ' ').trim();
    if (domKey !== location.pathname) { domKey = location.pathname; domLast = ''; }
    if (v) domLast = v;
    return domLast;
  }
  function scan(){
    try {
      var els = Array.prototype.slice.call(document.querySelectorAll('video,audio'));
      if (typeof window.__forceMute === 'boolean') els.forEach(function(m){ if (m.muted !== window.__forceMute) m.muted = window.__forceMute; });
      var playing = els.some(function(m){ return !m.paused && !m.ended && m.readyState > 2 && m.currentTime > 0; });
      var md = navigator.mediaSession && navigator.mediaSession.metadata;
      var msg = JSON.stringify({
        type: 'media',
        playing: playing,
        title: (md && md.title) || '',
        artist: (md && md.artist) || '',
        album: (md && md.album) || '',
        docTitle: document.title || '',
        domTitle: domTitle(),
        url: location.href
      });
      if (msg !== last) { last = msg; window.ReactNativeWebView.postMessage(msg); }
    } catch (e) {}
  }
  setInterval(scan, 1500);
  ['play','pause','ended','loadedmetadata'].forEach(function(ev){
    document.addEventListener(ev, function(){ setTimeout(scan, 200); }, true);
  });
  scan();
})(); true;`;

export function parseProbeMessage(raw: string): ProbeMessage | null {
  try {
    const m = JSON.parse(raw);
    return m && m.type === 'media' ? (m as ProbeMessage) : null;
  } catch {
    return null;
  }
}

// 문서 제목에 붙는 서비스 이름 꼬리표 제거
const TITLE_SUFFIX =
  /\s*[-|–·:]\s*(YouTube Music|YouTube|Netflix|넷플릭스|wavve|웨이브|TVING|티빙|Disney\+|디즈니\+|Coupang Play|쿠팡플레이)\s*$/i;
const GENERIC_TITLES =
  /^(YouTube|YouTube Music|Netflix|넷플릭스|wavve|wavve\s*\(웨이브\)|웨이브|TVING|Disney\+|Coupang Play|쿠팡플레이|Home|홈)$/i;

/** 재생 중인 콘텐츠 제목 — Media Session → 플레이어 화면 제목 → 문서 제목 정리본 */
export function resolveTitle(m: ProbeMessage): string {
  const fromSession = m.title.trim();
  if (fromSession) return fromSession;
  const fromPlayer = (m.domTitle ?? '').trim();
  if (fromPlayer) return fromPlayer;
  const doc = m.docTitle
    .replace(/^\(\d+\)\s*/, '')
    .replace(TITLE_SUFFIX, '')
    .trim();
  return GENERIC_TITLES.test(doc) ? '' : doc;
}
