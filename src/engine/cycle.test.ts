import { afterShiftMedicine, comingPeriod, longGapOn, cycleSummary, nearestPeriod, predictCycle, predictedPeriod } from './cycle';
import { addDays, diffDays } from './date';
import { buildZones } from './zones';

describe('predictCycle', () => {
  it('returns null when there are no records', () => {
    expect(predictCycle([])).toBeNull();
  });

  it('assumes 28 days give or take 2 until three cycles are recorded', () => {
    const p = predictCycle(['2026-09-30'])!;
    expect(p).toEqual({
      lastStart: '2026-09-30',
      averageLength: 28,
      spread: 2,
      cyclesUsed: 0,
      excluded: [],
      provisional: true,
      confidence: 'low',
    });
    expect(predictedPeriod(p, 1)).toEqual({ expected: '2026-10-28', earliest: '2026-10-26', latest: '2026-10-30' });
    expect(predictCycle(['2026-06-01', '2026-06-29', '2026-07-29'])).toMatchObject({ cyclesUsed: 2, provisional: true, confidence: 'low' });
  });

  it('centres on the average and widens by the standard deviation', () => {
    // 28, 30, 26 days → sd 1.6
    expect(predictCycle(['2026-06-01', '2026-06-29', '2026-07-29', '2026-08-24'])).toEqual({
      lastStart: '2026-08-24',
      averageLength: 28,
      spread: 2,
      cyclesUsed: 3,
      excluded: [],
      provisional: false,
      confidence: 'medium',
    });
  });

  it('is confident about six regular cycles, keeping at least a day either side', () => {
    const p = predictCycle(['2026-01-05', '2026-02-02', '2026-03-02', '2026-03-30', '2026-04-27', '2026-05-25', '2026-06-22'])!;
    expect(p).toMatchObject({ averageLength: 28, spread: 1, cyclesUsed: 6, confidence: 'high' });
    const { earliest, latest } = predictedPeriod(p, 1);
    expect(diffDays(earliest, latest)).toBe(2);
  });

  it('is unsure when cycles vary a lot', () => {
    // 22, 35, 24, 36 days
    expect(predictCycle(['2026-01-01', '2026-01-23', '2026-02-27', '2026-03-23', '2026-04-28'])).toMatchObject({
      averageLength: 29,
      spread: 6,
      confidence: 'low',
    });
  });

  it('accepts unsorted and duplicate records', () => {
    const p = predictCycle(['2026-07-29', '2026-06-01', '2026-06-29', '2026-06-29']);
    expect(p).toMatchObject({ lastStart: '2026-07-29', cyclesUsed: 2 });
  });

  it('uses only the six most recent cycles', () => {
    // 40 days, then 28 days six times
    const p = predictCycle(['2025-12-27', '2026-02-05', '2026-03-05', '2026-04-02', '2026-04-30', '2026-05-28', '2026-06-25', '2026-07-23'])!;
    expect(p).toMatchObject({ averageLength: 28, spread: 1, cyclesUsed: 6, excluded: [] });
  });

  it('lists the gaps it leaves out, and why', () => {
    // 28, 14, 29, 46, 27 days
    const p = predictCycle(['2026-01-01', '2026-01-29', '2026-02-12', '2026-03-13', '2026-04-28', '2026-05-25'])!;
    expect(p.excluded).toEqual([
      { from: '2026-01-29', to: '2026-02-12', days: 14, reason: 'tooShort' },
      { from: '2026-03-13', to: '2026-04-28', days: 46, reason: 'tooLong' },
    ]);
    expect(p).toMatchObject({ averageLength: 28, cyclesUsed: 3 });
  });

  it('predicts from the cycles while on the pill apart from the usual ones', () => {
    // 30 days three times, then the pill from 04-10: 28 days three times
    const starts = ['2026-01-01', '2026-01-31', '2026-03-02', '2026-04-01', '2026-04-29', '2026-05-27', '2026-06-24'];
    const onPill = predictCycle(starts, { pill: [{ start: '2026-04-10', end: null }] })!;
    expect(onPill).toMatchObject({ averageLength: 28, cyclesUsed: 3, provisional: false });
    expect(onPill.excluded.map((gap) => gap.reason)).toEqual(['offPill', 'offPill', 'offPill']);
    // やめたあとは、飲んでいた間の間隔を外して、ふだんの周期で予測する
    const stopped = predictCycle(starts, { pill: [{ start: '2026-04-10', end: '2026-06-30' }] })!;
    expect(stopped).toMatchObject({ averageLength: 30, cyclesUsed: 3 });
    expect(stopped.excluded.map((gap) => gap.reason)).toEqual(['pill', 'pill', 'pill']);
  });

  it('treats a period that starts after the shift medicine as shifted, without a mark', () => {
    // 28, 28, 38 (medicine 03-20..04-01, period 04-05), 28, 28 days
    const starts = ['2026-01-01', '2026-01-29', '2026-02-26', '2026-04-05', '2026-05-03', '2026-05-31'];
    const p = predictCycle(starts, { shift: [{ start: '2026-03-20', end: '2026-04-01' }] })!;
    expect(p.excluded).toEqual([{ from: '2026-02-26', to: '2026-04-05', days: 38, reason: 'shifted' }]);
    // やめた日の SHIFT_AFTER_DAYS 日後まで。次の生理（05-03）は、ふだんの周期
    expect(afterShiftMedicine('2026-04-11', { shift: [{ start: '2026-03-20', end: '2026-04-01' }] })).toBe(true);
    expect(afterShiftMedicine('2026-04-12', { shift: [{ start: '2026-03-20', end: '2026-04-01' }] })).toBe(false);
    expect(afterShiftMedicine('2026-03-19', { shift: [{ start: '2026-03-20', end: null }] })).toBe(false);
    expect(afterShiftMedicine('2026-12-01', { shift: [{ start: '2026-03-20', end: null }] })).toBe(true);
  });

  it('leaves out the gap up to a period shifted with medicine, but counts the next one', () => {
    // 28, 28, 38 (delayed with medicine), 28, 28 days
    const starts = ['2026-01-01', '2026-01-29', '2026-02-26', '2026-04-05', '2026-05-03', '2026-05-31'];
    const p = predictCycle(starts, { shifted: new Set(['2026-04-05']) })!;
    expect(p.excluded).toEqual([{ from: '2026-02-26', to: '2026-04-05', days: 38, reason: 'shifted' }]);
    expect(p).toMatchObject({ averageLength: 28, spread: 1, cyclesUsed: 4, lastStart: '2026-05-31' });
    expect(predictCycle(starts)).toMatchObject({ averageLength: 30, cyclesUsed: 5 });
  });
});

