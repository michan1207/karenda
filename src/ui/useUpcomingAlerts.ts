import { useMemo } from 'react';

import { addDays, computeGuard, ConflictAlert, DateKey, expandToWeeks, Guard } from '../engine';
import { useEvents } from './useEvents';
import type { Karenda } from './useKarenda';

export const UPCOMING_DAYS = 30;
/** お知らせタブに出すのは14日先まで（テスター「要注意がいっぱい」）。決める目安は長くても7日前なので間に合う。通知は30日先まで予約する */
export const SHOWN_DAYS = 14;

/** お知らせタブに出すか。何日も続く予定は初日で決める（決める目安も初日から数えるため） */
export const isShown = (alert: ConflictAlert, today: DateKey) => (alert.series?.days[0]?.date ?? alert.date) <= addDays(today, SHOWN_DAYS);

export type UpcomingAlerts = { alerts: ConflictAlert[]; actionsOf: Guard['actionsOf']; loaded: boolean };

/** 今日から30日間の警告（閉じたものも含む）と、その対処 */
export function useUpcomingAlerts(k: Karenda, today: DateKey): UpcomingAlerts {
  const last = addDays(today, UPCOMING_DAYS);
  const range = useMemo(() => expandToWeeks(today, last), [today, last]);
  const { events, loaded } = useEvents(k.calendar, k.access, range.from, range.until, k.manualEvents, k.resumed);

  return useMemo(() => {
    const guard = computeGuard({ starts: k.starts, ends: k.ends, notes: k.notes, settings: k.settings, keywords: k.keywords, events, range, today });
    return { alerts: guard.alerts.filter((alert) => alert.date >= today && alert.date <= last), actionsOf: guard.actionsOf, loaded };
  }, [k.starts, k.ends, k.notes, k.settings, k.keywords, events, loaded, range, today, last]);
}
