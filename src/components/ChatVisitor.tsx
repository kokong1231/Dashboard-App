import React, { memo, useRef, useState } from 'react';
import { Dimensions, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeOut, ZoomIn } from 'react-native-reanimated';
import { Guest, PacketStream, SPRITE_H, SPRITE_W } from './CrossLinkGuest';
import { useChatVisitStore } from '@/store/useChatVisitStore';
import { sectionRects } from '@/utils/sectionRects';
import { useVillageStore } from '@/village/useVillageStore';
import { FONTS } from '@/theme';

const SCREEN_W = Dimensions.get('window').width;
const NEON = '#39ff14';
const BUBBLE_W = 300;

/**
 * ohs 가 폰으로 채팅하면 ohs 의 후드 캐릭터가 건너와 그 말을 읽어 준다.
 * 크로스 매치 · 장난 손님과 같은 모습으로 패킷 전송돼 섹션 바닥에 재조립되고,
 * 머리 위 말풍선에 채팅을 한 마디씩 띄운 뒤 다시 전송돼 돌아간다.
 */
function ChatVisitor({ hidden = false }: { hidden?: boolean }) {
  const phase = useChatVisitStore(s => s.phase);
  const key = useChatVisitStore(s => s.key);
  const section = useChatVisitStore(s => s.section);
  const line = useChatVisitStore(s => s.line);
  // 가려진 칸이 바뀌면 다시 그리고, 마을 위를 가로지르는 패킷은 생략한다
  const villageShown = useVillageStore(s => s.visible);
  const rootRef = useRef<View>(null);
  const [origin, setOrigin] = useState<{ x: number; y: number; h: number } | null>(null);

  const measure = () =>
    rootRef.current?.measureInWindow((x, y, _w, h) =>
      setOrigin(o => (o && o.x === x && o.y === y && o.h === h ? o : { x, y, h })),
    );

  const r = sectionRects.get(section);
  let body: React.ReactNode = null;
  if (!hidden && phase !== 'idle' && r && origin) {
    const spot = {
      x: Math.min(r.x - origin.x + r.w * 0.45, r.x - origin.x + r.w - SPRITE_W - 12),
      y: r.y - origin.y + r.h - SPRITE_H - 16,
    };
    const center = { x: spot.x + SPRITE_W / 2, y: spot.y + SPRITE_H / 2 };
    // ohs 쪽(화면 오른쪽 바깥)에서 건너오고 그쪽으로 돌아간다
    const edge = { x: SCREEN_W + 20, y: center.y - 30 };
    const bubbleLeft = Math.max(8, Math.min(center.x - BUBBLE_W / 2, SCREEN_W - BUBBLE_W - 8));
    body = (
      <>
        {!villageShown && phase === 'arrive' && (
          <PacketStream key={`cin-${key}`} from={edge} to={center} />
        )}
        {!villageShown && phase === 'leave' && (
          <PacketStream key={`cout-${key}`} from={center} to={edge} />
        )}
        <Guest phase={phase} spot={spot} line={null} />
        {phase === 'talk' && line && (
          <Animated.View
            key={line.key}
            entering={ZoomIn.duration(180)}
            exiting={FadeOut.duration(160)}
            style={[styles.bubbleWrap, { left: bubbleLeft, bottom: origin.h - spot.y + 14 }]}
          >
            <View style={styles.bubble}>
              <Text style={styles.from}>📱 ohs</Text>
              <Text style={styles.text} numberOfLines={5}>
                {line.text}
              </Text>
            </View>
          </Animated.View>
        )}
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

export default memo(ChatVisitor);

const styles = StyleSheet.create({
  bubbleWrap: {
    position: 'absolute',
    width: BUBBLE_W,
    alignItems: 'center',
  },
  bubble: {
    maxWidth: BUBBLE_W,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: NEON,
    borderRadius: 4,
    backgroundColor: 'rgba(0, 10, 4, 0.94)',
    shadowColor: NEON,
    shadowOpacity: 0.6,
    shadowRadius: 8,
    elevation: 6,
  },
  from: {
    fontFamily: FONTS.mono,
    fontSize: 10,
    color: 'rgba(57, 255, 20, 0.7)',
    marginBottom: 2,
  },
  text: {
    fontFamily: FONTS.mono,
    fontSize: 15,
    lineHeight: 20,
    color: '#d8ffe4',
  },
});