describe('a month without a period', () => {
  // 28, 28, 60, 28 days
  const starts = ['2026-01-01', '2026-01-29', '2026-02-26', '2026-04-27', '2026-05-25'];
  const skipped = new Set(['2026-02-26']);

  it('uses the long gap as two usual cycles instead of leaving it out', () => {
    expect(predictCycle(starts)).toMatchObject({ cyclesUsed: 3, averageLength: 28 });
    const p = predictCycle(starts, { skipped })!;
    // (28 + 28 + 30 + 28) / 4 = 28.5
    expect(p).toMatchObject({ cyclesUsed: 4, averageLength: 29, spread: 1, excluded: [] });
    expect(p.skippedNext).toBeUndefined();
  });

  it('ignores the mark when the gap is a usual length or was shifted with medicine', () => {
    expect(predictCycle(starts, { skipped: new Set(['2026-01-01']) })).toEqual(predictCycle(starts));
    const p = predictCycle(starts, { skipped, shifted: new Set(['2026-04-27']) })!;
    expect(p.excluded.map((gap) => gap.reason)).toEqual(['shifted']);
  });

  it('finds the long gap a day is in, up to today when no period has come yet', () => {
    const on = (day: string, today = '2026-07-20') => longGapOn(day, starts, {}, today);
    expect(on('2026-03-28')).toEqual({ from: '2026-02-26', to: '2026-04-27', days: 60, used: true });
    expect(on('2026-07-20')).toEqual({ from: '2026-05-25', to: null, days: 56, used: true });
    // 前の生理のすぐあと・ふつうの間隔・これからの日・45日まで・最初の記録より前には出さない
    expect(on('2026-03-01')).toBeNull();
    expect(on('2026-02-20')).toBeNull();
    expect(on('2026-07-21')).toBeNull();
    expect(on('2026-07-09', '2026-07-09')).toBeNull();
    expect(on('2025-12-01')).toBeNull();
    expect(longGapOn('2026-07-20', starts, { shift: [{ start: '2026-06-01', end: null }] }, '2026-07-20')).toBeNull();
  });
});

describe('a month without a period, for a short cycle or around the pill', () => {
  it('can be marked before 45 days when the usual cycle is short', () => {
    // 22, 22, 22, 44 days
    const starts = ['2026-01-01', '2026-01-23', '2026-02-14', '2026-03-08', '2026-04-21'];
    expect(longGapOn('2026-04-01', starts, {}, '2026-04-25')).toMatchObject({ from: '2026-03-08', days: 44 });
    expect(predictCycle(starts, { skipped: new Set(['2026-03-08']) })).toMatchObject({ averageLength: 22, spread: 1, cyclesUsed: 4 });
    // 少し遅れただけ（38日まで）では出さない
    expect(longGapOn('2026-05-29', starts, {}, '2026-05-29')).toBeNull();
    expect(longGapOn('2026-05-30', starts, {}, '2026-05-30')).toMatchObject({ days: 39 });
  });

  it('says a gap on the pill is not used once the pill is stopped', () => {
    const starts = ['2026-01-01', '2026-01-29', '2026-03-30', '2026-04-27'];
    const gap = (end: string | null) => longGapOn('2026-03-01', starts, { pill: [{ start: '2026-01-20', end }] }, '2026-05-01');
    expect(gap('2026-04-10')).toMatchObject({ days: 60, used: false });
    expect(gap(null)).toMatchObject({ days: 60, used: true });
  });
});

