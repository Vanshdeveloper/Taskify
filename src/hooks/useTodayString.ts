import { useEffect, useState } from 'react';
import { getLocalTodayString } from '../utils/date';

/**
 * Subscribes to local YYYY-MM-DD date changes across midnight rollovers and app wakeups.
 */
export function useTodayString(): string {
  const [todayStr, setTodayStr] = useState<string>(() => getLocalTodayString());

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;

    const scheduleMidnightTick = () => {
      const now = new Date();
      const nextMidnight = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() + 1,
        0,
        0,
        1
      );
      const msUntilMidnight = Math.max(1000, nextMidnight.getTime() - now.getTime());

      timer = setTimeout(() => {
        setTodayStr(getLocalTodayString());
        scheduleMidnightTick();
      }, msUntilMidnight);
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        const current = getLocalTodayString();
        setTodayStr((prev) => (prev !== current ? current : prev));
      }
    };

    scheduleMidnightTick();
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      if (timer) clearTimeout(timer);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  return todayStr;
}
