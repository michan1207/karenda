import { buildReport } from '../engine/accuracy';
import { addDays } from '../engine/date';
import { learnWeight, overrideWeight } from '../engine/learning';
import { DEFAULT_PMS } from '../engine/pms';
import { DEFAULT_KEYWORDS } from '../engine/risk';
import { DEFAULT_ZONE_SETTINGS } from '../engine/zones';
import type { Database } from './database';
import { migrate, SCHEMA_VERSION } from './migrations';
import {
  addManualEvent,
  addPeriodStart,
  answerReview,
  applyDecision,
  deferAlert,
  deleteAllData,
  getConflictStatuses,
  listMetricEvents,
  listResolutions,
  recordMetric,
  EXPORT_VERSION,
  exportData,
  getKeywords,
  isDismissed,
  saveConflictStatus,
  listManualEvents,
  listDailyChecks,
  listPeriodEnds,
  listPeriodStarts,
  listReviewAnswers,
  listPredictionRecords,
  listDeferrals,
  listReviewed,
  listTitleWeights,
  loadState,
  readExport,
  recordPeriodStart,
  removeManualEvent,
  removePeriodStart,
  removeTitleWeight,
  restoreData,
  saveDailyCheck,
  saveTitleWeight,
  setKeywords,
  setPeriodEnd,
  setShifted,
  setSkipped,
  listShiftedStarts,
  startPill,
  endPill,
  removePill,
  listPillPeriods,
} from './store';
import {
  dismissConsult,
  getConsultDismissed,
  getZoneSettings,
  isHideMode,
  isLockEnabled,
  isMetricsEnabled,
  isNotifyEnabled,
  isOnboarded,
  isReviewAsked,
  isSoonEnabled,
  setHideMode,
  setLockEnabled,
  setMetricsEnabled,
  setNotifyEnabled,
  setOnboarded,
  setPmsManual,
  setReviewAsked,
  setSoonEnabled,
  setZoneSettings,
} from './settings';
import { STORED_DATA } from './privacy';
import { createTestDatabase } from './testDatabase';

let db: Database;

beforeEach(async () => {
  db = createTestDatabase();
  await migrate(db);
});

describe('migrate', () => {
  it('records the schema version and seeds defaults', async () => {
    expect(await db.getFirstAsync('PRAGMA user_version')).toEqual({ user_version: SCHEMA_VERSION });
    expect(await getZoneSettings(db)).toEqual(DEFAULT_ZONE_SETTINGS);
    expect(await getKeywords(db)).toEqual(DEFAULT_KEYWORDS);
  });

  it('is safe to run again and keeps existing data', async () => {
    await addPeriodStart(db, '2026-10-01');
    await setZoneSettings(db, { heavyDays: 4, pmsDays: 5 });
    await migrate(db);
    expect(await listPeriodStarts(db)).toEqual(['2026-10-01']);
    expect(await getZoneSettings(db)).toEqual({ heavyDays: 4, pmsDays: 5 });
  });

  it('refuses a database written by a newer app version', async () => {
    await db.execAsync(`PRAGMA user_version = ${SCHEMA_VERSION + 1}`);
    await expect(migrate(db)).rejects.toThrow('newer');
  });
});

describe('period starts', () => {
  it('stores dates sorted and without duplicates', async () => {
    await addPeriodStart(db, '2026-10-01');
    await addPeriodStart(db, '2026-09-03');
    await addPeriodStart(db, '2026-10-01');
    expect(await listPeriodStarts(db)).toEqual(['2026-09-03', '2026-10-01']);
  });

  it('removes a date', async () => {
    await addPeriodStart(db, '2026-10-01');
    await removePeriodStart(db, '2026-10-01');
    expect(await listPeriodStarts(db)).toEqual([]);
  });

  it('rejects an invalid date', async () => {
    await expect(addPeriodStart(db, '2026-13-01')).rejects.toThrow();
    expect(await listPeriodStarts(db)).toEqual([]);
  });
});

describe('settings', () => {
  it('rejects zone settings outside the allowed range', async () => {
    await expect(setZoneSettings(db, { heavyDays: 0, pmsDays: 7 })).rejects.toThrow();
    expect(await getZoneSettings(db)).toEqual(DEFAULT_ZONE_SETTINGS);
  });

  it('replaces keywords, trimming blanks and preferring high on duplicates', async () => {
    await setKeywords(db, { high: [' 出張 ', '発表会'], medium: ['ヨガ', '', '発表会'] });
    expect(await getKeywords(db)).toEqual({ high: ['出張', '発表会'], medium: ['ヨガ'] });
  });

  // B4（2026-11-01）: 壊れた値があっても、アプリが開けなくならないよう既定の値で読む
  it.each([
    ['broken JSON', "UPDATE settings SET value = '{heavy' WHERE key = 'zone'"],
    ['days out of range', `UPDATE settings SET value = '{"heavyDays":0,"pmsDays":30}' WHERE key = 'zone'`],
    ['a missing row', "DELETE FROM settings WHERE key = 'zone'"],
  ])('still opens with %s in the zone setting, using the defaults', async (_, sql) => {
    await addPeriodStart(db, '2026-10-01');
    await db.execAsync(sql);
    expect(await getZoneSettings(db)).toEqual(DEFAULT_ZONE_SETTINGS);
    expect((await loadState(db, new Date(2026, 9, 10))).settings).toMatchObject(DEFAULT_ZONE_SETTINGS);
  });

  it('still opens with a broken PMS setting, reading it as if it were not there', async () => {
    await db.execAsync("INSERT OR REPLACE INTO settings (key, value) VALUES ('pms', 'not json'), ('notify', 'x'), ('lock', 'x')");
    const state = await loadState(db, new Date(2026, 9, 10));
    expect(state.pms).toMatchObject({ daysBefore: 7, source: 'default' });
    // はい／いいえの項目は、壊れていれば既定の値（通知は使う・ロックは使わない）
    expect([state.notifyEnabled, state.lockEnabled]).toEqual([true, false]);
  });

  it('does not use a PMS length the calendar cannot draw', async () => {
    const pms = { daysBefore: 30, source: 'auto', observations: 6, appliedFrom: null, before: null };
    await db.runAsync("INSERT OR REPLACE INTO settings (key, value) VALUES ('pms', ?)", JSON.stringify(pms));
    expect((await loadState(db, new Date(2026, 9, 10))).settings.pmsDays).toBe(7);
  });
});

describe('onboarding', () => {
  it('remembers that the first-run guide was finished until all data is deleted', async () => {
    expect(await isOnboarded(db)).toBe(false);
    await setOnboarded(db);
    expect(await isOnboarded(db)).toBe(true);
    await deleteAllData(db);
    expect(await isOnboarded(db)).toBe(false);
  });

  it('remembers that a review was asked for', async () => {
    expect(await isReviewAsked(db)).toBe(false);
    await setReviewAsked(db);
    expect(await isReviewAsked(db)).toBe(true);
  });
});

