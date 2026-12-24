/**
 * @format
 */

import axios from 'axios';
import { fetchWeather } from '../src/api/weatherApi';

jest.mock('axios');
jest.mock('react-native-geolocation-service', () => ({
  getCurrentPosition: (_ok: unknown, fail: (e: Error) => void) => fail(new Error('no gps')),
}));

const get = axios.get as jest.Mock;

const forecast = {
  timezone: 'Asia/Seoul',
  current: {},
  hourly: { time: [], temperature_2m: [], precipitation_probability: [] },
  daily: {
    time: ['2026-12-24'],
    temperature_2m_max: [3],
    temperature_2m_min: [-4],
    weather_code: [0],
    precipitation_probability_max: [10],
    sunrise: ['2026-12-24T07:44'],
    sunset: ['2026-12-24T17:19'],
  },
};

test('일출·일몰을 요청하고 응답 값을 그대로 넘긴다', async () => {
  get.mockImplementation(async (url: string) => {
    if (url.startsWith('https://api.open-meteo.com/')) return { data: forecast };
    // 위치 조회는 실패시켜 기본 위치를 쓴다
    throw new Error('offline');
  });

  const data = await fetchWeather();

  const url: string = get.mock.calls.map(c => c[0]).find(u => u.includes('open-meteo'));
  const daily = new URL(url).searchParams.get('daily')!;
  expect(url).toContain('sunrise');
  expect(url).toContain('sunset');
  expect(daily.split(',')).toEqual(expect.arrayContaining(['sunrise', 'sunset']));
  expect(data.daily.sunrise[0]).toBe('2026-12-24T07:44');
  expect(data.daily.sunset[0]).toBe('2026-12-24T17:19');
});
