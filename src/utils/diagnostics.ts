// 후드 캐릭터를 누르면 보여 주는 간이 점검 로그.
// 각 스토어의 현재 상태(오류·마지막 갱신·연결)와 섹션 신호, JS 오류 수를 한 번에 훑는다.
// 경고·오류 항목엔 detail 로 원인 설명을 붙여, 로그를 한 번 더 누르면 볼 수 있다.

import { useWeatherStore } from '@/store/useWeatherStore';
import { useNotionStore } from '@/store/useNotionStore';
import { useNewsStore } from '@/store/useNewsStore';
import { useGitStore } from '@/store/useGitStore';
import { useClaudeStore } from '@/store/useClaudeStore';
import { useTechBriefStore } from '@/store/useTechBriefStore';
import { useDeckStore } from '@/store/useDeckStore';
import { useLinkStore } from '@/store/useLinkStore';
import { corruptionLevel, sectionRects, tierOf } from '@/utils/sectionRects';

export type DiagLevel = 'ok' | 'warn' | 'err';

export interface DiagLine {
  label: string;
  value: string;
  level: DiagLevel;
  /** 경고·오류일 때 원인 설명 */
  detail?: string;
}

const BOOT = Date.now();

/** 대시보드 섹션 seed → 이름 (DashboardScreen 의 GlitchView seed 와 맞춘다) */
const SECTION_NAME: Record<number, string> = {
  1: 'WEATHER/MEDIA',
  2: 'CALENDAR',
  3: 'NOTION/DECK',
  4: 'TECH BRIEF',
  5: 'LIVE LINK',
  6: 'CLAUDE MONITOR',
};
const TIER_NAME = ['', 'WARN', 'CAUTION', 'DANGER'];

// ── JS 오류 카운터 ───────────────────────────────────────────────────────────
// 전역 오류 처리기를 감싸 개수와 마지막 메시지만 기록한다 (원래 처리는 그대로).
let jsErrors = 0;
let jsFatal = 0;
let jsLast: string | null = null;
if (typeof ErrorUtils !== 'undefined') {
  const prev = ErrorUtils.getGlobalHandler();
  ErrorUtils.setGlobalHandler((error, isFatal) => {
    jsErrors += 1;
    if (isFatal) jsFatal += 1;
    jsLast = error instanceof Error ? error.message : String(error);
    prev(error, isFatal);
  });
}