describe('usage records kept on this phone', () => {
  it('records events while on, stops when turned off, and is cleared with all data', async () => {
    const now = new Date('2026-10-30T03:00:00Z');
    expect(await isMetricsEnabled(db)).toBe(true);
    await recordMetric(db, 'period_recorded', { source: 'app' }, now);
    await setMetricsEnabled(db, false);
    await recordMetric(db, 'export_created', {}, now);
    expect(await listMetricEvents(db)).toEqual([
      { name: 'period_recorded', props: { source: 'app' }, occurredAt: '2026-10-30T03:00:00.000Z' },
    ]);
    await deleteAllData(db);
    expect(await listMetricEvents(db)).toEqual([]);
    expect(await isMetricsEnabled(db)).toBe(true);
  });

  it('lists what was done for alerts, with when', async () => {
    await saveConflictStatus(db, 'a', '2026-10-27', { state: 'resolved', resolution: 'prepared' }, new Date('2026-10-26T01:00:00Z'));
    await saveConflictStatus(db, 'b', '2026-10-28', { state: 'acknowledged', resolution: null });
    expect(await listResolutions(db)).toEqual([{ resolution: 'prepared', at: '2026-10-26T01:00:00.000Z' }]);
  });
});

describe('notification setting', () => {
  it('is on by default and can be turned off', async () => {
    expect(await isNotifyEnabled(db)).toBe(true);
    await setNotifyEnabled(db, false);
    expect(await isNotifyEnabled(db)).toBe(false);
    await setNotifyEnabled(db, true);
    expect(await isNotifyEnabled(db)).toBe(true);
  });

  it('also tells 30 minutes before an event by default, and that can be turned off', async () => {
    expect((await loadState(db)).soonEnabled).toBe(true);
    await setSoonEnabled(db, false);
    expect((await loadState(db)).soonEnabled).toBe(false);
  });
});

describe('hide mode', () => {
  it('is off by default, can be turned on, and is cleared with all data', async () => {
    expect(await isHideMode(db)).toBe(false);
    await setHideMode(db, true);
    expect(await isHideMode(db)).toBe(true);
    expect((await loadState(db)).hideMode).toBe(true);
    await deleteAllData(db);
    expect(await isHideMode(db)).toBe(false);
  });
});

describe('consult card', () => {
  it('remembers the month it was closed until all data is deleted', async () => {
    expect(await getConsultDismissed(db)).toBeNull();
    await dismissConsult(db, '2026-10');
    expect((await loadState(db)).consultDismissed).toBe('2026-10');
    await deleteAllData(db);
    expect(await getConsultDismissed(db)).toBeNull();
  });
});

describe('"今日は決めない" on a notification', () => {
  it('keeps only the first reminder day per event, until all data is deleted', async () => {
    await deferAlert(db, 'trip', '2026-10-27', '2026-10-21');
    await deferAlert(db, 'trip', '2026-10-29', '2026-10-22');
    expect((await loadState(db)).deferrals).toEqual(new Map([['trip', '2026-10-21']]));
    await deleteAllData(db);
    expect((await loadState(db)).deferrals.size).toBe(0);
  });
});

describe('answering an alert', () => {
  const trip = { eventId: 'trip', date: '2026-10-27' };
  const talk = { eventId: 'talk', date: '2026-10-29' };

  it('acknowledges only alerts not looked at yet, and says whether any moved', async () => {
    await saveConflictStatus(db, 'talk', '2026-10-29', { state: 'resolved', resolution: 'shifted' });
    expect(await applyDecision(db, [trip, talk], { kind: 'acknowledge' })).toBe(true);
    expect(await getConflictStatuses(db)).toEqual(
      new Map([
        ['trip', { state: 'acknowledged', resolution: null }],
        ['talk', { state: 'resolved', resolution: 'shifted' }],
      ]),
    );
    expect(await applyDecision(db, [trip, talk], { kind: 'acknowledge' })).toBe(false);
  });

  it('resolves through acknowledged, with what was done', async () => {
    expect(await applyDecision(db, [trip], { kind: 'resolve', resolution: 'prepared' })).toBe(true);
    await applyDecision(db, [talk], { kind: 'acknowledge' });
    expect(await applyDecision(db, [talk], { kind: 'resolve', resolution: 'declined' })).toBe(true);
    expect(await getConflictStatuses(db)).toEqual(
      new Map([
        ['trip', { state: 'resolved', resolution: 'prepared' }],
        ['talk', { state: 'resolved', resolution: 'declined' }],
      ]),
    );
  });

  it('takes the same answer twice (a double press) as one', async () => {
    expect(await applyDecision(db, [trip], { kind: 'resolve', resolution: 'shifted' })).toBe(true);
    expect(await applyDecision(db, [trip], { kind: 'resolve', resolution: 'shifted' })).toBe(false);
    expect((await getConflictStatuses(db)).get('trip')).toEqual({ state: 'resolved', resolution: 'shifted' });
  });

  it('saves nothing when one of the alerts cannot move forward', async () => {
    await saveConflictStatus(db, 'talk', '2026-10-29', { state: 'resolved', resolution: 'shifted' });
    await expect(applyDecision(db, [trip, talk], { kind: 'resolve', resolution: 'prepared' })).rejects.toThrow();
    expect((await getConflictStatuses(db)).has('trip')).toBe(false);
  });

  it('puts off each alert once, without changing its state', async () => {
    expect(await applyDecision(db, [trip, talk], { kind: 'defer', remindOn: '2026-10-21' })).toBe(false);
    await applyDecision(db, [trip], { kind: 'defer', remindOn: '2026-10-22' });
    expect(await listDeferrals(db)).toEqual(
      new Map([
        ['trip', '2026-10-21'],
        ['talk', '2026-10-21'],
      ]),
    );
    expect((await getConflictStatuses(db)).size).toBe(0);
  });
});

describe('events put in this app only', () => {
  it('keeps them apart from calendar events, and removes them by id or with all data', async () => {
    await addManualEvent(db, { title: ' 発表 ', date: '2026-10-27', weight: 'heavy', color: 'orange', startMinutes: 840, durationMinutes: 90 });
    await addManualEvent(db, { title: '面談', date: '2026-10-20', weight: 'normal', color: 'blue' });
    const { manualEvents } = await loadState(db);
    expect(manualEvents).toEqual([
      { id: 'manual:2', title: '面談', start: '2026-10-20', end: '2026-10-20', allDay: false, manual: true, weight: 'normal', color: 'blue' },
      {
        id: 'manual:1',
        title: '発表',
        start: '2026-10-27',
        end: '2026-10-27',
        allDay: false,
        manual: true,
        weight: 'heavy',
        color: 'orange',
        startMinutes: 840,
        durationMinutes: 90,
      },
    ]);
    // おまかせは weight を持たない（設定の言葉・覚えた重さで決まる）
    await addManualEvent(db, { title: 'ヨガ', date: '2026-10-28', weight: null, color: 'green' });
    expect((await listManualEvents(db)).at(-1)).toEqual({ id: 'manual:3', title: 'ヨガ', start: '2026-10-28', end: '2026-10-28', allDay: false, manual: true, color: 'green' });
    await removeManualEvent(db, 'manual:3');
    // カレンダーの予定のIDでは消さない
    await removeManualEvent(db, '2');
    await removeManualEvent(db, 'manual:2');
    expect((await loadState(db)).manualEvents.map((event) => event.title)).toEqual(['発表']);
    await deleteAllData(db);
    expect((await loadState(db)).manualEvents).toEqual([]);
  });

  it('rejects an empty name, a broken date, an unknown color or a time outside the day', async () => {
    const event = { title: '発表', date: '2026-10-27', weight: 'heavy', color: 'blue' } as const;
    await expect(addManualEvent(db, { ...event, title: '  ' })).rejects.toThrow();
    await expect(addManualEvent(db, { ...event, date: '2026-13-01' })).rejects.toThrow();
    await expect(addManualEvent(db, { ...event, color: 'pink' as never })).rejects.toThrow();
    await expect(addManualEvent(db, { ...event, startMinutes: 24 * 60 })).rejects.toThrow();
    await expect(addManualEvent(db, { ...event, startMinutes: 600, durationMinutes: 0 })).rejects.toThrow();
  });
});

