import { ReactNode, useRef, useState } from 'react';
import { Image, Platform, Pressable, Text as BaseText, StyleProp, StyleSheet, TextInput, TextInputProps, TextProps, View, ViewStyle } from 'react-native';

import { fonts, radius, useColors } from './theme';

/** 文字はすべてこれを通す。同梱のフォントは fontWeight では太くならないので、太さに合う書体を選ぶ */
export function Text({ style, ...props }: TextProps) {
  const weight = StyleSheet.flatten(style)?.fontWeight;
  const bold = weight === '600' || weight === '700' || weight === 'bold';
  return <BaseText {...props} style={[style, { fontFamily: bold ? fonts.bold : fonts.regular, fontWeight: 'normal' }]} />;
}

/** 文字を入れる欄。入力欄はすべてこれを通す */
export function Input({ style, ...props }: TextInputProps) {
  const colors = useColors();
  return (
    <TextInput
      placeholderTextColor={colors.muted}
      // Android の自動入力が「予定の名前」を人の名前の欄と取り違え、持ち主の名前を候補に出す
      importantForAutofill="no"
      {...props}
      style={[styles.input, { color: colors.text, borderColor: colors.line, backgroundColor: colors.background }, style]}
    />
  );
}

/** 白い地・ピンクの枠・大きな角丸・やわらかい影のカード。カード状のものはすべてこれを通す */
export function Card({ style, children }: { style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const colors = useColors();
  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.line, boxShadow: colors.shadow }, style]}>
      {children}
    </View>
  );
}

