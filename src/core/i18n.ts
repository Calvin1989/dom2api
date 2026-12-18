import type { TraceMatch } from './types';

export type Locale = 'en' | 'zh';
export const LOCALE_STORAGE_KEY = 'dom2api_locale';

export function detectInitialLocale(): Locale {
  try {
    if (typeof window !== 'undefined') {
      const param = new URLSearchParams(window.location.search).get('lang');
      if (param === 'en' || param === 'zh') {
        return param;
      }
      const saved = window.localStorage?.getItem(LOCALE_STORAGE_KEY);
      if (saved === 'en' || saved === 'zh') {
        return saved;
      }
    }
    const navLang =
      typeof navigator !== 'undefined' && typeof navigator.language === 'string'
        ? navigator.language.toLowerCase()
        : '';
    if (navLang.startsWith('zh')) {
      return 'zh';
    }
  } catch {
    // Ignore storage/navigator access restrictions
  }
  return 'en';
}

export const MESSAGES = {
  en: {
    // Toolbar & App
    'app.tab.trace': 'Trace',
    'app.tab.apis': 'APIs',
    'app.tab.mock': 'Mock',
    'app.pick': 'Pick',
    'app.picking': 'Picking',
    'app.pick.title': 'Pick an element on the page (Alt+Shift+D)',
    'app.picking.title': 'Click an element on the page, Esc to cancel',
    'app.clearApis': 'Clear captured requests for this page',
    'app.theme.toDark': 'Switch to dark theme',
    'app.theme.toLight': 'Switch to light theme',
    'app.theme.aria': 'Toggle color theme',
    'app.lang.button': '中',
    'app.lang.title': 'Switch UI language to Chinese',
    'app.lang.aria': 'Switch UI language',
    'app.banner.picking': 'Click any text or number on the page. Hold Shift to keep picking, Esc to cancel.',
    'app.banner.mocked': '{count} request(s) on this page served Mock data',
    'app.banner.pauseMock': 'Pause Mock',
    'app.disconnected.title': 'Not connected to this page yet',
    'app.disconnected.desc':
      'If this tab was opened before installing DOM2API, reload once to start capturing. Built-in chrome:// pages and Chrome Web Store tabs are restricted by Chrome.',
    'app.reloadPage': 'Reload page',

    // ErrorBoundary
    'error.title': 'Side Panel Render Error',
    'error.unknown': 'An unexpected error occurred.',
    'error.reload': 'Reload Panel',

    // ui.tsx
    'ui.copy': 'Copy',
    'ui.copied': 'Copied',
    'ui.wholeResponse': 'Whole response',
    'ui.copyJsonPathTitle': 'Click to copy JSONPath: {path}',
    'ui.ssrBadge': 'SSR',
    'ui.networkErrTitle': 'Network error or aborted request',
    'ui.copyPath': 'Copy path',
    'ui.highlightTitle': 'Highlight every DOM node fed by this field (repeats across list items)',
    'ui.highlightedCount': 'Highlighted ({count})',
    'ui.highlight': 'Highlight',
    'ui.mockActionTitle': 'Override this value',
    'ui.codeActionTitle': 'Request snippets & TS types',
    'ui.code': 'Code',

    // TraceView
    'trace.searchPlaceholder': 'Trace a value directly (e.g. 15k, order ID, text)...',
    'trace.searchAria': 'Trace API by value',
    'trace.searchBtn': 'Trace',
    'trace.mode.value': 'Value query',
    'trace.hero.title': 'Pick any element to trace its source API',
    'trace.hero.titlePicking': 'Click any element on the webpage',
    'trace.hero.desc':
      'Click text, prices, percentages, or relative dates on the page to pinpoint the exact API and JSONPath.',
    'trace.hero.btn': 'Pick Element',
    'trace.hero.btnPicking': 'Picking · Click any page element',
    'trace.hero.shortcut': 'Shortcut: Alt+Shift+D · Hold Shift for continuous pick',
    'trace.hero.boundaries':
      'Supports Fetch / XHR / GraphQL / SSE / SSR / same-origin iframe / Open Shadow DOM (cross-origin iframes & WebSocket not supported)',
    'trace.recent.title': 'Captured on this page ({count})',
    'trace.recent.viewAll': 'View all',
    'trace.empty.prefix': 'No requests captured yet. If the tab was opened earlier, ',
    'trace.empty.reload': 'reload the page',
    'trace.emptyElement': '(empty element)',
    'trace.noMatch.title': 'No match found across {count} captured record(s)',
    'trace.noMatch.manual1':
      'Supports raw values (IDs/text) and formatted display values (15k, 94.6%, ¥2,580, URLs).',
    'trace.noMatch.manual2':
      'The request may not have fired yet or happened before the extension attached—trigger the action or reload.',
    'trace.noMatch.dom1': 'May be hardcoded frontend copy or server-rendered HTML text.',
    'trace.noMatch.dom2': 'The request may have fired before DOM2API attached; reload the page and retry.',
    'trace.noMatch.dom3': 'Values concatenated or computed from multiple fields may not reverse-match directly.',
    'trace.noMatch.dom4':
      'Supports Fetch / XHR / GraphQL / SSE / SSR, same-origin iframes & Open Shadow DOM; cross-origin iframes, Closed Shadow DOM, and WebSocket are not supported.',
    'trace.noMatch.pickAnother': 'Pick another',
    'trace.badge.best': 'Best match',
    'trace.badge.possible': 'Possible match',
    'trace.inspectResponse': 'Inspect response',
    'trace.rawValue': 'Raw value',
    'trace.ssrImmutable': 'SSR payload (read-only)',
    'trace.siblings.title': 'Sibling fields in the same item',
    'trace.siblings.empty': '{count} empty field(s) hidden',
    'trace.others.title': 'Other possible matches',

    // ApiListView
    'apis.empty.title': 'No requests captured yet',
    'apis.empty.desc':
      'Paginate, search, or reload the page—Fetch / XHR / GraphQL requests and SSR payloads will appear here.',
    'apis.empty.boundaries': 'Cross-origin iframes, Closed Shadow DOM, and WebSocket are not supported yet.',
    'apis.filter.all': 'All',
    'apis.filter.failed': 'Failed',
    'apis.filter.mocked': 'Mock',
    'apis.filter.aria': 'Filter requests',
    'apis.searchPlaceholder': 'Filter endpoints or response fields...',
    'apis.noResults': 'No requests match the current filter.',
    'apis.ssrDetail': 'Initial HTML embedded payload',
    'apis.backAll': 'All requests',
    'apis.requestFailed': 'Request failed: {error}',
    'apis.businessErr': 'HTTP {status}, but response code is {code}',
    'apis.mockBypassed': 'Answered locally by Mock (network bypassed)',
    'apis.mockModified': 'Response modified by Mock',
    'apis.mockDelay': ' · delay {delay}',
    'apis.highlightWholeTitle': 'Highlight every node on the page fed by this request',
    'apis.editWhole': 'Edit response',
    'apis.editWholeTitle': 'Use this response as a template to Mock the entire body',
    'apis.tab.response': 'Response',
    'apis.tab.request': 'Request',
    'apis.copyJson': 'Copy JSON',
    'apis.nonJsonWithErr': 'This request did not return valid JSON ({error}).',
    'apis.nonJsonOnly': 'This request did not return JSON data.',
    'apis.selectedValue': 'Selected value',
    'apis.treeHint': 'Click any field below to copy its JSONPath, highlight on page, or Mock it.',
    'apis.req.url': 'Full URL',
    'apis.req.source': 'Initiator',
    'apis.req.headers': 'Request headers',
    'apis.req.reveal': 'Reveal sensitive',
    'apis.req.hide': 'Hide sensitive',
    'apis.req.body': 'Request body',
    'apis.req.none': 'No extra request headers or body.',

    // JsonTree
    'tree.leafTitle': '{path}\nClick to copy path, highlight on page, or Mock',
    'tree.arraySummary': '[ {count} items ]',
    'tree.objectSummary': '{ {count} keys }',
    'tree.loadMore': '{count} more items — show more',
    'tree.empty': '(empty)',

    // CodeExportModal
    'code.dialogAria': 'Request snippets & TS types',
    'code.close': 'Close',
    'code.tab.ts': 'TS Types',
    'code.includeSensitive': 'Include sensitive headers (plaintext)',
    'code.note.redacted':
      'Browser noise headers are stripped, and auth headers (Authorization / API-Key) are redacted as <REDACTED> by default.',
    'code.note.ts':
      'Inferred from this response; keys missing in some array items are marked optional (?).',
    'code.note.sensitiveWarn':
      'Warning: plaintext auth headers are included—do not paste directly into chat or public repos.',

    // MockView & MockForm
    'mock.toggleGlobal': 'Global Mock switch',
    'mock.status.paused': 'Mock paused',
    'mock.status.enabled': 'Mock active',
    'mock.status.pausedDesc': 'Returning real API responses',
    'mock.status.activeDesc': '{count} rule(s) active for this site',
    'mock.newBtn': 'New',
    'mock.savedReload': 'Rule saved. Reload the page to apply to initial requests.',
    'mock.refreshBtn': 'Reload',
    'mock.empty.title': 'No Mock rules yet',
    'mock.empty.desc':
      'Simulate empty lists, long strings, HTTP error codes, or slow networks without touching the backend.',
    'mock.empty.hint':
      'Pick an element in Trace and click Mock, or click "Edit response" in API details to create one quickly.',
    'mock.section.thisSite': 'Available on this site ({count})',
    'mock.section.otherSites': 'Rules for other sites ({count})',
    'mock.importBtn': 'Import rules',
    'mock.exportBtn': 'Export all',
    'mock.exportCodeBtn': 'Export MSW / PW',
    'mock.importSuccess': 'Imported {count} rule(s)',
    'mock.importFail': 'Import failed: {reason}',
    'mock.importInvalidArray': 'File must contain an array of rules',
    'mock.importEmpty': 'No valid rules found in file',
    'mock.importInvalidJson': 'File is not valid JSON',
    'mock.row.disable': 'Disable rule',
    'mock.row.enable': 'Enable rule',
    'mock.row.gqlTitle': 'GraphQL operationName',
    'mock.row.bypass': 'Local bypass',
    'mock.row.whole': 'Whole body',
    'mock.row.siteScope': 'Only {host}',
    'mock.row.globalScope': 'Global',
    'mock.row.hits': '{count} hit(s)',
    'mock.row.exportCode': 'Export as MSW / Playwright',
    'mock.row.exportCodeAria': 'Export rule as test code',
    'mock.row.edit': 'Edit',
    'mock.row.editAria': 'Edit rule',
    'mock.row.delete': 'Delete',
    'mock.row.deleteAria': 'Delete rule',
    'mock.exportModal.title': 'Export Test Mocks ({count})',
    'mock.exportModal.titleSingle': 'Export Rule as Test Code',
    'mock.exportModal.dialogAria': 'Export Mock rules as MSW or Playwright code',
    'mock.exportModal.onlyEnabled': 'Only enabled rules ({enabled}/{total})',
    'mock.exportModal.download': 'Download .ts',
    'mock.exportModal.noteMsw':
      'MSW v2 handlers — drop into handlers.ts for Vitest, Jest, Storybook, or browser mocks.',
    'mock.exportModal.notePlaywright':
      'Playwright helper — call await applyDom2ApiMocks(page) before page.goto() in E2E tests.',
    'mock.form.editTitle': 'Edit Rule',
    'mock.form.newTitle': 'New Mock Rule',
    'mock.form.urlLabel': 'Match request (URL substring or /regex/)',
    'mock.form.methodAria': 'HTTP method',
    'mock.form.allMethods': 'ALL',
    'mock.form.opLabel': 'GraphQL operationName (optional)',
    'mock.form.opPlaceholder': 'Leave blank to match all operations on this URL',
    'mock.form.modeLabel': 'Rewrite mode',
    'mock.form.mode.field': 'Patch field',
    'mock.form.mode.whole': 'Whole body',
    'mock.form.mode.none': 'Network only',
    'mock.form.pathLabel': 'JSONPath (change [0] to [*] to patch every item)',
    'mock.form.valueLabel': 'Replace with',
    'mock.form.valuePlaceholder': '[] or 0 or "Long test string"',
    'mock.form.bodyLabel': 'Response JSON body',
    'mock.form.bypassLabel': 'Bypass real network and respond locally',
    'mock.form.delayLabel': 'Delay',
    'mock.form.delayNone': 'None',
    'mock.form.delayAria': 'Custom delay in ms',
    'mock.form.statusLabel': 'Status code',
    'mock.form.statusOriginal': 'As-is',
    'mock.form.statusOther': 'Other',
    'mock.form.statusAria': 'Custom HTTP status code',
    'mock.form.onlySite': 'Only apply to this site ({host})',
    'mock.form.saveEdit': 'Save changes',
    'mock.form.saveNew': 'Save rule',
    'mock.form.cancel': 'Cancel',
    'mock.form.val.emptyStr': 'Will write empty string ""',
    'mock.form.val.array': 'Will write array ({count} items)',
    'mock.form.val.null': 'Will write null',
    'mock.form.val.object': 'Will write object',
    'mock.form.val.number': 'Will write number',
    'mock.form.val.boolean': 'Will write boolean',
    'mock.form.val.string': 'Will write string',
    'mock.form.val.rawStr': 'Not JSON; will write as string',
    'mock.form.err.url': 'Enter a URL substring or pattern (e.g. /api/jobs)',
    'mock.form.err.path': 'Enter a field JSONPath (e.g. $.data.list[0].title)',
    'mock.form.err.pathInvalid': 'Invalid JSONPath format',
    'mock.form.err.bodyJson': 'Response body is not valid JSON: {msg}',
    'mock.form.err.delay': 'Delay must be between 0 and {max} ms',
    'mock.form.err.status': 'Status code must be an integer between 200 and 599',
    'mock.form.err.noneMode': '"Network only" mode requires a delay or status code',

    // Content overlay
    'overlay.hoverPrefix': 'Click to trace: “{preview}”',
    'overlay.hoverSelector': 'Click to trace: {selector}',
  },
  zh: {
    // Toolbar & App
    'app.tab.trace': '查来源',
    'app.tab.apis': '接口',
    'app.tab.mock': 'Mock',
    'app.pick': '选取',
    'app.picking': '选取中',
    'app.pick.title': '选取网页上的元素（Alt+Shift+D）',
    'app.picking.title': '去网页上点一下，Esc 退出',
    'app.clearApis': '清空本页记录的接口',
    'app.theme.toDark': '切换深色',
    'app.theme.toLight': '切换浅色',
    'app.theme.aria': '切换深浅色',
    'app.lang.button': 'EN',
    'app.lang.title': 'Switch UI language to English',
    'app.lang.aria': '切换界面语言',
    'app.banner.picking': '去网页上点击任意文字或数字。按住 Shift 可连续选取，Esc 退出。',
    'app.banner.mocked': '本页有 {count} 个请求使用了 Mock 数据',
    'app.banner.pauseMock': '暂停 Mock',
    'app.disconnected.title': '这个页面还没接上监听',
    'app.disconnected.desc':
      '如果页面是在安装插件前打开的，刷新一次即可开始抓包。chrome:// 内置页或扩展商店受系统限制不允许读取。',
    'app.reloadPage': '刷新页面',

    // ErrorBoundary
    'error.title': '侧边栏渲染异常',
    'error.unknown': '发生了未知错误。',
    'error.reload': '重新加载面板',

    // ui.tsx
    'ui.copy': '复制',
    'ui.copied': '已复制',
    'ui.wholeResponse': '整个响应',
    'ui.copyJsonPathTitle': '点击复制 JSONPath：{path}',
    'ui.ssrBadge': '首屏',
    'ui.networkErrTitle': '网络错误或请求中断',
    'ui.copyPath': '复制路径',
    'ui.highlightTitle': '在网页上框出这个字段渲染的所有位置（列表里每一项都会标出）',
    'ui.highlightedCount': '已标 {count} 处',
    'ui.highlight': '页面标出',
    'ui.mockActionTitle': '改掉这个值',
    'ui.codeActionTitle': '请求代码与 TS 类型',
    'ui.code': '代码',

    // TraceView
    'trace.searchPlaceholder': '输入值直接反查，如 15k、订单号、文案...',
    'trace.searchAria': '按值直接反查接口',
    'trace.searchBtn': '反查',
    'trace.mode.value': '按值查询',
    'trace.hero.title': '选取网页元素，反查来源接口',
    'trace.hero.titlePicking': '去网页上点击任意元素',
    'trace.hero.desc': '点选页面上的文字、价格、百分比或时间，自动定位对应 API 与 JSONPath。',
    'trace.hero.btn': '选取网页元素',
    'trace.hero.btnPicking': '正在选取 · 去点击网页任意内容',
    'trace.hero.shortcut': '快捷键 Alt+Shift+D · 按住 Shift 可连续选取',
    'trace.hero.boundaries':
      '支持 Fetch / XHR / GraphQL / SSE / SSR / 同源 iframe / Open Shadow DOM（暂不支持跨域 iframe、WebSocket）',
    'trace.recent.title': '本页已捕获 ({count})',
    'trace.recent.viewAll': '查看全部',
    'trace.empty.prefix': '暂未捕获到请求，若页面在安装前已打开可 ',
    'trace.empty.reload': '刷新页面',
    'trace.emptyElement': '（空元素）',
    'trace.noMatch.title': '在已记录的 {count} 条数据里没找到它',
    'trace.noMatch.manual1': '支持按原值（如订单号/文案）或格式化值（如 15k、94.6%、¥2,580、URL）反查。',
    'trace.noMatch.manual2': '返回它的请求可能还没触发，或在安装插件前已发出，可触发操作或刷新页面重试。',
    'trace.noMatch.dom1': '可能是前端写死的文案，或服务端直出 HTML 文本。',
    'trace.noMatch.dom2': '返回它的请求可能发生在插件生效前，可刷新页面重试。',
    'trace.noMatch.dom3': '前端经过多字段拼接计算时，也可能无法直接反推。',
    'trace.noMatch.dom4':
      '支持 Fetch / XHR / GraphQL / SSE / 首屏 SSR、同源 iframe 及 Open Shadow DOM；跨域 iframe、Closed Shadow DOM 与 WebSocket 暂不支持。',
    'trace.noMatch.pickAnother': '换一个选',
    'trace.badge.best': '最佳匹配',
    'trace.badge.possible': '可能来源',
    'trace.inspectResponse': '查看响应',
    'trace.rawValue': '接口原值',
    'trace.ssrImmutable': '首屏内嵌（不可 Mock）',
    'trace.siblings.title': '同条数据里的其他字段',
    'trace.siblings.empty': '另有 {count} 个空字段未显示',
    'trace.others.title': '其他可能来源',

    // ApiListView
    'apis.empty.title': '还没有记录到请求',
    'apis.empty.desc': '在网页上翻页、搜索或刷新，Fetch / XHR / GraphQL 请求与首屏 SSR 数据会出现在这里。',
    'apis.empty.boundaries': '暂不支持跨域 iframe、Closed Shadow DOM 与 WebSocket',
    'apis.filter.all': '全部',
    'apis.filter.failed': '失败',
    'apis.filter.mocked': 'Mock',
    'apis.filter.aria': '筛选',
    'apis.searchPlaceholder': '过滤接口或返回字段...',
    'apis.noResults': '没有符合条件的请求。',
    'apis.ssrDetail': '首屏 HTML 内嵌数据',
    'apis.backAll': '全部请求',
    'apis.requestFailed': '请求失败：{error}',
    'apis.businessErr': 'HTTP 是 {status}，但返回 JSON 里的 code 是 {code}',
    'apis.mockBypassed': '本地 Mock 直接返回（未发真实请求）',
    'apis.mockModified': '本次响应已被 Mock 修改',
    'apis.mockDelay': ' · 延迟 {delay}',
    'apis.highlightWholeTitle': '在网页上框出这个请求渲染的所有内容',
    'apis.editWhole': '改响应',
    'apis.editWholeTitle': '以这次的返回为底稿，改整个响应',
    'apis.tab.response': '返回数据',
    'apis.tab.request': '请求信息',
    'apis.copyJson': '复制 JSON',
    'apis.nonJsonWithErr': '本次请求未返回有效 JSON（{error}）。',
    'apis.nonJsonOnly': '本次请求未返回 JSON 数据。',
    'apis.selectedValue': '选中值',
    'apis.treeHint': '点击下方任意字段值：可复制 JSONPath、在网页上标出或直接 Mock。',
    'apis.req.url': '完整地址',
    'apis.req.source': '发起方式',
    'apis.req.headers': '请求头',
    'apis.req.reveal': '显示敏感头',
    'apis.req.hide': '隐藏敏感头',
    'apis.req.body': '请求体',
    'apis.req.none': '页面未设置额外请求头，也无请求体。',

    // JsonTree
    'tree.leafTitle': '{path}\n点一下：复制路径、在页面上标出或 Mock',
    'tree.arraySummary': '[ {count} 项 ]',
    'tree.objectSummary': '{ {count} 个字段 }',
    'tree.loadMore': '还有 {count} 项，展开更多',
    'tree.empty': '（空）',

    // CodeExportModal
    'code.dialogAria': '请求代码与类型',
    'code.close': '关闭',
    'code.tab.ts': 'TS 类型',
    'code.includeSensitive': '包含认证头（明文）',
    'code.note.redacted':
      '已去掉 Cookie/浏览器噪音头，Authorization/API-Key 等认证头已默认脱敏为 <REDACTED>。',
    'code.note.ts': '根据本次返回推导；列表里部分项缺字段时会自动标成可选（?）。',
    'code.note.sensitiveWarn':
      '警告：当前代码包含明文认证头，请勿直接粘贴到群聊或公开仓库。',

    // MockView & MockForm
    'mock.toggleGlobal': 'Mock 总开关',
    'mock.status.paused': 'Mock 已暂停',
    'mock.status.enabled': 'Mock 已启用',
    'mock.status.pausedDesc': '当前返回真实接口数据',
    'mock.status.activeDesc': '当前站点 {count} 条规则生效',
    'mock.newBtn': '新建',
    'mock.savedReload': '规则已保存，刷新页面后生效。',
    'mock.refreshBtn': '刷新',
    'mock.empty.title': '还没有 Mock 规则',
    'mock.empty.desc': '在不改后端的前提下模拟空列表、超长文本、错误状态码或慢网延迟。',
    'mock.empty.hint': '在「查来源」点选元素后点击 Mock，或在「接口」详情里点击「改响应」即可快速创建。',
    'mock.section.thisSite': '本站可用 ({count})',
    'mock.section.otherSites': '其他网站的规则 ({count})',
    'mock.importBtn': '导入规则',
    'mock.exportBtn': '导出全部',
    'mock.exportCodeBtn': '导出 MSW / PW',
    'mock.importSuccess': '已导入 {count} 条规则',
    'mock.importFail': '导入失败：{reason}',
    'mock.importInvalidArray': '文件内容应是规则数组',
    'mock.importEmpty': '文件里没有可用的规则',
    'mock.importInvalidJson': '文件不是合法 JSON',
    'mock.row.disable': '停用这条规则',
    'mock.row.enable': '启用这条规则',
    'mock.row.gqlTitle': 'GraphQL 操作名',
    'mock.row.bypass': '本地直接返回',
    'mock.row.whole': '整包替换',
    'mock.row.siteScope': '限 {host}',
    'mock.row.globalScope': '全局',
    'mock.row.hits': '命中 {count} 次',
    'mock.row.exportCode': '导出为 MSW / Playwright 代码',
    'mock.row.exportCodeAria': '导出规则为测试代码',
    'mock.row.edit': '编辑',
    'mock.row.editAria': '编辑规则',
    'mock.row.delete': '删除',
    'mock.row.deleteAria': '删除规则',
    'mock.exportModal.title': '导出测试 Mock 代码（{count} 条）',
    'mock.exportModal.titleSingle': '导出单条规则代码',
    'mock.exportModal.dialogAria': '导出 Mock 规则为 MSW 或 Playwright 代码',
    'mock.exportModal.onlyEnabled': '仅导出已启用的规则（{enabled}/{total}）',
    'mock.exportModal.download': '下载 .ts',
    'mock.exportModal.noteMsw':
      'MSW v2 处理器代码 — 可直接放进 handlers.ts 用于单测、Storybook 或浏览器 Mock。',
    'mock.exportModal.notePlaywright':
      'Playwright 辅助函数 — 在 E2E 用例的 page.goto() 前调用 await applyDom2ApiMocks(page)。',
    'mock.form.editTitle': '编辑规则',
    'mock.form.newTitle': '新建 Mock 规则',
    'mock.form.urlLabel': '匹配请求（URL 片段或 /正则/）',
    'mock.form.methodAria': '请求方法',
    'mock.form.allMethods': '全部',
    'mock.form.opLabel': 'GraphQL 操作名（可选）',
    'mock.form.opPlaceholder': '留空则匹配该地址全部操作',
    'mock.form.modeLabel': '改写模式',
    'mock.form.mode.field': '改字段',
    'mock.form.mode.whole': '整包替换',
    'mock.form.mode.none': '只改网络',
    'mock.form.pathLabel': '字段路径（[0] 改为 [*] 可批量改列表）',
    'mock.form.valueLabel': '替换为',
    'mock.form.valuePlaceholder': '[] 或 0 或 "超长测试文本"',
    'mock.form.bodyLabel': '响应 JSON 内容',
    'mock.form.bypassLabel': '跳过真实网络请求，本地直接返回',
    'mock.form.delayLabel': '延迟',
    'mock.form.delayNone': '无',
    'mock.form.delayAria': '自定义延迟毫秒',
    'mock.form.statusLabel': '状态码',
    'mock.form.statusOriginal': '原样',
    'mock.form.statusOther': '其他',
    'mock.form.statusAria': '自定义状态码',
    'mock.form.onlySite': '仅对当前站点生效 ({host})',
    'mock.form.saveEdit': '保存修改',
    'mock.form.saveNew': '保存规则',
    'mock.form.cancel': '取消',
    'mock.form.val.emptyStr': '将写入空字符串 ""',
    'mock.form.val.array': '将写入数组（{count} 项）',
    'mock.form.val.null': '将写入 null',
    'mock.form.val.object': '将写入对象',
    'mock.form.val.number': '将写入数字',
    'mock.form.val.boolean': '将写入布尔值',
    'mock.form.val.string': '将写入字符串',
    'mock.form.val.rawStr': '不是 JSON，将按字符串写入',
    'mock.form.err.url': '请填写接口 URL 片段（如 /api/jobs）',
    'mock.form.err.path': '请填写字段路径（如 $.data.list[0].title）',
    'mock.form.err.pathInvalid': '字段路径格式有误',
    'mock.form.err.bodyJson': '响应内容不是合法 JSON：{msg}',
    'mock.form.err.delay': '延迟要在 0 到 {max} 毫秒之间',
    'mock.form.err.status': '状态码须为 200–599 之间的整数',
    'mock.form.err.noneMode': '「只改网络」至少需设置延迟或状态码',

    // Content overlay
    'overlay.hoverPrefix': '点击查来源：“{preview}”',
    'overlay.hoverSelector': '点击查来源：{selector}',
  },
} as const;

