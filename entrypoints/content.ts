import { getBridgeTargetOrigin, sanitizeCapturedRecord } from '../src/core/bridgeValidation';
import { t as translateUi, type Locale } from '../src/core/i18n';
import { ApiIndex } from '../src/core/indexer';
import { filterRulesForPage, splitJsonPath } from '../src/core/mockEngine';
import {
  filterLeavesByField,
  findMatchingDomNodes,
  type DomHighlightMatch,
} from '../src/core/reverseHighlight';
import {
  BRIDGE_CHANNEL,
  MOCK_PAUSED_KEY,
  MOCK_STORAGE_KEY,
  OVERLAY_ROOT_ID,
  PANEL_PORT_NAME,
  type BridgeMessage,
  type ElementSnapshot,
  type MockRule,
  type RuntimeEvent,
  type RuntimeRequest,
  type TabStateSnapshot,
  type TraceMatch,
} from '../src/core/types';

function buildShortSelector(el: Element): string {
  const tag = el.tagName.toLowerCase();
  if (el.id) return `${tag}#${el.id}`;
  const cls =
    typeof el.className === 'string'
      ? el.className
          .trim()
          .split(/\s+/)
          .filter(Boolean)
          .slice(0, 2)
          .join('.')
      : '';
  return cls ? `${tag}.${cls}` : tag;
}

function getDirectText(el: Element): string {
  let out = '';
  for (const child of el.childNodes) {
    if (child.nodeType === Node.TEXT_NODE) {
      out += child.textContent ?? '';
    }
  }
  return out.replace(/\s+/g, ' ').trim();
}

function resolveEventTarget(e: Event): Element | null {
  const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
  for (const node of path) {
    if (node instanceof Element && node.id === OVERLAY_ROOT_ID) {
      return null;
    }
  }
  for (const node of path) {
    if (node instanceof Element) {
      return node;
    }
  }
  return e.target instanceof Element && e.target.id !== OVERLAY_ROOT_ID ? e.target : null;
}

function extractCardContextText(el: Element, ownFullLength: number): string {
  const semanticSelector =
    'article, li, tr, [role="listitem"], [role="row"], [class*="card"], [class*="item"], [class*="row"]';
  const rootNode = el.getRootNode();
  const shadowHost = rootNode instanceof ShadowRoot ? rootNode.host : null;
  const semanticContainer =
    el.closest(semanticSelector) ?? shadowHost?.closest(semanticSelector) ?? shadowHost;
  if (
    semanticContainer &&
    semanticContainer !== document.body &&
    semanticContainer !== document.documentElement
  ) {
    const raw = (
      (semanticContainer as HTMLElement).innerText ??
      semanticContainer.textContent ??
      ''
    )
      .replace(/\s+/g, ' ')
      .trim();
    if (raw.length > ownFullLength && raw.length <= 1200) {
      return raw.slice(0, 600);
    }
  }

  let ancestor: Element | null = el.parentElement;
  for (let i = 0; i < 2 && ancestor?.parentElement; i++) {
    if (
      ancestor.parentElement === document.body ||
      ancestor.parentElement === document.documentElement
    ) {
      break;
    }
    ancestor = ancestor.parentElement;
  }
  if (!ancestor || ancestor === document.body || ancestor === document.documentElement) {
    return '';
  }
  return ((ancestor as HTMLElement).innerText ?? ancestor.textContent ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 600);
}