const hidden = { accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' } as const;

/** 飾りのハート。絵文字は端末で形が変わるので、正方形と丸2つで描く */
export function Heart({ color, size = 10 }: { color: string; size?: number }) {
  const a = size / 1.707; // 正方形の一辺＝丸の直径
  const cx = size / 2;
  const cy = a * 0.854;
  const part = { position: 'absolute', width: a, height: a, backgroundColor: color, top: cy - a / 2 } as const;
  return (
    <View {...hidden} style={{ width: size, height: a * 1.561 }}>
      <View style={[part, { left: cx - a / 2, transform: [{ rotate: '45deg' }] }]} />
      <View style={[part, { left: cx - 0.854 * a, top: cy - 0.854 * a, borderRadius: a / 2 }]} />
      <View style={[part, { left: cx - 0.146 * a, top: cy - 0.854 * a, borderRadius: a / 2 }]} />
    </View>
  );
}

/** 飾りのお花。花びら5枚と黄色いしべ */
export function Flower({ size = 14 }: { size?: number }) {
  const colors = useColors();
  const petal = size * 0.42;
  const r = (size - petal) / 2;
  return (
    <View {...hidden} style={{ width: size, height: size }}>
      {[0, 72, 144, 216, 288].map((deg) => (
        <View
          key={deg}
          style={{
            position: 'absolute',
            width: petal,
            height: petal,
            borderRadius: petal / 2,
            backgroundColor: colors.flower,
            left: r + r * Math.sin((deg * Math.PI) / 180),
            top: r - r * Math.cos((deg * Math.PI) / 180),
          }}
        />
      ))}
      <View
        style={{
          position: 'absolute',
          width: petal * 0.8,
          height: petal * 0.8,
          borderRadius: petal,
          backgroundColor: colors.sparkle,
          left: (size - petal * 0.8) / 2,
          top: (size - petal * 0.8) / 2,
        }}
      />
    </View>
  );
}

/** 画面の上のほうに散らすハート・お花・キラキラ。触れても何も起きない */
export function Decorations() {
  const colors = useColors();
  const sparkle = (size: number) => (
    <Text allowFontScaling={false} style={{ fontSize: size, lineHeight: size + 2, color: colors.sparkle }}>
      ✦
    </Text>
  );
  return (
    <View {...hidden} pointerEvents="none" style={styles.decorations}>
      <View style={[styles.deco, { top: 6, left: '4%' }]}>
        <Heart color={colors.heart} size={16} />
      </View>
      <View style={[styles.deco, { top: 2, left: '30%' }]}>{sparkle(12)}</View>
      <View style={[styles.deco, { top: 8, right: '28%' }]}>
        <Flower size={16} />
      </View>
      <View style={[styles.deco, { top: 4, right: '5%' }]}>{sparkle(14)}</View>
      <View style={[styles.deco, { top: 64, right: '2%' }]}>
        <Heart color={colors.flower} size={12} />
      </View>
      <View style={[styles.deco, { top: 70, left: '1%' }]}>
        <Flower size={12} />
      </View>
    </View>
  );
}

/** 画面の見出し。ハートで挟んだピンクのリボン */
export function Ribbon({ text }: { text: string }) {
  const colors = useColors();
  return (
    <View style={[styles.ribbon, { backgroundColor: colors.pink, boxShadow: colors.shadow }]}>
      <Heart color={colors.onPink} size={12} />
      <Text accessibilityRole="header" style={[styles.ribbonText, { color: colors.onPink }]}>
        {text}
      </Text>
      <Heart color={colors.onPink} size={12} />
    </View>
  );
}

/** カードの中の見出し。お花とハートで挟んだ淡いピンクのカプセル */
export function PillHeading({ text }: { text: string }) {
  const colors = useColors();
  return (
    <View style={[styles.pill, { backgroundColor: colors.pinkSoft }]}>
      <Flower size={14} />
      <Text accessibilityRole="header" style={[styles.pillText, { color: colors.pinkText }]}>
        {text}
      </Text>
      <Heart color={colors.heart} />
    </View>
  );
}

/** 案内役のクマ「ミア」の名前（2026-10-29 オーナー命名） */
export const MASCOT_NAME = 'ミア';

/** ロックを開ける方法の呼び名。Android は機種により指紋か顔なので両方を書く */
export const BIOMETRIC = Platform.OS === 'ios' ? 'Face ID' : '指紋・顔認証';
export const PASSCODE = Platform.OS === 'ios' ? 'パスコード' : '画面ロック';

/** ミアの丸い絵（assets/mascot.png。アイコンと同じ絵から切り出し）。飾りなので読み上げない */
export function Mascot({ size }: { size: number }) {
  const colors = useColors();
  return (
    <View {...hidden} style={[styles.avatar, { width: size, height: size, borderColor: colors.line, boxShadow: colors.shadow }]}>
      <Image source={require('../../assets/mascot.png')} style={{ width: size - 6, height: size - 6 }} />
    </View>
  );
}

/** ミアと吹き出し。吹き出しの名前と文だけ読み上げる */
export function MascotSays({ text, size = 76 }: { text: string; size?: number }) {
  const colors = useColors();
  return (
    <View style={styles.mascotRow}>
      <Mascot size={size} />
      <View style={[styles.bubble, { backgroundColor: colors.surface, borderColor: colors.line, boxShadow: colors.shadow }]}>
        <Text style={[styles.mascotName, { color: colors.pinkText }]}>{MASCOT_NAME}</Text>
        <Text style={[styles.body, { color: colors.text }]}>{text}</Text>
      </View>
    </View>
  );
}

/** 予定と重なる印。要注意（A）は塗りの丸、注意（B）は枠だけの丸で、色だけに頼らない */
export function AlertMark({ strong, size = 16 }: { strong: boolean; size?: number }) {
  const colors = useColors();
  const tone = strong ? colors.alertStrong : colors.alertMild;
  return (
    <View
      {...hidden}
      style={[
        styles.mark,
        { width: size, height: size, borderColor: tone, backgroundColor: strong ? tone : 'transparent' },
      ]}
    >
      <Text
        allowFontScaling={false}
        style={[styles.markText, { fontSize: size * 0.7, lineHeight: size * 0.9, color: strong ? colors.onAccent : tone }]}
      >
        !
      </Text>
    </View>
  );
}

export function Notice({
  text,
  action,
}: {
  text: string;
  action?: { label: string; onPress: () => void };
}) {
  const colors = useColors();
  return (
    <View style={[styles.notice, { backgroundColor: colors.surface, borderColor: colors.line }]}>
      <Text style={[styles.body, { color: colors.text }]}>{text}</Text>
      {action && (
        <Pressable accessibilityRole="button" onPress={action.onPress} hitSlop={8} style={styles.link}>
          <Text style={[styles.linkLabel, { color: colors.accent }]}>{action.label}</Text>
        </Pressable>
      )}
    </View>
  );
}

export function Button({
  label,
  onPress,
  kind = 'primary',
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  kind?: 'primary' | 'secondary' | 'danger';
  disabled?: boolean;
}) {
  const colors = useColors();
  const filled = kind === 'primary';
  const tone = disabled ? colors.muted : kind === 'danger' ? colors.danger : filled ? colors.pink : colors.pinkText;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        disabled
          ? { backgroundColor: colors.disabledSurface, borderColor: colors.disabledSurface }
          : {
              backgroundColor: filled ? tone : colors.surface,
              borderColor: filled ? tone : kind === 'danger' ? tone : colors.line,
              boxShadow: filled ? colors.shadow : undefined,
              opacity: pressed ? 0.7 : 1,
            },
      ]}
    >
      <Text style={[styles.buttonLabel, { color: filled && !disabled ? colors.onPink : tone }]}>{label}</Text>
    </Pressable>
  );
}

