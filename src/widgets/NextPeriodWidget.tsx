import { Text, VStack } from '@expo/ui/swift-ui';
import { containerBackground, font, foregroundStyle } from '@expo/ui/swift-ui/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';

import type { WidgetText } from '../engine';

/** ホーム画面の小さなウィジェット。'widget' の関数の中では外の値やフックを使えない（expo-widgets の決まり） */
function NextPeriod(props: WidgetText, environment: WidgetEnvironment) {
  'widget';
  const dark = environment.colorScheme === 'dark';
  return (
    <VStack spacing={4} modifiers={[containerBackground(dark ? '#2a2530' : '#ffeef4', 'widget')]}>
      <Text modifiers={[font({ size: 13, design: 'rounded' }), foregroundStyle(dark ? '#d9cfe0' : '#7a6f80')]}>{props.title}</Text>
      <Text modifiers={[font({ size: 28, weight: 'bold', design: 'rounded' }), foregroundStyle(dark ? '#ff9cc0' : '#e0517f')]}>{props.main}</Text>
      <Text modifiers={[font({ size: 11, design: 'rounded' }), foregroundStyle(dark ? '#d9cfe0' : '#7a6f80')]}>{props.sub}</Text>
    </VStack>
  );
}

/** @public useWidgetSync が require で読む（Expo Go で起動を止めないため） */
export const NextPeriodWidget = createWidget('NextPeriod', NextPeriod, { title: 'Cocomia', main: '', sub: 'アプリを開いて見てね' });
