// ── 폰 펫 채팅 ↔ 데스크톱 펫(KJ-JH-Pet) 연결 설정 ─────────────────────────────
// 데스크톱 펫은 같은 릴레이 서버에서 `message` 이벤트로
//   { key: 'broadcast', who, eventType, data }
// 를 주고받는다. 폰은 ohs 의 곰(JH)으로 접속해 jin 의 고양이(KJ)와 대화한다.
// 그래서 jin 화면에선 폰에서 보낸 말이 ohs 의 곰 머리 위 말풍선으로 뜬다.

export const PET_SERVER_URL = 'wss://socket.jihun.site';

/** 내 펫 (ohs · 곰) — 데스크톱 ohs 펫과 같은 식별자 */
export const SELF_ID = 'JH';
/** 상대 펫 (jin · 고양이) */
export const PARTNER_ID = 'KJ';

export const NAMES = { self: 'ohs', partner: 'jin' } as const;

/** 대시보드 링크(같은 서버)에서 쓰는 ohs 식별자 — jin 대시보드에 후드 캐릭터를 보낼 때 */
export const DASH_SELF_WHO = 'ohs';
/** jin 대시보드가 받아 ohs 후드 캐릭터가 놀러와 채팅을 읽어 주는 이벤트 */
export const DASH_CHAT_VISIT = 'petChatVisit';

/** 데스크톱 펫이 받는 채팅 길이 상한 (수신 측에서 200자로 자른다) */
export const CHAT_MAX_LEN = 200;

/** 폰 화면 기준 — 이보다 좁으면(dp) 폰으로 보고 채팅 화면을 띄운다 */
export const PHONE_MAX_SHORT_SIDE = 600;