function age(at: number | Date | null | undefined): string {
  if (at == null) return '—';
  const ms = Date.now() - (typeof at === 'number' ? at : at.getTime());
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m`;
  return `${Math.floor(m / 60)}h${m % 60}m`;
}

/** 긴 오류 메시지는 한 줄 폭에 맞게 자른다 */
function short(msg: string, n = 14): string {
  const t = msg.replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
}

/** 오류가 있으면 err, 한 번도 못 받았으면 warn, 아니면 마지막 갱신 경과 시간 */
function fetched(
  label: string,
  name: string,
  error: string | null | boolean,
  at: number | Date | null,
): DiagLine {
  if (error) {
    const msg = typeof error === 'string' ? error : null;
    return {
      label,
      value: msg ? short(msg) : 'fetch fail',
      level: 'err',
      detail: `${name} 데이터를 가져오지 못했어요${
        msg ? `: ${msg}` : ''
      }. 네트워크나 API 키·토큰을 확인해 주세요.`,
    };
  }
  if (at == null) {
    return {
      label,
      value: 'no data',
      level: 'warn',
      detail: `${name} 데이터를 아직 한 번도 받지 못했어요. 첫 요청이 진행 중이거나 응답이 없는 상태예요.`,
    };
  }
  return { label, value: `ok · ${age(at)}`, level: 'ok' };
}

export function runDiagnostics(): DiagLine[] {
  const lines: DiagLine[] = [];

  const w = useWeatherStore.getState();
  lines.push(fetched('WTHR', '날씨', w.error, w.lastFetched));

  const n = useNotionStore.getState();
  lines.push(fetched('NOTN', '노션 보드', n.error, n.lastFetched));

  const news = useNewsStore.getState();
  lines.push(fetched('NEWS', '뉴스', news.error, news.lastFetched));

  const g = useGitStore.getState();
  lines.push(fetched('GIT', '깃허브 이벤트', g.hasError, g.fetchedAt));

  const c = useClaudeStore.getState();
  if (c.hasError) {
    lines.push({
      label: 'CLDE',
      value: 'fetch fail',
      level: 'err',
      detail: 'Claude 사용량(노션) 또는 서버 상태(Statuspage) 조회에 실패했어요.',
    });
  } else if (!c.server) {
    lines.push({
      label: 'CLDE',
      value: 'no status',
      level: 'warn',
      detail: 'Claude 서버 상태를 아직 받지 못했어요.',
    });
  } else {
    const ind = c.server.indicator;
    const level: DiagLevel =
      ind === 'none' ? 'ok' : ind === 'minor' || ind === 'maintenance' ? 'warn' : 'err';
    const notice = c.server.notices[0];
    lines.push({
      label: 'CLDE',
      value: ind === 'none' ? 'operational' : ind,
      level,
      detail:
        level === 'ok'
          ? undefined
          : `Claude 서버: ${c.server.description}${
              notice ? ` — ${notice.name} (${notice.status})` : ''
            }`,
    });
  }

  const b = useTechBriefStore.getState();
  lines.push(
    b.error
      ? {
          label: 'BRIEF',
          value: short(b.error),
          level: 'warn',
          detail: `테크 브리프 생성 중 오류가 있었어요: ${b.error}`,
        }
      : { label: 'BRIEF', value: b.phase, level: 'ok' },
  );

  const d = useDeckStore.getState();
  const deckDetail: Record<string, string> = {
    offline:
      'Mac 에이전트에 연결할 수 없어요. 같은 와이파이인지, Mac 에서 에이전트가 켜져 있는지 확인해 주세요.',
    unpaired: '덱이 Mac 과 짝맺어지지 않았어요. DECK 탭의 ⚙ SET 에서 다시 연결해 주세요.',
    connecting: 'Mac 에이전트에 연결을 시도하는 중이에요.',
  };
  lines.push({
    label: 'DECK',
    value: d.conn,
    level: d.conn === 'online' ? 'ok' : d.conn === 'offline' ? 'err' : 'warn',
    detail:
      d.conn === 'online'
        ? undefined
        : `${deckDetail[d.conn] ?? ''}${d.lastError ? ` (${d.lastError})` : ''}`,
  });

  const l = useLinkStore.getState();
  lines.push(
    l.error
      ? {
          label: 'LINK',
          value: short(l.error),
          level: 'err',
          detail: `라이브 링크 오류: ${l.error}`,
        }
      : {
          label: 'LINK',
          value: l.connected ? 'live' : 'offline',
          level: l.connected ? 'ok' : 'warn',
          detail: l.connected
            ? undefined
            : '라이브 링크 서버와 연결이 끊겨 있어요. 자동으로 다시 연결을 기다리는 중이에요.',
        },
  );

  // 섹션 신호 — 오염 단계별 개수와 어느 섹션인지
  const ids = Array.from(sectionRects.keys()).sort((a, z) => a - z);
  const tiers = ids.map(id => ({ id, tier: tierOf(corruptionLevel(id)) }));
  const bad = tiers.filter(t => t.tier > 0);
  const danger = bad.filter(t => t.tier === 3).length;
  lines.push({
    label: 'SIG',
    value:
      bad.length === 0
        ? `clean ${ids.length}/${ids.length}`
        : danger > 0
        ? `DANGER ×${danger}`
        : `noise ×${bad.length}`,
    level: danger > 0 ? 'err' : bad.length > 0 ? 'warn' : 'ok',
    detail:
      bad.length === 0
        ? undefined
        : `한동안 들르지 않아 신호가 흐려진 섹션: ${bad
            .map(t => `${SECTION_NAME[t.id] ?? `#${t.id}`} ${TIER_NAME[t.tier]}`)
            .join(', ')}. 순서대로 패치하러 갈게요.`,
  });

  lines.push({
    label: 'JS',
    value: `${jsErrors} err · up ${age(BOOT)}`,
    level: jsFatal > 0 ? 'err' : jsErrors > 0 ? 'warn' : 'ok',
    detail:
      jsErrors === 0
        ? undefined
        : `앱 실행 뒤 JS 오류 ${jsErrors}건${jsFatal ? ` (치명 ${jsFatal}건)` : ''}. 마지막: ${
            jsLast ?? '알 수 없음'
          }`,
  });

  return lines;
}

export function summarize(lines: DiagLine[]): { text: string; level: DiagLevel } {
  const err = lines.filter(l => l.level === 'err').length;
  const warn = lines.filter(l => l.level === 'warn').length;
  if (err > 0) return { text: `${err} ERR · ${warn} WARN`, level: 'err' };
  if (warn > 0) return { text: `${warn} WARN · no errors`, level: 'warn' };
  return { text: 'ALL GREEN ✓', level: 'ok' };
}
