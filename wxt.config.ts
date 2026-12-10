import { defineConfig } from 'wxt';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  vite: () => ({
    plugins: [tailwindcss()],
  }),
  manifest: {
    name: 'DOM2API — 元素接口溯源器',
    description: '点网页上的任意文字或数字，查出它来自哪个接口的哪个字段；可在页面上标出同源数据，并直接 Mock 接口返回。',
    permissions: ['sidePanel', 'storage', 'tabs'],
    action: {
      default_title: 'DOM2API：查网页数据来自哪个接口',
    },
    commands: {
      'toggle-picker': {
        suggested_key: { default: 'Alt+Shift+D' },
        description: '在当前网页上选取元素，查它来自哪个接口',
      },
    },
    icons: {
      16: 'icon/16.png',
      32: 'icon/32.png',
      48: 'icon/48.png',
      128: 'icon/128.png',
    },
  },
});
