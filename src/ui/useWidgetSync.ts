import { useEffect } from 'react';
import { Platform } from 'react-native';

import { DateKey, fromDateKey, widgetEntries } from '../engine';
import type { Karenda } from './useKarenda';

/**
 * 記録や「かくす・ロック」が変わるたびに、ホーム画面のウィジェットの中身を14日ぶん渡し直す。
 * ロック中・かくすモード中は生理の言葉を出さない。
 */
export function useWidgetSync(k: Karenda, today: DateKey): void {
  const { status, starts, notes, hideMode, lockEnabled } = k;
  useEffect(() => {
    if (Platform.OS !== 'ios' || status !== 'ready') return;
    const entries = widgetEntries(starts, notes, today, { plain: hideMode || lockEnabled });
    try {
      // Expo Go にはウィジェットの部品が無いので、読めない時は何もしない
      // eslint-disable-next-line @typescript-eslint/no-require-imports -- 読み込みに失敗しても起動を止めないため、ここで読む
      const widget = require('../widgets/NextPeriodWidget').NextPeriodWidget;
      widget.updateTimeline(entries.map(({ date, text }) => ({ date: fromDateKey(date), props: text })));
    } catch {
      // ウィジェットが無くてもアプリは動く
    }
  }, [status, starts, notes, hideMode, lockEnabled, today]);
}
