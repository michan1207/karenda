import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { ActivityIndicator, AppState, KeyboardAvoidingView, Platform, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

import {
  Authenticator,
  BackupFiles,
  CalendarSource,
  Database,
  deviceAuthenticator,
  deviceBackupFiles,
  deviceCalendar,
  deviceNotifier,
  deviceReview,
  Notifier,
  openKarendaDatabase,
  ReviewPrompt,
} from '../data';
import { ConflictAlert, DateKey, pendingReviews, statusOfEvent, toDateKey } from '../engine';
import { AlertsScreen } from './AlertsScreen';
import { CalendarScreen } from './CalendarScreen';
import { LockScreen } from './LockScreen';
import { Heart, Notice, Text } from './components';
import { OnboardingScreen } from './OnboardingScreen';
import { SettingsScreen } from './SettingsScreen';
import { fonts, radius, useColors } from './theme';
import { useKarenda } from './useKarenda';
import { useNotificationSync } from './useNotificationSync';
import { useReviewTargets } from './useReviewTargets';
import { useBackButton } from './useBackButton';
import { isShown, useUpcomingAlerts } from './useUpcomingAlerts';

type Tab = 'calendar' | 'alerts' | 'settings';

type Props = {
  loadDatabase?: () => Promise<Database>;
  calendar?: CalendarSource;
  notifier?: Notifier;
  askReview?: ReviewPrompt;
  today?: () => DateKey;
  files?: BackupFiles;
  authenticator?: Authenticator;
};

const currentDay = () => toDateKey(new Date());

export function App(props: Props) {
  // 同梱の丸ゴシックを読む。読めなかった時は端末の標準フォントのまま進める
  const [fontsLoaded, fontError] = useFonts({
    [fonts.regular]: require('../../assets/fonts/ZenMaruGothic-Regular.ttf'),
    [fonts.bold]: require('../../assets/fonts/ZenMaruGothic-Bold.ttf'),
  });
  return <SafeAreaProvider>{(fontsLoaded || fontError) && <Main {...props} />}</SafeAreaProvider>;
}

export function Main({
  loadDatabase = openKarendaDatabase,
  calendar = deviceCalendar,
  notifier = deviceNotifier,
  askReview = deviceReview,
  today = currentDay,
  files = deviceBackupFiles,
  authenticator = deviceAuthenticator,
}: Props) {
  const colors = useColors();
  const k = useKarenda({ loadDatabase, calendar, notifier, askReview, files, authenticator });
  const [tab, setTab] = useState<Tab>('calendar');
  const [day, setDay] = useState(today);
  // iPhone はアプリの切り替え画面を開くと inactive になる。ロックがオンなら、その間は中身をおおう
  const [covered, setCovered] = useState(false);
  // 通知の「代替日を見る」で開いた時は、別の日の候補があるお知らせを見せる
  const [alertsRequested, setAlertsRequested] = useState(k.alertsRequested);
  if (alertsRequested !== k.alertsRequested) {
    setAlertsRequested(k.alertsRequested);
    setTab('alerts');
  }
  // 開いたまま日をまたいで戻った時に「今日」を進める（iPhone はアプリを何日もメモリに残す）
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      setCovered(state !== 'active');
      if (state === 'active') setDay(today());
    });
    return () => subscription.remove();
  }, [today]);
  useBackButton(k.status === 'ready' && !k.locked && k.onboarded && tab !== 'calendar', () => setTab('calendar'));
  const stateOf = (alert: ConflictAlert) => statusOfEvent(k.statuses, alert.event).state;
  // 対応済みは一覧から外す。確認済みは一覧に残し、通知とタブの数は未確認のものだけにする
  const next = useUpcomingAlerts(k, day);
  const upcoming = next.alerts.filter((alert) => stateOf(alert) !== 'resolved');
  const unreviewed = upcoming.filter((alert) => stateOf(alert) === 'unreviewed');
  const shown = upcoming.filter((alert) => isShown(alert, day));
  const shownUnreviewed = unreviewed.filter((alert) => isShown(alert, day));
  const reviews = useReviewTargets(k, day);
  useNotificationSync(k, unreviewed, next.actionsOf, reviews.targets, day, next.loaded && reviews.loaded);

  const locked = k.status === 'ready' && k.locked;
  let body;
  if (k.status === 'loading') {
    body = <ActivityIndicator style={styles.center} color={colors.accent} />;
  } else if (k.status === 'error') {
    body = (
      <View style={styles.padded}>
        <Notice text="データを読み込めませんでした。アプリを開き直してください。" />
      </View>
    );
  } else if (!k.onboarded) {
    body = <OnboardingScreen k={k} today={day} />;
  } else {
    body = (
      <>
        <View style={styles.flex}>
          {tab === 'calendar' && (
            <CalendarScreen
              k={k}
              today={day}
              reviews={pendingReviews(reviews.targets, k.reviewed, day)}
              upcoming={upcoming}
              openAlerts={() => setTab('alerts')}
            />
          )}
          {tab === 'alerts' && <AlertsScreen k={k} today={day} alerts={shown} actionsOf={next.actionsOf} />}
          {tab === 'settings' && <SettingsScreen k={k} today={day} />}
        </View>
        <View accessibilityRole="tablist" style={[styles.tabs, { backgroundColor: colors.surface, boxShadow: colors.shadow }]}>
          <TabButton label="カレンダー" active={tab === 'calendar'} onPress={() => setTab('calendar')} />
          <TabButton
            label={shownUnreviewed.length ? `お知らせ（${shownUnreviewed.length}）` : 'お知らせ'}
            active={tab === 'alerts'}
            onPress={() => setTab('alerts')}
          />
          <TabButton label="設定" active={tab === 'settings'} onPress={() => setTab('settings')} />
        </View>
      </>
    );
  }

  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: colors.background, backgroundImage: colors.backdrop }]}>
      {k.saveFailed && (
        <View style={styles.padded}>
          <Notice
            text="保存できませんでした。もう一度お試しください。"
            action={{ label: '閉じる', onPress: k.dismissSaveFailed }}
          />
        </View>
      )}
      {/* Android は画面の端まで描くので、キーボードの分を自分で空けないと入力欄が隠れる。iPhone は各画面の ScrollView がよける */}
      <KeyboardAvoidingView behavior="padding" enabled={Platform.OS === 'android'} style={styles.column}>
        {locked && <LockScreen onUnlock={k.unlock} />}
        {/* ロック中も中の画面は隠して残す。作り直すと、書きかけの予定や選んだバックアップのファイルが消える（Android はファイルを選ぶ間もロックがかかる） */}
        <View style={locked ? styles.hidden : styles.flex}>{body}</View>
      </KeyboardAvoidingView>
      {covered && k.lockEnabled && <View testID="cover" style={[StyleSheet.absoluteFill, { backgroundColor: colors.background }]} />}
      <StatusBar style="auto" />
    </SafeAreaView>
  );
}

function TabButton({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={styles.tab}
    >
      {/* collapsable: Android flattens the uncoloured pill away, and the view re-created on select lost its borderRadius */}
      <View collapsable={false} style={[styles.tabPill, active && { backgroundColor: colors.pinkSoft }]}>
        {active && <Heart color={colors.heart} />}
        <Text
          maxFontSizeMultiplier={1.6}
          numberOfLines={1}
          adjustsFontSizeToFit
          style={[styles.tabLabel, { color: active ? colors.pinkText : colors.muted }, active && styles.tabActive]}
        >
          {label}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  // phone width in portrait; in landscape the calendar and text stay this size, centred
  column: { flex: 1, width: '100%', maxWidth: 480, alignSelf: 'center' },
  hidden: { display: 'none' },
  center: { flex: 1 },
  padded: { padding: 16 },
  tabs: { flexDirection: 'row', paddingVertical: 8, borderTopLeftRadius: 24, borderTopRightRadius: 24 },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 44 },
  tabPill: { flexDirection: 'row', alignItems: 'center', gap: 3, borderRadius: radius.pill, paddingHorizontal: 6, paddingVertical: 6 },
  tabLabel: { fontSize: 14, flexShrink: 1 },
  tabActive: { fontWeight: '700' },
});
