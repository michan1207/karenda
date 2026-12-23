import { Confidence, CycleNotes, CyclePrediction, isShifted, MAX_PLAUSIBLE, MIN_PLAUSIBLE, predictCycle, predictedPeriod } from './cycle';
import { DateKey, diffDays } from './date';

/** 次の生理の予測を残したもの。実際の開始日を記録したら比べる。比べたあとは書き換えない */
export type PredictionRecord = {
  /** この開始日までの記録から予測した */
  basedOn: DateKey;
  predictedStart: DateKey;
  earliest: DateKey;
  latest: DateKey;
  confidence: Confidence;
  actualStart: DateKey | null;
  absErrorDays: number | null;
};

/** 今の予測を残す。予測の幅がもう過ぎている（昔の開始日をあとから入れた時など）なら、予測したことにならないので残さない */
export function snapshotPrediction(prediction: CyclePrediction | null, today: DateKey): PredictionRecord | null {
  if (!prediction) return null;
  const { expected, earliest, latest } = predictedPeriod(prediction, 1);
  if (latest < today) return null;
  return {
    basedOn: prediction.lastStart,
    predictedStart: expected,
    earliest,
    latest,
    confidence: prediction.confidence,
    actualStart: null,
    absErrorDays: null,
  };
}

/** 実際の開始日と比べる。前の開始日との間が15〜45日でなければ、記録漏れなどとみなして比べない（null） */
export function evaluatePrediction(record: PredictionRecord, actualStart: DateKey): PredictionRecord | null {
  const gap = diffDays(record.basedOn, actualStart);
  if (gap < MIN_PLAUSIBLE || gap > MAX_PLAUSIBLE) return null;
  return { ...record, actualStart, absErrorDays: Math.abs(diffDays(record.predictedStart, actualStart)) };
}

/** 成績に使う直近の回数 */
export const REPORT_CYCLES = 6;
/** これより少ないと平均などを出さない（0日と見せない） */
export const MIN_REPORT = 3;

export type AccuracyReport = {
  /** 比べた回数（直近6回まで） */
  n: number;
  meanAbsErrorDays: number | null;
  /** ±1日以内だった割合（0〜1） */
  within1DayRate: number | null;
  /** 最後に比べた回。errorDays は + なら予測より遅く、− なら早く始まった */
  latest: { predictedStart: DateKey; actualStart: DateKey; errorDays: number } | null;
  /** 本当に比べた回数が足りないので、記録した開始日で試した結果を出している */
  trial?: boolean;
};

export function buildReport(records: PredictionRecord[]): AccuracyReport {
  const recent = records
    .filter((record) => record.actualStart)
    .sort((a, b) => a.basedOn.localeCompare(b.basedOn))
    .slice(-REPORT_CYCLES);
  const n = recent.length;
  const last = recent.at(-1);
  const latest = last
    ? { predictedStart: last.predictedStart, actualStart: last.actualStart!, errorDays: diffDays(last.predictedStart, last.actualStart!) }
    : null;
  if (n < MIN_REPORT) return { n, meanAbsErrorDays: null, within1DayRate: null, latest };
  const errors = recent.map((record) => record.absErrorDays!);
  return {
    n,
    meanAbsErrorDays: errors.reduce((sum, days) => sum + days, 0) / n,
    within1DayRate: errors.filter((days) => days <= 1).length / n,
    latest,
  };
}

/**
 * 記録した開始日ごとに、その前の開始日だけで予測していたらどうだったかを試す。薬でずらした生理と、来なかった月をはさんだ生理は比べない。
 * shortcut: ピルの印は今の状態（飲んでいる最中か）で予測するので、昔の時点とは違うことがある。ピルの人の試算がずれると言われたら、その時点の印で予測する
 */
export function backtestRecords(starts: DateKey[], notes: CycleNotes = {}): PredictionRecord[] {
  const sorted = [...new Set(starts)].sort();
  return sorted.slice(1).flatMap((actual, i) => {
    if (isShifted(actual, notes) || notes.skipped?.has(sorted[i])) return [];
    const prediction = predictCycle(sorted.slice(0, i + 1), notes)!;
    const { expected, earliest, latest } = predictedPeriod(prediction, 1);
    const record = { basedOn: prediction.lastStart, predictedStart: expected, earliest, latest, confidence: prediction.confidence, actualStart: null, absErrorDays: null };
    const evaluated = evaluatePrediction(record, actual);
    return evaluated ? [evaluated] : [];
  });
}

/** 本当に比べた回数が足りない間は、記録した開始日で試した結果を出す（前回のずれは本当に比べたものだけ） */
export function accuracyReport(records: PredictionRecord[], starts: DateKey[], notes: CycleNotes = {}): AccuracyReport {
  const real = buildReport(records.filter(({ basedOn }) => !notes.skipped?.has(basedOn)));
  if (real.meanAbsErrorDays !== null) return real;
  const trial = buildReport(backtestRecords(starts, notes));
  return trial.meanAbsErrorDays === null ? real : { ...trial, latest: real.latest, trial: true };
}