describe('app lock', () => {
  it('is off by default, can be turned on, and is cleared with all data', async () => {
    expect(await isLockEnabled(db)).toBe(false);
    await setLockEnabled(db, true);
    expect((await loadState(db)).lockEnabled).toBe(true);
    await deleteAllData(db);
    expect(await isLockEnabled(db)).toBe(false);
  });
});

describe('dismissed alerts', () => {
  it('remembers one state per event, even after the prediction moves its alert day', async () => {
    await saveConflictStatus(db, 'ev1', '2026-10-27', { state: 'acknowledged', resolution: null });
    await saveConflictStatus(db, 'ev2', '2026-10-28', { state: 'acknowledged', resolution: null });
    await saveConflictStatus(db, 'ev2', '2026-10-30', { state: 'resolved', resolution: 'shifted' });
    const statuses = await getConflictStatuses(db);
    expect(statuses).toEqual(
      new Map([
        ['ev1', { state: 'acknowledged', resolution: null }],
        ['ev2', { state: 'resolved', resolution: 'shifted' }],
      ]),
    );
    expect(isDismissed(statuses, 'ev1')).toBe(true);
    expect(isDismissed(statuses, 'ev3')).toBe(false);
  });

  it('keeps one state and one reminder per event after updating, the furthest state and the earliest reminder', async () => {
    const old = createTestDatabase();
    await old.execAsync(`
      CREATE TABLE period_starts (start TEXT PRIMARY KEY NOT NULL);
      CREATE TABLE conflict_states (event_id TEXT NOT NULL, date TEXT NOT NULL, state TEXT NOT NULL, resolution TEXT, updated_at TEXT NOT NULL, PRIMARY KEY (event_id, date));
      INSERT INTO conflict_states VALUES
        ('trip', '2026-10-27', 'resolved', 'prepared', '2026-10-20T00:00:00.000Z'),
        ('trip', '2026-10-29', 'acknowledged', NULL, '2026-10-25T00:00:00.000Z'),
        ('talk', '2026-11-02', 'acknowledged', NULL, '2026-10-21T00:00:00.000Z');
      CREATE TABLE deferred_alerts (event_id TEXT NOT NULL, date TEXT NOT NULL, remind_on TEXT NOT NULL, PRIMARY KEY (event_id, date));
      INSERT INTO deferred_alerts VALUES ('talk', '2026-11-03', '2026-10-23'), ('talk', '2026-11-02', '2026-10-22');
      CREATE TABLE manual_events (id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, date TEXT NOT NULL, weight TEXT NOT NULL CHECK (weight IN ('heavy', 'normal')), start_minutes INTEGER, duration_minutes INTEGER, color TEXT NOT NULL DEFAULT 'blue');
      INSERT INTO manual_events (title, date, weight, color) VALUES ('ヨガ', '2026-10-30', 'normal', 'green');
      PRAGMA user_version = 9;
    `);
    await migrate(old);
    expect(await getConflictStatuses(old)).toEqual(
      new Map([
        ['trip', { state: 'resolved', resolution: 'prepared' }],
        ['talk', { state: 'acknowledged', resolution: null }],
      ]),
    );
    expect(await listDeferrals(old)).toEqual(new Map([['talk', '2026-10-22']]));
    // 入れた時に選んだ重さは、おまかせにできるよう表を作り直した後も残る
    expect(await listManualEvents(old)).toMatchObject([{ id: 'manual:1', title: 'ヨガ', weight: 'normal', color: 'green' }]);
  });

  it('keeps alerts closed with the old "わかった" as acknowledged after updating', async () => {
    const old = createTestDatabase();
    await old.execAsync(`
      CREATE TABLE period_starts (start TEXT PRIMARY KEY NOT NULL);
      CREATE TABLE dismissed_alerts (event_id TEXT NOT NULL, date TEXT NOT NULL, PRIMARY KEY (event_id, date));
      INSERT INTO dismissed_alerts (event_id, date) VALUES ('ev1', '2026-10-27');
      PRAGMA user_version = 1;
    `);
    await migrate(old);
    expect((await getConflictStatuses(old)).get('ev1')).toEqual({ state: 'acknowledged', resolution: null });
    expect(await old.getFirstAsync("SELECT name FROM sqlite_master WHERE name = 'dismissed_alerts'")).toBeNull();
  });
});

describe('title weights', () => {
  it('keeps answers per title, judges only with decided ones, and forgets them on remove or delete all', async () => {
    const heavy = learnWeight(learnWeight(undefined, '役員会議', 'hard', 'pms'), '役員会議', 'hard', 'pms');
    const pending = learnWeight(undefined, '社員旅行', 'easy', 'period');
    await saveTitleWeight(db, heavy, new Date('2026-10-01T00:00:00Z'));
    await saveTitleWeight(db, pending, new Date('2026-10-02T00:00:00Z'));
    expect(await listTitleWeights(db)).toEqual([pending, heavy]);
    expect([...(await loadState(db)).keywords.learned!]).toEqual([['役員会議', 'heavy']]);

    await saveTitleWeight(db, overrideWeight(heavy, heavy.label, 'normal'));
    expect([...(await loadState(db)).keywords.learned!]).toEqual([['役員会議', 'normal']]);

    await removeTitleWeight(db, '役員会議');
    expect((await loadState(db)).keywords.learned!.size).toBe(0);
    await deleteAllData(db);
    expect(await listTitleWeights(db)).toEqual([]);
  });
});

describe('answers after an event', () => {
  const target = (eventId: string, date: string) => ({ eventId, title: '役員会議', date, phase: 'pms' as const, risk: 'medium' as const });

  it('learns from answers, not from skips, and counts each event once', async () => {
    await answerReview(db, target('a', '2026-10-20'), null);
    expect(await listTitleWeights(db)).toEqual([]);
    await answerReview(db, target('b', '2026-10-21'), 'hard');
    await answerReview(db, target('b', '2026-10-21'), 'hard');
    await answerReview(db, target('b', '2026-10-23'), 'hard');
    expect(await listTitleWeights(db)).toMatchObject([{ term: '役員会議', weight: null, observations: 1 }]);
    await answerReview(db, target('c', '2026-10-22'), 'hard');
    expect((await loadState(db)).keywords.learned!.get('役員会議')).toBe('heavy');
    expect(await listReviewed(db)).toEqual(new Set(['a', 'b', 'c']));

    await deleteAllData(db);
    expect((await listReviewed(db)).size).toBe(0);
  });
});

