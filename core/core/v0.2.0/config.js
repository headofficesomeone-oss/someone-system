// 公開可能な開発設定のみ。秘密鍵・トークン・職員情報は置かない。
export const CONFIG = Object.freeze({
  systemId: 'someone-system',
  version: '0.2.0',
  environment: 'DEVELOPMENT',
  apiEnabled: false,
  apiEndpoint: null,
  storageNamespace: 'someone-system:development:common-core',
  databaseName: 'someone-system-development-common-core',
  cachePrefix: 'someone-system-development-common-core-'
});

export function validateConfig(c) {
  return !!c &&
    c.systemId === 'someone-system' &&
    c.version === '0.2.0' &&
    c.environment === 'DEVELOPMENT' &&
    c.apiEnabled === false &&
    c.apiEndpoint === null &&
    c.storageNamespace === 'someone-system:development:common-core' &&
    c.databaseName === 'someone-system-development-common-core' &&
    c.cachePrefix === 'someone-system-development-common-core-';
}

// このリリースは開発画面専用。後工程で接続契約を実装する。
export function canConnect() {
  return false;
}
