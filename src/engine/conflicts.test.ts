import { alertsByDay, CalendarEvent, detectConflicts, gradeOf, riskOnDay } from './conflicts';
import { predictCycle } from './cycle';
import { buildZones } from './zones';

// 記録 9/28（生理1〜3日目 9/28〜30）。次は 10/26 ごろ（10/25〜27、ヘビー期 10/25〜29）、PMS期 10/18〜24、
// 生理の終わりごろ 10/30〜11/2
const starts = ['2026-07-06', '2026-08-03', '2026-08-31', '2026-09-28'];
const prediction = predictCycle(starts)!;
const zones = buildZones(prediction, { from: '2026-09-20', until: '2026-11-15' }, undefined, starts);

const ev = (id: string, title: string, start: string, more: Partial<CalendarEvent> = {}): CalendarEvent => ({
  id,
  title,
  start,
  end: start,
  allDay: false,
  ...more,
});
const detect = (events: CalendarEvent[]) => detectConflicts(events, zones, undefined, prediction);

describe('detectConflicts', () => {
  it('grades an all-day trip on a recorded period day A, and says why', () => {
    const [alert] = detect([ev('1', '大阪出張', '2026-09-29', { allDay: true })]);
    expect(alert).toMatchObject({ eventId: '1', date: '2026-09-29', grade: 'A', score: 100, risk: 'high' });
    expect(alert.reasons).toEqual(['phaseMostSevere', 'allDayMobility']);
    expect(alert.reasonText).toBe('終日の移動を伴う予定で、生理2日目と重なる見込みです。');
  });

  it('still alerts for an event marked heavy when a light one with the same title is next to it', () => {
    const alerts = detect([ev('1', '買い物', '2026-09-29'), ev('2', '買い物', '2026-09-29', { weight: 'heavy' })]);
    expect(alerts.map((alert) => alert.eventId)).toEqual(['2']);
  });

  it('treats an all-day day off as heavy only on the dark-pink period days', () => {
    // 2026-11-01 オーナー決定: お休みの言葉の終日の予定も、生理ヘビー期と重なる日は重い予定
    expect(detect([ev('1', '休み', '2026-09-29', { allDay: true })])).toMatchObject([{ date: '2026-09-29', grade: 'A', risk: 'high' }]);
    expect(detect([ev('2', '有給', '2026-10-27', { allDay: true })])).toMatchObject([{ date: '2026-10-27', grade: 'A' }]);
    // 予測の端（生理かもしれない日）・PMS・生理の終わりごろは、今までどおり重くしない
    expect(detect([ev('3', '休み', '2026-10-25', { allDay: true }), ev('4', '代休', '2026-10-20', { allDay: true }), ev('5', 'OFF', '2026-10-31', { allDay: true })])).toEqual([]);
    // 何日も続くお休みは、ヘビー期のいちばんきつい日（同じなら早い日）を1件だけ出す
    const [vacation] = detect([ev('6', '夏季休暇', '2026-10-22', { allDay: true, end: '2026-10-27' })]);
    expect(vacation).toMatchObject({ date: '2026-10-26', grade: 'A' });
    // PMS や予測の端の日は、お休みとして軽いまま
    expect(vacation.series!.days.filter((day) => day.score >= 40).map((day) => day.date)).toEqual(['2026-10-26', '2026-10-27']);
  });

  it('gives the day-by-day weight the calendar shows, the same one the marks use', () => {
    const dayOff = ev('1', '有給', '2026-09-29', { allDay: true });
    expect(riskOnDay(dayOff, '2026-09-29', zones)).toBe('high');
    expect(riskOnDay(dayOff, '2026-10-20', zones)).toBe('low');
    expect(riskOnDay(ev('2', '休み', '2026-09-29'), '2026-09-29', zones)).toBe('low');
    expect(riskOnDay(ev('3', '会議', '2026-09-29'), '2026-09-29', zones)).toBe('medium');
  });

  it('leaves an ordinary meeting on a calm day out, as grade C', () => {
    expect(detect([ev('1', '会議', '2026-10-10')])).toEqual([]);
  });

  it.each([
    ['a heavy event on period day 2', '企画プレゼン', '2026-10-27', 'A', 100],
    ['a normal event on period day 1', '定例会議', '2026-10-26', 'B', 40],
    ['a heavy event in the PMS week', 'プレゼン', '2026-10-22', 'A', 70],
    ['a heavy event on a day the period may come', '発表', '2026-10-29', 'B', 60],
  ])('grades %s', (_, title, day, grade, score) => {
    expect(detect([ev('1', title, day)])[0]).toMatchObject({ grade, score });
  });

  it.each([
    ['a normal event in the PMS week', '会議', '2026-10-20'],
    ['a heavy event right after the period', '出張', '2026-10-31'],
    ['a normal event right after the period', '飲み会', '2026-10-31'],
    ['an event without weighty words', '買い物', '2026-10-27'],
  ])('only notes %s as C, so leaves it out', (_, title, day) => {
    expect(detect([ev('1', title, day)])).toEqual([]);
  });

  it('adds a little for an early start, and notes a long event', () => {
    const [early] = detect([ev('1', 'プレゼン', '2026-10-22', { startMinutes: 7 * 60 })]);
    expect(early).toMatchObject({ grade: 'A', score: 74 });
    expect(early.reasons).toContain('earlyMorning');
    expect(early.reasonText).toBe('朝早い予定で、PMSの時期と重なる見込みです。');
    const [long] = detect([ev('2', '試験', '2026-10-22', { durationMinutes: 300 })]);
    expect(long).toMatchObject({ score: 70 });
    expect(long.reasons).toContain('longDuration');
  });

  it('keeps the heaviest day of an event spanning several days', () => {
    const [alert] = detect([ev('1', '家族旅行', '2026-10-24', { end: '2026-10-27', allDay: true })]);
    expect(alert).toMatchObject({ date: '2026-10-26', grade: 'A', score: 100 });
  });

  it('makes one alert for a run of same-titled days, on the hardest day', () => {
    const alerts = detect([ev('a', '大阪出張', '2026-10-25'), ev('b', '大阪出張', '2026-10-26'), ev('c', '大阪出張', '2026-10-27')]);
    expect(alerts).toHaveLength(1);
    const [alert] = alerts;
    expect(alert).toMatchObject({ date: '2026-10-26', grade: 'A', score: 100 });
    expect(alert.reasons).toContain('seriesPeak');
    expect(alert.reasonText).toBe('3日間の予定で、いちばんきついのは10月26日（2日目）。生理1日目と重なる見込みです。');
    expect(alert.series).toEqual({
      peakDate: '2026-10-26',
      days: [
        { date: '2026-10-25', score: 69, label: '生理かも', note: '生理の時期かもしれない日です' },
        { date: '2026-10-26', score: 100, label: '生理1日目', note: '生理1日目と重なる見込みです' },
        { date: '2026-10-27', score: 100, label: '生理2日目', note: '生理2日目と重なる見込みです' },
      ],
    });
  });

  it('finds the one hard day of a trip that touches the PMS days only at its end', () => {
    const [alert] = detect([ev('t', '家族旅行', '2026-10-14', { end: '2026-10-18', allDay: true })]);
    expect(alert).toMatchObject({ date: '2026-10-18', grade: 'A' });
    expect(alert.reasons).toContain('seriesPeak');
    expect(alert.series?.days.map((d) => d.label)).toEqual(['おだやか', 'おだやか', 'おだやか', 'おだやか', 'PMS']);
  });

  it('does not warn about the days right after a period, and says so day by day', () => {
    const [alert] = detect([ev('t', '旅行', '2026-10-28', { end: '2026-10-31', allDay: true })]);
    expect(alert.date).toBe('2026-10-28');
    expect(alert.series?.days.map((d) => `${d.date} ${d.score} ${d.note}`)).toEqual([
      '2026-10-28 100 生理3日目と重なる見込みです',
      '2026-10-29 94 生理の時期かもしれない日です',
      '2026-10-30 16 生理のあとで、落ち着いてくる時期です',
      '2026-10-31 16 生理のあとで、落ち着いてくる時期です',
    ]);
  });

  it('treats the 4th day of a longer period and later as lighter', () => {
    const long = buildZones(prediction, { from: '2026-09-20', until: '2026-10-10' }, { heavyDays: 5, pmsDays: 7 }, starts);
    const [alert] = detectConflicts([ev('1', '出張', '2026-10-01')], long, undefined, prediction);
    expect(alert).toMatchObject({ grade: 'B', score: 60, reasons: ['phaseLatePeriod'], reasonText: '生理4日目と重なる見込みです。' });
  });

  it('says when the prediction is too uncertain to rely on', () => {
    // 22, 35, 24, 36 日 → 確信度「低」
    const loose = ['2026-01-01', '2026-01-23', '2026-02-27', '2026-03-23', '2026-04-28'];
    const p = predictCycle(loose)!;
    const z = buildZones(p, { from: '2026-05-01', until: '2026-06-30' }, undefined, loose);
    const [alert] = detectConflicts([ev('1', '出張', '2026-05-27')], z, undefined, p);
    expect(alert.reasons).toContain('windowWide');
    expect(alert.confidenceNote).toBe('周期のばらつきが大きく、予測がずれることがあります。');
  });

  it('sorts A before B, then by date', () => {
    const alerts = detect([ev('a', '定例会議', '2026-10-26'), ev('b', '出張', '2026-10-28'), ev('c', 'プレゼン', '2026-10-22')]);
    expect(alerts.map((a) => a.eventId)).toEqual(['c', 'b', 'a']);
  });

  it('always says why, and keeps the suggestion naming the period day', () => {
    const alerts = detect([
      ev('1', '企画プレゼン', '2026-10-27'),
      ev('2', '定例会議', '2026-10-26'),
      ev('3', 'プレゼン', '2026-10-22'),
      ev('4', '出張', '2026-10-31'),
    ]);
    for (const alert of alerts) expect(alert.reasonText).not.toBe('');
    expect(alerts.find((a) => a.eventId === '1')!.message).toContain('生理2日目');
    expect(alerts.find((a) => a.eventId === '3')!.message).toContain('10月17日');
  });
});

describe('gradeOf', () => {
  it.each([
    [100, 'A'],
    [70, 'A'],
    [69, 'B'],
    [40, 'B'],
    [39, 'C'],
    [0, 'C'],
  ])('gives %i grade %s', (score, grade) => {
    expect(gradeOf(score)).toBe(grade);
  });
});

describe('alertsByDay', () => {
  it('marks every A/B day of a several-day event with that day\u2019s own grade, and leaves out C days', () => {
    // PMS（10/24）・生理かもしれない日（10/25, 10/29）・生理1〜3日目（10/26〜28）・生理の終わりごろ（10/30）
    const byDay = alertsByDay(detect([ev('t', '大阪出張', '2026-10-24', { end: '2026-10-30' })]));
    expect([...byDay.entries()].map(([day, alerts]) => `${day} ${alerts.map((alert) => alert.grade).join('')}`)).toEqual([
      '2026-10-24 A',
      '2026-10-25 B',
      '2026-10-26 A',
      '2026-10-27 A',
      '2026-10-28 A',
      '2026-10-29 B',
    ]);
  });
});
