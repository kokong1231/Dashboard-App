import { fallKindOf, seasonKind } from '@/utils/season';

describe('season', () => {
  it('계절별로 내리는 것이 정해진다', () => {
    expect([11, 0, 1].map(seasonKind)).toEqual(['snow', 'snow', 'snow']);
    expect([2, 3, 4].map(seasonKind)).toEqual(['petal', 'petal', 'petal']);
    expect([5, 6, 7].map(seasonKind)).toEqual(['green', 'green', 'green']);
    expect([8, 9, 10].map(seasonKind)).toEqual(['leaf', 'leaf', 'leaf']);
  });

  it('비는 실제로 비가 올 때만 내린다', () => {
    expect(fallKindOf(61, 9)).toBe('rain');
    expect(fallKindOf(80, 0)).toBe('rain');
    expect(fallKindOf(95, 3)).toBe('rain');
    // 맑음·흐림·안개는 계절 그대로
    expect(fallKindOf(0, 9)).toBe('leaf');
    expect(fallKindOf(3, 3)).toBe('petal');
    expect(fallKindOf(45, 0)).toBe('snow');
    expect(fallKindOf(undefined, 9)).toBe('leaf');
  });

  it('실제로 눈이 오면 계절과 상관없이 눈', () => {
    expect(fallKindOf(73, 10)).toBe('snow');
    expect(fallKindOf(85, 2)).toBe('snow');
  });
});
