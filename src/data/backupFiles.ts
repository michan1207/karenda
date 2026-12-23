import { getDocumentAsync } from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import { shareAsync } from 'expo-sharing';
import { Platform } from 'react-native';

/** バックアップのファイルを渡す口と受け取る口。画面のテストでは偽物に差し替える */
export type BackupFiles = {
  /** 共有メニューで渡す。どこに保存するかは使う人が選ぶ */
  share(text: string, name: string): Promise<void>;
  /** ファイルを選んでもらい、中身を返す。やめた時は null */
  pick(): Promise<string | null>;
  /** 一時置き場に残っているバックアップを消す */
  clear(): void;
};

// 一時置き場の片づけに失敗しても、書き出し・読み込みそのものは止めない
const removeQuietly = (file: File) => {
  try {
    if (file.exists) file.delete();
  } catch {}
};

const clear = () => {
  try {
    for (const entry of Paths.cache.list()) if (entry instanceof File && entry.name.startsWith('cocomia-backup-')) removeQuietly(entry);
  } catch {}
};

export const deviceBackupFiles: BackupFiles = {
  clear,
  async share(text, name) {
    clear();
    const file = new File(Paths.cache, name);
    file.create({ overwrite: true });
    try {
      await file.write(text);
      await shareAsync(file.uri, { mimeType: 'application/json', UTI: 'public.json', dialogTitle: 'バックアップを保存' });
    } finally {
      // Android は共有の画面が閉じたあとに保存先のアプリが読みに来ることがあるので、ここでは消さず、次に開いた時に消す
      if (Platform.OS !== 'android') removeQuietly(file);
    }
  },
  async pick() {
    // 種類で絞ると iPhone で選べないことがあるので、何でも選べるようにして中身で確かめる
    const result = await getDocumentAsync({ type: '*/*', copyToCacheDirectory: true });
    if (result.canceled) return null;
    const file = new File(result.assets[0].uri);
    try {
      return await file.text();
    } finally {
      removeQuietly(file);
    }
  },
};
