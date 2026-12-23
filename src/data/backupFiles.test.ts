import { shareAsync } from 'expo-sharing';
import { Platform } from 'react-native';

import { deviceBackupFiles } from './backupFiles';

const mockDisk = new Map<string, string>();
jest.mock('expo-document-picker', () => ({ getDocumentAsync: jest.fn() }));
jest.mock('expo-sharing', () => ({ shareAsync: jest.fn(async () => {}) }));
jest.mock('expo-file-system', () => {
  class File {
    name: string;
    constructor(...parts: unknown[]) {
      this.name = parts.at(-1) as string;
    }
    get uri() {
      return `file:///cache/${this.name}`;
    }
    get exists() {
      return mockDisk.has(this.name);
    }
    create() {
      mockDisk.set(this.name, '');
    }
    async write(text: string) {
      mockDisk.set(this.name, text);
    }
    delete() {
      mockDisk.delete(this.name);
    }
  }
  return { File, Paths: { cache: { list: () => [...mockDisk.keys()].map((name) => new File(name)) } } };
});

const os = Platform.OS;
beforeEach(() => mockDisk.clear());
afterEach(() => {
  Platform.OS = os;
});

it('leaves no backup behind on iPhone once it is handed over', async () => {
  Platform.OS = 'ios';
  await deviceBackupFiles.share('locked', 'cocomia-backup-2026-12-23.json');
  expect(shareAsync).toHaveBeenCalledWith('file:///cache/cocomia-backup-2026-12-23.json', expect.anything());
  expect([...mockDisk.keys()]).toEqual([]);
});

it('keeps it on Android for the app that saves it later, and clears it next time without touching other files', async () => {
  Platform.OS = 'android';
  mockDisk.set('other.json', 'x');
  await deviceBackupFiles.share('locked', 'cocomia-backup-2026-12-22.json');
  await deviceBackupFiles.share('locked', 'cocomia-backup-2026-12-23.json');
  expect([...mockDisk.keys()]).toEqual(['other.json', 'cocomia-backup-2026-12-23.json']);
  deviceBackupFiles.clear();
  expect([...mockDisk.keys()]).toEqual(['other.json']);
});