describe('PMS length', () => {
  const STARTS = ['2026-05-04', '2026-06-01', '2026-06-29', '2026-07-27', '2026-08-24', '2026-09-21'];

  /** どの周期も10日前と2日前が「きつかった」、12日前は「平気だった」 */
  async function answerCycles() {
    for (const start of STARTS) {
      await addPeriodStart(db, start);
      for (const [n, answer] of [[2, 'hard'], [10, 'hard'], [12, 'easy']] as const) {
        const target = { eventId: `${start}-${n}`, title: '会議', date: addDays(start, -n), phase: 'pms' as const, risk: 'medium' as const };
        await answerReview(db, target, answer);
      }
    }
  }

  it('stays at 7 days until the records show it, then switches from that day on', async () => {
    expect((await loadState(db)).pms).toEqual(DEFAULT_PMS);
    await answerCycles();
    const state = await loadState(db, new Date(2026, 9, 1, 12));
    expect(state.pms).toEqual({ daysBefore: 10, source: 'auto', observations: 6, appliedFrom: '2026-10-01', before: 7 });
    expect(state.settings).toEqual({ heavyDays: 3, pmsDays: 10, pmsBefore: { until: '2026-10-01', days: 7 } });
    // 読み直しても使い始めた日は変わらない。手動の日数（書き出しに入る）も変えない
    expect((await loadState(db, new Date(2026, 9, 20, 12))).pms.appliedFrom).toBe('2026-10-01');
    expect(await getZoneSettings(db)).toEqual(DEFAULT_ZONE_SETTINGS);
  });

  it('keeps a manual length, starting from the current one, until switched back', async () => {
    await answerCycles();
    await loadState(db, new Date(2026, 9, 1, 12));
    await setPmsManual(db, true);
    expect((await loadState(db)).pms).toMatchObject({ daysBefore: 10, source: 'manual', appliedFrom: null });
    await setZoneSettings(db, { heavyDays: 3, pmsDays: 12 });
    expect((await loadState(db)).settings).toEqual({ heavyDays: 3, pmsDays: 12 });

    await setPmsManual(db, false);
    expect((await loadState(db, new Date(2026, 9, 20, 12))).pms).toEqual({
      daysBefore: 10,
      source: 'auto',
      observations: 6,
      appliedFrom: null,
      before: null,
    });
  });

  it('draws the current PMS with the usual 7 days right after switching back, not with the manual length', async () => {
    await loadState(db);
    await setPmsManual(db, true);
    await setZoneSettings(db, { heavyDays: 3, pmsDays: 14 });
    await loadState(db);
    await setPmsManual(db, false);
    const state = await loadState(db);
    expect(state.pms).toEqual(DEFAULT_PMS);
    expect(state.settings).toEqual({ heavyDays: 3, pmsDays: 7 });
  });

  it('treats a length changed before this version as manual, and resets with delete all', async () => {
    await setZoneSettings(db, { heavyDays: 3, pmsDays: 5 });
    expect((await loadState(db)).pms).toMatchObject({ daysBefore: 5, source: 'manual' });
    await deleteAllData(db);
    expect((await loadState(db)).pms).toEqual(DEFAULT_PMS);
  });
});

describe('prediction records', () => {
  /** 28日ごとの記録。次は 10-26（±1日）の予測 */
  async function regular() {
    for (const start of ['2026-07-06', '2026-08-03', '2026-08-31', '2026-09-28']) await addPeriodStart(db, start);
    await loadState(db, new Date(2026, 8, 28, 12));
  }

  it('compares the waiting prediction once when the next start is recorded', async () => {
    await regular();
    expect(await listPredictionRecords(db)).toEqual([
      { basedOn: '2026-09-28', predictedStart: '2026-10-26', earliest: '2026-10-25', latest: '2026-10-27', confidence: 'medium', actualStart: null, absErrorDays: null },
    ]);
    await recordPeriodStart(db, '2026-10-28');
    await recordPeriodStart(db, '2026-10-28');
    const state = await loadState(db, new Date(2026, 9, 28, 12));
    // 本当に比べたのは1回なので、記録した開始日で試した結果を出す。前回のずれは本当に比べたもの
    expect(state.accuracy).toMatchObject({
      n: 4,
      trial: true,
      latest: { predictedStart: '2026-10-26', actualStart: '2026-10-28', errorDays: 2 },
    });
    // 次の予測が待っている
    expect((await listPredictionRecords(db)).map((r) => [r.basedOn, r.actualStart])).toEqual([
      ['2026-09-28', '2026-10-28'],
      ['2026-10-28', null],
    ]);
  });

  it('never rewrites a compared prediction when the prediction changes later', async () => {
    await regular();
    await recordPeriodStart(db, '2026-10-28');
    await loadState(db, new Date(2026, 9, 28, 12));
    const [compared] = await listPredictionRecords(db);
    await recordPeriodStart(db, '2026-06-01');
    await loadState(db, new Date(2026, 9, 29, 12));
    expect((await listPredictionRecords(db))[0]).toEqual(compared);
  });

  it('puts a prediction back to waiting when the start it was compared with is removed', async () => {
    await regular();
    await recordPeriodStart(db, '2026-10-28');
    await loadState(db, new Date(2026, 9, 28, 12));
    await removePeriodStart(db, '2026-10-28');
    expect(await listPredictionRecords(db)).toMatchObject([{ basedOn: '2026-09-28', actualStart: null, absErrorDays: null }]);
    await recordPeriodStart(db, '2026-10-27');
    expect(await listPredictionRecords(db)).toMatchObject([{ actualStart: '2026-10-27', absErrorDays: 1 }]);
  });

  it('does not compare when a period seems unrecorded, or old starts are entered later', async () => {
    await regular();
    await recordPeriodStart(db, '2026-11-23');
    expect(await listPredictionRecords(db)).toEqual([]);

    await deleteAllData(db);
    await loadState(db, new Date(2026, 9, 31, 12));
    await recordPeriodStart(db, '2026-08-03');
    await loadState(db, new Date(2026, 9, 31, 12));
    await recordPeriodStart(db, '2026-08-31');
    expect((await loadState(db, new Date(2026, 9, 31, 12))).accuracy.n).toBe(0);
    expect(await listPredictionRecords(db)).toEqual([]);
  });

  it('is cleared with all data', async () => {
    await regular();
    await deleteAllData(db);
    expect(await listPredictionRecords(db)).toEqual([]);
  });

  it('takes a period shifted with medicine out of the results, and out of the next prediction', async () => {
    await regular();
    await recordPeriodStart(db, '2026-11-05');
    await setShifted(db, '2026-11-05', true);
    expect(await listShiftedStarts(db)).toEqual(new Set(['2026-11-05']));
    const state = await loadState(db, new Date(2026, 10, 5, 12));
    expect(state.notes.shifted).toEqual(new Set(['2026-11-05']));
    // 本当に比べた回数は0回。試した結果にも、ずらした生理は入れない（28日ごとの3回だけ）
    expect(state.accuracy).toMatchObject({ n: 3, trial: true, meanAbsErrorDays: 0, latest: null });
    // 28日ごとの3回だけで予測し、次は 11-05 の28日後
    expect((await listPredictionRecords(db)).at(-1)).toMatchObject({ basedOn: '2026-11-05', predictedStart: '2026-12-03' });
    await setShifted(db, '2026-11-05', false);
    expect(await listShiftedStarts(db)).toEqual(new Set());
  });

  it('keeps the mark of a month without a period through a backup, and reads files made before it', async () => {
    for (const start of ['2026-07-01', '2026-08-30']) await addPeriodStart(db, start);
    await setSkipped(db, '2026-07-01', true);
    const data = await exportData(db);
    expect(data.skippedStarts).toEqual(['2026-07-01']);
    await setSkipped(db, '2026-07-01', false);
    await restoreData(db, data, 'keepMine');
    expect((await loadState(db)).notes.skipped).toEqual(new Set(['2026-07-01']));
    const old = JSON.stringify({ ...data, exportVersion: 7, skippedStarts: undefined });
    expect(readExport(old)).toMatchObject({ ok: true, data: { skippedStarts: [] } });
    expect(readExport(JSON.stringify({ ...data, skippedStarts: ['2026-07-02'] }))).toEqual({ ok: false, reason: 'broken' });
  });

  it('keeps the shifted mark through a backup, adding it even with keepMine', async () => {
    await regular();
    await setShifted(db, '2026-09-28', true);
    const data = await exportData(db);
    expect(data.shiftedStarts).toEqual(['2026-09-28']);
    await setShifted(db, '2026-09-28', false);
    await restoreData(db, data, 'keepMine');
    expect(await listShiftedStarts(db)).toEqual(new Set(['2026-09-28']));
    await restoreData(db, { ...data, shiftedStarts: [] }, 'replace');
    expect(await listShiftedStarts(db)).toEqual(new Set());
  });
});

