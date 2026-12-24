import React, { memo, useRef, useState } from 'react';
import { Dimensions, StyleSheet, View } from 'react-native';
import { Guest, PacketStream, SPRITE_H, SPRITE_W } from './CrossLinkGuest';
import { usePrankStore } from '@/store/usePrankStore';
import { sectionRects } from '@/utils/sectionRects';
import { useVillageStore } from '@/village/useVillageStore';
import type { CrossPhase } from '@/store/useCrossLinkStore';

const SCREEN_W = Dimensions.get('window').width;

/**
 * 상대 펫이 장난을 치러 건너온다 — 크로스 매치 손님과 같은 모습으로
 * 패킷으로 전송돼 장난칠 섹션 바닥에 재조립되고, 낄낄대며 장난을 친 뒤 돌아간다.
 */
function PrankVisitor({ hidden = false }: { hidden?: boolean }) {
  const phase = usePrankStore(s => s.inc.phase);
  const plan = usePrankStore(s => s.inc.plan);
  const key = usePrankStore(s => s.inc.key);
  const line = usePrankStore(s => s.inc.line);
  // 가려진 칸이 바뀌면 다시 그리고, 마을 위를 가로지르는 패킷은 생략한다
  const villageShown = useVillageStore(s => s.visible);
  const rootRef = useRef<View>(null);
  const [origin, setOrigin] = useState<{ x: number; y: number } | null>(null);

  const measure = () =>
    rootRef.current?.measureInWindow((x, y) =>
      setOrigin(o => (o && o.x === x && o.y === y ? o : { x, y })),
    );

  const visiting: CrossPhase | null =
    phase === 'arrive'
      ? 'arrive'
      : phase === 'pranking'
      ? 'talk'
      : phase === 'leave'
      ? 'leave'
      : null;
  const r = plan ? sectionRects.get(plan.section) : undefined;

  let body: React.ReactNode = null;
  if (!hidden && visiting && r && origin) {
    const spot = {
      x: Math.min(r.x - origin.x + r.w * 0.55, r.x - origin.x + r.w - SPRITE_W - 12),
      y: r.y - origin.y + r.h - SPRITE_H - 16,
    };
    const center = { x: spot.x + SPRITE_W / 2, y: spot.y + SPRITE_H / 2 };
    // 상대 대시보드 쪽(화면 오른쪽 바깥)에서 건너오고 그쪽으로 돌아간다
    const edge = { x: SCREEN_W + 20, y: center.y - 30 };
    body = (
      <>
        {!villageShown && visiting === 'arrive' && (
          <PacketStream key={`pin-${key}`} from={edge} to={center} />
        )}
        {!villageShown && visiting === 'leave' && (
          <PacketStream key={`pout-${key}`} from={center} to={edge} />
        )}
        <Guest phase={visiting} spot={spot} line={visiting === 'talk' ? line : null} />
      </>
    );
  }

  return (
    <View
      ref={rootRef}
      collapsable={false}
      style={StyleSheet.absoluteFill}
      pointerEvents="none"
      onLayout={() => {
        measure();
        setTimeout(measure, 1800);
      }}
    >
      {body}
    </View>
  );
}

export default memo(PrankVisitor);
