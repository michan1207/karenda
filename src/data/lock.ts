import { requireOptionalNativeModule } from 'expo';
import { authenticateAsync, getEnrolledLevelAsync, SecurityLevel } from 'expo-local-authentication';

/** アプリのロックを開ける本人確認。顔や指紋は iPhone の中で確かめ、アプリには結果だけが届く。画面のテストでは偽物に差し替える */
export type Authenticator = {
  /** この iPhone に Face ID かパスコードが設定されていて、確かめられるか */
  isAvailable(): Promise<boolean>;
  authenticate(): Promise<boolean>;
  /** Android のアプリの切り替え画面に中身を出さない。iPhone は画面側（App.tsx）でおおうので、何もしない */
  coverInSwitcher(on: boolean): Promise<void>;
};

// 自前の小さな部品（modules/screen-cover、Android だけ）。iPhone と Expo Go には入っていないので null になる
const ScreenCover = requireOptionalNativeModule<{ setCovered(on: boolean): Promise<void> }>('ScreenCover');

export const deviceAuthenticator: Authenticator = {
  async isAvailable() {
    return (await getEnrolledLevelAsync()) !== SecurityLevel.NONE;
  },
  async authenticate() {
    // Face ID がうまくいかない時は、iPhone のパスコードでも開けるようにする
    const result = await authenticateAsync({ promptMessage: 'Cocomia のロックを解除', cancelLabel: 'キャンセル' });
    return result.success;
  },
  async coverInSwitcher(on) {
    await ScreenCover?.setCovered(on);
  },
};
