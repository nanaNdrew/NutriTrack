import { useState, useEffect } from 'react';
import { AppState } from 'react-native';

function pad2(n) {
  return String(n).padStart(2, '0');
}

/**
 * Formats any Date (or timestamp/date input) in the device's LOCAL timezone as YYYY-MM-DD.
 * Avoids the UTC midnight shift where toISOString() flips to tomorrow at 6 PM in US timezones.
 */
export function toLocalDateStr(dateInput = new Date()) {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (isNaN(d.getTime())) {
    const now = new Date();
    return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
  }
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function getLocalTodayStr() {
  return toLocalDateStr(new Date());
}

export function addLocalDaysStr(dateStr, delta) {
  const d = new Date(`${dateStr}T12:00:00`);
  d.setDate(d.getDate() + delta);
  return toLocalDateStr(d);
}

/**
 * React hook returning today's local YYYY-MM-DD string, automatically updating
 * when the app returns to foreground or when local midnight passes.
 */
export function useLocalTodayStr() {
  const [todayStr, setTodayStr] = useState(getLocalTodayStr);

  useEffect(() => {
    const refresh = () => {
      const next = getLocalTodayStr();
      setTodayStr(prev => (prev === next ? prev : next));
    };

    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
    });

    const interval = setInterval(refresh, 60000);
    return () => {
      sub?.remove?.();
      clearInterval(interval);
    };
  }, []);

  return todayStr;
}
