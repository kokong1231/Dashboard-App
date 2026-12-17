// ── 상대 펫 접속 상태 ────────────────────────────────────────────────────────
// 데스크톱 펫(src/presence.ts)과 같은 기준으로 판단한다. 릴레이 서버는 아무것도
// 저장하지 않으므로, 상대가 5초마다 보내는 presence-ping 과 작별(presence-bye)만
// 보고 온라인 · 불안정 · 오프라인을 가른다.

export const PING_INTERVAL_MS = 5_000;
export const PARTNER_WEAK_AFTER_MS = 13_000;
export const PARTNER_OFFLINE_AFTER_MS = 35_000;
export const UPDATE_GRACE_MS = 3 * 60 * 1000;

export type LinkState = 'online' | 'weak' | 'offline' | 'unknown';
export type ByeReason = 'quit' | 'suspend' | 'update';
export type OfflineReason = ByeReason | 'timeout';

export interface PartnerLinkInput {
  now: number;
  /** 내 소켓이 붙은 시각 (null = 연결 안 됨) */
  connectedAt: number | null;
  lastSeen: number | null;
  bye: { reason: ByeReason; at: number } | null;
  reportedWeak: boolean;
}

export interface PartnerLink {
  state: LinkState;
  reason?: OfflineReason;
}

export function classifyPartner(p: PartnerLinkInput): PartnerLink {
  if (p.connectedAt == null) return { state: 'unknown' };

  if (p.bye && (p.lastSeen == null || p.lastSeen <= p.bye.at)) {
    if (p.bye.reason === 'update' && p.now - p.bye.at > UPDATE_GRACE_MS) {
      return { state: 'offline', reason: 'timeout' };
    }
    return { state: 'offline', reason: p.bye.reason };
  }

  if (p.lastSeen == null) {
    // 막 붙었다 — 첫 핑에 답할 틈을 준다
    if (p.now - p.connectedAt < PARTNER_WEAK_AFTER_MS) return { state: 'unknown' };
    return { state: 'offline', reason: 'timeout' };
  }

  if (p.reportedWeak) return { state: 'weak' };

  // 끊겨 있던 동안의 공백은 상대 탓이 아니다
  const since = Math.max(p.lastSeen, p.connectedAt);
  const age = p.now - since;
  if (age > PARTNER_OFFLINE_AFTER_MS) return { state: 'offline', reason: 'timeout' };
  if (age > PARTNER_WEAK_AFTER_MS) return { state: 'weak' };
  return { state: 'online' };
}

/** "방금" / "3분 전" / "2시간 전" */
export function agoLabel(since: number, now: number): string {
  const s = Math.max(0, Math.floor((now - since) / 1000));
  if (s < 60) return '방금';
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}분 전`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}시간 전`;
  return `${Math.floor(h / 24)}일 전`;
}

export function partnerLabel(link: PartnerLink, offlineSince: number | null, now: number): string {
  switch (link.state) {
    case 'online':
      return '온라인';
    case 'weak':
      return '연결 불안정';
    case 'unknown':
      return '확인 중…';
    case 'offline':
      if (link.reason === 'quit') return '펫 꺼짐';
      if (link.reason === 'suspend') return '절전 모드';
      if (link.reason === 'update') return '업데이트 중…';
      return offlineSince ? `오프라인 · ${agoLabel(offlineSince, now)}` : '오프라인';
  }
}