function createElementSnapshot(el: Element): ElementSnapshot {
  const htmlEl = el as HTMLElement;
  const textContent = (htmlEl.innerText ?? el.textContent ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 280);
  const ownText = getDirectText(el).slice(0, 240);
  const img = el.tagName === 'IMG' ? (el as HTMLImageElement) : el.querySelector('img');
  const input =
    el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement ? el : null;
  // Only inherit closest <a> href when clicking the <a> itself or a non-text element (e.g. <img> / icon) inside it,
  // so clicking a price/date/title child inside a card-wrapping <a> traces that child's value instead of the link URL.
  const anchor =
    el.tagName === 'A'
      ? (el as HTMLAnchorElement)
      : !ownText && !textContent
        ? el.closest('a')
        : null;
  const shadowText = el.shadowRoot
    ? (el.shadowRoot.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 240)
    : '';
  const timeEl = el.matches('time, relative-time, local-time')
    ? el
    : el.closest('time, relative-time, local-time');
  const datetime = timeEl?.getAttribute('datetime')?.trim() || '';

  return {
    tagName: el.tagName,
    selector: buildShortSelector(el),
    ownText,
    textContent,
    contextText: extractCardContextText(el, textContent.length),
    imgSrc: img ? img.currentSrc || img.getAttribute('src') || '' : '',
    href: anchor ? anchor.getAttribute('href') || anchor.href || '' : '',
    inputValue: input ? input.value.slice(0, 240) : '',
    ariaLabel: el.getAttribute('aria-label') ?? el.getAttribute('title') ?? '',
    ...(datetime ? { datetime } : {}),
    ...(shadowText ? { shadowText } : {}),
  };
}

function detectContentLocale(): Locale {
  try {
    const lang =
      browser.i18n?.getUILanguage?.() ||
      (typeof navigator !== 'undefined' ? navigator.language : '') ||
      '';
    return lang.toLowerCase().startsWith('zh') ? 'zh' : 'en';
  } catch {
    return 'en';
  }
}

function readablePath(jsonPath: string, locale: Locale): string {
  const parts = splitJsonPath(jsonPath).map((p) => `${p.key}${p.index}`);
  if (parts.length === 0) return translateUi(locale, 'ui.wholeResponse');
  return parts.length > 3 ? `… › ${parts.slice(-3).join(' › ')}` : parts.join(' › ');
}

class OverlayManager {
  private host: HTMLDivElement | null = null;
  private shadow: ShadowRoot | null = null;
  private hoverBox: HTMLDivElement | null = null;
  private hoverLabel: HTMLDivElement | null = null;
  private reverseContainer: HTMLDivElement | null = null;
  private activeMatches: DomHighlightMatch[] = [];
  private hoverVisible = false;
  private rafPending = false;

