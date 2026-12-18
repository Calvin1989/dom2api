import { defineConfig } from 'wxt';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  vite: () => ({
    plugins: [tailwindcss()],
  }),
  manifest: {
    default_locale: 'en',
    name: '__MSG_extName__',
    description: '__MSG_extDescription__',
    permissions: ['sidePanel', 'storage'],
    action: {
      default_title: '__MSG_actionTitle__',
    },
    commands: {
      'toggle-picker': {
        suggested_key: { default: 'Alt+Shift+D' },
        description: '__MSG_commandTogglePicker__',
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
