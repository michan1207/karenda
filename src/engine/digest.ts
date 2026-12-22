import type { ConflictAlert } from './conflicts';
import { ConflictStatus, statusOfEvent } from './conflictState';
import type { DateKey } from './date';

/** カレンダーのいちばん上に出す、その月の要注意のまとめ */
export type MonthlyDigest = {
  /** 'YYYY-MM' */
  month: string;
  /** その月の A/B（対応済みを除く）。点数の高い順、同じなら日付順 */
  conflicts: ConflictAlert[];
  topThree: ConflictAlert[];
  unreviewedCount: number;
  isEmpty: boolean;
};

/** 過ぎた予定はお知らせの画面に出ず確認できないので、未確認の数には入れない */
export function monthlyDigest(alerts: ConflictAlert[], month: string, statuses: Map<string, ConflictStatus>, today: DateKey): MonthlyDigest {
  const stateOf = (alert: ConflictAlert) => statusOfEvent(statuses, alert.event).state;
  const conflicts = alerts
    .filter((alert) => alert.date.startsWith(`${month}-`) && stateOf(alert) !== 'resolved')
    .sort((a, b) => b.score - a.score || a.date.localeCompare(b.date));
  return {
    month,
    conflicts,
    topThree: conflicts.slice(0, 3),
    unreviewedCount: conflicts.filter((alert) => alert.date >= today && stateOf(alert) === 'unreviewed').length,
    isEmpty: conflicts.length === 0,
  };
}
