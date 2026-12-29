# Research Desk · 科研手账（PWA 原型）

A local-first, offline-capable research notebook for reading papers, logging experiments, and recording research decisions — upgraded incrementally from v1.0 into an installable **Progressive Web App (PWA)**.

**No account, no backend, no API key, no build step.** This is an installable Web App (PWA), **not** a native APK/IPA installer.

---

## What's new in the PWA prototype

- **Web App Manifest** (`manifest.webmanifest`) with relative `id`, `start_url`, `scope`, `display: "standalone"`, and programmatically generated original icons (`192×192`, `512×512`, `maskable` variants, and `180×180` Apple touch icon).
- **Strict-allowlist Service Worker** (`sw.js`):
  - Precaches only the 8 same-origin static shell files (`./`, `./index.html`, `./manifest.webmanifest`, and `./icons/*.png`).
  - Never caches external literature URLs, non-GET requests, query-string URLs, or user records.
  - Cache names include the exact registration scope and version. Activation deletes only older caches in that namespace, never sibling scopes.
  - Safe update flow: precaches a new version from the server; it never automatically calls skipWaiting or reloads any page. Explicit activation is blocked during an edit or storage failure. Save all windows and export a backup, then refresh manually. Increment CACHE_VERSION when changing assets.
- **Clear install & environment guidance**:
  - Detects `file://`, insecure HTTP, `localhost`/`127.0.0.1`, HTTPS, `beforeinstallprompt`, iOS Safari manual install, and standalone mode.
- **Full v1.0 data-model compatibility**:
  - Keeps `localStorage` key `research-desk-v1` and `schema: 1` unchanged, along with all v1.0 validation, tombstone deletion, undo, corrupt-storage preservation, and CSV/JSON/Markdown export protections.

---

## Local loopback testing / 本地回环验证

Browsers **do not** allow Service Worker registration or PWA installation over `file://`. To test the PWA locally on your own machine (`127.0.0.1` / `localhost` is treated as a secure context):

Using Python 3:
```sh
python -m http.server 8000 --bind 127.0.0.1
```

Then open `http://127.0.0.1:8000/` in Chrome or Edge:
1. Open DevTools → Application → Manifest & Service Workers to confirm `manifest.webmanifest` and `sw.js` (scope `./`) are registered.
2. Test the "安装到设备" button (or address-bar install icon).
3. Toggle DevTools Network → Offline and reload to verify the app shell opens offline.

---

## Subsequent GitHub Pages verification / 后续 GitHub Pages 验证

Because `manifest.webmanifest` and `sw.js` use strictly relative paths (`./`, `./index.html`, `./icons/...`), the prototype is designed to work under a GitHub Pages subpath such as `https://<user>.github.io/research-desk/` without editing paths:

1. Publish this directory to an independent branch (do not push directly to `main` before review).
2. Only if you choose to deploy, enable GitHub Pages (HTTPS) and open the published HTTPS URL.
3. Verify manifest icons, scoped SW registration (`scope: https://<user>.github.io/research-desk/`), offline reload, and update banner on a version bump.
4. **Hardware verification note**: Real-device testing on physical **iPhone (iOS Safari)** and **Android (Chrome/Edge)** has **NOT** been performed yet and must be checked after HTTPS deployment.

---

## Origin isolation & iOS storage risk / 数据源隔离与 iOS 存储风险

- **Same-origin boundary**: Paths on the same origin share localStorage; use a dedicated trusted origin where possible. This app does not encrypt records. **No automatic cross-origin migration**: Opening `index.html` via `file://`, `http://127.0.0.1:8000/`, and `https://<user>.github.io/research-desk/` uses **three separate browser origins**. `localStorage` is strictly isolated per origin and will not migrate automatically. To move records between the single-file version and the PWA, use **下载 JSON** in the old version and **选择 JSON 备份（增量导入）** in the new version.
- **iOS WebKit storage eviction**: In standard iOS Safari browser tabs, script-writable storage (`localStorage`, Cache API) can be cleared after 7 days of inactivity under WebKit ITP. Installing the app to the Home Screen (`display: "standalone"`) exempts it from the 7-day Safari tab cap, but storage can still be evicted under OS disk pressure or app removal. **Export JSON backups regularly.**

---

### iPhone / iPad installation: preserve existing notes

Safari and the installed Home Screen web app have separate storage, even at the same URL. Install first, open the app from its icon while online, and then enter or import your notes. If you already entered notes in Safari, export JSON there and import that backup from the Home Screen app. Verify using a disposable note before migrating important records. See [WebKit's storage explanation](https://webkit.org/blog/14787/webkit-features-in-safari-17-2/#web-apps).

**iPhone / iPad 试用**：先在 Safari 添加到主屏幕，再通过图标联网打开、录入一条测试笔记；关闭网络重新打开，确认笔记仍在，然后测试 JSON 导出与导入。Safari 中已有笔记时，先在 Safari 导出 JSON，再从主屏幕应用导入。两者不会自动共享笔记。离线缓存仅覆盖工具界面，不包含链接论文或 PDF，也不提供电脑与手机之间的自动同步。真机尚未验收。

---

## Development and tests

With Node.js 18+ installed:
```sh
node --test test.cjs
```

The test suite preserves all 12 v1.0 core data-integrity tests and adds 8 PWA tests covering manifest schema, PNG dimensions, CSP & key preservation, SW strict allowlist, scope-specific cache isolation, non-destructive update flow, and install-state detection. All 20 passed (Node unit tests and mocked DOM/SW). A real desktop browser smoke test also saved a synthetic paper, stopped the loopback server, reloaded the cached app, confirmed the saved record, and removed the test entry. Actual device installation, mobile layout, HTTPS deployment, and browser update-version transition remain unverified.

Icons can be reproduced deterministically without external dependencies via:
```sh
python3 scripts/generate_icons.py
```

## License

MIT. See [LICENSE](LICENSE).

## Features and data safety

- Paper reading: original links, reading progress, evidence level, notes.
- Experiment log: model, dataset/hash, split, evaluation definition, seed, thresholds, metrics, runtime, hypothesis.
- Comparisons: descriptive percentage-point differences, missing-field warnings, no automatic significance claim.
- Decisions: hypotheses, strong baselines, stop rules, evidence, Go/Hold/No-Go.
- JSON backup merge and timestamped deletion markers; recent deletion undo; malformed existing storage is preserved.
- Records are not encrypted or automatically synchronized. If storage is full, changes may remain only in memory. Export backups before closing, changing origins or clearing browser data. Prefer one active editing window. Do not use this notebook as the only copy of irreplaceable data.

Initial v1.0 single-file mode remains supported: open index.html directly. Installation and service worker caching require a secure origin.

## AI assistance

Developed and reviewed with AI assistance. This is an experimental local-first tool, not a validated clinical or enterprise information system.
