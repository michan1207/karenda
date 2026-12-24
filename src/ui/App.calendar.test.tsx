import { fakeCalendar, REGULAR, returnToApp, setup } from './testApp';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { Linking } from 'react-native';
import { addManualEvent, dismissConsult, setCalendarSkipped, endPill, isHideMode, listDailyChecks, listPeriodStarts, loadState, setSkipped, startPill } from '../data';
import { MASCOT_LINES } from './mascotLines';

describe('calendar', () => {
  it('colors the zones and marks days where events clash', async () => {
    const { calendar } = await setup();
    expect(await screen.findByLabelText('10月27日（火）、生理2日目（予測）、予定と重なっています')).toBeTruthy();
    expect(screen.getByLabelText('10月20日（火）、PMSの時期（予測）')).toBeTruthy();
    expect(calendar.getEvents).toHaveBeenCalledWith('2026-09-28', '2026-11-01');
  });

  it('moves on to the new day and month when the app was left open overnight', async () => {
    let day = '2026-10-31';
    const { db } = await setup({ today: () => day });
    expect(await screen.findByText('2026年10月')).toBeTruthy();
    day = '2026-11-01';
    await returnToApp();
    expect(await screen.findByText('2026年11月')).toBeTruthy();
    await fireEvent.press(screen.getByText('生理開始日として記録'));
    await waitFor(async () => expect(await listPeriodStarts(db)).toEqual([...REGULAR, '2026-11-01']));
  });

  it('keeps the day someone picked when the date changes', async () => {
    let day = '2026-10-24';
    await setup({ today: () => day });
    await fireEvent.press(await screen.findByLabelText(/^10月20日（火）/));
    day = '2026-10-25';
    await returnToApp();
    expect(screen.getByLabelText(/^10月20日（火）/).props.accessibilityState).toMatchObject({ selected: true });
  });

  it('comes back to this month when today is recorded from another month', async () => {
    await setup();
    await screen.findByText('2026年10月');
    await fireEvent.press(screen.getByLabelText('次の月'));
    expect(await screen.findByText('2026年11月')).toBeTruthy();
    await fireEvent.press(screen.getByText('今日、生理がきた'));
    expect(await screen.findByText('2026年10月')).toBeTruthy();
  });

  it('puts the calendar and the record button above the cards', async () => {
    await setup();
    await fireEvent.press(await screen.findByLabelText('10月24日（土）、PMSの時期（予測）'));
    const page = JSON.stringify(screen.toJSON());
    const at = (text: string) => {
      const i = page.indexOf(text);
      expect(i).toBeGreaterThan(-1);
      return i;
    };
    // 開いてすぐカレンダー、日を押すとすぐ下に記録のボタン。今月の要注意などはそのあと
    expect(at('10月24日（土）、PMSの時期（予測）')).toBeLessThan(at('生理開始日として記録'));
    expect(at('生理開始日として記録')).toBeLessThan(at('この日に予定を入れる'));
    expect(at('この日に予定を入れる')).toBeLessThan(at('の要注意'));
  });

  it('sums up clashes with events put in this app when the phone calendar is not used', async () => {
    const calendar = fakeCalendar(false);
    await setup({
      calendar,
      prepare: async (db) => {
        await setCalendarSkipped(db, true);
        await addManualEvent(db, { title: '発表', date: '2026-10-26', weight: 'heavy', color: 'orange' });
      },
    });
    expect(await screen.findByText('今月の要注意 1件')).toBeTruthy();
  });

  it('shows the events and advice for a tapped day', async () => {
    await setup();
    await fireEvent.press(await screen.findByLabelText('10月27日（火）、生理2日目（予測）、予定と重なっています'));
    expect(screen.getByText('福岡出張')).toBeTruthy();
    expect(screen.getByText(/生理2日目と重なる見込みです/)).toBeTruthy();
    // お知らせの一覧と同じ A/B をカレンダーでも出す
    expect(screen.getByText('A 要注意')).toBeTruthy();
    expect(screen.getByText('買い物')).toBeTruthy();
  });

  it('shows the feelings that the phase of the tapped day tends to bring, without naming illnesses', async () => {
    await setup();
    // 今日 10-24 は PMSの時期
    expect(await screen.findByText('生理前の心の変化')).toBeTruthy();
    expect(screen.getByText(/集中力や判断力が落ちる/)).toBeTruthy();
    // 病名は診断のように読めるので出さない。相談先だけ案内する
    expect(screen.queryByText(/PMDD|双極性障害|病名/)).toBeNull();
    expect(screen.getByText(/婦人科/)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('10月27日（火）、生理2日目（予測）、予定と重なっています'));
    expect(screen.getByText('生理中の心の変化')).toBeTruthy();
    expect(screen.queryByText(/月経困難症|うつ状態/)).toBeNull();
    await fireEvent.press(screen.getByLabelText('10月1日（木）'));
    expect(screen.getByText('生理のあとの心の変化')).toBeTruthy();
    expect(screen.queryByText(/貧血|自律神経失調/)).toBeNull();
    await fireEvent.press(screen.getByLabelText('10月5日（月）'));
    expect(screen.queryByText(/の心の変化$/)).toBeNull();
  });

  it('lets Mia say something different each day in every phase, with a next step', async () => {
    await setup();
    await screen.findByText(/^そろそろPMSのころかな。/);
    const phases = [
      ['そろそろPMSのころかな。', ['10月18日（日）', '10月19日（月）', '10月20日（火）', '10月21日（水）']],
      ['生理のころかな。', ['10月25日（日）', '10月26日（月）', '10月27日（火）', '10月28日（水）']],
      ['生理あけのころかな。', ['10月1日（木）', '10月2日（金）', '10月3日（土）', '10月4日（日）']],
      ['おだやかなころかな。', ['10月5日（月）', '10月6日（火）', '10月7日（水）', '10月8日（木）']],
    ] as const;
    for (const [lead, days] of phases) {
      const said = new Set<string>();
      for (const day of days) {
        await fireEvent.press(screen.getByLabelText(new RegExp(`^${day}`)));
        said.add(screen.getByText(new RegExp(`^${lead}`)).props.children as string);
      }
      expect(said.size).toBe(4);
    }
  });

  // 仕様 F18: ミアは段取り係。なぐさめだけの言葉は言わず、提案か問いかけにする
  it.each(Object.entries(MASCOT_LINES))('has Mia suggest or ask in the %s phase, never only comfort', (_, { lines }) => {
    for (const line of lines) {
      expect(line).not.toMatch(/無理しないで|つらいね|つらいよね|休んでね|過ごしてね|がんばってるね/);
      expect(line).toMatch(/(ね|？|よ|大丈夫|かも)$/);
      // 「しよっ」「しちゃお」のような縮めた言い方はしない
      expect(line).not.toMatch(/(っ|しよ|ちゃお|とこ|みよ)$/);
      // ひと目で読める短さにする
      expect(line.length).toBeLessThanOrEqual(18);
    }
  });

  it('can hide everything about periods, leaving a plain calendar of events', async () => {
    const { db } = await setup();
    await screen.findByText(/^そろそろPMSのころかな。/);
    await fireEvent.press(screen.getByLabelText('生理の表示をかくす'));
    expect(screen.queryAllByText(/生理|PMS|予測|ころかな/)).toEqual([]);
    expect(screen.queryAllByText(/体調/)).toEqual([]);
    expect(await isHideMode(db)).toBe(true);
    // 予定は今までどおり見られるが、重なりの説明は出さない
    await fireEvent.press(screen.getByLabelText('10月27日（火）'));
    expect(screen.getByText('福岡出張')).toBeTruthy();
    expect(screen.queryAllByText(/生理|PMS|重なる/)).toEqual([]);

    await fireEvent.press(screen.getByLabelText('生理の表示をもとに戻す'));
    expect(screen.getAllByText(/生理/).length).toBeGreaterThan(0);
    expect(await isHideMode(db)).toBe(false);
  });

  it('sums up the month at the top, and opens the day or the alerts from it', async () => {
    await setup();
    expect(await screen.findByText('今月の要注意 1件')).toBeTruthy();
    expect(screen.getByText('未確認 1件')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('「福岡出張」10月27日（火） A 要注意'));
    expect(screen.getByText('福岡出張')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('次の月'));
    expect(await screen.findByText('11月の要注意 1件')).toBeTruthy();
    await fireEvent.press(screen.getByText('お知らせで対処する'));
    expect(await screen.findByText('これからのお知らせ')).toBeTruthy();
  });

  it('says when this month has no clashes, and offers next month', async () => {
    await setup({ calendar: fakeCalendar(true, []) });
    expect(await screen.findByText('今月、重なる予定はありません')).toBeTruthy();
    await fireEvent.press(screen.getByText('来月を見る'));
    expect(await screen.findByText('2026年11月')).toBeTruthy();
  });

  it('shows the predicted window and how sure it is on predicted days', async () => {
    await setup();
    // 28日ずつの3周期 → 10/26 ごろ±1日
    expect(await screen.findByText('次の生理は10/25〜10/27ごろ（確信度：中）')).toBeTruthy();
    expect(screen.getByText('直近3周期のばらつきから計算した目安です。')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText(/^10月25日（日）、生理の時期（予測）/));
    expect(screen.getByText('次の生理は10/25〜10/27ごろ（確信度：中）')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('10月5日（月）'));
    expect(screen.queryByText(/次の生理は/)).toBeNull();
  });

  it('shows how often predictions came close on period days, and what the PMS days are based on', async () => {
    await setup();
    await fireEvent.press(await screen.findByLabelText(/^10月25日（日）、生理の時期（予測）/));
    // 4回の開始日だと、比べられるのは後ろの3回
    expect(screen.getByText('記録した開始日で試すと、直近3回のうち3回が1日以内でした（平均のずれ0.0日）。')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText(/^10月20日（火）、PMSの時期（予測）/));
    expect(screen.queryByText(/平均のずれ/)).toBeNull();
    expect(screen.getByText(/今は0／6周期分/)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('10月5日（月）'));
    expect(screen.queryByText(/周期分/)).toBeNull();
  });

  it('lets the user move the start of PMS from a PMS day, and keeps the control when the day drops out of PMS', async () => {
    await setup();
    // 次の生理は 10/26 ごろ。10/20 は6日前なので、5日前からにするとPMSから外れる
    await fireEvent.press(await screen.findByLabelText(/^10月20日（火）、PMSの時期（予測）/));
    await fireEvent.press(screen.getByText('PMSの始まりがずれている時は'));
    expect(screen.getByText('7日前')).toBeTruthy();
    expect(screen.queryByText(/自分で決めた日数/)).toBeNull();
    const less = 'PMSの始まり（予定日の何日前から）を減らす';
    await fireEvent.press(screen.getByLabelText(less));
    expect(await screen.findByText('6日前')).toBeTruthy();
    expect(screen.getByText(/自分で決めた日数なので/)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText(less));
    expect(await screen.findByText('5日前')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText(less));
    expect(await screen.findByText('4日前')).toBeTruthy();
    expect(await screen.findByLabelText('10月20日（火）')).toBeTruthy();
    // 別の日へ移ると閉じる
    await fireEvent.press(screen.getByLabelText('10月5日（月）'));
    expect(screen.queryByText('4日前')).toBeNull();
    expect(screen.queryByText('PMSの始まりがずれている時は')).toBeNull();
  });

  it('keeps quiet about past predictions while there are too few to compare', async () => {
    await setup({ starts: ['2026-09-28'] });
    await fireEvent.press(await screen.findByLabelText(/^10月26日（月）、生理の時期（予測）|^10月26日（月）、生理1日目（予測）/));
    expect(screen.queryByText(/1日以内でした/)).toBeNull();
  });

  it('says a prediction from too few records is an assumption', async () => {
    await setup({ starts: ['2026-09-28'] });
    expect(await screen.findByText('次の生理は10/24〜10/28ごろ（確信度：低）')).toBeTruthy();
    expect(screen.getByText('記録がまだ少ないため、28日周期を仮定した目安です。')).toBeTruthy();
  });

  it('records today with one press at the top, and hides the button during the period', async () => {
    const { db } = await setup({ starts: REGULAR });
    await fireEvent.press(await screen.findByText('今日、生理がきた'));
    await waitFor(async () => expect(await listPeriodStarts(db)).toEqual([...REGULAR, '2026-10-24']));
    await waitFor(() => expect(screen.queryByText('今日、生理がきた')).toBeNull());
    // 押し間違えても、開いている今日の詳細からすぐ消せる
    expect(screen.getByText('この日の記録を消す')).toBeTruthy();
  });

  it('shows the next period and the coming clashes right where the record was made, and opens the first one', async () => {
    await setup({ starts: REGULAR });
    await fireEvent.press(await screen.findByText('今日、生理がきた'));
    // 数えるのは、記録し直した予測で重なる予定
    const note = await screen.findByText(/^10月24日（土）からの生理を記録しました。 次の生理は11\/\d+〜11\/\d+ごろ（確信度：.） この先30日で気をつけたい予定は\d件です（.+「.+」/);
    expect(note).toBeTruthy();
    await fireEvent.press(screen.getByText(/の予定を見る$/));
    expect(await screen.findByText(/^1[01]月\d+日（.）$/)).toBeTruthy();
    expect(screen.getByText(/^(福岡出張|企画プレゼン)$/)).toBeTruthy();
  });

  it('says so when nothing clashes after recording a picked day, and drops the note with the record', async () => {
    await setup({ starts: REGULAR, calendar: fakeCalendar(true, []) });
    await fireEvent.press(await screen.findByLabelText(/^10月20日（火）/));
    await fireEvent.press(screen.getByText('生理開始日として記録'));
    expect(await screen.findByText(/この先30日で、重なる予定はありません。$/)).toBeTruthy();
    await fireEvent.press(screen.getByText('この日の記録を消す'));
    await fireEvent.press(screen.getByText('記録を消す'));
    await waitFor(() => expect(screen.queryByText(/からの生理を記録しました/)).toBeNull());
  });

  it('does not offer the one-press record within 14 days of the last start', async () => {
    await setup({ starts: [...REGULAR, '2026-10-19'] });
    await screen.findByText('この日に予定を入れる');
    expect(screen.queryByText('今日、生理がきた')).toBeNull();
  });

  it('records and removes a past start date picked on the calendar', async () => {
    const { db } = await setup({ starts: [] });
    expect(await screen.findByText(/生理が始まった日を選んで記録すると/)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('10月20日（火）'));
    await fireEvent.press(screen.getByText('生理開始日として記録'));
    expect(await screen.findByText(/28日周期を仮定した仮の予測/)).toBeTruthy();
    expect(await listPeriodStarts(db)).toEqual(['2026-10-20']);
    await fireEvent.press(screen.getByText('この日の記録を消す'));
    expect(screen.getByText('10月20日（火）の記録を消します。予測も変わります。')).toBeTruthy();
    await fireEvent.press(screen.getByText('やめる'));
    expect(await listPeriodStarts(db)).toEqual(['2026-10-20']);
    await fireEvent.press(screen.getByText('この日の記録を消す'));
    await fireEvent.press(screen.getByText('記録を消す'));
    expect(await screen.findByText('生理開始日として記録')).toBeTruthy();
    expect(await listPeriodStarts(db)).toEqual([]);
  });

  it('picks the day the period ended from the start day, by date', async () => {
    const { db } = await setup({ starts: [...REGULAR, '2026-10-19'] });
    await fireEvent.press(await screen.findByLabelText(/^10月19日（月）/));
    await fireEvent.changeText(screen.getByLabelText('生理が終わった日'), '2026-10-23');
    await fireEvent.press(screen.getByText('終わった日として記録'));
    expect(await screen.findByText('終わった日を変える')).toBeTruthy();
    expect((await loadState(db)).ends).toEqual(new Map([['2026-10-19', '2026-10-23']]));
  });

  it('says the end day can be picked from tomorrow when the period started today', async () => {
    await setup({ starts: [...REGULAR, '2026-10-24'] });
    await fireEvent.press(await screen.findByLabelText(/^10月24日（土）/));
    expect(screen.getByText('生理が終わった日は、明日から、ここで日付を選んで記録できます。')).toBeTruthy();
    expect(screen.queryByLabelText('生理が終わった日')).toBeNull();
  });

  it('records the day the period ended, colors the days up to it, and removes it', async () => {
    const { db } = await setup({ starts: [...REGULAR, '2026-10-19'] });
    await fireEvent.press(await screen.findByLabelText(/^10月23日（金）/));
    await fireEvent.press(screen.getByText('生理の終わりとして記録'));
    expect(await screen.findByLabelText(/^10月23日（金）、生理5日目/)).toBeTruthy();
    expect((await loadState(db)).ends).toEqual(new Map([['2026-10-19', '2026-10-23']]));
    await fireEvent.press(screen.getByText('終わりの日の記録を消す'));
    expect(await screen.findByText('生理の終わりとして記録')).toBeTruthy();
    expect((await loadState(db)).ends).toEqual(new Map());
  });

  it('hides the shift mark from people who never used the shift medicine', async () => {
    await setup({ starts: [...REGULAR, '2026-10-19'] });
    await fireEvent.press(await screen.findByLabelText(/^10月19日（月）/));
    expect(await screen.findByText('この日の記録を消す')).toBeTruthy();
    expect(screen.queryByText('薬でずらした生理にする')).toBeNull();
  });

  it('marks a recorded start as shifted with medicine, and takes the mark off', async () => {
    const { db } = await setup({
      starts: [...REGULAR, '2026-10-19'],
      prepare: async (db) => {
        await startPill(db, '2026-01-01', 'shift');
        await endPill(db, '2026-01-01', '2026-01-10', 'shift');
      },
    });
    await fireEvent.press(await screen.findByLabelText(/^10月19日（月）/));
    await fireEvent.press(screen.getByText('薬でずらした生理にする'));
    expect(await screen.findByText(/薬で時期をずらした生理です/)).toBeTruthy();
    expect((await loadState(db)).notes.shifted).toEqual(new Set(['2026-10-19']));
    await fireEvent.press(screen.getByText('ずらした印を外す'));
    expect(await screen.findByText('薬でずらした生理にする')).toBeTruthy();
    expect((await loadState(db)).notes.shifted).toEqual(new Set());
  });

  it('says a period after the shift medicine is left out, without a mark to set', async () => {
    await setup({
      starts: [...REGULAR, '2026-10-19'],
      prepare: async (db) => {
        await startPill(db, '2026-10-01', 'shift');
        await endPill(db, '2026-10-01', '2026-10-15', 'shift');
      },
    });
    await fireEvent.press(await screen.findByLabelText(/^10月19日（月）/));
    expect(await screen.findByText(/月経移動の薬のあとの生理です/)).toBeTruthy();
    expect(screen.queryByText('薬でずらした生理にする')).toBeNull();
  });

  it('draws a line on the days the pill or the shift medicine was taken, up to today, and explains it', async () => {
    await setup({
      prepare: async (db) => {
        await startPill(db, '2026-10-20');
        await startPill(db, '2026-10-05', 'shift');
        await endPill(db, '2026-10-05', '2026-10-07', 'shift');
      },
    });
    expect(await screen.findByLabelText(/^10月24日（土）.*ピルを飲んでいた日/)).toBeTruthy();
    expect(screen.getByLabelText(/^10月6日（火）.*月経移動の薬を飲んでいた日/)).toBeTruthy();
    expect(screen.getByLabelText(/^10月8日（木）/).props.accessibilityLabel).not.toMatch(/薬/);
    // 今日（10-24）より先は、飲んでいる途中でも線を引かない
    expect(screen.getByLabelText(/^10月25日（日）/).props.accessibilityLabel).not.toMatch(/ピル/);
    expect(screen.getByText('ピルを飲んでいた日')).toBeTruthy();
    expect(screen.getByText('月経移動の薬を飲んでいた日')).toBeTruthy();
  });

  it('asks about yesterday once when opened, with symptoms to pick, and stops asking after an answer', async () => {
    const { db } = await setup();
    expect(await screen.findByText('昨日（10月23日（金））の体調は？')).toBeTruthy();
    await fireEvent.press(screen.getByText('ふつう'));
    await fireEvent.press(screen.getByText('頭痛'));
    await fireEvent.press(screen.getByText('眠気'));
    await fireEvent.press(screen.getByText('記録する'));
    await waitFor(() => expect(screen.queryByText(/の体調は？/)).toBeNull());
    expect(await listDailyChecks(db)).toEqual([{ date: '2026-10-23', answer: 'normal', symptoms: ['headache', 'sleepy'] }]);
  });

  it('stops asking about yesterday after "答えない"', async () => {
    const { db } = await setup();
    await fireEvent.press(await screen.findByText('答えない'));
    await waitFor(() => expect(screen.queryByText(/の体調は？/)).toBeNull());
    expect(await listDailyChecks(db)).toEqual([{ date: '2026-10-23', answer: null, symptoms: [] }]);
  });

  it('records and fixes the condition of a past day picked on the calendar', async () => {
    const { db } = await setup();
    await fireEvent.press(await screen.findByText('答えない'));
    await fireEvent.press(await screen.findByLabelText(/^10月20日（火）/));
    await fireEvent.press(screen.getByText('この日の体調を記録'));
    await fireEvent.press(screen.getByText('きつかった'));
    await fireEvent.press(screen.getByText('おなかの痛み'));
    await fireEvent.press(screen.getByText('記録する'));
    expect(await screen.findByText('体調：きつかった・おなかの痛み')).toBeTruthy();
    await fireEvent.press(screen.getByText('この日の体調を直す'));
    await fireEvent.press(screen.getByText('元気だった'));
    await fireEvent.press(screen.getByText('おなかの痛み'));
    await fireEvent.press(screen.getByText('記録する'));
    expect(await screen.findByText('体調：元気だった')).toBeTruthy();
    expect((await listDailyChecks(db)).find((c) => c.date === '2026-10-20')).toEqual({ date: '2026-10-20', answer: 'easy', symptoms: [] });
    await fireEvent.press(screen.getByLabelText('10月30日（金）'));
    expect(screen.queryByText('この日の体調を記録')).toBeNull();
  });

  it('asks for a review once, right after the third recorded start', async () => {
    const { askReview } = await setup({ starts: ['2026-08-31', '2026-09-28'] });
    await fireEvent.press(await screen.findByLabelText(/^10月20日（火）/));
    await fireEvent.press(screen.getByText('生理開始日として記録'));
    expect(await screen.findByText('この日の記録を消す')).toBeTruthy();
    expect(askReview).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByText('この日の記録を消す'));
    await fireEvent.press(screen.getByText('記録を消す'));
    await fireEvent.press(await screen.findByText('生理開始日として記録'));
    expect(await screen.findByText('この日の記録を消す')).toBeTruthy();
    expect(askReview).toHaveBeenCalledTimes(1);
  });

  it('does not offer to record a future date', async () => {
    await setup();
    await fireEvent.press(await screen.findByLabelText('10月30日（金）'));
    expect(screen.queryByText('生理開始日として記録')).toBeNull();
  });

  it('explains a denied calendar and links to Settings, still showing zones', async () => {
    const openSettings = jest.spyOn(Linking, 'openSettings').mockResolvedValue();
    const calendar = fakeCalendar(false);
    await setup({ calendar });
    expect(await screen.findByText(/カレンダーへのアクセスが許可されていない/)).toBeTruthy();
    await fireEvent.press(screen.getByText('設定アプリで許可する'));
    expect(openSettings).toHaveBeenCalled();
    expect(calendar.getEvents).not.toHaveBeenCalled();
    expect(screen.getByLabelText('10月26日（月）、生理1日目（予測）')).toBeTruthy();
  });

  it('says so when saving fails, and the message can be closed', async () => {
    await setup({
      calendar: fakeCalendar(false),
      prepare: async (db) => {
        const run = db.runAsync;
        db.runAsync = async (source, ...params) => {
          if (source.startsWith('INSERT INTO manual_events')) throw new Error('disk full');
          return run(source, ...params);
        };
      },
    });
    await fireEvent.press(await screen.findByLabelText('10月27日（火）、生理2日目（予測）'));
    await fireEvent.press(screen.getByText('この日に予定を入れる'));
    await fireEvent.changeText(screen.getByLabelText('10月27日（火）に入れる予定の名前'), '発表');
    await fireEvent.press(screen.getByText('入れる'));
    expect(await screen.findByText('保存できませんでした。もう一度お試しください。')).toBeTruthy();
    await fireEvent.press(screen.getByText('閉じる'));
    expect(screen.queryByText('保存できませんでした。もう一度お試しください。')).toBeNull();
  });

  it('starts the next event with "おまかせ" again, and says when the end time will not be kept', async () => {
    const { db } = await setup();
    const note = '終了が開始より後ではないので、開始の時刻だけを残します。';
    await fireEvent.press(await screen.findByText('この日に予定を入れる'));
    await fireEvent.changeText(screen.getByPlaceholderText('予定の名前'), '夜行バス');
    await fireEvent.press(screen.getByText('重い予定'));
    await fireEvent(screen.getByLabelText('時間を入れる'), 'valueChange', true);
    await fireEvent.changeText(screen.getByLabelText('開始'), '22:00');
    expect(screen.queryByText(note)).toBeNull();
    await fireEvent.changeText(screen.getByLabelText('終了'), '06:00');
    expect(screen.getByText(note)).toBeTruthy();
    await fireEvent.press(screen.getByText('入れる'));
    await fireEvent.press(await screen.findByText('この日に予定を入れる'));
    expect(screen.getByText('設定の「重い予定を見分ける言葉」で決めます。')).toBeTruthy();
    const [saved] = (await loadState(db)).manualEvents;
    expect(saved).toMatchObject({ weight: 'heavy', startMinutes: 1320 });
    expect(saved.durationMinutes).toBeUndefined();
  });

  it('lets the user put an event in this app only, and alerts on it without calendar access', async () => {
    const calendar = fakeCalendar(false);
    const { db } = await setup({ calendar });
    await fireEvent.press(await screen.findByLabelText('10月27日（火）、生理2日目（予測）'));
    expect(screen.queryByText(/カレンダーは使っていません/)).toBeNull();
    await fireEvent.press(screen.getByText('この日に予定を入れる'));
    await fireEvent.changeText(screen.getByLabelText('10月27日（火）に入れる予定の名前'), '発表');
    await fireEvent(screen.getByLabelText('時間を入れる'), 'valueChange', true);
    await fireEvent.changeText(screen.getByLabelText('開始'), '14:00');
    await fireEvent.changeText(screen.getByLabelText('終了'), '15:30');
    await fireEvent.press(screen.getByLabelText('色をみどりにする'));
    await fireEvent.press(screen.getByText('入れる'));
    expect(await screen.findByText('このアプリだけ')).toBeTruthy();
    expect(screen.getByText('重い予定・14:00〜15:30')).toBeTruthy();
    expect(await screen.findByText('お知らせ（1）')).toBeTruthy();
    expect(calendar.getEvents).not.toHaveBeenCalled();
    expect((await loadState(db)).manualEvents).toMatchObject([{ title: '発表', color: 'green', startMinutes: 840, durationMinutes: 90 }]);

    await fireEvent.press(screen.getByText('「発表」を消す'));
    expect(screen.getByText('「発表」を消します。元に戻せません。')).toBeTruthy();
    await fireEvent.press(screen.getByText('やめる'));
    expect((await loadState(db)).manualEvents).toHaveLength(1);
    await fireEvent.press(screen.getByText('「発表」を消す'));
    await fireEvent.press(screen.getByText('予定を消す'));
    await waitFor(() => expect(screen.queryByText('このアプリだけ')).toBeNull());
    expect((await loadState(db)).manualEvents).toEqual([]);
  });

  it('closes the form without keeping what was typed when cancelled', async () => {
    const { db } = await setup({ calendar: fakeCalendar(false) });
    await fireEvent.press(await screen.findByLabelText('10月14日（水）'));
    await fireEvent.press(screen.getByText('この日に予定を入れる'));
    await fireEvent.changeText(screen.getByLabelText('10月14日（水）に入れる予定の名前'), '会議');
    await fireEvent.press(screen.getByText('やめる'));
    expect(screen.queryByLabelText('10月14日（水）に入れる予定の名前')).toBeNull();
    expect((await loadState(db)).manualEvents).toEqual([]);
    await fireEvent.press(screen.getByText('この日に予定を入れる'));
    expect(screen.getByLabelText('10月14日（水）に入れる予定の名前').props.value).toBe('');
  });

  it('judges an event put in this app with the words in the settings, and follows them when they change', async () => {
    await setup({ calendar: fakeCalendar(false) });
    await fireEvent.press(await screen.findByLabelText('10月27日（火）、生理2日目（予測）'));
    await fireEvent.press(screen.getByText('この日に予定を入れる'));
    await fireEvent.changeText(screen.getByLabelText('10月27日（火）に入れる予定の名前'), 'ヨガ');
    // 重さは選ばない（おまかせ）。今の言葉では重くない
    expect(screen.getByText('設定の「重い予定を見分ける言葉」で決めます。今は「軽い予定」です。')).toBeTruthy();
    await fireEvent.press(screen.getByText('入れる'));
    expect(await screen.findByText('軽い予定')).toBeTruthy();
    expect(screen.queryByText(/^お知らせ（/)).toBeNull();

    await fireEvent.press(screen.getByRole('tab', { name: '設定' }));
    await fireEvent.press(await screen.findByText('すべての設定を見る（ピル・予測など）'));
    await fireEvent.changeText(screen.getByLabelText('重い予定に言葉を追加'), 'ヨガ');
    await fireEvent.press(screen.getByLabelText('重い予定に追加'));
    await screen.findByLabelText('「ヨガ」を重い予定から外す');

    await fireEvent.press(screen.getByRole('tab', { name: 'カレンダー' }));
    await fireEvent.press(await screen.findByLabelText(/^10月27日（火）、生理2日目（予測）、予定と重なっています/));
    expect(await screen.findByText('重い予定')).toBeTruthy();
    expect(await screen.findByText('お知らせ（1）')).toBeTruthy();
  });

  it('shows the color of an event put in this app on the day, and reuses it for the same name', async () => {
    await setup({ calendar: fakeCalendar(false) });
    await fireEvent.press(await screen.findByLabelText('10月14日（水）'));
    await fireEvent.press(screen.getByText('この日に予定を入れる'));
    await fireEvent.changeText(screen.getByLabelText('10月14日（水）に入れる予定の名前'), '会議');
    await fireEvent.press(screen.getByText('ふつうの予定'));
    await fireEvent.press(screen.getByLabelText('色をむらさきにする'));
    await fireEvent.press(screen.getByText('入れる'));
    expect(await screen.findByLabelText('10月14日（水）、このアプリの予定あり')).toBeTruthy();

    await fireEvent.press(screen.getByLabelText('10月15日（木）'));
    await fireEvent.press(screen.getByText('この日に予定を入れる'));
    expect(screen.getByLabelText('色をあおにする').props.accessibilityState.selected).toBe(true);
    await fireEvent.changeText(screen.getByLabelText('10月15日（木）に入れる予定の名前'), '会議');
    expect(screen.getByLabelText('色をむらさきにする').props.accessibilityState.selected).toBe(true);
  });

  it('moves between months and loads that month', async () => {
    const { calendar } = await setup();
    await screen.findByText('2026年10月');
    await fireEvent.press(screen.getByLabelText('次の月'));
    expect(screen.getByText('2026年11月')).toBeTruthy();
    expect(calendar.getEvents).toHaveBeenLastCalledWith('2026-10-26', '2026-12-06');
  });
});

