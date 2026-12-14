import { type ConflictAlert } from '../engine';
import { isShown } from './useUpcomingAlerts';

const alert = (date: string, firstDay?: string) =>
  ({ date, series: firstDay ? { peakDate: date, days: [{ date: firstDay }, { date }] } : undefined }) as unknown as ConflictAlert;

it('shows alerts up to 14 days ahead, judging a run of events by its first day', () => {
  expect(isShown(alert('2026-11-07'), '2026-10-24')).toBe(true);
  expect(isShown(alert('2026-11-08'), '2026-10-24')).toBe(false);
  // いちばんきつい日が15日先でも、初日が14日以内なら出す（決める目安は初日から数える）
  expect(isShown(alert('2026-11-09', '2026-11-06'), '2026-10-24')).toBe(true);
});
