import { CalendarEvent, CyclePrediction, DateKey, fromDateKey, Grade, PredictedPeriod, Risk, ZoneDay } from '../engine';

export const WEEKDAYS = ['月', '火', '水', '木', '金', '土', '日'];

export function dayTitle(day: DateKey): string {
  const date = fromDateKey(day);
  return `${date.getMonth() + 1}月${date.getDate()}日（${WEEKDAYS[(date.getDay() + 6) % 7]}）`;
}

export function fullDate(day: DateKey): string {
  const date = fromDateKey(day);
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`;
}

export function zoneLabel(zone: ZoneDay | undefined): string {
  if (!zone) return '通常';
  if (zone.zone === 'pms') return 'PMSの時期（予測）';
  const name = zone.periodDay ? `生理${zone.periodDay}日目` : '生理の時期';
  return zone.predicted ? `${name}（予測）` : name;
}

export const gradeLabel = (grade: Exclude<Grade, 'C'>) => (grade === 'A' ? 'A 要注意' : 'B 注意');

/** 予定の重さの呼び方。設定の言葉と同じ「重い予定」「ふつうの予定」にそろえる */
export const riskLabel = (risk: Risk) => (risk === 'high' ? '重い予定' : risk === 'medium' ? 'ふつうの予定' : '軽い予定');

export const titleOf = (title: string) => title || '（タイトルなし）';

const CONFIDENCE = { high: '高', medium: '中', low: '低' } as const;

/** 0時からの分を「9:05」の形に */
export const clock = (minutes: number) => `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`;

/** 時刻のある予定の「10:00〜11:30」。時刻が無ければ null */
export function timeRange({ startMinutes, durationMinutes }: CalendarEvent): string | null {
  if (startMinutes === undefined) return null;
  return `${clock(startMinutes)}〜${durationMinutes ? clock(Math.min(startMinutes + durationMinutes, 24 * 60)) : ''}`;
}

export const shortDate = (day: DateKey) => {
  const date = fromDateKey(day);
  return `${date.getMonth() + 1}/${date.getDate()}`;
};

/** 予測の幅と確信度、その根拠の2行。幅が広い時は言い切らず、余裕を持つよう促す */
export function predictionLines(prediction: CyclePrediction, period: PredictedPeriod): [string, string] {
  const window = `次の生理は${shortDate(period.earliest)}〜${shortDate(period.latest)}ごろ（確信度：${CONFIDENCE[prediction.confidence]}）`;
  if (prediction.provisional) return [window, '記録がまだ少ないため、28日周期を仮定した目安です。'];
  if (prediction.confidence === 'low') {
    return [window, `直近${prediction.cyclesUsed}周期のばらつきが大きく、幅が広めです。予定は余裕をもって組んでください。`];
  }
  return [window, `直近${prediction.cyclesUsed}周期のばらつきから計算した目安です。`];
}

/** 来なかった印をつけた間の説明。カレンダーと設定で同じ文にする。押すとボタンが消えて「出ない」と迷うので、記録済みと先に言う */
export const skippedLine = (used: boolean) =>
  used
    ? '✓「生理は来なかった」と記録済みです。1回ぶんあいたものとして予測しています。'
    : '✓「生理は来なかった」と記録済みです。ピルを飲んでいた時期は分けて予測するので、今の予測には使っていません。';
