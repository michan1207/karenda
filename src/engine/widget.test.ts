import { PLAIN_WIDGET, widgetEntries } from './widget';

// 28日ごとの記録。最後は 9/28 なので、次は 10/25〜10/27 ごろ
const STARTS = ['2026-06-08', '2026-07-06', '2026-08-03', '2026-08-31', '2026-09-28'];

it('counts down to the next predicted period, day by day', () => {
  const entries = widgetEntries(STARTS, {}, '2026-10-20', { days: 3 });
  expect(entries.map((e) => [e.date, e.text.main])).toEqual([
    ['2026-10-20', 'あと5日'],
    ['2026-10-21', 'あと4日'],
    ['2026-10-22', 'あと3日'],
  ]);
  expect(entries[0].text.sub).toMatch(/ごろ（目安）$/);
});

it('says "soon" inside the predicted window and "period" just after a recorded start', () => {
  expect(widgetEntries(STARTS, {}, '2026-10-26', { days: 1 })[0].text.main).toBe('そろそろ');
  expect(widgetEntries(STARTS, {}, '2026-09-30', { days: 1 })[0].text.main).toBe('生理のころ');
});

it('shows no period words when plain, and asks for a record when there is none', () => {
  expect(widgetEntries(STARTS, {}, '2026-10-20', { days: 2, plain: true }).map((e) => e.text)).toEqual([PLAIN_WIDGET, PLAIN_WIDGET]);
  expect(JSON.stringify(PLAIN_WIDGET)).not.toMatch(/生理|PMS/);
  expect(widgetEntries([], {}, '2026-10-20', { days: 1 })[0].text.sub).toBe('生理が始まった日を記録してね');
});
