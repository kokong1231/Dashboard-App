import {
  briefSlotKey,
  briefSlotStart,
  formatCountdown,
  nextBriefSlot,
} from '../src/utils/formatters';

const at = (h: number, m = 0, s = 0) => new Date(2026, 11, 23, h, m, s);

test('슬롯은 로컬 시각 3시간 단위로 내림한다', () => {
  expect(briefSlotStart(at(0, 0))).toEqual(at(0));
  expect(briefSlotStart(at(2, 59, 59))).toEqual(at(0));
  expect(briefSlotStart(at(9, 0))).toEqual(at(9));
  expect(briefSlotStart(at(11, 59))).toEqual(at(9));
  expect(briefSlotStart(at(23, 30))).toEqual(at(21));
});

test('같은 3시간 안에서는 슬롯 키가 바뀌지 않는다', () => {
  expect(briefSlotKey(at(9, 1))).toBe('2026-12-23 09:00');
  expect(briefSlotKey(at(11, 59))).toBe('2026-12-23 09:00');
  expect(briefSlotKey(at(12, 0))).toBe('2026-12-23 12:00');
});

test('다음 슬롯은 항상 미래이고 자정을 넘긴다', () => {
  expect(nextBriefSlot(at(9, 0))).toEqual(at(12));
  expect(nextBriefSlot(at(11, 59))).toEqual(at(12));
  expect(nextBriefSlot(at(22, 10))).toEqual(new Date(2026, 11, 24, 0));
});

test('남은 시간 표시', () => {
  expect(formatCountdown(171)).toBe('2H51M');
  expect(formatCountdown(125)).toBe('2H05M');
  expect(formatCountdown(59)).toBe('59M');
});
