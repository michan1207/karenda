import { statusOfEvent, UNREVIEWED } from './conflictState';
import { addDays } from './date';
import { pendingReviews, reviewTargets } from './learning';
import { DEFAULT_KEYWORDS } from './risk';
import type { CalendarEvent } from './conflicts';
import { groupSeries } from './series';

const ev = (id: string, title: string, start: string, end = start, allDay = false): CalendarEvent => ({
  id,
  title,
  start,
  end,
  allDay,
});

describe('groupSeries', () => {
  it('joins events with the same title on consecutive days into one', () => {
    const groups = groupSeries([ev('a', '大阪出張', '2026-10-26'), ev('b', '大阪出張', '2026-10-25'), ev('c', '大阪出張', '2026-10-27')]);
    expect(groups).toEqual([
      { id: 'c', title: '大阪出張', start: '2026-10-25', end: '2026-10-27', allDay: false, memberIds: ['b', 'a', 'c'] },
    ]);
  });

  it('keeps an event that already spans several days as it is', () => {
    const trip = ev('t', '家族旅行', '2026-10-14', '2026-10-17', true);
    expect(groupSeries([trip])).toEqual([trip]);
  });

  it('does not join events across a gap, or with different titles', () => {
    const groups = groupSeries([ev('a', '旅行', '2026-10-14'), ev('b', '旅行', '2026-10-20'), ev('c', '会議', '2026-10-15')]);
    expect(groups.map((g) => g.id)).toEqual(['a', 'c', 'b']);
  });

  it('treats full-width and half-width titles alike', () => {
    const groups = groupSeries([ev('a', 'ＴＤＬ旅行', '2026-10-14', '2026-10-14', true), ev('b', 'TDL旅行', '2026-10-15', '2026-10-15', true)]);
    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({ start: '2026-10-14', end: '2026-10-15', allDay: true });
  });
});

describe('answers for a trip that was entered one day at a time', () => {
  const days = ['2026-12-10', '2026-12-11', '2026-12-12'].map((day, i) => ev(`d${i + 1}`, '出張', day));
  const from = (day: string) => days.filter((event) => event.end >= day);

  it('keeps the same id after its first days drop out of the loaded range', () => {
    expect(groupSeries(from('2026-12-06'))[0].id).toBe('d3');
    expect(groupSeries(from('2026-12-11'))[0].id).toBe('d3');
    expect(groupSeries(from('2026-12-12'))[0].id).toBe('d3');
  });

  it('does not ask again on the following days once it was answered', () => {
    const ask = (today: string, reviewed: Set<string>) =>
      pendingReviews(
        reviewTargets({ events: from(addDays(today, -7)), zones: new Map(), starts: [], pmsDays: 7, keywords: DEFAULT_KEYWORDS }),
        reviewed,
        today,
      ).map((target) => target.eventId);
    const reviewed = new Set(ask('2026-12-13', new Set()));
    expect(reviewed.size).toBe(1);
    for (const today of ['2026-12-14', '2026-12-17', '2026-12-18', '2026-12-19']) expect(ask(today, reviewed)).toEqual([]);
    // 前の版は初日のIDで残していた
    expect(ask('2026-12-14', new Set(['d1']))).toEqual([]);
  });

  it('finds the saved state under any of its days, also after a day is added', () => {
    const acknowledged = { state: 'acknowledged' as const, resolution: null };
    const longer = groupSeries([...days, ev('d4', '出張', '2026-12-13')])[0];
    expect(statusOfEvent(new Map([['d3', acknowledged]]), longer)).toEqual(acknowledged);
    expect(statusOfEvent(new Map([['d1', acknowledged]]), longer)).toEqual(acknowledged);
    expect(statusOfEvent(new Map([['other', acknowledged]]), longer)).toEqual(UNREVIEWED);
  });
});
