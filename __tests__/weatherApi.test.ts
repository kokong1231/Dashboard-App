import axios from 'axios';
import { fetchWeather } from '../src/api/weatherApi';

jest.mock('axios', () => ({ __esModule: true, default: { get: jest.fn() } }));
jest.mock('react-native-geolocation-service', () => ({
  __esModule: true,
  default: {
    getCurrentPosition: (_ok: unknown, fail: (e: Error) => void) => fail(new Error('gps')),
  },
}));

const get = axios.get as jest.Mock;

test('일출·일몰을 요청하고 daily 로 돌려줌', async () => {
  get.mockImplementation(async (url: string) =>
    url.includes('open-meteo')
      ? {
          data: {
            current: {},
            hourly: {},
            daily: {
              sunrise: ['2026-12-24T07:44'],
              sunset: ['2026-12-24T17:19'],
            },
          },
        }
      : { data: { latitude: 37.5, longitude: 127, city: 'Seoul', country_code: 'kr' } },
  );

  const data = await fetchWeather();

  const url: string = get.mock.calls.map(c => c[0]).find(u => u.includes('open-meteo'));
  const daily = new URL(url).searchParams.get('daily')!.split(',');
  expect(daily).toEqual([
    'weather_code',
    'temperature_2m_max',
    'temperature_2m_min',
    'precipitation_probability_max',
    'sunrise',
    'sunset',
  ]);
  expect(data.daily.sunrise[0]).toBe('2026-12-24T07:44');
  expect(data.daily.sunset[0]).toBe('2026-12-24T17:19');
});
