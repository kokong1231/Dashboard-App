import React, { memo } from 'react';
import { Text, TextProps } from 'react-native';
import { useDecodeText } from '@/hooks/useDecodeText';

interface DecodeTextProps extends TextProps {
  children: string;
  /** 해독에 걸리는 시간(ms). 생략하면 글자 수에 맞춰 정한다. */
  duration?: number;
  delay?: number;
}

/**
 * 내용이 바뀔 때마다 글리프가 맞춰지듯 해독되며 나타나는 Text.
 * 탭/페이지 전환으로 문구가 바뀌는 자리에 일반 Text 대신 쓴다.
 */
function DecodeText({ children, duration, delay = 0, ...rest }: DecodeTextProps) {
  const ms = duration ?? Math.min(800, 320 + children.length * 6);
  const display = useDecodeText(children, ms, delay);
  return <Text {...rest}>{display}</Text>;
}

export default memo(DecodeText);
