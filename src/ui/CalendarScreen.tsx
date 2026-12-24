import { useMemo, useRef, useState } from 'react';
import { Linking, Pressable, ScrollView, type ScrollViewInstance, StyleSheet, View } from 'react-native';

import {
  addDays,
  alertsByDay,
  AFTER_PERIOD_DAYS,
  riskOnDay,
  computeGuard,
  ConflictAlert,
  dayToCheck,
  consultReasons,
  consultText,
  DateKey,
  EventColor,
  fromDateKey,
  gradeOf,
  monthlyDigest,
  Guard,
  isInMonth,
  longGapOn,
  monthGrid,
  comingPeriod,
  nearestPeriod,
  periodEndChoice,
  periodEndRange,
  periodPhase,
  ReviewTarget,
  shiftMonth,
  takingPill,
  onPill,
  afterShiftMedicine,
  takingShiftMedicine,
  ZoneDay,
} from '../engine';
import { DailyCheckCard, DayCheck } from './DailyCheckCard';
import { DateField } from './DateField';
import { DayCell, Legend, MedicineMark } from './DayCell';
import { AlertMark, Button, Card, Confirm, Decorations, MascotSays, Notice, PillHeading, Ribbon, Stepper, Text } from './components';
import { DigestCard } from './DigestCard';
import { accuracyLine, clashLine, dayTitle, gradeLabel, pmsBasis, predictionLines, riskLabel, shortDate, skippedLine, timeRange, titleOf, WEEKDAYS, zoneLabel } from './format';
import { ManualEventForm } from './ManualEventForm';
import { mascotLine } from './mascotLines';
import { MoodNotesCard } from './MoodNotesCard';
import { ReviewCard } from './ReviewCard';
import { radius, useColors } from './theme';
import { useEvents } from './useEvents';
import type { Karenda } from './useKarenda';

type Props = {
  k: Karenda;
  today: DateKey;
  reviews: ReviewTarget[];
  /** 今日から30日先までの、対応済みを除いたお知らせ */
  upcoming: ConflictAlert[];
  openAlerts: () => void;
};

// 隠すモードでは、生理に関わる色・言葉・印を何も出さず、予定だけのカレンダーにする
const HIDDEN: Guard = { prediction: null, zones: new Map(), alerts: [], actionsOf: () => [] };

const monthOf = (day: DateKey) => {
  const date = fromDateKey(day);
  return { year: date.getFullYear(), month: date.getMonth() + 1 };
};

const MEDICINES: MedicineMark[] = ['pill', 'shift'];

