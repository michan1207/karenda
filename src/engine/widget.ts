import { CycleNotes, predictCycle, predictedPeriod } from './cycle';
import { addDays, DateKey, diffDays } from './date';

/** ホーム画面のウィジェットに出す3行。見出し・大きな字・小さな字 */
export type WidgetText = { title: string; main: string; sub: string };

/** ロック中・かくすモード中は、ホーム画面に生理の言葉を出さない */
export const PLAIN_WIDGET: WidgetText = { title: 'Cocomia', main: '', sub: 'アプリを開いて見てね' };

/** 記録した開始日からこの日数のあいだは「生理のころ」と出す */
const PERIOD_DAYS = 5;

/** today から days 日ぶん、日ごとのウィジェットの文。日付が変わってもアプリを開かずに数字が進むようにする */
export function widgetEntries(
  starts: DateKey[],
  notes: CycleNotes,
  today: DateKey,
  { days = 14, plain = false }: { days?: number; plain?: boolean } = {},
): { date: DateKey; text: WidgetText }[] {
  const prediction = plain ? null : predictCycle(starts, notes);
  return Array.from({ length: days }, (_, i) => {
    const date = addDays(today, i);
    if (plain) return { date, text: PLAIN_WIDGET };
    if (!prediction) return { date, text: { title: 'Cocomia', main: '', sub: '生理が始まった日を記録してね' } };
    const sinceLast = diffDays(prediction.lastStart, date);
    if (sinceLast >= 0 && sinceLast < PERIOD_DAYS) return { date, text: { title: '今は', main: '生理のころ', sub: 'ゆっくり過ごしてね' } };
    let n = 1;
    while (predictedPeriod(prediction, n).latest < date) n++;
    const { earliest, latest } = predictedPeriod(prediction, n);
    const sub = `${monthDay(earliest)}〜${monthDay(latest)}ごろ（目安）`;
    if (date >= earliest) return { date, text: { title: '次の生理', main: 'そろそろ', sub } };
    return { date, text: { title: '次の生理まで', main: `あと${diffDays(date, earliest)}日`, sub } };
  });
}

const monthDay = (day: DateKey) => `${Number(day.slice(5, 7))}/${Number(day.slice(8, 10))}`;
