import fs from 'node:fs';
import path from 'node:path';

// ESLintをすり抜ける書き方（globalThis.fetch など）も含めて、通信コードが無いことを確かめる
const FORBIDDEN = [
  /\bfetch\s*\(/,
  /\bXMLHttpRequest\b/,
  /\bWebSocket\b/,
  /\bEventSource\b/,
  /from\s+['"](axios|expo-network|expo-updates)['"]/,
  /https?:\/\//,
];

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(full);
    return /\.(ts|tsx)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [full] : [];
  });
}

// 通信を数えるところ（設定の「プライバシー」の外部送信の件数）は、数えるために通信のAPIに触れる
const COUNTER = path.join('data', 'network.ts');
// 端末のブラウザで開くだけのページ（プライバシーポリシーと、お問い合わせフォーム）。ほかのURLは書けない
const PAGES = [
  "'https://michan1207.github.io/karenda/privacy.html'",
  "'https://docs.google.com/forms/d/e/1FAIpQLSe5p2Kb3yIe-o6p5vSq39-Goz4cq98dwWc2D_2gtf-dzJLvMA/viewform'",
];

it('contains no network code in app sources', () => {
  const offenders = sourceFiles(__dirname).filter((file) => !file.endsWith(COUNTER)).flatMap((file) => {
    const text = PAGES.reduce((rest, page) => rest.replace(page, ''), fs.readFileSync(file, 'utf8'));
    return FORBIDDEN.filter((re) => re.test(text)).map((re) => `${path.relative(__dirname, file)}: ${re}`);
  });
  expect(offenders).toEqual([]);
});
