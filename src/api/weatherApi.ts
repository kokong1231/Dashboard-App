import axios from 'axios';
import { PermissionsAndroid, Platform } from 'react-native';
import Geolocation from 'react-native-geolocation-service';
import { GeoLocation, WeatherCurrent, WeatherData, WeatherDaily, WeatherHourly } from '@/types';

const DEFAULT_LOCATION: GeoLocation = {
  latitude: 37.5665,
  longitude: 126.978,
  city: 'SEOUL',
  country: 'KR',
  timezone: 'Asia/Seoul',
};

// 앱 시작 직후 권한 팝업이 뜨면 대시보드 진입 애니메이션이 멈춰
// 좌·우 컬럼이 화면 밖에 남는 문제가 있어, 진입 애니메이션이 끝난 뒤에 묻는다
const APP_START = Date.now();
const INTRO_ANIMATION_MS = 1500;

async function requestLocationPermission(): Promise<boolean> {
  if (Platform.OS !== 'android') return true;
  try {
    const perm = PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION;
    // 이미 허용돼 있으면 팝업 없이 바로 진행
    if (await PermissionsAndroid.check(perm)) return true;
    const wait = INTRO_ANIMATION_MS - (Date.now() - APP_START);
    if (wait > 0) await new Promise<void>(r => setTimeout(r, wait));
    const granted = await PermissionsAndroid.request(perm);
    return granted === PermissionsAndroid.RESULTS.GRANTED;
  } catch {
    return false;
  }
}

async function fetchLocationByIP(): Promise<GeoLocation> {
  const res = await axios.get('https://ipapi.co/json/', { timeout: 5000 });
  const d = res.data;
  return {
    latitude: d.latitude,
    longitude: d.longitude,
    city: (d.city as string) ?? DEFAULT_LOCATION.city,
    country: (d.country_code as string)?.toUpperCase() ?? '??',
    timezone: d.timezone ?? 'UTC',
  };
}

async function fetchLocationByGPS(): Promise<GeoLocation> {
  const hasPermission = await requestLocationPermission();
  if (!hasPermission) throw new Error('Location permission denied');

  return new Promise((resolve, reject) => {
    Geolocation.getCurrentPosition(
      async position => {
        const { latitude, longitude } = position.coords;
        try {
          const res = await axios.get(
            `https://nominatim.openstreetmap.org/reverse?lat=${latitude}&lon=${longitude}&format=json&zoom=10`,
            {
              timeout: 8000,
              headers: {
                'User-Agent': 'OhsDashboard/1.0',
                'Accept-Language': 'ko,en',
              },
            },
          );
          const addr = res.data.address;
          const raw: string | undefined =
            addr.city ??
            addr.town ??
            addr.village ??
            addr.city_district ??
            addr.borough ??
            addr.suburb ??
            addr.municipality ??
            addr.state ??
            addr.county;

          if (raw) {
            const country = ((addr.country_code as string) ?? '??').toUpperCase();
            resolve({ latitude, longitude, city: raw, country, timezone: 'auto' });
          } else {
            // Nominatim returned no city field — keep GPS coords, get city via IP
            const ip = await fetchLocationByIP();
            resolve({ latitude, longitude, city: ip.city, country: ip.country, timezone: 'auto' });
          }
        } catch {
          // Nominatim failed — keep GPS coords, get city via IP
          try {
            const ip = await fetchLocationByIP();
            resolve({ latitude, longitude, city: ip.city, country: ip.country, timezone: 'auto' });
          } catch {
            resolve({
              latitude,
              longitude,
              city: DEFAULT_LOCATION.city,
              country: DEFAULT_LOCATION.country,
              timezone: 'auto',
            });
          }
        }
      },
      error => reject(error),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    );
  });
}

async function fetchLocation(): Promise<GeoLocation> {
  try {
    return await fetchLocationByGPS();
  } catch {
    try {
      return await fetchLocationByIP();
    } catch {
      return DEFAULT_LOCATION;
    }
  }
}

export async function fetchWeather(): Promise<WeatherData> {
  const location = await fetchLocation();

  const params = new URLSearchParams({
    latitude: String(location.latitude),
    longitude: String(location.longitude),
    current: [
      'temperature_2m',
      'apparent_temperature',
      'relative_humidity_2m',
      'wind_speed_10m',
      'wind_direction_10m',
      'weather_code',
      'uv_index',
    ].join(','),
    hourly: 'temperature_2m,precipitation_probability',
    daily: [
      'weather_code',
      'temperature_2m_max',
      'temperature_2m_min',
      'precipitation_probability_max',
      'sunrise',
      'sunset',
    ].join(','),
    forecast_days: '7',
    wind_speed_unit: 'kmh',
    timezone: 'auto',
  });

  const res = await axios.get(`https://api.open-meteo.com/v1/forecast?${params}`, {
    timeout: 10000,
  });

  const raw = res.data;

  const current: WeatherCurrent = {
    temperature_2m: raw.current.temperature_2m,
    apparent_temperature: raw.current.apparent_temperature,
    relative_humidity_2m: raw.current.relative_humidity_2m,
    wind_speed_10m: raw.current.wind_speed_10m,
    wind_direction_10m: raw.current.wind_direction_10m,
    weather_code: raw.current.weather_code,
    uv_index: raw.current.uv_index ?? 0,
  };

  const hourly: WeatherHourly = {
    time: raw.hourly.time,
    temperature_2m: raw.hourly.temperature_2m,
    precipitation_probability: raw.hourly.precipitation_probability,
  };

  const daily: WeatherDaily = {
    time: raw.daily.time,
    temperature_2m_max: raw.daily.temperature_2m_max,
    temperature_2m_min: raw.daily.temperature_2m_min,
    weather_code: raw.daily.weather_code,
    precipitation_probability_max: raw.daily.precipitation_probability_max,
    sunrise: raw.daily.sunrise,
    sunset: raw.daily.sunset,
  };

  const resolvedLocation: GeoLocation = {
    ...location,
    timezone: raw.timezone ?? location.timezone,
  };

  return { current, hourly, daily, location: resolvedLocation };
}
