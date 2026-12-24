import { CONFIG, validateConfig, canConnect } from './config.js';

export const checks = Object.freeze([
  ['設定ファイル', () => validateConfig(CONFIG)],
  ['バージョン一致', (env) => env.pageVersion === CONFIG.version],
  ['開発モード以外を拒否', () => !validateConfig({...CONFIG, environment: 'PRODUCTION'}) && !validateConfig({...CONFIG, environment: 'TEST'})],
  ['業務サーバー接続禁止', () => !canConnect() && !validateConfig({...CONFIG, apiEnabled: true}) && !validateConfig({...CONFIG, apiEndpoint: 'https://example.invalid/'})],
  ['保存領域の名称を分離', () => CONFIG.databaseName.startsWith('someone-system-development-') && CONFIG.storageNamespace.startsWith('someone-system:development:') && CONFIG.cachePrefix.startsWith('someone-system-development-') && !validateConfig({...CONFIG, databaseName: 'payroll'})],
  ['HTTPS・安全なブラウザ環境', (env) => env.protocol === 'https:' && env.secureContext === true],
  ['共通画面スタイル読込', (env) => env.styleVersion === CONFIG.version]
].map(Object.freeze));

export function diagnose(env) {
  return checks.map(([label, check]) => {
    try { return {label, ok: check(env) === true}; }
    catch { return {label, ok: false}; }
  });
}
