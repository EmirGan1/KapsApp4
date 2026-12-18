import { useEffect, useState } from 'react';

// Open-Meteo timestamps are local wall times without a UTC offset.
export function forecastHour(zone: string, now = new Date()) {
  const parts = new Intl.DateTimeFormat('sv-SE', {
    timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', hourCycle: 'h23',
  }).formatToParts(now);
  const part = (type: string) => parts.find(p => p.type === type)?.value;
  return `${part('year')}-${part('month')}-${part('day')}T${part('hour')}`;
}

export function useForecastClock(zone = 'Europe/Istanbul') {
  const [stamp, setStamp] = useState(() => Date.now());
  useEffect(() => {
    let timer: number;
    function tick() {
      window.clearTimeout(timer);
      const now = Date.now();
      setStamp(now);
      timer = window.setTimeout(tick, 60000 - now % 60000);
    }
    tick();
    document.addEventListener('visibilitychange', tick);
    window.addEventListener('pageshow', tick);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', tick);
      window.removeEventListener('pageshow', tick);
    };
  }, []);
  return forecastHour(zone, new Date(stamp));
}
