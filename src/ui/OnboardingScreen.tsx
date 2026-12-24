import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { ReactNode, useState } from 'react';
import { Platform, ScrollView, StyleSheet, View } from 'react-native';

import { outboundCount } from '../data';
import { comingPeriod, DateKey, fromDateKey, predictCycle, toDateKey } from '../engine';
import { Button, Card, Decorations, Heart, Mascot, MASCOT_NAME, Ribbon, Text } from './components';
import { dayTitle, predictionLines } from './format';
import { useColors } from './theme';
import { useBackButton } from './useBackButton';
import type { Karenda } from './useKarenda';

const STEPS = 5;

/**
 * はじめの案内。1つの手順に1つのことだけ。
 * 何ができるか → 通信しないこと → その場で1回記録 → 予測 → 最後にカレンダーの許可（「今はしない」も同じ重さで置く）
 */
export function OnboardingScreen({ k, today }: { k: Karenda; today: DateKey }) {
  const colors = useColors();
  const [step, setStep] = useState(0);
  // はじめは選ばれていない。今日を入れておくと、選ばずに押した人の予測が狂う
  const [day, setDay] = useState<DateKey | null>(null);
  // 戻って日付を選び直した時は、前に記録した日を消してから記録する（まちがえた日が残らないように）
  const [recorded, setRecorded] = useState<DateKey | null>(null);
  const next = () => setStep((current) => current + 1);
  useBackButton(step > 0, () => setStep(step - 1));
  const prediction = predictCycle(k.starts);

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Decorations />
      <Text style={[styles.progress, { color: colors.muted }]}>
        {step + 1} / {STEPS}
      </Text>

      {step === 0 && (
        <>
          <View style={styles.hero}>
            <Mascot size={150} />
            <Text style={[styles.name, { color: colors.pinkText, backgroundColor: colors.surface }]}>
              案内役の{MASCOT_NAME}だよ。予定の段取り、いっしょにしようね
            </Text>
            <Ribbon text="Cocomia" />
          </View>
          <Text style={[styles.lead, { color: colors.text }]}>生理と大事な予定がぶつかる前に、教えます</Text>
          <Button label="はじめる" onPress={next} />
        </>
      )}

      {step === 1 && (
        <Step title="通信を切っても、そのまま使えます">
          <Text style={[styles.body, { color: colors.muted }]}>
            記録も予測も、この端末の中だけで計算します。機内モードにしても同じように動きます。アカウント登録もいりません。
          </Text>
          <View style={styles.fact}>
            <Text style={[styles.body, { color: colors.text }]}>外部への送信</Text>
            <Text style={[styles.body, { color: colors.text }]}>{outboundCount()}件</Text>
          </View>
          <Button label="次へ" onPress={next} />
        </Step>
      )}

      {step === 2 && (
        <Step title="前回の生理が始まった日は？">
          <Text style={[styles.body, { color: colors.muted }]}>覚えていなければ、だいたいの日で大丈夫です。あとからカレンダーで直せます。</Text>
          <DayPicker day={day} today={today} onChange={setDay} />
          <Button kind="secondary" label="今日始まった" onPress={() => setDay(today)} />
          <Text style={[styles.body, { color: colors.text }]}>選んだ日：{day ? dayTitle(day) : 'まだ選んでいません'}</Text>
          <Button
            label="この日を記録する"
            disabled={!day}
            onPress={async () => {
              if (!day) return;
              if (recorded && recorded !== day) await k.removeStart(recorded);
              await k.addStart(day);
              setRecorded(day);
              next();
            }}
          />
          <Button kind="secondary" label="まだ記録しない" onPress={next} />
        </Step>
      )}

      {step === 3 && (
        <Step title="次の生理の予測">
          {prediction ? (
            predictionLines(prediction, comingPeriod(prediction, today)).map((line, i) => (
              <Text key={line} style={[styles.body, { color: i === 0 ? colors.text : colors.muted }]}>
                {line}
              </Text>
            ))
          ) : (
            <Text style={[styles.body, { color: colors.muted }]}>記録すると、次の生理の予測がここに出ます。</Text>
          )}
          <Text style={[styles.body, { color: colors.muted }]}>予測は目安で、医療や避妊の目的には使えません。体調の判断は医師にご相談ください。</Text>
          <Button label="次へ" onPress={next} />
        </Step>
      )}

      {step === 4 && (
        <Step title="カレンダーと照らし合わせますか？">
          <Text style={[styles.body, { color: colors.muted }]}>
            予定と照らし合わせるために、カレンダーを読みます。書き換えはしません。外にも送りません。
          </Text>
          <Button kind="secondary" label="カレンダーを使う" onPress={() => k.finishOnboarding(true)} />
          <Button kind="secondary" label="今はしない" onPress={() => k.finishOnboarding(false)} />
          <Text style={[styles.body, { color: colors.muted }]}>
            今はしない場合も、予定をこのアプリの中だけに入れられます。設定からいつでもカレンダーを使えます。
          </Text>
        </Step>
      )}
    </ScrollView>
  );
}

function Step({ title, children }: { title: string; children: ReactNode }) {
  const colors = useColors();
  return (
    <Card style={styles.step}>
      <View style={styles.stepHead}>
        <Heart color={colors.heart} size={12} />
        <Text style={[styles.stepTitle, { color: colors.pinkText }]}>{title}</Text>
      </View>
      {children}
    </Card>
  );
}

/** 日付を選ぶ。iPhone はその場に小さなカレンダー、Android は押すと日付のダイアログ。今日より先は選べない */
function DayPicker({ day, today, onChange }: { day: DateKey | null; today: DateKey; onChange: (day: DateKey) => void }) {
  const colors = useColors();
  const value = fromDateKey(day ?? today);
  const max = fromDateKey(today);
  // onChange は Android でキャンセルした時にも元の日付で呼ばれるので、選んだ時だけの onValueChange を使う
  const pick = (_: unknown, date: Date) => onChange(toDateKey(date));
  if (Platform.OS === 'ios') {
    return (
      <DateTimePicker
        accessibilityLabel="生理が始まった日"
        mode="date"
        display="inline"
        value={value}
        maximumDate={max}
        accentColor={colors.pink}
        onValueChange={pick}
      />
    );
  }
  return (
    <Button
      kind="secondary"
      label="日付を選ぶ"
      onPress={() => DateTimePickerAndroid.open({ mode: 'date', value, maximumDate: max, onValueChange: pick })}
    />
  );
}

const styles = StyleSheet.create({
  content: { padding: 24, gap: 14 },
  progress: { fontSize: 13, textAlign: 'center' },
  hero: { alignItems: 'center', gap: 8, marginTop: 16 },
  name: { fontSize: 14, fontWeight: '700', borderRadius: 999, overflow: 'hidden', paddingHorizontal: 14, paddingVertical: 4 },
  lead: { fontSize: 17, marginBottom: 8, textAlign: 'center' },
  step: { gap: 12 },
  stepHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  stepTitle: { fontSize: 17, fontWeight: '700', flexShrink: 1 },
  body: { fontSize: 15, lineHeight: 22 },
  fact: { flexDirection: 'row', justifyContent: 'space-between' },
});
