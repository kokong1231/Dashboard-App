import { MediaServiceId, getMediaService } from '@/constants/mediaServices';
import type { MediaLogEntry } from '@/store/useMediaStore';

export interface ServiceShare {
  serviceId: MediaServiceId;
  seconds: number;
  share: number; // 0–1
}

export interface MediaStats {
  totalSeconds: number;
  videoSeconds: number;
  musicSeconds: number;
  services: ServiceShare[];
  topTitles: { title: string; artist: string; serviceId: MediaServiceId; seconds: number }[];
}

const WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

/** 최근 7일 기록을 서비스·종류·제목별로 집계 */
export function computeStats(log: MediaLogEntry[]): MediaStats {
  const cutoff = Date.now() - WINDOW_MS;
  const recent = log.filter(e => new Date(e.lastAt).getTime() >= cutoff);
  const bySvc = new Map<MediaServiceId, number>();
  let total = 0;
  let video = 0;
  let music = 0;
  for (const e of recent) {
    total += e.seconds;
    if (e.kind === 'music') music += e.seconds;
    else video += e.seconds;
    bySvc.set(e.serviceId, (bySvc.get(e.serviceId) ?? 0) + e.seconds);
  }
  const services = Array.from(bySvc.entries())
    .map(([serviceId, seconds]) => ({ serviceId, seconds, share: total ? seconds / total : 0 }))
    .sort((a, b) => b.seconds - a.seconds);
  const topTitles = recent
    .filter(e => e.title)
    .sort((a, b) => b.seconds - a.seconds)
    .slice(0, 5)
    .map(e => ({ title: e.title, artist: e.artist, serviceId: e.serviceId, seconds: e.seconds }));
  return { totalSeconds: total, videoSeconds: video, musicSeconds: music, services, topTitles };
}

/** 누적 시간을 "1시간 20분" / "35분" 처럼 읽기 쉽게 */
export function formatDuration(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (h > 0) return m > 0 ? `${h}시간 ${m}분` : `${h}시간`;
  return `${m}분`;
}

export function formatElapsed(sinceIso: string, nowMs = Date.now()): string {
  const s = Math.max(0, Math.floor((nowMs - new Date(sinceIso).getTime()) / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  const mm = String(m).padStart(2, '0');
  const sss = String(ss).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${sss}` : `${mm}:${sss}`;
}

export function serviceLabel(id: string | null | undefined): string {
  return getMediaService(id)?.name ?? '—';
}

/** Claude 에 넘길 기록 요약 (최근 순 상위 N개) */
export function compactLog(log: MediaLogEntry[], n = 30) {
  return log.slice(0, n).map(e => ({
    service: getMediaService(e.serviceId)?.name ?? e.serviceId,
    kind: e.kind,
    title: e.title || '(제목 미상)',
    artist: e.artist || undefined,
    minutes: Math.round(e.seconds / 60),
    lastAt: e.lastAt,
  }));
}
