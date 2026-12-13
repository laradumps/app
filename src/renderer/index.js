import '@ui/ipc/install';
import { createApp } from 'vue';
import { vSafeHtml } from '@ui/utils/sanitizeHtml';
import App from '@/App.vue';
import '@/styles.css';
import '@/theme-layout.css';
import router from './router/index';

import hljs from 'highlight.js/lib/core';
import php from 'highlight.js/lib/languages/php';
import hljsVuePlugin from '@highlightjs/vue-plugin';
import { createPinia } from 'pinia';

import { i18n } from '@/i18n';

import clipboard from '@ui/plugins/clipboard';

import '@fontsource-variable/geist';
import '@fontsource-variable/inter';
import '@fontsource-variable/plus-jakarta-sans';
import '@fontsource-variable/geist-mono';
import '@fontsource-variable/jetbrains-mono';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import '@fontsource/ibm-plex-mono/600.css';
import '@fontsource-variable/fira-code';
import 'vue-json-pretty/lib/styles.css';

const pinia = createPinia();

hljs.registerLanguage('php', php);
hljs.highlightAll();

const app = createApp(App);

app.use(hljsVuePlugin);
app.use(pinia);
app.use(i18n);
app.use(clipboard);
app.use(router);
app.directive('safe-html', vSafeHtml);

app.mount('#app');

window.app = app;