describe('loadState', () => {
  it('reads everything the screens show in one call', async () => {
    await setOnboarded(db);
    await setNotifyEnabled(db, false);
    await addPeriodStart(db, '2026-10-01');
    await saveConflictStatus(db, 'ev1', '2026-10-27', { state: 'acknowledged', resolution: null });
    const state = await loadState(db);
    expect(state).toMatchObject({
      onboarded: true,
      notifyEnabled: false,
      starts: ['2026-10-01'],
      settings: DEFAULT_ZONE_SETTINGS,
      keywords: DEFAULT_KEYWORDS,
    });
    expect(isDismissed(state.statuses, 'ev1')).toBe(true);
  });
});

describe('period end days', () => {
  beforeEach(async () => {
    for (const start of ['2026-09-01', '2026-09-29']) await addPeriodStart(db, start);
  });

  it('keeps one end day per start, changes it, and forgets it', async () => {
    await setPeriodEnd(db, '2026-09-01', '2026-09-06');
    await setPeriodEnd(db, '2026-09-01', '2026-09-05');
    expect(await listPeriodEnds(db)).toEqual(new Map([['2026-09-01', '2026-09-05']]));
    expect((await loadState(db)).ends).toEqual(new Map([['2026-09-01', '2026-09-05']]));
    await setPeriodEnd(db, '2026-09-01', null);
    expect(await listPeriodEnds(db)).toEqual(new Map());
  });

  it('refuses an end on the start, on or after the next start, or after day 45', async () => {
    for (const end of ['2026-09-01', '2026-09-29', '2026-10-05']) await expect(setPeriodEnd(db, '2026-09-01', end)).rejects.toThrow();
    await expect(setPeriodEnd(db, '2026-09-01', '2026-09-28')).resolves.toBeUndefined();
    await expect(setPeriodEnd(db, '2026-09-29', '2026-11-13')).rejects.toThrow();
    await expect(setPeriodEnd(db, '2026-09-29', '2026-11-12')).resolves.toBeUndefined();
  });

  it('forgets the end day together with its start', async () => {
    await setPeriodEnd(db, '2026-09-29', '2026-10-03');
    await removePeriodStart(db, '2026-09-29');
    await addPeriodStart(db, '2026-09-29');
    expect(await listPeriodEnds(db)).toEqual(new Map());
  });

  it('keeps the end day on this phone when restoring with keepMine, and takes the file one otherwise', async () => {
    await setPeriodEnd(db, '2026-09-01', '2026-09-05');
    const data = { ...(await exportData(db)), periodEnds: [{ start: '2026-09-01', end: '2026-09-07' }] };
    await restoreData(db, data, 'keepMine');
    expect(await listPeriodEnds(db)).toEqual(new Map([['2026-09-01', '2026-09-05']]));
    await restoreData(db, data, 'preferFile');
    expect(await listPeriodEnds(db)).toEqual(new Map([['2026-09-01', '2026-09-07']]));
  });

  it('still reads a backup made while a start was inside a period with an end day, dropping only that end day', async () => {
    await setPeriodEnd(db, '2026-09-01', '2026-09-07');
    await setPeriodEnd(db, '2026-09-29', '2026-10-03');
    await recordPeriodStart(db, '2026-09-05');
    const read = readExport(JSON.stringify(await exportData(db)));
    expect(read).toMatchObject({
      ok: true,
      data: { periodStarts: ['2026-09-01', '2026-09-05', '2026-09-29'], periodEnds: [{ start: '2026-09-29', end: '2026-10-03' }] },
    });
  });
});

describe('pill periods', () => {
  it('keeps when the pill was started and stopped, one period at a time', async () => {
    await startPill(db, '2026-09-01');
    await startPill(db, '2026-09-01'); // 続けて2回押しても1回と同じ
    await expect(startPill(db, '2026-10-01')).rejects.toThrow();
    await expect(endPill(db, '2026-09-01', '2026-08-31')).rejects.toThrow();
    await endPill(db, '2026-09-01', '2026-09-20');
    await expect(startPill(db, '2026-09-20')).rejects.toThrow();
    await startPill(db, '2026-10-10');
    expect(await listPillPeriods(db)).toEqual([
      { start: '2026-09-01', end: '2026-09-20' },
      { start: '2026-10-10', end: null },
    ]);
    expect((await loadState(db)).notes.pill).toEqual(await listPillPeriods(db));
    await removePill(db, '2026-09-01');
    expect(await listPillPeriods(db)).toEqual([{ start: '2026-10-10', end: null }]);
  });

  it("goes through a backup, keeping this phone's period with keepMine", async () => {
    await startPill(db, '2026-09-01');
    const data = { ...(await exportData(db)), pillPeriods: [{ start: '2026-09-01', end: '2026-09-30' }] };
    await restoreData(db, data, 'keepMine');
    expect(await listPillPeriods(db)).toEqual([{ start: '2026-09-01', end: null }]);
    await restoreData(db, data, 'replace');
    expect(await listPillPeriods(db)).toEqual([{ start: '2026-09-01', end: '2026-09-30' }]);
  });
});