describe('predictedPeriod', () => {
  it('keeps the same width for later cycles', () => {
    const p = predictCycle(['2026-06-01', '2026-06-29', '2026-07-29', '2026-08-24'])!;
    expect(predictedPeriod(p, 2)).toEqual({ expected: '2026-10-19', earliest: '2026-10-17', latest: '2026-10-21' });
  });
});

describe('nearestPeriod', () => {
  // 次は 9/21、その次は 10/19 ごろ
  const p = predictCycle(['2026-06-01', '2026-06-29', '2026-07-29', '2026-08-24'])!;

  it('picks the coming period for days in the week before it and in its window', () => {
    expect(nearestPeriod(p, '2026-09-14').expected).toBe('2026-09-21');
    expect(nearestPeriod(p, '2026-09-24').expected).toBe('2026-09-21');
    expect(nearestPeriod(p, '2026-10-12').expected).toBe('2026-10-19');
  });

  it('never looks back before the last recorded start', () => {
    expect(nearestPeriod(p, '2026-08-25').expected).toBe('2026-09-21');
  });
});

describe('comingPeriod', () => {
  // 23, 34, 25, 35日: 平均29日、幅は前後5日
  const starts = ['2026-06-25', '2026-07-18', '2026-08-21', '2026-09-15', '2026-10-20'];

  it('never gives a period that is already over on a day of the PMS band', () => {
    for (const skipped of [new Set<string>(), new Set(['2026-10-20'])]) {
      const p = predictCycle(starts, { skipped })!;
      const zones = buildZones(p, { from: '2026-10-21', until: '2027-03-01' }, { heavyDays: 3, pmsDays: 10 }, starts);
      const pms = [...zones].filter(([, zone]) => zone.zone === 'pms');
      expect(pms.length).toBeGreaterThan(20);
      for (const [day, zone] of pms) {
        // その帯の生理: 帯の始まりの10日後が、予測の幅の最初の日
        expect(comingPeriod(p, day).earliest).toBe(addDays(zone.zone === 'pms' ? zone.windowStart : day, 10));
      }
    }
  });

  it('gives the current period until its last day, and skips the one marked as not come', () => {
    expect(comingPeriod(predictCycle(starts)!, '2026-11-23').expected).toBe('2026-11-18');
    expect(comingPeriod(predictCycle(starts)!, '2026-11-24').expected).toBe('2026-12-17');
    expect(comingPeriod(predictCycle(starts, { skipped: new Set(['2026-10-20']) })!, '2026-11-20').expected).toBe('2026-12-17');
  });
});

describe('cycleSummary', () => {
  it('sums up the usual cycles, the ones on the pill, the shifted ones and the period days apart', () => {
    // 28, 30, 38 (after the shift medicine), 29, 60 (missed record), 26, 26 (on the pill)
    const starts = ['2026-01-01', '2026-01-29', '2026-02-28', '2026-04-07', '2026-05-06', '2026-07-05', '2026-07-31', '2026-08-26'];
    const notes = { shift: [{ start: '2026-03-25', end: '2026-04-02' }], pill: [{ start: '2026-07-10', end: null }] };
    const ends = new Map([
      ['2026-01-01', '2026-01-05'],
      ['2026-01-29', '2026-02-04'],
    ]);
    expect(cycleSummary(starts, notes, ends)).toEqual({
      natural: { count: 3, average: 29, shortest: 28, longest: 30 },
      pill: { count: 2, average: 26, shortest: 26, longest: 26 },
      shifted: { count: 1, average: 38, shortest: 38, longest: 38 },
      periodDays: { count: 2, average: 6, shortest: 5, longest: 7 },
    });
    expect(cycleSummary(['2026-01-01'], {}, new Map())).toEqual({ natural: null, pill: null, shifted: null, periodDays: null });
    // ずらした生理まででも、長すぎる間隔は記録の抜けかもしれないので入れない（実機で 58日 と出た）
    expect(cycleSummary(['2026-09-10', '2026-11-07'], { shift: [{ start: '2026-11-01', end: '2026-11-03' }] }, new Map()).shifted).toBeNull();
  });
});
