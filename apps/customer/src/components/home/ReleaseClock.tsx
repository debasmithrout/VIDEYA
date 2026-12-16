import { useEffect, useState } from 'react';
import type { DropWindowItem } from '@/types/catalog';

export function timeRemaining(iso: string, now: number) {
  // A date label without an explicit zone isn't a reliable sales deadline.
  if (!/(Z|[+-]\d\d:\d\d)$/i.test(iso)) return null;
  const seconds = Math.ceil((Date.parse(iso) - now) / 1000);
  if (!Number.isFinite(seconds) || seconds <= 0) return null;
  const days = Math.floor(seconds / 86400);
  const hms = [Math.floor(seconds / 3600) % 24, Math.floor(seconds / 60) % 60, seconds % 60];
  return (days ? days + 'd ' : '') + hms.map(n => String(n).padStart(2, '0')).join(':');
}

export function ReleaseClock({ item }: { item: DropWindowItem }) {
  const { schedule } = item;
  const deadline = schedule?.phase === 'upcoming' ? schedule.launch :
    schedule?.phase === 'live' ? schedule.end : null;
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!deadline || !timeRemaining(deadline, Date.now())) return;
    const tick = () => {
      if (document.hidden) return;
      const current = Date.now();
      setNow(current);
      if (!timeRemaining(deadline, current)) window.clearInterval(interval);
    };
    const interval = window.setInterval(tick, 1000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [deadline]);
  const left = deadline && timeRemaining(deadline, now);
  if (!left) return null;
  return <time className="release-time" dateTime={deadline || undefined} role="timer">
    {schedule?.phase === 'live' ? 'Ends in ' : 'Opens in '}<span key={left}>{left}</span>
  </time>;
}