describe('shift medicine periods', () => {
  it('keeps them apart from the pill, and leaves the next period out of the averages and the accuracy', async () => {
    for (const start of ['2026-06-01', '2026-06-29', '2026-07-27']) await recordPeriodStart(db, start);
    await loadState(db, new Date(2026, 7, 1, 12));
    await startPill(db, '2026-08-10', 'shift');
    await expect(startPill(db, '2026-08-12', 'shift')).rejects.toThrow();
    await endPill(db, '2026-08-10', '2026-08-30', 'shift');
    expect(await listPillPeriods(db)).toEqual([]);
    expect(await listPillPeriods(db, 'shift')).toEqual([{ start: '2026-08-10', end: '2026-08-30' }]);
    // 予測では 08-24 ごろ。薬のあと 09-02 に始まった
    await recordPeriodStart(db, '2026-09-02');
    expect((await listPredictionRecords(db)).some(({ actualStart }) => actualStart === '2026-09-02')).toBe(true);
    const state = await loadState(db, new Date(2026, 8, 3, 12));
    expect(state.notes.shift).toEqual([{ start: '2026-08-10', end: '2026-08-30' }]);
    expect(state.accuracy).toEqual(buildReport([]));
    const data = { ...(await exportData(db)) };
    await removePill(db, '2026-08-10', 'shift');
    expect(await listPillPeriods(db, 'shift')).toEqual([]);
    await restoreData(db, data, 'keepMine');
    expect(await listPillPeriods(db, 'shift')).toEqual([{ start: '2026-08-10', end: '2026-08-30' }]);
  });
});

describe('daily checks', () => {
  it('keeps one condition per day, rewrites it, and loads it by day', async () => {
    await saveDailyCheck(db, { date: '2026-10-20', answer: 'hard', symptoms: ['cramps', 'tired'] });
    await saveDailyCheck(db, { date: '2026-10-21', answer: null, symptoms: [] });
    await saveDailyCheck(db, { date: '2026-10-20', answer: 'normal', symptoms: [] });
    expect(await listDailyChecks(db)).toEqual([
      { date: '2026-10-20', answer: 'normal', symptoms: [] },
      { date: '2026-10-21', answer: null, symptoms: [] },
    ]);
    expect((await loadState(db)).checks.get('2026-10-21')).toEqual({ date: '2026-10-21', answer: null, symptoms: [] });
  });

  it('estimates when PMS starts from the daily conditions', async () => {
    const starts = ['2026-05-04', '2026-06-01', '2026-06-29', '2026-07-27', '2026-08-24', '2026-09-21'];
    for (const start of starts) {
      await addPeriodStart(db, start);
      for (const n of [1, 2, 3, 4, 5]) await saveDailyCheck(db, { date: addDays(start, -n), answer: 'hard', symptoms: [] });
      await saveDailyCheck(db, { date: addDays(start, -6), answer: 'normal', symptoms: [] });
    }
    expect((await loadState(db, new Date(2026, 9, 1, 12))).pms).toMatchObject({ daysBefore: 5, source: 'auto', observations: 6 });
  });

  it('refuses a broken day or an unknown symptom', async () => {
    await expect(saveDailyCheck(db, { date: '2026-02-30', answer: 'hard', symptoms: [] })).rejects.toThrow();
    await expect(saveDailyCheck(db, { date: '2026-10-20', answer: 'hard', symptoms: ['fever' as never] })).rejects.toThrow();
  });

  it('keeps the condition on this phone when restoring with keepMine, and takes the file one otherwise', async () => {
    await saveDailyCheck(db, { date: '2026-10-20', answer: 'hard', symptoms: [] });
    const data = { ...(await exportData(db)), dailyChecks: [{ date: '2026-10-20', answer: 'easy' as const, symptoms: [] }] };
    await restoreData(db, data, 'keepMine');
    expect((await listDailyChecks(db))[0].answer).toBe('hard');
    await restoreData(db, data, 'preferFile');
    expect((await listDailyChecks(db))[0].answer).toBe('easy');
  });
});

