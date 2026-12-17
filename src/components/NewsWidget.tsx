import React from 'react';
import LiveLinkWidget from './LiveLinkWidget';

// ── CANVAS::DRAW — 사용 빈도가 낮아 임시 비활성화 ─────────────────────────────
// 다시 켜려면 아래 주석을 풀고 LiveLinkWidget 대신 반환하면 된다.
// (CanvasPage.tsx 는 그대로 남겨 두었다.)
//
// import { useState } from 'react';
// import { StyleSheet, View } from 'react-native';
// import GlowBox from './GlowBox';
// import CanvasPage from './CanvasPage';
//
// function CanvasDrawWidget() {
//   const [panelSize, setPanelSize] = useState({ width: 0, height: 0 });
//   return (
//     <GlowBox title="◈ CANVAS::DRAW" style={styles.box} noPadding>
//       <View
//         style={{ flex: 1 }}
//         onLayout={e => {
//           const { width, height } = e.nativeEvent.layout;
//           if (width > 0 && height > 0) setPanelSize({ width, height });
//         }}>
//         {panelSize.width > 0 && (
//           <CanvasPage width={panelSize.width} height={panelSize.height} />
//         )}
//       </View>
//     </GlowBox>
//   );
// }
//
// const styles = StyleSheet.create({ box: { flex: 1 } });

/** 우측 상단 섹션: 상대와 서로 보고 있는 콘텐츠 라이브 상태 + Claude 성향 분석 */
export default function NewsWidget() {
  return <LiveLinkWidget />;
}
