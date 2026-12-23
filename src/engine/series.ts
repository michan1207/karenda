import type { CalendarEvent } from './conflicts';
import { addDays } from './date';
import { normalizeTitle } from './risk';

/**
 * 同じ名前の予定が日をあけずに続く時（出張を1日ずつ入れている等）は、ひとつの予定にまとめる。
 * 名前が違う予定はまとめない。取り違えると、お知らせを信じてもらえなくなるため。
 * 自分で選んだ重さが違う時もまとめない。軽い方の重さに合わせると、重い方のお知らせが消えるため。
 * まとめた予定のIDは最後の日のもの。日がたつと初日から順に読む範囲の外へ出るので、初日のIDだと答えや「わかった」を見失う
 */
export function groupSeries(events: CalendarEvent[]): CalendarEvent[] {
  const sorted = [...events].sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end));
  const groups: CalendarEvent[] = [];
  for (const event of sorted) {
    const index = groups.findIndex(
      (group) =>
        normalizeTitle(group.title) === normalizeTitle(event.title) &&
        group.weight === event.weight &&
        event.start <= addDays(group.end, 1),
    );
    if (index < 0) {
      groups.push(event);
      continue;
    }
    const group = groups[index];
    groups[index] = {
      ...group,
      id: event.id,
      end: event.end > group.end ? event.end : group.end,
      allDay: group.allDay && event.allDay,
      memberIds: [...(group.memberIds ?? [group.id]), event.id],
    };
  }
  return groups;
}

/** 保存した答えや状態を引くID。まとめた予定は、どの日のIDで残っていても同じ予定とみなす */
export const idsOf = (event: { id: string; memberIds?: string[] }): string[] => [event.id, ...(event.memberIds ?? [])];
