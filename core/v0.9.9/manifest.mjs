// Known release files; normalized UTF-8 text SHA-256. No credentials or business data.
export const RELEASES = [
  {
    "id": "C13-2",
    "title": "認証・権限照合",
    "version": "0.9.2",
    "route": "auth-connect-test/",
    "files": [
      {
        "path": "auth-connect-test/index.html",
        "kind": "html",
        "sha256": "becce18dd1ed3dff5f39b81fc87e3f1e78354483f9cfa3a601f399c28b5b0d9f"
      },
      {
        "path": "core/v0.9.2/auth-connector.mjs",
        "kind": "js",
        "sha256": "c7c0afadefaa6dc7c6e269d2f3309dc7f3c1cd36d297966f52d8156c1b75f187"
      },
      {
        "path": "core/v0.9.2/auth-page.mjs",
        "kind": "js",
        "sha256": "e9d62da64c05a3691ea8d3ef5cc32158fdc113af72c94ff8d0326b5a76ce884c"
      },
      {
        "path": "core/v0.9.2/style.css",
        "kind": "css",
        "sha256": "04ab675bab5cdc895340d967405e41c2eaab5d40c8d10862131321646f9b6758"
      }
    ]
  },
  {
    "id": "C13-3",
    "title": "通信・端末保存・重複防止",
    "version": "0.9.3",
    "route": "sync-test/",
    "files": [
      {
        "path": "core/v0.9.3/auth-connector.mjs",
        "kind": "js",
        "sha256": "c7c0afadefaa6dc7c6e269d2f3309dc7f3c1cd36d297966f52d8156c1b75f187"
      },
      {
        "path": "core/v0.9.3/style.css",
        "kind": "css",
        "sha256": "6d15f02ce9baf0bd77598931bc8f0f3066e36fef4d32d4e4ce0da1be8073eeaa"
      },
      {
        "path": "core/v0.9.3/sync-page.mjs",
        "kind": "js",
        "sha256": "ee9da01802c9792fbdaa3682e9e5434b7321d342b19602bb54dd0e03a00cd9d9"
      },
      {
        "path": "core/v0.9.3/sync.mjs",
        "kind": "js",
        "sha256": "9fea9896d7ab2ade9e8d5c8b56ccd0cf5a73f772422578bfcd7e03804ffe9237"
      },
      {
        "path": "sync-test/index.html",
        "kind": "html",
        "sha256": "b740a0a40a2ab9c8319b7b9788ba310a48c814b8373af4652cffad7ebfcdb03a"
      }
    ]
  },
  {
    "id": "C13-4",
    "title": "シフト情報取得・差分更新",
    "version": "0.9.4",
    "route": "master-test/",
    "files": [
      {
        "path": "core/v0.9.4/auth-connector.mjs",
        "kind": "js",
        "sha256": "c7c0afadefaa6dc7c6e269d2f3309dc7f3c1cd36d297966f52d8156c1b75f187"
      },
      {
        "path": "core/v0.9.4/master-page.mjs",
        "kind": "js",
        "sha256": "ee540f02eea0a9331d02a8f38dab60be97e2d0d6be7ae6c82abdcc93224cc7ff"
      },
      {
        "path": "core/v0.9.4/master.mjs",
        "kind": "js",
        "sha256": "6619e0058ace6d08a9dd79ec0c621a695794853f1b5c91a6189da0b7d0cb9c3b"
      },
      {
        "path": "core/v0.9.4/style.css",
        "kind": "css",
        "sha256": "235ccea336e82fea033feee01394aa0cc1def933bc1483463f2e0edd66fa74ef"
      },
      {
        "path": "master-test/index.html",
        "kind": "html",
        "sha256": "d5676a60d4e073127d454cf5db466002c58759c23f5fb14c59adb3f0106ae25d"
      }
    ]
  },
  {
    "id": "C13-5",
    "title": "行動イベント・自動処理",
    "version": "0.9.5",
    "route": "event-connect-test/",
    "files": [
      {
        "path": "core/v0.9.5/auth-connector.mjs",
        "kind": "js",
        "sha256": "c7c0afadefaa6dc7c6e269d2f3309dc7f3c1cd36d297966f52d8156c1b75f187"
      },
      {
        "path": "core/v0.9.5/event-page.mjs",
        "kind": "js",
        "sha256": "2a548a8861052613cf98e692a265c99e8cacd94bde7f5497d3d514f11c76f1b4"
      },
      {
        "path": "core/v0.9.5/event-rules.mjs",
        "kind": "js",
        "sha256": "9d758e2a5b56b9fc5554d7d35a43f61cd635ffdb66314e321cbe0be20c15cd09"
      },
      {
        "path": "core/v0.9.5/event-store.mjs",
        "kind": "js",
        "sha256": "526198b001be336441cc87e6e38b149b188953bc339419f883915520c934379d"
      },
      {
        "path": "core/v0.9.5/event-transport.mjs",
        "kind": "js",
        "sha256": "52102e7a67668188139b5feac15ad5d993bd21b51979cb02a37a84d1e39d6149"
      },
      {
        "path": "core/v0.9.5/master.mjs",
        "kind": "js",
        "sha256": "6619e0058ace6d08a9dd79ec0c621a695794853f1b5c91a6189da0b7d0cb9c3b"
      },
      {
        "path": "core/v0.9.5/style.css",
        "kind": "css",
        "sha256": "05bc33197e0a82917d603686ad7d0100f50a1108f2d4932f142fe1099503e3da"
      },
      {
        "path": "event-connect-test/index.html",
        "kind": "html",
        "sha256": "b596bb7c842d42c14d7c62c1e5550131b4b5622499e514463c58986bc5e2a54b"
      }
    ]
  },
  {
    "id": "C13-6",
    "title": "オフライン・復元",
    "version": "0.9.6",
    "route": "offline-test/",
    "files": [
      {
        "path": "core/v0.9.6/auth-connector.mjs",
        "kind": "js",
        "sha256": "c7c0afadefaa6dc7c6e269d2f3309dc7f3c1cd36d297966f52d8156c1b75f187"
      },
      {
        "path": "core/v0.9.6/event-rules.mjs",
        "kind": "js",
        "sha256": "9d758e2a5b56b9fc5554d7d35a43f61cd635ffdb66314e321cbe0be20c15cd09"
      },
      {
        "path": "core/v0.9.6/event-store.mjs",
        "kind": "js",
        "sha256": "2992b7b7e255f8ab93f4143b9e1f25fd18ff6ad0e685acd6593fe3921847b8ba"
      },
      {
        "path": "core/v0.9.6/event-transport.mjs",
        "kind": "js",
        "sha256": "52102e7a67668188139b5feac15ad5d993bd21b51979cb02a37a84d1e39d6149"
      },
      {
        "path": "core/v0.9.6/offline-auth.mjs",
        "kind": "js",
        "sha256": "3b453d91bb1521988a7903c306768b0059cb980aff3be64e8ad3717cdfb0dd03"
      },
      {
        "path": "core/v0.9.6/offline-page.mjs",
        "kind": "js",
        "sha256": "ab46d1bed643258a4e09ca765422fb7cd5ab328d4182c4d358948c1b8987ce8b"
      },
      {
        "path": "core/v0.9.6/offline-rules.mjs",
        "kind": "js",
        "sha256": "3d8af85b8c1d7a2f043f2e39e4488bc3b1579182a4959a2bb355ccb6ea4ae300"
      },
      {
        "path": "core/v0.9.6/style.css",
        "kind": "css",
        "sha256": "cd9cf01d301b5b2034c7b0caa3104189327e75e7f11efe5da061aa7c6b996cb7"
      },
      {
        "path": "offline-test/index.html",
        "kind": "html",
        "sha256": "02bcc6e3d9e71daa697c9e2b2144b95320ed272ca55e8e515831249e825824dc"
      },
      {
        "path": "offline-test/sw.js",
        "kind": "js",
        "sha256": "c18b4a7e781d0098eea7ff5395e912fac4913f83a59623d8d6a150b3a404bf46"
      }
    ]
  },
  {
    "id": "C13-7",
    "title": "複数端末・重複・権限変更",
    "version": "0.9.7.1",
    "route": "device-connect-test/",
    "files": [
      {
        "path": "core/v0.9.7.1/device-page.js",
        "kind": "js",
        "sha256": "d2841e0e96103e5edd16a6c9f1478592fcc8deea0ee5624d60eaea2d26519af3"
      },
      {
        "path": "core/v0.9.7.1/diagnostics.mjs",
        "kind": "js",
        "sha256": "8d6b0d2adf254b01ca71a634af324b9469425538700625f7ee0b6b5908b24aec"
      },
      {
        "path": "core/v0.9.7.1/style.css",
        "kind": "css",
        "sha256": "7432e354c79b211e0ace359cf82ad165c34a2fb5335c83a06518b6205ca3904e"
      },
      {
        "path": "device-connect-test/index.html",
        "kind": "html",
        "sha256": "f452dc540fa6d0f6ad7289e7b9d3aa40508811732a44b973c354809c88e85e3c"
      }
    ]
  },
  {
    "id": "C13-8",
    "title": "業務アプリ・共通接続",
    "version": "0.9.8",
    "route": "app-connect-test/",
    "files": [
      {
        "path": "app-connect-test/index.html",
        "kind": "html",
        "sha256": "d35f6647bf52e0376a367a705ba9046071948abd11c8e7aa514d75825825f132"
      },
      {
        "path": "core/v0.9.8/access-cache.mjs",
        "kind": "js",
        "sha256": "830c9e13ea8049384620ba3ba4295c95679623a7db12cc5ffb5093e7bc3ae436"
      },
      {
        "path": "core/v0.9.8/app-page.mjs",
        "kind": "js",
        "sha256": "42efbb25426cc73fa3de6c37f8a7d95650c846d7455732ee9ef1eedb38be2648"
      },
      {
        "path": "core/v0.9.8/auth-connector.mjs",
        "kind": "js",
        "sha256": "fafadee646942e9d0d6c2182c358d7f14edc00d4cd4e8b90ca04675808072a0c"
      },
      {
        "path": "core/v0.9.8/diagnostics.mjs",
        "kind": "js",
        "sha256": "9a36339af377011bacb790ce53ede17efb50e343362f1404fb29796dbfd483be"
      },
      {
        "path": "core/v0.9.8/master.mjs",
        "kind": "js",
        "sha256": "ba8af0f51e1ee11301ce56ebef55120e59e2838800948ccfab9fe61a3a0b3b9b"
      },
      {
        "path": "core/v0.9.8/style.css",
        "kind": "css",
        "sha256": "372cae9913bc6514f9abb0ccf1432223db002ed3b0d1d9ae20a930b9f741916c"
      }
    ]
  }
];