/**
 * 小さな丸いボタン。selected を渡すと選ぶチップ（選ぶと太字）、渡さないと1回押しのチップ。
 * tone は枠の色、soft は淡いピンクの地
 */
export function Chip({
  label,
  onPress,
  selected,
  tone,
  soft = false,
  accessibilityLabel,
}: {
  label: string;
  onPress: () => void;
  selected?: boolean;
  tone?: string;
  soft?: boolean;
  accessibilityLabel?: string;
}) {
  const colors = useColors();
  const pink = selected || soft;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected }}
      onPress={onPress}
      hitSlop={4}
      style={[
        styles.chip,
        { borderColor: soft ? colors.pinkSoft : selected ? colors.pink : (tone ?? colors.line) },
        // 1回押しのチップは、色つきのカードの上でもカードの色のまま
        pink ? { backgroundColor: colors.pinkSoft } : selected === false && { backgroundColor: colors.surface },
      ]}
    >
      <Text style={[styles.chipText, { color: pink ? colors.pinkText : colors.text }, selected && styles.chipSelected]}>{label}</Text>
    </Pressable>
  );
}

/** 消す操作の前に、その場でもう一度聞く。trigger は押す前の見た目で、渡された ask を押すと聞き始める */
export function Confirm({
  trigger,
  message,
  label,
  onConfirm,
}: {
  trigger: (ask: () => void) => ReactNode;
  message: string;
  label: string;
  onConfirm: () => void;
}) {
  const colors = useColors();
  const [asking, setAsking] = useState(false);
  if (!asking) return trigger(() => setAsking(true));
  return (
    <View style={styles.confirm}>
      <Text style={[styles.confirmText, { color: colors.text }]}>{message}</Text>
      <Button
        kind="danger"
        label={label}
        onPress={() => {
          setAsking(false);
          onConfirm();
        }}
      />
      <Button kind="secondary" label="やめる" onPress={() => setAsking(false)} />
    </View>
  );
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card>
      <PillHeading text={title} />
      {children}
    </Card>
  );
}

