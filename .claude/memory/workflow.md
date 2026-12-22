# workflow: 自走の手順

## コマンド
- `npm run check`（型・lint・Knip・テスト）。CI（`.github/workflows/ci.yml`）も同じ内容。lint は警告0件まで。Knip（使われていないファイル・export・ライブラリを探す）が出したものは消す。Knip の思い違いの時だけ `knip.jsonc` に理由を書いて足す。ワークツリーの node_modules は本体へのジャンクションなので、そこで `npm install` しない（npm が全部を余分と見て消しかねない）。ライブラリを足す時は、`package.json` と `package-lock.json` を一時フォルダに写して `npm install -D <名前>@<版> --package-lock-only` で書き換えて戻す。手元で動かす分は本体のフォルダで `npm install --no-save <名前>@<版>`（main の `package.json` は変わらない。その PR が入る前に本体で `npm ci` すると消えるので、もう一度入れる）（2026-11-02）
- `npx expo start`（iPhoneのExpo GoでQRを読む）。iPhone の Expo Go も PC と同じ Expo アカウントでログインしていないと開けない。パスワードはオーナーが入れる（2026-10-30、PC 側の起動方法を変えても開かず、ログインで開いた）
- Android の Expo Go ではこのアプリは起動しない（expo-notifications の一部 ExpoTopicSubscriptionModule が SDK 53 から Android の Expo Go に入っていない。2026-10-31 エミュレーターで確認）。Android の画面を確かめるには開発ビルド（`npx expo run:android`）か EAS のビルドを使う。エミュレーターは AVD `Medium_Phone_API_36.1`。USB で実機がつながっていることがあるので、adb は必ず `-s emulator-5554` を付ける
- テストはチリの時間帯で動く（`jest.timezone.js`。夏時間の切り替えで0時が無い日がある）。今の判定結果は `src/engine/regression.test.ts` に固定してあり、判定を変える時はここも意図して書き換える
- 画面全体のテストは `src/ui/App.test.tsx` と `App.<画面>.test.tsx`（calendar・alerts・notifications・settings）に分けてある。共通の偽物・データ・`setup()` は `src/ui/testApp.tsx`。テストファイルではこれを**いちばん先に** import する（中の `jest.mock` をアプリのコードより先に効かせるため）（2026-11-02 D1）

## ライブラリを足す時
- 原則 Expo Go に入っているモジュールだけ使う。例外はウィジェットの expo-widgets / @expo/ui（2026-12-22、オーナー 10-30 決定）: Expo Go では動かないので `useWidgetSync` で require を try で囲み、確認は TestFlight。追加は `npx expo install` ではなく `node_modules/expo/bundledNativeModules.json` の版で `npm install --save-exact`（expo install は新しすぎる版を入れた）
- ネイティブの `expo-*` は `node_modules/expo/bundledNativeModules.json` の版に**固定**する（`npx expo install` はネットの最新を入れることがある）。新しすぎると iOS が起動直後に「DYLD Symbol missing」で落ちる（2026-10-29 expo-font 58.0.11）。`src/dependencies.test.ts` で検査
- 通信しないことを確かめ、`src/dependencies.test.ts` に追記（`src/noNetwork.test.ts` とESLintが通信を検出する）
- Expo API は SDK ごとに変わる。使う前に `AGENTS.md` の手順で v58 のドキュメントを確認
- React Compiler は app.json の `experiments.reactCompiler` で全部の画面とフックに効かせている（2026-11-02 E1、babel-preset-expo に同梱）。部品の中（中の関数も含む）に `try … finally` や、try の中の `? :`・`&&`・`?.` があると、その部品ごと黙って飛ばされる（壊れないが効かない）。Promise の `.catch` / `.finally` で書く。普段の Jest は変換前のコードで動く

## 進め方
1. `claude/<目的>` ブランチを切る
2. engine はテストを先に書く
3. `npm run check` を通す
4. コミット → push → PR（本文: 目的 / 変更点 / iPhoneでの確認方法）
5. CI が赤なら直して再push。テストを消したり飛ばしたりしない
6. マージはオーナーが iPhone で確認してから
