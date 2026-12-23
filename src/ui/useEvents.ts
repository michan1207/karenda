import { useEffect, useMemo, useState } from 'react';

import type { CalendarSource } from '../data';
import type { CalendarEvent, DateKey } from '../engine';
import type { Access } from './useKarenda';

/**
 * 期間内の予定。カレンダーは許可されているときだけ読み、このアプリの中だけに入れた予定はいつも足す。
 * resumed（アプリに戻ってきた回数）が増えたら読み直す。
 * loaded は、はじめの読み込みが終わったか（失敗した時も true）
 */
export function useEvents(
  calendar: CalendarSource,
  access: Access,
  from: DateKey,
  until: DateKey,
  manual: CalendarEvent[],
  resumed: number,
): { events: CalendarEvent[]; loaded: boolean } {
  const [events, setEvents] = useState<CalendarEvent[] | null>(null);

  useEffect(() => {
    if (access !== 'granted') return;
    let active = true;
    calendar
      .getEvents(from, until)
      .then((loaded) => active && setEvents(loaded))
      .catch(() => active && setEvents([]));
    return () => {
      active = false;
    };
  }, [calendar, access, from, until, resumed]);

  return useMemo(
    () => ({
      events: [...((access === 'granted' && events) || []), ...manual.filter((event) => event.end >= from && event.start <= until)],
      loaded: access === 'granted' ? events !== null : access === 'denied',
    }),
    [access, events, manual, from, until],
  );
}