export function Stepper({
  label,
  unit,
  value: saved,
  min,
  max,
  onChange,
}: {
  label: string;
  unit: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => Promise<void>;
}) {
  const colors = useColors();
  // 保存を待つ間に続けて押された分も数えるよう、押した数字を先に見せる。保存は1つずつで、終わるまでに変わっていたら最後の数字をもう一度保存する
  const [draft, setDraft] = useState<number | null>(null);
  const target = useRef<number | null>(null);
  const value = draft ?? saved;
  const step = async (delta: number) => {
    const saving = target.current !== null;
    let next = Math.min(max, Math.max(min, (target.current ?? saved) + delta));
    target.current = next;
    setDraft(next);
    if (saving) return;
    await onChange(next);
    while (target.current !== next) {
      next = target.current;
      await onChange(next);
    }
    target.current = null;
    setDraft(null);
  };
  return (
    // 読み上げでは1つのまとまりにして、今の値を読み、上下のスワイプで増減する
    <View
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ text: `${value}${unit}` }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={({ nativeEvent }) => void step(nativeEvent.actionName === 'increment' ? 1 : -1)}
      style={styles.stepRow}
    >
      <Text style={[styles.stepLabel, { color: colors.text }]}>{label}</Text>
      <View style={styles.stepper}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${label}を減らす`}
          disabled={value <= min}
          onPress={() => void step(-1)}
          hitSlop={8}
          style={[styles.stepButton, { backgroundColor: value <= min ? colors.disabledSurface : colors.pinkSoft }]}
        >
          <Text style={[styles.stepText, { color: value <= min ? colors.muted : colors.pinkText }]}>－</Text>
        </Pressable>
        <Text style={[styles.stepValue, { color: colors.text }]}>
          {value}
          {unit}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${label}を増やす`}
          disabled={value >= max}
          onPress={() => void step(1)}
          hitSlop={8}
          style={[styles.stepButton, { backgroundColor: value >= max ? colors.disabledSurface : colors.pinkSoft }]}
        >
          <Text style={[styles.stepText, { color: value >= max ? colors.muted : colors.pinkText }]}>＋</Text>
        </Pressable>
      </View>
    </View>
  );
}

export const styles = StyleSheet.create({
  card: { borderWidth: 2, borderRadius: radius.card, padding: 16, gap: 10 },
  decorations: { position: 'absolute', top: 0, left: 0, right: 0, height: 90 },
  deco: { position: 'absolute' },
  ribbon: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'center',
    gap: 8,
    borderRadius: radius.pill,
    paddingHorizontal: 22,
    paddingVertical: 8,
  },
  ribbonText: { fontSize: 19, fontWeight: '700', flexShrink: 1, textAlign: 'center' },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    borderRadius: radius.pill,
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  pillText: { fontSize: 15, fontWeight: '700', flexShrink: 1 },
  mascotRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  avatar: { borderRadius: radius.pill, borderWidth: 3, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  mascotName: { fontSize: 13, fontWeight: '700' },
  bubble: { flex: 1, borderWidth: 2, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 10 },
  mark: { borderRadius: radius.pill, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  markText: { fontWeight: '700', textAlign: 'center' },
  notice: { borderWidth: 2, borderRadius: 18, padding: 14, gap: 6 },
  body: { fontSize: 14, lineHeight: 21 },
  link: { minHeight: 44, justifyContent: 'center' },
  linkLabel: { fontSize: 15, fontWeight: '600' },
  button: { paddingVertical: 12, paddingHorizontal: 16, borderRadius: radius.pill, borderWidth: 2, alignItems: 'center' },
  buttonLabel: { fontSize: 16, fontWeight: '600' },
  chip: { borderWidth: 1.5, borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 6 },
  chipText: { fontSize: 13 },
  chipSelected: { fontWeight: '700' },
  stepRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  stepLabel: { fontSize: 15, flexShrink: 1 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  stepButton: { width: 36, height: 36, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  stepText: { fontSize: 20, fontWeight: '700' },
  stepValue: { fontSize: 15, minWidth: 48, textAlign: 'center' },
  confirm: { gap: 8 },
  confirmText: { fontSize: 13, lineHeight: 19 },
  input: {
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    fontFamily: fonts.regular,
  },
});