export type MessageKey = keyof typeof MESSAGES.en;

export function t(
  locale: Locale,
  key: MessageKey,
  params?: Record<string, string | number>,
): string {
  const dict = MESSAGES[locale] ?? MESSAGES.en;
  let template: string = dict[key] ?? MESSAGES.en[key] ?? key;
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      template = template.replaceAll(`{${k}}`, String(v));
    }
  }
  return template;
}

export function formatMatchReason(match: TraceMatch, locale: Locale): string {
  if (locale === 'zh') {
    return match.matchReason;
  }

  const hasSiblingBoost = match.matchReason.includes('其他字段也出现在附近');
  const rawPreview = JSON.stringify(match.rawValue);
  let base: string;
  switch (match.confidence) {
    case 'exact':
      base = 'Exact text match';
      break;
    case 'url':
      base = 'URL / path match';
      break;
    case 'cents':
      base = `Converted from cents to ${rawPreview}`;
      break;
    case 'number':
      base = `Formatted number matches ${rawPreview}`;
      break;
    case 'date':
      base = `Date/time window matches ${rawPreview}`;
      break;
    case 'composite':
      base = `Split token "${match.matchedDomText}" matches ${rawPreview}`;
      break;
    case 'substring':
      base = 'Partial text overlap with field value';
      break;
  }

  return hasSiblingBoost ? `${base} + sibling fields matched nearby` : base;
}