describe('records that look irregular', () => {
  // 間隔 28・60・28・10日。60日と10日は予測に使わない
  const IRREGULAR = ['2026-05-01', '2026-05-29', '2026-07-28', '2026-08-25', '2026-09-04'];
  const CONSULT = /婦人科に相談するという目安もあります。判断は医師にご相談ください。/;

  it('shows a neutral card on the calendar until it is closed for the month', async () => {
    const { db } = await setup({ starts: IRREGULAR });
    expect(await screen.findByText(CONSULT)).toBeTruthy();
    expect(screen.getByText(/15日より短い・45日より長い間隔が何度かあります。/)).toBeTruthy();
    await fireEvent.press(screen.getByText('今月はもう出さない'));
    await waitFor(() => expect(screen.queryByText(CONSULT)).toBeNull());
    expect((await loadState(db)).consultDismissed).toBe('2026-10');
  });

  it('shows the card again in a later month, but not in hide mode', async () => {
    await setup({ starts: IRREGULAR, prepare: (db) => dismissConsult(db, '2026-09') });
    expect(await screen.findByText(CONSULT)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('生理の表示をかくす'));
    await waitFor(() => expect(screen.queryByText(CONSULT)).toBeNull());
  });

  it('lists the intervals left out of the prediction, while keeping the records', async () => {
    await setup({ starts: IRREGULAR });
    await fireEvent.press(await screen.findByText('設定'));
    await fireEvent.press(screen.getByText('すべての設定を見る（ピル・予測など）'));
    expect(screen.getByText('予測から外した周期')).toBeTruthy();
    expect(screen.getByText(/2件を予測の計算から外しました（間隔が長すぎる／間隔が短すぎる）/)).toBeTruthy();
    expect(screen.getByText(/^外すのは、15日より短い・45日より長い間隔（記録の抜けや重なりかもしれません）/)).toBeTruthy();
    expect(screen.getByText('2026年5月29日〜2026年7月28日　60日（間隔が長すぎる）')).toBeTruthy();
    expect(screen.getByText('2026年8月25日〜2026年9月4日　10日（間隔が短すぎる）')).toBeTruthy();
    expect(screen.getByText('2026年9月4日〜')).toBeTruthy();
  });

  it('takes a month without a period into the prediction from settings, and takes the mark off', async () => {
    const { db } = await setup({ starts: IRREGULAR });
    await fireEvent.press(await screen.findByText('設定'));
    await fireEvent.press(screen.getByText('すべての設定を見る（ピル・予測など）'));
    // 短すぎる間隔には出さないので、ボタンは1つだけ
    await fireEvent.press(screen.getByText('この間、生理は来なかった'));
    expect(await screen.findByText('2026年5月29日〜2026年7月28日　60日')).toBeTruthy();
    expect(screen.getByText('✓「生理は来なかった」と記録済みです。1回ぶんあいたものとして予測しています。')).toBeTruthy();
    expect(screen.getByText(/1件を予測の計算から外しました（間隔が短すぎる）/)).toBeTruthy();
    expect((await loadState(db)).notes.skipped).toEqual(new Set(['2026-05-29']));
    await fireEvent.press(screen.getByText('来なかった印を外す'));
    expect(await screen.findByText('2026年5月29日〜2026年7月28日　60日（間隔が長すぎる）')).toBeTruthy();
  });

  it('says a month without a period on the pill is not used now that the pill is stopped', async () => {
    await setup({
      starts: IRREGULAR,
      prepare: async (db) => {
        await startPill(db, '2026-05-20');
        await endPill(db, '2026-05-20', '2026-08-01');
        await setSkipped(db, '2026-05-29', true);
      },
    });
    await fireEvent.press(await screen.findByText('設定'));
    await fireEvent.press(screen.getByText('すべての設定を見る（ピル・予測など）'));
    expect(await screen.findByText(/今の予測には使っていません/)).toBeTruthy();
    expect(screen.queryByText(/1回ぶんあいたものとして予測/)).toBeNull();
  });

  it('shows the coming period, not the one before, on the first day of a PMS band when the cycles vary a lot', async () => {
    // 20日と40日の交互: 平均30日、幅は前後10日。11/22 は 12/9 の生理のPMSだが、近いのは 11/9 のほう
    await setup({ starts: ['2026-06-12', '2026-07-02', '2026-08-11', '2026-08-31', '2026-10-10'] });
    await fireEvent.press(await screen.findByLabelText('次の月'));
    await fireEvent.press(screen.getByLabelText(/^11月22日（日）/));
    expect(screen.getByText('次の生理は11/29〜12/19ごろ（確信度：低）')).toBeTruthy();
  });

  it('records on the calendar that no period has come since the last one', async () => {
    // 今日は 2026-10-24。前の開始日から54日
    const { db } = await setup({ starts: ['2026-08-31'] });
    expect(await screen.findByText(/8月31日（月）から54日、生理の記録がありません/)).toBeTruthy();
    await fireEvent.press(screen.getByText('この間、生理は来なかった'));
    expect(await screen.findByText('8月31日（月）〜今日　✓「生理は来なかった」と記録済みです。1回ぶんあいたものとして予測しています。')).toBeTruthy();
    expect((await loadState(db)).notes.skipped).toEqual(new Set(['2026-08-31']));
    await fireEvent.press(screen.getByLabelText('生理の表示をかくす'));
    await waitFor(() => expect(screen.queryByText('来なかった印を外す')).toBeNull());
  });

  it('does not offer to end a period inside a gap marked as a month without one', async () => {
    // 10/10 は前の開始日から41日目。終わりの日として選べる日でも、来なかった印をつけたら出さない
    await setup({ starts: ['2026-08-31'] });
    await fireEvent.press(await screen.findByLabelText(/^10月10日（土）/));
    expect(screen.getByText('生理の終わりとして記録')).toBeTruthy();
    await fireEvent.press(screen.getByText('この間、生理は来なかった'));
    expect(await screen.findByText('来なかった印を外す')).toBeTruthy();
    expect(screen.queryByText('生理の終わりとして記録')).toBeNull();
  });

  it('has no such section when nothing was left out', async () => {
    await setup();
    await fireEvent.press(await screen.findByText('設定'));
    expect(screen.queryByText('予測から外した周期')).toBeNull();
  });
});
