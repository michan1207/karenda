import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { Chip, Input, Stepper, Text } from './components';
import { fonts } from './theme';

it('uses the bundled rounded font and picks the bold face for heavy text', async () => {
  await render(
    <>
      <Text>本文</Text>
      <Text style={[{ fontSize: 14 }, { fontWeight: '600' }]}>ボタン</Text>
    </>,
  );
  expect(StyleSheet.flatten(screen.getByText('本文').props.style)).toMatchObject({ fontFamily: fonts.regular });
  expect(StyleSheet.flatten(screen.getByText('ボタン').props.style)).toMatchObject({
    fontFamily: fonts.bold,
    fontWeight: 'normal',
    fontSize: 14,
  });
});

it('gives every input the same field look and lets a screen add to it', async () => {
  await render(<Input accessibilityLabel="欄" placeholder="入れる" style={{ flex: 1 }} />);
  const field = screen.getByLabelText('欄');
  expect(StyleSheet.flatten(field.props.style)).toMatchObject({ fontFamily: fonts.regular, fontSize: 15, borderWidth: 1, flex: 1 });
  expect(field.props.placeholderTextColor).toBeTruthy();
});

it('makes a picked chip bold and pink, and keeps one-tap chips unpicked', async () => {
  await render(
    <>
      <Chip label="選んだ" selected onPress={() => {}} />
      <Chip label="選ばない" selected={false} onPress={() => {}} />
      <Chip label="1回押し" onPress={() => {}} />
    </>,
  );
  const face = (label: string) => StyleSheet.flatten(screen.getByText(label).props.style).fontFamily;
  expect(face('選んだ')).toBe(fonts.bold);
  expect(face('選ばない')).toBe(fonts.regular);
  expect(screen.getByRole('button', { name: '選んだ', selected: true })).toBeTruthy();
  expect(screen.getByRole('button', { name: '1回押し' }).props.accessibilityState?.selected).toBeUndefined();
});

it('counts every fast tap on a stepper while the first one is still being saved', async () => {
  const saves: { days: number; done: () => void }[] = [];
  const onChange = (days: number) => new Promise<void>((done) => saves.push({ days, done }));
  const view = await render(<Stepper label="日数" unit="日前" value={7} min={1} max={14} onChange={onChange} />);
  const less = screen.getByLabelText('日数を減らす');
  await fireEvent.press(less);
  await fireEvent.press(less);
  await fireEvent.press(less);
  expect(screen.getByText('4日前')).toBeTruthy();
  // 保存は1つずつ。前の保存が終わってから、最後の数字だけを保存する
  expect(saves.map(({ days }) => days)).toEqual([6]);
  await act(async () => saves[0].done());
  expect(saves.map(({ days }) => days)).toEqual([6, 4]);
  await view.rerender(<Stepper label="日数" unit="日前" value={4} min={1} max={14} onChange={onChange} />);
  await act(async () => saves[1].done());
  expect(screen.getByText('4日前')).toBeTruthy();
});
