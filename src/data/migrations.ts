import { DEFAULT_KEYWORDS } from '../engine/risk';
import { DEFAULT_ZONE_SETTINGS } from '../engine/zones';
import type { Database } from './database';

/**
 * 表の作り替えは、ここに追記するだけにする。すでに出したものは書き換えない。
 * 何番目まで適用したかは PRAGMA user_version に記録する。
 */
const MIGRATIONS: ((db: Database) => Promise<void>)[] = [
  async (db) => {
    await db.execAsync(`
      CREATE TABLE period_starts (
        start TEXT PRIMARY KEY NOT NULL
      );
      CREATE TABLE settings (
        key TEXT PRIMARY KEY NOT NULL,
        value TEXT NOT NULL
      );
      CREATE TABLE keywords (
        word TEXT PRIMARY KEY NOT NULL,
        level TEXT NOT NULL CHECK (level IN ('high', 'medium'))
      );
      CREATE TABLE dismissed_alerts (
        event_id TEXT NOT NULL,
        date TEXT NOT NULL,
        PRIMARY KEY (event_id, date)
      );
    `);
    await seedDefaults(db);
  },
  // 2026-10-30: 「わかった」で閉じただけだった記録を、お知らせの状態（確認済み・対応済み）に移す
  async (db) => {
    await db.execAsync(`
      CREATE TABLE conflict_states (
        event_id TEXT NOT NULL,
        date TEXT NOT NULL,
        state TEXT NOT NULL CHECK (state IN ('acknowledged', 'resolved')),
        resolution TEXT CHECK (resolution IN ('shifted', 'prepared', 'declined', 'proceeded')),
        updated_at TEXT NOT NULL,
        PRIMARY KEY (event_id, date)
      );
      INSERT INTO conflict_states (event_id, date, state, resolution, updated_at)
        SELECT event_id, date, 'acknowledged', NULL, '' FROM dismissed_alerts;
      DROP TABLE dismissed_alerts;
    `);
  },
  // 2026-10-30: 利用状況の記録。この端末の中だけに残し、外には送らない
  async (db) => {
    await db.execAsync(`
      CREATE TABLE metric_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        props TEXT NOT NULL,
        occurred_at TEXT NOT NULL
      );
    `);
  },
  // 2026-10-30: 予定のあとの答えから覚えた、予定の名前ごとの重さ
  async (db) => {
    await db.execAsync(`
      CREATE TABLE title_weights (
        term TEXT PRIMARY KEY NOT NULL,
        label TEXT NOT NULL,
        weight TEXT CHECK (weight IN ('heavy', 'normal')),
        source TEXT NOT NULL CHECK (source IN ('learned', 'user')),
        observations INTEGER NOT NULL,
        lean INTEGER NOT NULL,
        updated_at TEXT NOT NULL
      );
    `);
  },
  // 2026-10-30: 予定のあとの「どうだった？」の答え。answer が NULL なら「答えない」
  async (db) => {
    await db.execAsync(`
      CREATE TABLE event_reviews (
        event_id TEXT NOT NULL,
        date TEXT NOT NULL,
        phase TEXT NOT NULL CHECK (phase IN ('period', 'pms', 'other')),
        answer TEXT CHECK (answer IN ('hard', 'normal', 'easy')),
        answered_at TEXT NOT NULL,
        PRIMARY KEY (event_id, date)
      );
    `);
  },
  // 2026-10-31: 次の生理の予測を残し、実際の開始日と比べた結果（予測の当たり具合）
  async (db) => {
    await db.execAsync(`
      CREATE TABLE prediction_records (
        based_on TEXT PRIMARY KEY NOT NULL,
        predicted_start TEXT NOT NULL,
        earliest TEXT NOT NULL,
        latest TEXT NOT NULL,
        confidence TEXT NOT NULL CHECK (confidence IN ('high', 'medium', 'low')),
        actual_start TEXT,
        abs_error_days INTEGER
      );
    `);
  },
  // 2026-10-31: 通知の「今日は決めない」。予定ごとに1回だけ、次の日にもう一度知らせる
  async (db) => {
    await db.execAsync(`
      CREATE TABLE deferred_alerts (
        event_id TEXT NOT NULL,
        date TEXT NOT NULL,
        remind_on TEXT NOT NULL,
        PRIMARY KEY (event_id, date)
      );
    `);
  },
  // 2026-10-31: このアプリの中だけに入れた予定。iPhone のカレンダーには書かない
  async (db) => {
    await db.execAsync(`
      CREATE TABLE manual_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        date TEXT NOT NULL,
        weight TEXT NOT NULL CHECK (weight IN ('heavy', 'normal'))
      );
    `);
  },
  // 2026-10-31: このアプリに入れた予定の時刻（0時からの分、無い時は NULL）と色
  async (db) => {
    await db.execAsync(`
      ALTER TABLE manual_events ADD COLUMN start_minutes INTEGER;
      ALTER TABLE manual_events ADD COLUMN duration_minutes INTEGER;
      ALTER TABLE manual_events ADD COLUMN color TEXT NOT NULL DEFAULT 'blue'
        CHECK (color IN ('blue', 'green', 'orange', 'purple', 'yellow', 'gray'));
    `);
  },
  // 2026-11-01: お知らせの状態と「今日は決めない」を予定ごとに1つにする。お知らせの日は予測が動くとずれ、同じ予定が未確認に戻っていた。
  // 同じ予定に日付ちがいの行があれば、状態は進んだ方（対応済み＞確認済み）の新しい方、知らせ直しは早い方を残す
  async (db) => {
    await db.execAsync(`
      CREATE TABLE conflict_states_by_event (
        event_id TEXT PRIMARY KEY NOT NULL,
        date TEXT NOT NULL,
        state TEXT NOT NULL CHECK (state IN ('acknowledged', 'resolved')),
        resolution TEXT CHECK (resolution IN ('shifted', 'prepared', 'declined', 'proceeded')),
        updated_at TEXT NOT NULL
      );
      INSERT OR IGNORE INTO conflict_states_by_event (event_id, date, state, resolution, updated_at)
        SELECT event_id, date, state, resolution, updated_at FROM conflict_states
        ORDER BY state = 'resolved' DESC, updated_at DESC;
      DROP TABLE conflict_states;
      ALTER TABLE conflict_states_by_event RENAME TO conflict_states;
      CREATE TABLE deferred_alerts_by_event (
        event_id TEXT PRIMARY KEY NOT NULL,
        date TEXT NOT NULL,
        remind_on TEXT NOT NULL
      );
      INSERT OR IGNORE INTO deferred_alerts_by_event (event_id, date, remind_on)
        SELECT event_id, date, remind_on FROM deferred_alerts ORDER BY remind_on;
      DROP TABLE deferred_alerts;
      ALTER TABLE deferred_alerts_by_event RENAME TO deferred_alerts;
    `);
  },
  // 2026-11-08: 生理の終わりの日（無い時は NULL＝設定の日数で見る）
  async (db) => {
    await db.execAsync('ALTER TABLE period_starts ADD COLUMN end_date TEXT');
  },
  // 2026-11-08: その日の体調。answer が NULL なら「答えない」、symptoms は症状をカンマでつないだもの
  async (db) => {
    await db.execAsync(`
      CREATE TABLE daily_checks (
        date TEXT PRIMARY KEY NOT NULL,
        answer TEXT CHECK (answer IN ('hard', 'normal', 'easy')),
        symptoms TEXT NOT NULL,
        answered_at TEXT NOT NULL
      );
    `);
  },
  // 2026-11-09: 薬（ピルなど）で時期をずらした生理か。1 ならその開始日までの間隔を予測・受診の目安・PMS の推定に使わない
  async (db) => {
    await db.execAsync('ALTER TABLE period_starts ADD COLUMN shifted INTEGER NOT NULL DEFAULT 0');
  },
  // 2026-11-09: ピルを飲んでいた期間。end_date が NULL なら今も飲んでいる
  async (db) => {
    await db.execAsync('CREATE TABLE pill_periods (start TEXT PRIMARY KEY NOT NULL, end_date TEXT)');
  },
  // 2026-11-09: 月経移動の薬を飲んだ期間。end_date が NULL なら今も飲んでいる
  async (db) => {
    await db.execAsync('CREATE TABLE shift_periods (start TEXT PRIMARY KEY NOT NULL, end_date TEXT)');
  },
  // 2026-11-09: このアプリに入れた予定の重さを「おまかせ」（NULL＝設定の言葉で決める）にできるようにする。SQLite は NOT NULL を外せないので作り直す
  async (db) => {
    await db.execAsync(`
      CREATE TABLE manual_events_new (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        date TEXT NOT NULL,
        weight TEXT CHECK (weight IN ('heavy', 'normal')),
        start_minutes INTEGER,
        duration_minutes INTEGER,
        color TEXT NOT NULL DEFAULT 'blue' CHECK (color IN ('blue', 'green', 'orange', 'purple', 'yellow', 'gray'))
      );
      INSERT INTO manual_events_new (id, title, date, weight, start_minutes, duration_minutes, color)
        SELECT id, title, date, weight, start_minutes, duration_minutes, color FROM manual_events;
      DROP TABLE manual_events;
      ALTER TABLE manual_events_new RENAME TO manual_events;
    `);
  },
  // 2026-12-22: この開始日のあと、生理が来なかった月があるか。1 なら次の開始日までの長い間隔を、記録漏れとみなさず予測に使う
  async (db) => {
    await db.execAsync('ALTER TABLE period_starts ADD COLUMN skipped INTEGER NOT NULL DEFAULT 0');
  },
];

export const SCHEMA_VERSION = MIGRATIONS.length;

export async function seedDefaults(db: Database): Promise<void> {
  await db.runAsync(
    'INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)',
    'zone',
    JSON.stringify(DEFAULT_ZONE_SETTINGS),
  );
  for (const level of ['high', 'medium'] as const) {
    for (const word of DEFAULT_KEYWORDS[level]) {
      await db.runAsync('INSERT OR REPLACE INTO keywords (word, level) VALUES (?, ?)', word, level);
    }
  }
}

export async function migrate(db: Database): Promise<void> {
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  const current = row?.user_version ?? 0;
  if (current > SCHEMA_VERSION) {
    throw new Error(`Database version ${current} is newer than this app (${SCHEMA_VERSION})`);
  }
  for (let version = current; version < SCHEMA_VERSION; version++) {
    await db.withTransactionAsync(async () => {
      await MIGRATIONS[version](db);
      await db.execAsync(`PRAGMA user_version = ${version + 1}`);
    });
  }
}
