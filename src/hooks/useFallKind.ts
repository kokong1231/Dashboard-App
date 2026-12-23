import { useEffect, useState } from 'react';
import { useWeatherStore } from '@/store/useWeatherStore';
import { FallKind, fallKindOf } from '@/utils/season';

/** 지금 내리는 것 (렌더 밖 — 몽글이 행동 루프에서 쓴다) */
export function getFallKind(): FallKind {
  return fallKindOf(useWeatherStore.getState().data?.current.weather_code, new Date().getMonth());
}

export function useFallKind(): FallKind {
  const code = useWeatherStore(s => s.data?.current.weather_code);
  const [month, setMonth] = useState(() => new Date().getMonth());
  useEffect(() => {
    // 달이 바뀌는 건 드물어 한 시간에 한 번만 확인
    const id = setInterval(() => setMonth(new Date().getMonth()), 3_600_000);
    return () => clearInterval(id);
  }, []);
  return fallKindOf(code, month);
}
