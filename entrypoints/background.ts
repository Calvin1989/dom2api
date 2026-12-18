import type { RuntimeEvent, RuntimeRequest } from '../src/core/types';

const BADGE_NORMAL = '#2563EB';
const BADGE_MOCKED = '#D97706';

export default defineBackground(() => {
  if (browser.sidePanel?.setPanelBehavior) {
    browser.sidePanel
      .setPanelBehavior({ openPanelOnActionClick: true })
      .catch((err: unknown) => console.error('[DOM2API] setPanelBehavior failed:', err));
  }

  // Badge: number of captured APIs; turns amber while the tab is serving mocked data,
  // so a forgotten Mock rule is visible without opening the panel.
  browser.runtime.onMessage.addListener((message: unknown, sender) => {
    const msg = message as Partial<RuntimeEvent> | undefined;
    const tabId = sender.tab?.id;
    if (msg?.type !== 'API_COUNT_UPDATE' || typeof msg.count !== 'number' || tabId === undefined) {
      return;
    }
    const text = msg.count > 0 ? String(Math.min(msg.count, 999)) : '';
    const mocked = typeof msg.mockedCount === 'number' && msg.mockedCount > 0;
    void browser.action.setBadgeText({ tabId, text }).catch(() => {});
    void browser.action
      .setBadgeBackgroundColor({ tabId, color: mocked ? BADGE_MOCKED : BADGE_NORMAL })
      .catch(() => {});
    const mockedTitle =
      browser.i18n?.getMessage('actionTitleMocked' as never, [String(msg.mockedCount)]) ||
      `DOM2API：本页有 ${msg.mockedCount} 个接口返回的是 Mock 数据`;
    const defaultTitle =
      browser.i18n?.getMessage('actionTitle' as never) || 'DOM2API：查网页数据来自哪个接口';
    void browser.action
      .setTitle({
        tabId,
        title: mocked ? mockedTitle : defaultTitle,
      })
      .catch(() => {});
  });

  // Alt+Shift+D: open the panel and start picking on the current page.
  browser.commands?.onCommand.addListener((command, tab) => {
    if (command !== 'toggle-picker' || tab?.id === undefined) return;
    const tabId = tab.id;
    // sidePanel.open must run inside the user gesture, before any await.
    void browser.sidePanel?.open?.({ tabId }).catch(() => {});
    const request: RuntimeRequest = { type: 'TOGGLE_PICKER' };
    void browser.tabs.sendMessage(tabId, request).catch(() => {});
  });
});
