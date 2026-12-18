# Privacy Policy — DOM2API

**Effective Date:** December 18, 2026

DOM2API is a 100% local-first developer tool. It does not collect, transmit, sell, or share any user data or browsing activity.

## Data Handling

- **Zero Telemetry & Zero External Servers:** DOM2API contains no analytics, tracking pixels, crash reporters, or remote API endpoints. All request inspection, DOM-to-API matching, TypeScript inference, code generation, and response mocking happen entirely inside your browser.
- **Ephemeral Tab Memory:** Captured API responses and DOM snapshots are held only in memory for the active tab's lifecycle (up to 150 records per tab) and are discarded when the tab navigates/closes or when you click **Clear**.
- **Local Storage Only:** Mock rules and theme preferences are saved locally in `browser.storage.local` on your device. Site-scoped Mock rules may be cached in the corresponding origin's `localStorage` solely so `document_start` requests can be mocked immediately on reload.
- **Sensitive Header Protection:** Authentication headers (`Authorization`, `X-API-Key`, `Cookie`, etc.) are masked/redacted by default in the inspector and exported code snippets unless you explicitly opt in to view or copy them.

## Chrome Permissions Justification

| Permission / Host Access | Why It Is Needed |
| :--- | :--- |
| `sidePanel` | Displays the DOM2API Side Panel workbench alongside the webpage you are debugging. |
| `storage` | Persists your local Mock rules and light/dark theme preference in `browser.storage.local`. |
| `<all_urls>` (Content Scripts) | Allows you to inspect elements, trace `fetch`/`XHR`/SSR payloads, highlight matching DOM nodes, and apply origin-scoped Mocks on any website or `localhost` app you choose to debug. |

*Note: DOM2API does **not** request the `tabs` permission or read your browsing history.*