describe('export and delete', () => {
  it('exports records and settings as JSON-ready data', async () => {
    await addPeriodStart(db, '2026-10-01');
    const data = await exportData(db, new Date('2026-10-24T00:00:00Z'));
    expect(data).toEqual({
      app: 'karenda',
      exportVersion: EXPORT_VERSION,
      schemaVersion: SCHEMA_VERSION,
      exportedAt: '2026-10-24T00:00:00.000Z',
      periodStarts: ['2026-10-01'],
      periodEnds: [],
      shiftedStarts: [],
      skippedStarts: [],
      pillPeriods: [],
      shiftPeriods: [],
      zoneSettings: DEFAULT_ZONE_SETTINGS,
      keywords: DEFAULT_KEYWORDS,
      manualEvents: [],
      titleWeights: [],
      reviews: [],
      predictionRecords: [],
      dailyChecks: [],
      flags: { lock: false, hide: false, notify: true, soon: true },
    });
    expect(JSON.parse(JSON.stringify(data))).toEqual(data);
  });

  /** 名簿（STORED_DATA）のすべての表に1行以上入れる */
  async function fillEveryTable() {
    for (const start of ['2026-07-06', '2026-08-03', '2026-08-31', '2026-09-28']) await addPeriodStart(db, start);
    await setPeriodEnd(db, '2026-09-28', '2026-10-03');
    await setZoneSettings(db, { heavyDays: 5, pmsDays: 3 });
    await setLockEnabled(db, true);
    await setKeywords(db, { high: ['ヨガ'], medium: [] });
    await saveConflictStatus(db, 'ev1', '2026-10-27', { state: 'acknowledged', resolution: null });
    await recordMetric(db, 'period_recorded', {});
    await saveTitleWeight(db, overrideWeight(learnWeight(undefined, '役員会議', 'hard', 'pms'), '役員会議', 'heavy'));
    await answerReview(db, { eventId: 'r', title: '会議', date: '2026-10-20', phase: 'pms', risk: 'medium' }, 'normal');
    await loadState(db, new Date(2026, 9, 1, 12));
    await addManualEvent(db, { title: '発表', date: '2026-10-20', weight: 'heavy', color: 'orange' });
    await deferAlert(db, 'ev2', '2026-10-28', '2026-10-21');
    await saveDailyCheck(db, { date: '2026-10-20', answer: 'hard', symptoms: ['cramps'] });
    await startPill(db, '2026-10-01');
    await startPill(db, '2026-10-01', 'shift');
    for (const { table } of STORED_DATA) {
      expect([table, (await db.getFirstAsync<{ n: number }>(`SELECT COUNT(*) AS n FROM ${table}`))!.n > 0]).toEqual([table, true]);
    }
  }
  const count = async (table: string) => (await db.getFirstAsync<{ n: number }>(`SELECT COUNT(*) AS n FROM ${table}`))!.n;

  it('deletes every table in the list, leaving only the defaults', async () => {
    await fillEveryTable();
    await deleteAllData(db);
    for (const { table } of STORED_DATA.filter(({ table }) => table !== 'settings' && table !== 'keywords')) {
      expect([table, await count(table)]).toEqual([table, 0]);
    }
    expect(await getZoneSettings(db)).toEqual(DEFAULT_ZONE_SETTINGS);
    expect(await getKeywords(db)).toEqual(DEFAULT_KEYWORDS);
    expect(await isLockEnabled(db)).toBe(false);
  });

  it('carries exactly the tables the list marks for the backup', async () => {
    await fillEveryTable();
    const file = JSON.stringify(await exportData(db));
    await deleteAllData(db);
    const read = readExport(file);
    if (!read.ok) throw new Error(read.reason);
    await restoreData(db, read.data, 'replace');
    for (const { table, backup } of STORED_DATA.filter(({ table }) => table !== 'settings' && table !== 'keywords')) {
      expect([table, (await count(table)) > 0]).toEqual([table, backup]);
    }
    // settings と keywords は既定の行がいつもあるので、戻した中身で確かめる
    expect(await listPeriodEnds(db)).toEqual(new Map([['2026-09-28', '2026-10-03']]));
    expect([await getZoneSettings(db), await isLockEnabled(db), (await getKeywords(db)).high]).toEqual([
      { heavyDays: 5, pmsDays: 3 },
      true,
      ['ヨガ'],
    ]);
  });

  it('rolls back a failed transaction', async () => {
    await addPeriodStart(db, '2026-10-01');
    await expect(
      db.withTransactionAsync(async () => {
        await db.runAsync('DELETE FROM period_starts');
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
    expect(await listPeriodStarts(db)).toEqual(['2026-10-01']);
  });

  it('runs overlapping transactions one after the other, so neither is half done', async () => {
    await Promise.all([
      setKeywords(db, { high: ['面接'], medium: [] }),
      setKeywords(db, { high: ['試験'], medium: ['会議'] }),
    ]);
    expect(await getKeywords(db)).toEqual({ high: ['試験'], medium: ['会議'] });
  });
});

describe('reading an exported file back', () => {
  const exported = async () => JSON.stringify(await exportData(db));

  it('restores everything exactly after everything was deleted', async () => {
    const today = new Date(2026, 9, 24, 12);
    for (const start of ['2026-07-06', '2026-08-03', '2026-08-31', '2026-09-28']) await addPeriodStart(db, start);
    await setZoneSettings(db, { heavyDays: 5, pmsDays: 3 });
    await setKeywords(db, { high: ['ヨガ'], medium: ['会議'] });
    await addManualEvent(db, { title: '発表', date: '2026-10-20', weight: 'heavy', color: 'orange', startMinutes: 600, durationMinutes: 90 });
    await addManualEvent(db, { title: '通院', date: '2026-10-22', weight: 'normal', color: 'blue' });
    // おまかせ（重さを選んでいない）も、おまかせのまま戻る
    await addManualEvent(db, { title: 'ヨガ', date: '2026-10-25', weight: null, color: 'green' });
    const review = { eventId: 'manual:2', title: '通院', date: '2026-10-22', phase: 'pms' as const, risk: 'medium' as const };
    await answerReview(db, review, 'hard', new Date('2026-10-23T00:00:00Z'));
    await saveTitleWeight(db, overrideWeight(learnWeight(undefined, '役員会議', 'hard', 'pms'), '役員会議', 'normal'));
    await setLockEnabled(db, true);
    await setHideMode(db, true);
    await setNotifyEnabled(db, false);
    await setSoonEnabled(db, false);
    const before = await loadState(db, today);
    const predictions = await listPredictionRecords(db);
    const file = await exported();

    await deleteAllData(db);
    const read = readExport(file);
    if (!read.ok) throw new Error(read.reason);
    await restoreData(db, read.data, 'replace');

    const after = await loadState(db, today);
    expect(after.starts).toEqual(before.starts);
    expect(after.settings).toEqual(before.settings);
    expect(after.keywords).toEqual(before.keywords);
    expect(after.pms).toEqual(before.pms);
    expect(after.titleWeights).toHaveLength(2);
    expect(after.titleWeights).toEqual(expect.arrayContaining(before.titleWeights));
    expect(predictions).toHaveLength(1);
    expect(await listPredictionRecords(db)).toEqual(predictions);
    // このアプリだけの予定は新しい ID で戻り、「どうだった？」の答えもその ID に付く
    const withoutId = (events: { id: string }[]) => events.map(({ id: _, ...rest }) => rest);
    expect(withoutId(after.manualEvents)).toEqual(withoutId(before.manualEvents));
    expect(after.manualEvents[1].id).not.toBe('manual:2');
    expect(await db.getAllAsync('SELECT event_id FROM event_reviews')).toEqual([{ event_id: after.manualEvents[1].id }]);
    expect([await isLockEnabled(db), await isHideMode(db), await isNotifyEnabled(db), await isSoonEnabled(db)]).toEqual([true, true, false, false]);
  });

  it('does not give the answer of a removed event to another event that takes its ID', async () => {
    await addManualEvent(db, { title: '通院', date: '2026-10-22', weight: 'normal', color: 'blue' });
    await answerReview(db, { eventId: 'manual:1', title: '通院', date: '2026-10-22', phase: 'pms', risk: 'medium' }, 'hard');
    await removeManualEvent(db, 'manual:1');
    await addManualEvent(db, { title: '発表', date: '2026-10-23', weight: 'heavy', color: 'orange' });
    const read = readExport(await exported());
    if (!read.ok) throw new Error(read.reason);

    db = createTestDatabase(); // 新しい端末
    await migrate(db);
    await restoreData(db, read.data, 'replace');
    const { manualEvents, reviewed } = await loadState(db);
    expect(manualEvents).toMatchObject([{ id: 'manual:1', title: '発表' }]);
    expect(reviewed.has('manual:1')).toBe(false);
    // 答えそのものは、日数の推定に使うので残す
    expect(await listReviewAnswers(db)).toMatchObject([{ date: '2026-10-22', answer: 'hard' }]);
  });

  it('can add the file’s records to the ones already here, keeping these settings', async () => {
    await addPeriodStart(db, '2026-08-04');
    await addManualEvent(db, { title: '発表', date: '2026-10-20', weight: 'heavy', color: 'orange' });
    await saveTitleWeight(db, overrideWeight(learnWeight(undefined, '役員会議', 'hard', 'pms'), '役員会議', 'heavy'));
    await setHideMode(db, true);
    const file = await exported();
    await deleteAllData(db);
    await addPeriodStart(db, '2026-09-01');
    await setZoneSettings(db, { heavyDays: 4, pmsDays: 5 });
    await saveTitleWeight(db, overrideWeight(learnWeight(undefined, '役員会議', 'hard', 'pms'), '役員会議', 'normal'));

    const read = readExport(file);
    if (!read.ok) throw new Error(read.reason);
    await restoreData(db, read.data, 'keepMine');
    // 同じファイルをもう一度戻しても、予定は増えない
    await restoreData(db, read.data, 'keepMine');
    expect(await listPeriodStarts(db)).toEqual(['2026-08-04', '2026-09-01']);
    expect((await listManualEvents(db)).map((event) => event.title)).toEqual(['発表']);
    expect(await getZoneSettings(db)).toEqual({ heavyDays: 4, pmsDays: 5 });
    expect((await listTitleWeights(db)).map((entry) => entry.weight)).toEqual(['normal']);
    expect(await isHideMode(db)).toBe(false);
  });

  it('can add the file’s records and take its settings', async () => {
    await setZoneSettings(db, { heavyDays: 2, pmsDays: 10 });
    await addPeriodStart(db, '2026-08-04');
    await setLockEnabled(db, true);
    const file = await exported();
    await deleteAllData(db);
    await addPeriodStart(db, '2026-09-01');

    const read = readExport(file);
    if (!read.ok) throw new Error(read.reason);
    await restoreData(db, read.data, 'preferFile');
    expect(await listPeriodStarts(db)).toEqual(['2026-08-04', '2026-09-01']);
    expect(await getZoneSettings(db)).toEqual({ heavyDays: 2, pmsDays: 10 });
    expect((await loadState(db)).pms).toMatchObject({ daysBefore: 10, source: 'manual' });
    expect(await isLockEnabled(db)).toBe(true);
  });

  it('still reads a file from before everything was included, and leaves the settings it does not have', async () => {
    await setLockEnabled(db, true);
    const before = { app: 'karenda', schemaVersion: 9, periodStarts: ['2026-09-01'], zoneSettings: DEFAULT_ZONE_SETTINGS, keywords: DEFAULT_KEYWORDS };
    const read = readExport(JSON.stringify(before));
    expect(read).toMatchObject({ ok: true, data: { exportVersion: 0, periodEnds: [], dailyChecks: [], manualEvents: [], reviews: [], flags: null } });
    if (!read.ok) throw new Error(read.reason);
    await restoreData(db, read.data, 'replace');
    expect(await listPeriodStarts(db)).toEqual(['2026-09-01']);
    expect(await isLockEnabled(db)).toBe(true);
  });

  it('reads a file from an app whose tables are newer, as long as the file shape is known', async () => {
    const file = JSON.stringify({ ...(await exportData(db)), schemaVersion: SCHEMA_VERSION + 5 });
    expect(readExport(file).ok).toBe(true);
  });

  const full = {
    app: 'karenda',
    exportVersion: EXPORT_VERSION,
    schemaVersion: SCHEMA_VERSION,
    periodStarts: ['2026-10-01'],
    periodEnds: [{ start: '2026-10-01', end: '2026-10-06' }],
    shiftedStarts: ['2026-10-01'],
    skippedStarts: ['2026-10-01'],
    pillPeriods: [{ start: '2026-09-01', end: '2026-09-20' }, { start: '2026-10-10', end: null }],
    shiftPeriods: [{ start: '2026-08-01', end: '2026-08-10' }],
    zoneSettings: DEFAULT_ZONE_SETTINGS,
    keywords: DEFAULT_KEYWORDS,
    manualEvents: [{ id: 'manual:1', title: '発表', date: '2026-10-20', weight: 'heavy', color: 'orange', startMinutes: null, durationMinutes: null }],
    titleWeights: [],
    reviews: [{ eventId: 'manual:1', date: '2026-10-20', phase: 'pms', answer: 'hard', answeredAt: '2026-10-21T00:00:00.000Z' }],
    predictionRecords: [],
    dailyChecks: [{ date: '2026-10-20', answer: 'hard', symptoms: ['headache', 'low'] }],
    flags: { lock: false, hide: false, notify: true, soon: true },
  };

  it('accepts a whole file written now', () => {
    expect(readExport(JSON.stringify(full)).ok).toBe(true);
  });

  it('takes a file from before the 30-minute notice, and leaves that setting as it is', async () => {
    await setSoonEnabled(db, false);
    const read = readExport(JSON.stringify({ ...full, flags: { lock: false, hide: false, notify: true } }));
    if (!read.ok) throw new Error(read.reason);
    await restoreData(db, read.data, 'preferFile');
    expect(await isSoonEnabled(db)).toBe(false);
  });

  it.each([
    ['not JSON', 'こんにちは', 'broken'],
    ['another app', JSON.stringify({ app: 'other' }), 'notCocomia'],
    ['a newer app', JSON.stringify({ app: 'karenda', schemaVersion: SCHEMA_VERSION + 1 }), 'newer'],
    ['a newer file shape', JSON.stringify({ ...full, exportVersion: EXPORT_VERSION + 1 }), 'newer'],
    ['an event with an unknown color', JSON.stringify({ ...full, manualEvents: [{ ...full.manualEvents[0], color: 'pink' }] }), 'broken'],
    ['an end day for a start that is not in the file', JSON.stringify({ ...full, periodStarts: [] }), 'broken'],
    ['an end day too far from its start', JSON.stringify({ ...full, periodEnds: [{ start: '2026-10-01', end: '2026-11-15' }] }), 'broken'],
    ['a shift period that ends before it starts', JSON.stringify({ ...full, shiftPeriods: [{ start: '2026-08-10', end: '2026-08-01' }] }), 'broken'],
    ['a pill period that ends before it starts', JSON.stringify({ ...full, pillPeriods: [{ start: '2026-10-10', end: '2026-10-01' }] }), 'broken'],
    ['a shifted mark on a day that is not a start', JSON.stringify({ ...full, shiftedStarts: ['2026-10-02'] }), 'broken'],
    ['a condition with an unknown symptom', JSON.stringify({ ...full, dailyChecks: [{ date: '2026-10-20', answer: 'hard', symptoms: ['fever'] }] }), 'broken'],
    ['an answer with an unknown time of the cycle', JSON.stringify({ ...full, reviews: [{ ...full.reviews[0], phase: 'luteal' }] }), 'broken'],
    ['a new file without its settings', JSON.stringify({ ...full, flags: undefined }), 'broken'],
    ['an impossible date', JSON.stringify({ app: 'karenda', schemaVersion: 1, periodStarts: ['2026-02-30'], zoneSettings: DEFAULT_ZONE_SETTINGS, keywords: DEFAULT_KEYWORDS }), 'broken'],
    ['settings out of range', JSON.stringify({ app: 'karenda', schemaVersion: 1, periodStarts: [], zoneSettings: { heavyDays: 0, pmsDays: 7 }, keywords: DEFAULT_KEYWORDS }), 'broken'],
    ['keywords that are not lists of words', JSON.stringify({ app: 'karenda', schemaVersion: 1, periodStarts: [], zoneSettings: DEFAULT_ZONE_SETTINGS, keywords: { high: 'ヨガ' } }), 'broken'],
  ])('refuses %s and says why', (_, text, reason) => {
    expect(readExport(text)).toEqual({ ok: false, reason });
  });

  it('changes nothing when restoring fails halfway', async () => {
    await addPeriodStart(db, '2026-09-01');
    const bad = { ...(await exportData(db)), periodStarts: ['2026-08-04', '2026-02-30'] };
    await expect(restoreData(db, bad, 'replace')).rejects.toThrow();
    expect(await listPeriodStarts(db)).toEqual(['2026-09-01']);
  });
});