  private ensureMounted(): void {
    if (this.host && this.host.isConnected && this.shadow) return;

    const existing = document.getElementById(OVERLAY_ROOT_ID);
    if (existing) existing.remove();

    const host = document.createElement('div');
    host.id = OVERLAY_ROOT_ID;
    host.style.cssText =
      'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:2147483647;';
    const shadow = host.attachShadow({ mode: 'open' });

    const style = document.createElement('style');
    style.textContent = `
      * { box-sizing: border-box; font-family: "Inter", "Segoe UI", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif; }
      .hover-box {
        position: fixed;
        top: 0;
        left: 0;
        opacity: 0;
        border: 1.5px solid #2563EB;
        background: rgba(37, 99, 235, 0.08);
        border-radius: 5px;
        pointer-events: none;
        will-change: transform, width, height, opacity;
        transition:
          transform 110ms cubic-bezier(0.22, 1, 0.36, 1),
          width 110ms cubic-bezier(0.22, 1, 0.36, 1),
          height 110ms cubic-bezier(0.22, 1, 0.36, 1),
          opacity 140ms ease-out;
      }
      .hover-label {
        position: fixed;
        top: 0;
        left: 0;
        opacity: 0;
        background: #111827;
        color: #F9FAFB;
        font-size: 11.5px;
        font-weight: 500;
        line-height: 1.35;
        padding: 4px 8px;
        border-radius: 6px;
        border: 1px solid rgba(255, 255, 255, 0.08);
        box-shadow: 0 4px 14px rgba(0, 0, 0, 0.18);
        max-width: 300px;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        pointer-events: none;
        will-change: transform, opacity;
        transition:
          transform 110ms cubic-bezier(0.22, 1, 0.36, 1),
          opacity 140ms ease-out;
      }
      .rev-box {
        position: fixed;
        border: 1.5px solid #2563EB;
        background: rgba(37, 99, 235, 0.09);
        border-radius: 5px;
        pointer-events: none;
      }
      .rev-box.rev-animate {
        opacity: 1;
        scale: 1;
        transition:
          opacity 200ms cubic-bezier(0.22, 1, 0.36, 1),
          scale 200ms cubic-bezier(0.22, 1, 0.36, 1);
      }
      @starting-style {
        .rev-box.rev-animate {
          opacity: 0;
          scale: 0.96;
        }
      }
      .rev-pill {
        position: absolute;
        top: -20px;
        left: -1px;
        background: #1D4ED8;
        color: #FFFFFF;
        font-size: 10.5px;
        font-weight: 500;
        font-family: "JetBrains Mono", "Cascadia Mono", Consolas, monospace;
        padding: 2px 6px;
        border-radius: 4px 4px 4px 0;
        box-shadow: 0 2px 8px rgba(0, 0, 0, 0.16);
        white-space: nowrap;
        max-width: 260px;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      @media (prefers-reduced-motion: reduce) {
        .hover-box,
        .hover-label,
        .rev-box.rev-animate {
          transition: opacity 80ms ease-out;
          scale: 1;
        }
        @starting-style {
          .rev-box.rev-animate {
            scale: 1;
          }
        }
      }
    `;

    const hoverBox = document.createElement('div');
    hoverBox.className = 'hover-box';

    const hoverLabel = document.createElement('div');
    hoverLabel.className = 'hover-label';

    const reverseContainer = document.createElement('div');

    shadow.append(style, reverseContainer, hoverBox, hoverLabel);
    (document.documentElement || document.body).appendChild(host);

    this.host = host;
    this.shadow = shadow;
    this.hoverBox = hoverBox;
    this.hoverLabel = hoverLabel;
    this.reverseContainer = reverseContainer;
  }

  showHover(el: Element): void {
    this.ensureMounted();
    if (!this.hoverBox || !this.hoverLabel) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      this.hideHover();
      return;
    }

    const labelTop = rect.top > 28 ? rect.top - 24 : rect.bottom + 4;
    const labelLeft = Math.max(4, Math.min(rect.left, window.innerWidth - 290));
    const boxTransform = `translate3d(${rect.left}px, ${rect.top}px, 0)`;
    const labelTransform = `translate3d(${labelLeft}px, ${labelTop}px, 0)`;

    const preview = (getDirectText(el) || el.textContent || '').trim().slice(0, 28);
    const locale = detectContentLocale();
    this.hoverLabel.textContent = preview
      ? translateUi(locale, 'overlay.hoverPrefix', { preview })
      : translateUi(locale, 'overlay.hoverSelector', { selector: buildShortSelector(el) });

    if (!this.hoverVisible) {
      this.hoverBox.style.transition = 'none';
      this.hoverLabel.style.transition = 'none';
    }

    this.hoverBox.style.transform = boxTransform;
    this.hoverBox.style.width = `${rect.width}px`;
    this.hoverBox.style.height = `${rect.height}px`;
    this.hoverLabel.style.transform = labelTransform;

    if (!this.hoverVisible) {
      void this.hoverBox.offsetWidth;
      this.hoverBox.style.transition = '';
      this.hoverLabel.style.transition = '';
      this.hoverVisible = true;
    }

