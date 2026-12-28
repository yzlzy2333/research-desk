# Research Desk · 科研手账

A small, local-first research notebook for reading papers, logging experiments, and recording research decisions.

**No account, no API key, no install, no backend.** The interface is currently in Simplified Chinese. All records start empty.

## Quick start / 快速开始

1. Download `index.html` and open it in a modern browser (Chrome, Edge, Firefox, or Safari).
2. Add a paper, an experiment, or a research decision.
3. Save a JSON backup from the backup screen before clearing browser data or switching devices.

直接下载 `index.html` 后双击打开即可。无需部署服务器。

## Features

- **Paper reading:** original paper link, authors, tags, reading status, evidence-verification level, notes and next questions.
- **Experiment log:** model, dataset/hash, split, evaluation definition, seed, input size, batch, epochs, thresholds, metrics, runtime, artifacts and hypothesis.
- **Paired comparisons:** descriptive percentage-point differences, missing-field and unfinished-run warnings. No automatic significance claims.
- **Decision records:** hypothesis, strong baseline, preregistered stop condition, evidence and Go/Hold/No-Go decision.
- **Local backup:** schema-validated JSON merge using timestamps and deletion markers; recent deletion undo. Malformed existing data is preserved rather than overwritten.
- **Exports:** JSON, Markdown, UTF-8 CSV (with spreadsheet formula-prefix protections).
- Responsive dark interface, labeled forms and keyboard-accessible native dialogs.

## Data model / 数据安全

Records are stored in this browser's `localStorage` under the application key `research-desk-v1`. Data is not encrypted and is not automatically synchronized. If storage is unavailable or full, the app warns you and keeps changes only in the current session until exported. Clearing browser storage, opening a different local file path or changing browsers can affect access to records. Regularly export JSON; don't use this notebook as your only copy of irreplaceable data.

Import merges records by ID and modification time, retains unrelated records and respects timestamped deletion markers. This is not a conflict-free database; prefer one active editing tab and keep backups. An invalid saved payload is left unchanged and can be downloaded as original recovery text.

The application has no external scripts, trackers or background URLs. It opens literature links only when you click them. Do not put credentials or secrets in research notes.

本工具不自动判断论文创新性，也不自动选择最佳模型；指标对比是描述性结果，不代表统计显著性。

## Development and tests

The app is one self-contained HTML file. No external dependencies.

With Node.js 18+ installed:

```sh
node --test test.cjs
```

Tests cover schema and input validation, HTTPS URL restrictions, escape logic, difference calculations, deletion restoration, backup merge, corrupted and full storage, JSON/CSV/Markdown generation, plus form/compare flows with a deliberately mocked DOM and storage. They are not a real browser compatibility test.

Manual test checklist:
- Add/edit a paper; filter it by title/status.
- Create two clearly labeled test experiments with different mAP values. Check percentage-point changes, missing configuration and unfinished status warnings.
- Delete one test record, undo immediately, reload, then check persistence.
- Export a JSON backup, import it, and verify no duplicates; export CSV and Markdown.
- Resize the browser and verify navigation, form layout and keyboard focus.
- Backup before browser-data changes.

## License

MIT. See [LICENSE](LICENSE).

## AI assistance

This application was developed with AI assistance and reviewed for common data-integrity and input-handling issues. It is a lightweight experimental tool, not a validated clinical or enterprise information system.

