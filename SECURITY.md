# Security Policy & Threat Model

## Architecture & Trust Boundaries

DOM2API uses Chrome Manifest V3's **dual-world content script** architecture:

1. **MAIN World (`entrypoints/interceptor.content.ts`)**: Runs in the same JS execution context as the host webpage so it can observe `window.fetch`, `XMLHttpRequest`, and hydration globals (`__NEXT_DATA__`, `__INITIAL_STATE__`, etc.).
2. **Isolated World (`entrypoints/content.ts`)**: Runs in Chrome's isolated content-script world, builds the `ApiIndex`, renders the Shadow DOM overlay, and communicates with the extension Side Panel over `browser.runtime`.
3. **Extension Runtime (`entrypoints/background.ts`, `entrypoints/sidepanel/*`)**: Persists user Mock rules in `browser.storage.local` and renders the Side Panel UI.

### Important Threat-Model Notes

- **MAIN world is NOT isolated from host page scripts.** Any JavaScript running on the host origin already shares `window`, `window.fetch`, `XMLHttpRequest`, and `window.localStorage`. For this reason, DOM2API **does not** claim that a page-visible `postMessage` nonce prevents a malicious same-origin script from forging events or overriding `fetch` on its own page.
- **Boundary validation protects the extension UI.** `entrypoints/content.ts` validates and sanitizes every `DOM2API_API_CAPTURED` payload (`sanitizeCapturedRecord` in `src/core/bridgeValidation.ts`) — enforcing primitive types, bounded string lengths, valid status ranges, and stripping `__proto__`/`constructor`/`prototype` keys — so malformed or adversarial page messages cannot crash the Side Panel or pollute prototypes.
- **Origin-scoped Mock rules & `localStorage` caching.**
  - `browser.storage.local` stores all user Mock rules inside the extension. `content.ts` only forwards rules matching the current `window.location.origin` (or explicit global rules) to the MAIN world.
  - Only **site-scoped** (`scopeOrigin === window.location.origin`) enabled rules are cached in the page's `localStorage` (`__DOM2API_MOCK_CACHE_V1__`) for `document_start` interception before async storage resolves. Global rules (with empty `scopeOrigin`) are **never** written to host `localStorage`, preventing cross-site rule leakage.
- **Prototype pollution & ReDoS guards.** `src/core/mockEngine.ts` blocks `__proto__`, `constructor`, and `prototype` in JSONPath patching (`Object.hasOwn` semantics) and rejects overly long or nested-quantifier `/regex/` patterns when matching URLs or importing rule files.

## Sensitive Header Redaction

- By default, `cURL`, `fetch`, and `Python requests` exports (`src/core/codegen.ts`) strip browser noise headers (`cookie`, `user-agent`, `sec-ch-ua*`, etc.) and **redact sensitive authentication headers** (`Authorization`, `Proxy-Authorization`, `X-API-Key`, `X-Auth-Token`, `X-CSRF-Token`, `*secret*`, etc.) to `<REDACTED>` (preserving auth scheme prefixes such as `Bearer <REDACTED>`).
- The Side Panel request inspector (`RequestInfo`) also masks sensitive header values by default until explicitly revealed.
- Exporting plaintext auth headers requires an explicit per-modal opt-in checkbox with a visible warning.

## Reporting a Vulnerability

If you discover a security issue in DOM2API (for example, cross-origin rule leakage, extension UI XSS, or bypass of boundary validation), please open a private security advisory on GitHub or contact the maintainer listed in `package.json` / repository metadata before public disclosure.