export function CalendarScreen({ k, today, reviews, upcoming, openAlerts }: Props) {
  const colors = useColors();
  const [{ year, month }, setMonth] = useState(() => monthOf(today));
  const [selected, setSelected] = useState<DateKey>(today);
  // PMSの日数を直している日。日数を減らして選んだ日がPMSから外れても、その日を見ている間は開いたままにする
  const [pmsEditDay, setPmsEditDay] = useState<DateKey | null>(null);
  const show = (day: DateKey) => {
    setSelected(day);
    setMonth(monthOf(day));
  };
  const showToday = () => show(today);
  // いま記録した日と、押したボタン（上の「今日、生理がきた」か、日の詳細か）。その場所に、次の予測と重なる予定を出す
  const [justRecorded, setJustRecorded] = useState<{ day: DateKey; from: 'top' | 'detail' } | null>(null);
  // 開いたまま日をまたいだ時、前の「今日」を選んだままなら新しい今日へ移る（昨日の日付で記録しないように）
  const [lastToday, setLastToday] = useState(today);
  if (lastToday !== today) {
    setLastToday(today);
    if (selected === lastToday) showToday();
  }

  const grid = useMemo(() => monthGrid(year, month), [year, month]);
  const { events } = useEvents(k.calendar, k.access, grid.from, grid.until, k.manualEvents, k.resumed);

  const computed = useMemo(
    () =>
      computeGuard({
        starts: k.starts,
        ends: k.ends,
        notes: k.notes,
        settings: k.settings,
        keywords: k.keywords,
        events,
        // 月初の日も「生理の終わりごろ」を判定できるよう、少し前から作る
        range: { from: addDays(grid.from, -AFTER_PERIOD_DAYS), until: grid.until },
        today,
      }),
    [k.starts, k.ends, k.notes, k.settings, k.keywords, events, grid, today],
  );
  const hidden = k.hideMode;
  const guard = hidden ? HIDDEN : computed;
  // 飲んでいる途中の期間も、今日より先の日には線を引かない（先の日はまだ飲んだ日ではない）
  const medicineOn = (day: DateKey) =>
    hidden || day > today ? undefined : MEDICINES.find((kind) => onPill(day, k.notes[kind]));
  const consult = useMemo(() => consultReasons(k.starts, k.notes), [k.starts, k.notes]);
  const thisMonth = today.slice(0, 7);

  const dayAlerts = useMemo(() => alertsByDay(guard.alerts), [guard.alerts]);

  // このアプリに入れた予定の色を、日のマスに点で出す（3つまで）
  const dotsByDay = useMemo(() => {
    const map = new Map<DateKey, EventColor[]>();
    for (const event of events) if (event.color) map.set(event.start, [...(map.get(event.start) ?? []), event.color].slice(0, 3));
    return map;
  }, [events]);

  const goMonth = (delta: number) => setMonth(shiftMonth(year, month, delta));
  const selectedEvents = events.filter((event) => event.start <= selected && event.end >= selected);
  // 同じ名前で続く予定はまとめて1件のお知らせになるので、元の予定のどれからでも引けるようにする
  const alertFor = (eventId: string) =>
    guard.alerts.find((alert) => (alert.event.memberIds ?? [alert.eventId]).includes(eventId));
  const isRecorded = k.starts.includes(selected);
  const usedShift = (k.notes.shift?.length ?? 0) > 0 || (k.notes.shifted?.size ?? 0) > 0;
  // 開いてすぐ1回押せば記録できる入口。生理の最中（直近の記録から14日以内）は出さない
  const lastStart = k.starts.filter((day) => day <= today).sort().at(-1);
  const canRecordToday = !hidden && (!lastStart || addDays(lastStart, 14) < today);
  const endChoice = periodEndChoice(selected, k.starts, k.ends, today);
  const longGap = hidden ? null : longGapOn(selected, k.starts, k.notes, today);
  const inSkipped = longGap !== null && k.notes.skipped.has(longGap.from);
  const askDay = dayToCheck(today, k.checks);
  const phase = periodPhase(selected, guard.zones);
  const selectedZone = guard.zones.get(selected);
  // 予測の日には、どれくらい信じてよいかの根拠を1行だけ足す（PMSの日は学びの進み、生理の日は当たり具合）
  const basis = !selectedZone?.predicted
    ? null
    : selectedZone.zone !== 'pms'
      ? accuracyLine(k.accuracy)
      : k.pms.source === 'manual'
        ? null
        : pmsBasis(k.pms);
  const changePmsDays = async (pmsDays: number) => {
    if (k.pms.source !== 'manual') await k.setPmsManual(true);
    await k.setSettings({ pmsDays });
  };
  const scroll = useRef<ScrollViewInstance>(null);
  // 日の詳細はカレンダーの下にあるので、上の案内から開いた時はそこまで動かす。月が変わると位置もずれるので、並べ直したあとにもう一度合わせる
  const detailY = useRef(0);
  const toDetail = useRef(false);
  const openPmsEdit = () => {
    setPmsEditDay(selected);
    scroll.current?.scrollTo({ y: detailY.current });
  };
  const openFirstClash = () => {
    show(upcoming[0].date);
    toDetail.current = true;
    scroll.current?.scrollTo({ y: detailY.current });
  };
  // 記録を消した時・保存できなかった時は出さない
  const recordedNote = !hidden && guard.prediction && justRecorded && k.starts.includes(justRecorded.day) && (
    <Notice
      text={[
        `${dayTitle(justRecorded.day)}からの生理を記録しました。`,
        predictionLines(guard.prediction, comingPeriod(guard.prediction, today))[0],
        (k.access === 'granted' || k.manualEvents.length > 0) && clashLine(upcoming),
      ]
        .filter(Boolean)
        .join('\n')}
      action={upcoming.length ? { label: `${shortDate(upcoming[0].date)}の予定を見る`, onPress: openFirstClash } : undefined}
    />
  );

  return (
    <ScrollView ref={scroll} contentContainerStyle={styles.content} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled">
      <Decorations />
      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="前の月"
          onPress={() => goMonth(-1)}
          hitSlop={4}
          style={[styles.nav, { backgroundColor: colors.surface, boxShadow: colors.shadow }]}
        >
          <Text style={[styles.navText, { color: colors.pink }]}>‹</Text>
        </Pressable>
        <Ribbon text={`${year}年${month}月`} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="次の月"
          onPress={() => goMonth(1)}
          hitSlop={4}
          style={[styles.nav, { backgroundColor: colors.surface, boxShadow: colors.shadow }]}
        >
          <Text style={[styles.navText, { color: colors.pink }]}>›</Text>
        </Pressable>
      </View>

      <View style={styles.hideRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={hidden ? '生理の表示をもとに戻す' : '生理の表示をかくす'}
          onPress={() => k.setHideMode(!hidden)}
          hitSlop={8}
          style={[styles.hideButton, { backgroundColor: colors.surface, borderColor: colors.line }]}
        >
          <Text style={[styles.hideText, { color: colors.muted }]}>{hidden ? 'みせる' : '生理をかくす'}</Text>
        </Pressable>
      </View>

      {k.starts.length === 0 && !hidden && (
        <Notice text="生理が始まった日を選んで記録すると、気をつけたい時期がカレンダーに色で表示されます。" />
      )}

      {canRecordToday && (
        <Button
          label="今日、生理がきた"
          onPress={() => {
            showToday();
            setJustRecorded({ day: today, from: 'top' });
            void k.addStart(today);
          }}
        />
      )}
      {justRecorded?.from === 'top' && recordedNote}

      {/* ミアはカレンダーのすぐ上。小さめにして、カレンダーを押し下げすぎない */}
      {!hidden && <MascotSays size={56} text={mascotLine(phase, k.starts.length > 0, selected)} />}

      <Card style={styles.grid}>
        <View style={styles.weekRow}>
          {WEEKDAYS.map((label, i) => (
            <Text
              key={label}
              maxFontSizeMultiplier={1.4}
              style={[styles.weekday, { color: i === 6 ? colors.pink : i === 5 ? colors.accent : colors.muted }]}
            >
              {label}
            </Text>
          ))}
        </View>
        {grid.weeks.map((week) => (
          <View key={week[0]} style={styles.weekRow}>
            {week.map((day) => (
              <DayCell
                key={day}
                day={day}
                zone={guard.zones.get(day)}
                alerts={dayAlerts.get(day) ?? []}
                dots={dotsByDay.get(day) ?? []}
                medicine={medicineOn(day)}
                inMonth={isInMonth(day, year, month)}
                isToday={day === today}
                isSelected={day === selected}
                onPress={() => setSelected(day)}
              />
            ))}
          </View>
        ))}

        {!hidden && <Legend medicine={MEDICINES.filter((kind) => k.notes[kind].length > 0)} />}
      </Card>

      <View
        onLayout={({ nativeEvent }) => {
          detailY.current = nativeEvent.layout.y;
          if (toDetail.current) scroll.current?.scrollTo({ y: detailY.current });
          toDetail.current = false;
        }}
      >
        <Card>
          <PillHeading text={dayTitle(selected)} />
          {/* 日数を変えると下の説明が消えたり出たりする。続けて押せるよう、動かない一番上に置く */}
          {!hidden && pmsEditDay === selected && (
            <>
              <Stepper
                label="PMSの始まり（予定日の何日前から）"
                unit="日前"
                value={k.pms.daysBefore}
                min={1}
                max={14}
                onChange={changePmsDays}
              />
              <Text style={[styles.detailText, { color: colors.muted }]}>
                PMSがもっと早く始まる時は＋、遅く始まる時は－を押してください。
                {k.pms.source === 'manual' && '自分で決めた日数は、記録がたまっても変わりません。設定の「気をつける時期」で自動に戻せます。'}
              </Text>
            </>
          )}
          {!hidden && <ZoneBadge zone={selectedZone} />}
          {guard.prediction &&
            selectedZone?.predicted &&
            predictionLines(guard.prediction, (selectedZone.zone === 'pms' ? comingPeriod : nearestPeriod)(guard.prediction, selected)).map((line, i) => (
              <Text key={line} style={[styles.detailText, { color: i === 0 ? colors.text : colors.muted }]}>
                {line}
              </Text>
            ))}
          {basis && <Text style={[styles.detailText, { color: colors.muted }]}>{basis}</Text>}
          {!hidden && pmsEditDay !== selected && selectedZone?.predicted && selectedZone.zone === 'pms' && (
            <Button kind="secondary" label="PMSの始まりがずれている時は" onPress={openPmsEdit} />
          )}
          {hidden ? null : isRecorded ? (
            <>
              <Confirm
                key={selected}
                message={`${dayTitle(selected)}の記録を消します。予測も変わります。`}
                label="記録を消す"
                onConfirm={() => k.removeStart(selected)}
                trigger={(ask) => <Button kind="secondary" label="この日の記録を消す" onPress={ask} />}
              />
              {afterShiftMedicine(selected, k.notes) ? (
                <Text style={[styles.detailText, { color: colors.muted }]}>
                  月経移動の薬のあとの生理です。前の生理からの日数は、予測に使っていません。
                </Text>
              ) : k.notes.shifted.has(selected) ? (
                <>
                  <Text style={[styles.detailText, { color: colors.muted }]}>
                    薬で時期をずらした生理です。前の生理からの日数は、予測に使っていません。
                  </Text>
                  <Button kind="secondary" label="ずらした印を外す" onPress={() => k.setShifted(selected, false)} />
                </>
              ) : (
                // 初めての人が迷わないよう、月経移動の薬を使ったことがある人にだけ出す
                usedShift && <Button kind="secondary" label="薬でずらした生理にする" onPress={() => k.setShifted(selected, true)} />
              )}
              <PeriodEndField
                key={`end-${selected}`}
                start={selected}
                starts={k.starts}
                recorded={k.ends.get(selected)}
                today={today}
                onSave={(end) => k.setPeriodEnd(selected, end)}
              />
            </>
          ) : selected <= today ? (
            <Button
              label="生理開始日として記録"
              onPress={() => {
                setJustRecorded({ day: selected, from: 'detail' });
                void k.addStart(selected);
              }}
            />
          ) : null}
          {justRecorded?.from === 'detail' && justRecorded.day === selected && recordedNote}
          {!longGap ? null : inSkipped ? (
            <>
              <Text style={[styles.detailText, { color: colors.muted }]}>
                {dayTitle(longGap.from)}〜{longGap.to ? dayTitle(longGap.to) : '今日'}　{skippedLine(longGap.used)}
              </Text>
              <Button kind="secondary" label="来なかった印を外す" onPress={() => k.setSkipped(longGap.from, false)} />
            </>
          ) : (
            <>
              <Text style={[styles.detailText, { color: colors.muted }]}>
                {dayTitle(longGap.from)}から{longGap.days}日、生理の記録がありません。記録もれなら、始まった日を選んで記録できます。
              </Text>
              <Button kind="secondary" label="この間、生理は来なかった" onPress={() => k.setSkipped(longGap.from, true)} />
            </>
          )}
          {hidden || !endChoice ? null : endChoice.recorded ? (
            <Button kind="secondary" label="終わりの日の記録を消す" onPress={() => k.setPeriodEnd(endChoice.start, null)} />
          ) : inSkipped ? null : (
            <Button kind="secondary" label="生理の終わりとして記録" onPress={() => k.setPeriodEnd(endChoice.start, selected)} />
          )}
          {selectedEvents.length === 0 ? (
            // カレンダーを使っていない時は、下の「この日に予定を入れる」だけで足りる（説明は設定にある）
            k.access === 'granted' && (
              <Text style={[styles.detailText, { color: colors.muted }]}>この日の予定はありません</Text>
            )
          ) : (
            selectedEvents.map((event) => {
              const found = alertFor(event.id);
              // 何日も続く予定は、押した日の重さと説明を出す。いちばんきつい日だけ、提案の文を出す
              const day = found?.series?.days.find((d) => d.date === selected);
              const dayGrade = day ? gradeOf(day.score) : found?.grade;
              const alert = found && dayGrade && dayGrade !== 'C' ? { ...found, grade: dayGrade } : undefined;
              const note = found && day && selected !== found.date ? `${day.note}。いちばんきついのは${dayTitle(found.date)}です。` : null;
              return (
                <View key={event.id} style={styles.eventRow}>
                  <View style={styles.eventHead}>
                    {alert && <AlertMark strong={alert.grade === 'A'} />}
                    {event.color && <View style={[styles.eventDot, { backgroundColor: colors.event[event.color] }]} />}
                    <Text style={[styles.eventTitle, { color: colors.text }]}>{titleOf(event.title)}</Text>
                    {event.manual && <Text style={[styles.manualLabel, { color: colors.muted }]}>このアプリだけ</Text>}
                    {alert && (
                      <Text style={[styles.gradeLabel, { color: alert.grade === 'A' ? colors.alertStrong : colors.alertMild }]}>
                        {gradeLabel(alert.grade)}
                      </Text>
                    )}
                  </View>
                  {/* 重なりの印と同じ判定（設定の言葉・覚えた重さ・入れた時の重さ・お休みと生理ヘビー期）で、その日の予定の重さを見せる */}
                  <Text style={[styles.detailText, { color: colors.muted }]}>
                    {[riskLabel(riskOnDay(event, selected, guard.zones, k.keywords)), timeRange(event)].filter(Boolean).join('・')}
                  </Text>
                  {event.manual && (
                    <Confirm
                      message={`「${event.title}」を消します。元に戻せません。`}
                      label="予定を消す"
                      onConfirm={() => k.removeManualEvent(event.id)}
                      trigger={(ask) => <Button kind="danger" label={`「${event.title}」を消す`} onPress={ask} />}
                    />
                  )}
                  {note ? (
                    <Text style={[styles.detailText, { color: colors.text }]}>{note}</Text>
                  ) : (
                    alert && (
                      <Text style={[styles.detailText, { color: alert.grade === 'A' ? colors.alertStrong : colors.alertMild }]}>
                        {alert.message}
                      </Text>
                    )
                  )}
                </View>
              );
            })
          )}
          <ManualEventForm
            day={selected}
            events={k.manualEvents}
            keywords={k.keywords}
            onAdd={(event) => k.addManualEvent({ ...event, date: selected })}
          />
          {!hidden && selected <= today && <DayCheck key={selected} date={selected} check={k.checks.get(selected)} onSave={k.saveCheck} />}
        </Card>
      </View>

      {phase && <MoodNotesCard phase={phase} />}

      {!hidden && k.starts.length > 0 && (k.access === 'granted' || k.manualEvents.length > 0) && (
        <DigestCard
          digest={monthlyDigest(guard.alerts, `${year}-${String(month).padStart(2, '0')}`, k.statuses, today)}
          isThisMonth={today.startsWith(`${year}-${String(month).padStart(2, '0')}-`)}
          month={month}
          onPick={(day) => {
            setSelected(day);
            // 日の詳細はカレンダーのすぐ下にあるので、そこまで戻す
            scroll.current?.scrollTo({ y: 0 });
          }}
          openAlerts={openAlerts}
          nextMonth={() => goMonth(1)}
        />
      )}

      {!hidden && askDay && <DailyCheckCard key={askDay} date={askDay} onSave={k.saveCheck} />}

      {!hidden && reviews.length > 0 && <ReviewCard reviews={reviews} onAnswer={k.answerReview} />}

      {!hidden && consult.length > 0 && k.consultDismissed !== thisMonth && (
        <Card>
          <Text style={[styles.cardTitle, { color: colors.text }]}>周期の記録について</Text>
          <Text style={[styles.detailText, { color: colors.text }]}>{consultText(consult)}</Text>
          <Button kind="secondary" label="今月はもう出さない" onPress={() => k.dismissConsult(thisMonth)} />
        </Card>
      )}


      {k.access === 'denied' &&
        (k.calendarSkipped ? (
          <Notice
            text="カレンダーは使っていません。日付を選んで「この日に予定を入れる」から、このアプリの中だけに予定を入れられます。"
            action={{ label: 'カレンダーを使う', onPress: () => void k.enableCalendar() }}
          />
        ) : (
          <Notice
            text="カレンダーへのアクセスが許可されていないため、予定との重なりは表示できません。予定はこの端末の中で読むだけで、外には送りません。"
            action={{ label: '設定アプリで許可する', onPress: () => Linking.openSettings() }}
          />
        ))}
      {!hidden && takingPill(k.notes) && <Notice text="ピルを飲んでいる間は、生理やPMSの時期の目安が合わないことがあります。" />}
      {!hidden && takingShiftMedicine(k.notes) && <Notice text="月経移動の薬を飲んでいる間は、生理やPMSの時期の目安が合わないことがあります。" />}
      {guard.prediction?.provisional && (
        <Notice text="記録がまだ少ないため、28日周期を仮定した仮の予測です。" />
      )}


      {!hidden && (
        <Text style={[styles.footnote, { color: colors.muted }]}>
          予測は目安で、医療や避妊の目的には使えません。体調の判断は医師にご相談ください。データはこの端末の中だけで扱います。
        </Text>
      )}
    </ScrollView>
  );
}

/** 選んだ日の時期。生理・PMSの日はカレンダーと同じ色のカプセルで見せる */
/** 記録した開始日から、生理が終わった日を日付で選ぶ（テスター 12-15「終わった日も日付で選びたい」）。カレンダーで終わりの日を押して記録するのと同じ記録 */
function PeriodEndField({
  start,
  starts,
  recorded,
  today,
  onSave,
}: {
  start: DateKey;
  starts: DateKey[];
  recorded: DateKey | undefined;
  today: DateKey;
  onSave: (end: DateKey) => void;
}) {
  const colors = useColors();
  const range = periodEndRange(start, starts, today);
  // ふつうは1週間ほどなので、記録が無ければ7日目を出しておく
  const [day, setDay] = useState(recorded ?? (range && [addDays(start, 6), range.max].sort()[0]));
  if (!range || !day) {
    // 開始日が今日の時は、まだ選べる日が無い。欄を出さないだけだと、どこで入れるのか分からない
    return <Text style={[styles.detailText, { color: colors.muted }]}>生理が終わった日は、明日から、ここで日付を選んで記録できます。</Text>;
  }
  return (
    <>
      <DateField label="生理が終わった日" day={day} min={range.min} max={range.max} onChange={setDay} />
      <Button
        kind="secondary"
        label={recorded ? '終わった日を変える' : '終わった日として記録'}
        disabled={day === recorded}
        onPress={() => onSave(day)}
      />
    </>
  );
}

function ZoneBadge({ zone }: { zone: ZoneDay | undefined }) {
  const colors = useColors();
  const background = zone?.zone === 'heavy' ? colors.heavy : zone?.zone === 'pms' ? colors.pms : undefined;
  if (!background) return <Text style={[styles.detailZone, { color: colors.muted }]}>{zoneLabel(zone)}</Text>;
  return (
    <Text style={[styles.detailZone, styles.zoneBadge, { color: colors.text, backgroundColor: background }]}>
      {zoneLabel(zone)}
    </Text>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 12 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8 },
  nav: { width: 40, height: 40, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  navText: { fontSize: 26, lineHeight: 30, fontWeight: '700' },
  hideRow: { flexDirection: 'row', justifyContent: 'flex-end' },
  gradeLabel: { fontSize: 12, fontWeight: '700' },
  cardTitle: { fontSize: 16, fontWeight: '700' },
  hideButton: { borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: 14, paddingVertical: 6, minHeight: 32, justifyContent: 'center' },
  hideText: { fontSize: 13 },
  grid: { padding: 12, gap: 4 },
  weekRow: { flexDirection: 'row', gap: 4 },
  weekday: { flex: 1, textAlign: 'center', fontSize: 12 },
  detailZone: { fontSize: 13 },
  detailText: { fontSize: 14, lineHeight: 21 },
  zoneBadge: { alignSelf: 'flex-start', borderRadius: radius.pill, overflow: 'hidden', paddingHorizontal: 10, paddingVertical: 3 },
  eventRow: { gap: 2 },
  eventHead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  eventTitle: { fontSize: 15, fontWeight: '600', flexShrink: 1 },
  manualLabel: { fontSize: 12 },
  eventDot: { width: 10, height: 10, borderRadius: 5 },
  footnote: { fontSize: 12, textAlign: 'center', marginTop: 8 },
});