    this.hoverBox.style.opacity = '1';
    this.hoverLabel.style.opacity = '1';
  }

  hideHover(): void {
    this.hoverVisible = false;
    if (this.hoverBox) this.hoverBox.style.opacity = '0';
    if (this.hoverLabel) this.hoverLabel.style.opacity = '0';
  }

  flashPicked(el: Element): void {
    this.ensureMounted();
    const rect = el.getBoundingClientRect();
    if (!this.shadow || rect.width <= 0 || rect.height <= 0) return;

    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const flash = document.createElement('div');
    flash.style.cssText = `
      position: fixed;
      top: 0;
      left: 0;
      width: ${rect.width}px;
      height: ${rect.height}px;
      transform: translate3d(${rect.left}px, ${rect.top}px, 0) scale(1);
      border: 2px solid #2563EB;
      background: rgba(37, 99, 235, 0.20);
      border-radius: 5px;
      pointer-events: none;
      opacity: 1;
      transition: ${reducedMotion ? 'opacity 140ms ease-out' : 'opacity 360ms cubic-bezier(0.22, 1, 0.36, 1), transform 360ms cubic-bezier(0.22, 1, 0.36, 1)'};
    `;
    this.shadow.appendChild(flash);
    requestAnimationFrame(() => {
      flash.style.opacity = '0';
      if (!reducedMotion) {
        flash.style.transform = `translate3d(${rect.left}px, ${rect.top}px, 0) scale(1.045)`;
      }
    });
    setTimeout(() => flash.remove(), 380);
  }

  setReverseHighlights(matches: DomHighlightMatch[]): void {
    this.activeMatches = matches;
    this.renderReverseHighlights(true);
  }

  clearReverseHighlights(): void {
    this.activeMatches = [];
    if (this.reverseContainer) {
      this.reverseContainer.replaceChildren();
    }
  }

  scheduleReposition(): void {
    if (this.activeMatches.length === 0 || this.rafPending) return;
    this.rafPending = true;
    requestAnimationFrame(() => {
      this.rafPending = false;
      this.renderReverseHighlights(false);
    });
  }

  private renderReverseHighlights(animate = false): void {
    if (this.activeMatches.length === 0) {
      if (this.reverseContainer) this.reverseContainer.replaceChildren();
      return;
    }
    this.ensureMounted();
    if (!this.reverseContainer) return;

    const frag = document.createDocumentFragment();
    for (const item of this.activeMatches) {
      if (!item.element.isConnected) continue;
      // Inline text that wraps has one rect per line; box the first line, not the union.
      const lineRects = item.element.getClientRects();
      const rect = lineRects.length > 1 && lineRects[0] ? lineRects[0] : item.element.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) continue;
      if (rect.bottom < 0 || rect.top > window.innerHeight) continue;

      const box = document.createElement('div');
      box.className = animate ? 'rev-box rev-animate' : 'rev-box';
      box.style.left = `${rect.left - 2}px`;
      box.style.top = `${rect.top - 2}px`;
      box.style.width = `${rect.width + 4}px`;
      box.style.height = `${rect.height + 4}px`;

      const pill = document.createElement('div');
      pill.className = 'rev-pill';
      pill.textContent = readablePath(item.jsonPath, detectContentLocale());
      pill.title = item.jsonPath;
      box.appendChild(pill);
      frag.appendChild(box);
    }

    this.reverseContainer.replaceChildren(frag);
  }
}

export default defineContentScript({
  matches: ['<all_urls>'],
  runAt: 'document_start',
  main() {
    const apiIndex = new ApiIndex(150);
    const overlay = new OverlayManager();

    let pickerActive = false;
    let highlightedApiId: string | null = null;
    let highlightedJsonPath: string | undefined = undefined;
    let highlightCount: number | null = null;
    let lastElement: ElementSnapshot | null = null;
    let lastMatches: TraceMatch[] = [];

    // Only push events while a side panel is actually listening to this tab.
    type PanelPort = ReturnType<typeof browser.runtime.connect>;
    const panelPorts = new Set<PanelPort>();
    browser.runtime.onConnect.addListener((port) => {
      if (port.name !== PANEL_PORT_NAME) return;
      panelPorts.add(port);
      port.onDisconnect.addListener(() => panelPorts.delete(port));
    });

    const toPanel = (msg: RuntimeEvent) => {
      for (const port of panelPorts) {
        try {
          port.postMessage(msg);
        } catch {
          panelPorts.delete(port);
        }
      }
    };

    let badgeTimer: ReturnType<typeof setTimeout> | undefined;
    const scheduleBadgeUpdate = () => {
      if (badgeTimer !== undefined) return;
      badgeTimer = setTimeout(() => {
        badgeTimer = undefined;
        try {
          const records = apiIndex.getRecords();
          const mockedCount = records.filter((r) => r.mocked).length;
          void browser.runtime
            .sendMessage({
              type: 'API_COUNT_UPDATE',
              count: records.length,
              mockedCount,
            } satisfies RuntimeEvent)
            .catch(() => {});
        } catch {
          // Extension context invalidated on reload
        }
      }, 400);
    };

    let pageRules: MockRule[] = [];
    let mocksLoaded = false;

    const pushMocksToMain = (rules: MockRule[]) => {
      pageRules = rules;
      const msg: BridgeMessage = {
        channel: BRIDGE_CHANNEL,
        type: 'DOM2API_SYNC_MOCKS',
        payload: rules,
      };
      window.postMessage(msg, getBridgeTargetOrigin());
    };

    const loadMockRules = async () => {
      try {
        const res = await browser.storage.local.get([MOCK_STORAGE_KEY, MOCK_PAUSED_KEY]);
        const all = Array.isArray(res[MOCK_STORAGE_KEY]) ? (res[MOCK_STORAGE_KEY] as MockRule[]) : [];
        const paused = res[MOCK_PAUSED_KEY] === true;
        // The page only ever sees enabled rules scoped to itself (or global ones).
        mocksLoaded = true;
        pushMocksToMain(paused ? [] : filterRulesForPage(all, window.location.origin));
      } catch {
        // Ignore storage read error
      }
    };

    browser.storage.onChanged.addListener((changes, areaName) => {
      if (areaName !== 'local') return;
      if (changes[MOCK_STORAGE_KEY] || changes[MOCK_PAUSED_KEY]) void loadMockRules();
    });

    const sendContentReady = () => {
      const readyMsg: BridgeMessage = {
        channel: BRIDGE_CHANNEL,
        type: 'DOM2API_CONTENT_READY',
      };
      window.postMessage(readyMsg, getBridgeTargetOrigin());
    };

    // 1. Bridge listener from MAIN world interceptor
    window.addEventListener('message', (event: MessageEvent<unknown>) => {
      if (event.source !== window || !event.data || typeof event.data !== 'object') return;
      const msg = event.data as Partial<BridgeMessage>;
      if (msg.channel !== BRIDGE_CHANNEL) return;

      if (msg.type === 'DOM2API_MAIN_READY') {
        sendContentReady();
        if (mocksLoaded) pushMocksToMain(pageRules);
        return;
      }

      if (msg.type === 'DOM2API_ROUTE_CHANGED') {
        if (typeof msg.href !== 'string') return;
        if (highlightedApiId !== null) {
          highlightedApiId = null;
          highlightedJsonPath = undefined;
          highlightCount = null;
          overlay.clearReverseHighlights();
          toPanel({ type: 'HIGHLIGHTS_CLEARED' });
        }
        return;
      }

      if (msg.type !== 'DOM2API_API_CAPTURED') return;

      const record = sanitizeCapturedRecord(msg.payload);
      if (!record) return;

      apiIndex.addRecord(record);
      toPanel({ type: 'API_ADDED', record });
      scheduleBadgeUpdate();
    });

    // Notify MAIN world that listener is ready + sync persisted Mock rules
    sendContentReady();

    void loadMockRules();

    // 2. Picker DOM event handlers
    const setPicker = (active: boolean) => {
      pickerActive = active;
      if (document.documentElement) {
        document.documentElement.style.cursor = active ? 'crosshair' : '';
      }
      if (!active) {
        overlay.hideHover();
      }
      toPanel({ type: 'PICKER_CHANGED', active });
    };

    const onMouseMove = (e: MouseEvent) => {
      if (!pickerActive) return;
      const target = resolveEventTarget(e);
      if (!target) return;
      overlay.showHover(target);
    };

    const onClick = (e: MouseEvent) => {
      if (!pickerActive) return;
      const target = resolveEventTarget(e);
      if (!target) return;

      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();

      const snapshot = createElementSnapshot(target);
      const matches = apiIndex.traceElement(snapshot);
      lastElement = snapshot;
      lastMatches = matches;

      overlay.flashPicked(target);
      // Shift+click keeps the picker on, like Firefox's node picker.
      if (!e.shiftKey) setPicker(false);

      toPanel({ type: 'TRACE_RESULT', element: snapshot, matches });
    };

    const suppressPointerDuringPick = (e: Event) => {
      if (!pickerActive) return;
      const target = resolveEventTarget(e);
      if (!target) return;
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && pickerActive) {
        e.preventDefault();
        setPicker(false);
      }
    };

    window.addEventListener('mousemove', onMouseMove, true);
    window.addEventListener('pointerdown', suppressPointerDuringPick, true);
    window.addEventListener('mousedown', suppressPointerDuringPick, true);
    window.addEventListener('mouseup', suppressPointerDuringPick, true);
    window.addEventListener('click', onClick, true);
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('scroll', () => overlay.scheduleReposition(), true);
    window.addEventListener('resize', () => overlay.scheduleReposition(), true);

    // 3. Messages from Side Panel / Background
    browser.runtime.onMessage.addListener(
      (rawRequest: unknown, _sender, sendResponse) => {
        const request = rawRequest as RuntimeRequest;
        switch (request.type) {
          case 'GET_TAB_STATE': {
            const state: TabStateSnapshot = {
              apis: apiIndex.getRecords(),
              lastElement,
              lastMatches,
              pickerActive,
              highlightedApiId,
              highlightedJsonPath,
              highlightCount,
              tabOrigin: window.location.origin,
            };
            sendResponse(state);
            return false;
          }
          case 'SET_PICKER': {
            setPicker(request.active);
            sendResponse({ ok: true, pickerActive });
            return false;
          }
          case 'TOGGLE_PICKER': {
            setPicker(!pickerActive);
            sendResponse({ ok: true, pickerActive });
            return false;
          }
          case 'CLEAR_APIS': {
            apiIndex.clear();
            lastElement = null;
            lastMatches = [];
            highlightedApiId = null;
            highlightedJsonPath = undefined;
            highlightCount = null;
            overlay.clearReverseHighlights();
            scheduleBadgeUpdate();
            sendResponse({ ok: true });
            return false;
          }
          case 'HIGHLIGHT_API': {
            const allLeaves = apiIndex.getLeavesForApi(request.apiId);
            const leaves = request.jsonPath
              ? filterLeavesByField(allLeaves, request.jsonPath)
              : allLeaves;
            const matches = findMatchingDomNodes(document, leaves);
            if (matches[0]) {
              const rect = matches[0].element.getBoundingClientRect();
              if (rect.bottom < 0 || rect.top > window.innerHeight) {
                matches[0].element.scrollIntoView({ block: 'center', behavior: 'smooth' });
              }
            }
            highlightedApiId = request.apiId;
            highlightedJsonPath = request.jsonPath;
            highlightCount = matches.length;
            overlay.setReverseHighlights(matches);
            sendResponse({ ok: true, count: matches.length });
            return false;
          }
          case 'CLEAR_HIGHLIGHTS': {
            highlightedApiId = null;
            highlightedJsonPath = undefined;
            highlightCount = null;
            overlay.clearReverseHighlights();
            sendResponse({ ok: true });
            return false;
          }
          case 'TRACE_VALUE': {
            const { snapshot, matches } = apiIndex.traceValue(request.query);
            if (!snapshot.ownText) {
              sendResponse({ ok: false });
              return false;
            }
            lastElement = snapshot;
            lastMatches = matches;
            sendResponse({ ok: true, element: snapshot, matches });
            return false;
          }
          default:
            return false;
        }
      },
    );
  },
});
