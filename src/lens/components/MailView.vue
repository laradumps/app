<script setup lang="ts">
import SplitPanes from '@ui/components/SplitPanes.vue';
import { Attachment, Mail, mimeTypeMap, useMailStore } from '../stores/mail';
import dayjs from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime';
dayjs.extend(relativeTime);
import { computed, onMounted, ref, watch } from 'vue';
import {
    CheckIcon,
    ClipboardDocumentIcon,
    DevicePhoneMobileIcon,
    DeviceTabletIcon,
    ComputerDesktopIcon,
    PaperClipIcon,
    XMarkIcon
} from '@heroicons/vue/24/outline';
import DumpLink from '@ui/dumps/DumpLink.vue';
import { isDumpTree } from '@ui/utils/dumpTree';
import { isViewer } from '../../shared/platform';
import { sanitizeDocument } from '@ui/utils/sanitizeHtml';
import { matchesMailSearch } from '@ui/utils/searchMatchers';
import EmptyState from '@ui/components/EmptyState.vue';
import { useCurrentProject } from '@ui/stores/current-project';
import VueJsonPretty from 'vue-json-pretty';
import { useGlobalSearchStore } from '@ui/stores/global-search';
import { useRowExpand } from '@ui/composables/useRowExpand';
import { useThemeLayout } from '@ui/composables/useThemeLayout';
import { IdeHandle } from '@ui/types/IdeHandle';

const mailStore = useMailStore();
const currentProjectStore = useCurrentProject();
const globalSearchStore = useGlobalSearchStore();
const { layout: themeLayout } = useThemeLayout();

const mailPane = computed(() => themeLayout.value.tabs === 'taskbar');
const mailOpen = ref(true);
const mailSelectorHost = ref<HTMLElement | null>(null);
const selectorReady = ref(false);
const onMailToggle = (event: Event) => {
    mailOpen.value = (event.currentTarget as HTMLDetailsElement).open;
};
watch([mailPane, mailSelectorHost], () => {
    selectorReady.value = mailPane.value && mailSelectorHost.value !== null;
});

const visited = ref<Mail>();
const previewMode = ref<string>('mobile');

const props = defineProps<{
    items: any;
    inScreenWindow: boolean;
}>();

const previewDocument = computed(() => {
    const html = sanitizeDocument(visited.value?.html);
    return isViewer ? html : html.replace('<head>', '<head><base target="_blank">');
});

onMounted(() => {
    selectorReady.value = mailPane.value && mailSelectorHost.value !== null;
    const sample = previewMails.value?.at(-1);
    if (mailPane.value && sample && !openId.value) openId.value = sample.message_id;
});

const display = (mail: Mail) => {
    mail.is_read = true;
    mailStore.visited(mail.message_id);
    visited.value = mail;
};

const emit = defineEmits<{
    (e: 'remove', messageId: string): void;
}>();

const removeMail = (messageId: string) => {
    if (previewMails.value) {
        previewMails.value = previewMails.value.filter((mail) => mail.message_id !== messageId);
        if (!previewMails.value.length) dismissSamples();
    }

    if (props.items) {
        emit('remove', messageId);
    } else {
        mailStore.remove(messageId);
    }

    if (visited.value?.message_id === messageId) {
        openId.value = null;
    }
};

const { openId, isOpen, onRowKeydown } = useRowExpand();
watch(openId, (id) => {
    const mail = id && mails.value.find((item) => item.message_id === id);
    if (mail) display(mail);
    else visited.value = undefined;
});

const sampleIde = (name: string, line: string): IdeHandle => ({
    workdir: '/var/www/html',
    project_path: '/var/www/html',
    real_path: `/var/www/html/app/Mail/${name}.php`,
    line,
    class_name: `App\\Mail\\${name}`,
    separator: ':',
    wsl_config: '',
    base_path: ''
});

const sampleMails = (): Mail[] => {
    const ago = (hours: number) => new Date(Date.now() - hours * 60 * 60 * 1000);
    const letter = (
        mail: Pick<Mail, 'message_id' | 'from' | 'from_mail' | 'to' | 'subject' | 'is_read' | 'html'> &
            Partial<Pick<Mail, 'attachments'>>,
        name: string,
        line: string,
        hours: number
    ): Mail => ({
        ...mail,
        date: ago(hours),
        headers: [`From: ${mail.from} <${mail.from_mail}>`, `To: ${mail.to}`, `Subject: ${mail.subject}`],
        details: ['', ''],
        attachments: mail.attachments ?? [],
        ide_handle: sampleIde(name, line),
        context: { context: [] }
    });

    return [
        letter(
            {
                message_id: 'sample-invoice',
                from: 'Northwind',
                from_mail: 'billing@northwind.test',
                to: 'ada@example.com',
                subject: 'Invoice 1842 is ready',
                is_read: false,
                html: '<p>The April invoice is attached. The total is $240.00.</p>',
                attachments: [{ path: null, filename: 'invoice-1842.pdf', body: null }]
            },
            'InvoiceReady',
            '24',
            1
        ),
        letter(
            {
                message_id: 'sample-shipped',
                from: 'Lara Shop',
                from_mail: 'orders@larashop.test',
                to: 'ada@example.com',
                subject: 'Your order #5021 has shipped',
                is_read: false,
                html: '<p>Order #5021 left the warehouse. Tracking: LX-20481.</p>'
            },
            'OrderShipped',
            '18',
            3
        ),
        letter(
            {
                message_id: 'sample-reset',
                from: 'Support',
                from_mail: 'support@larashop.test',
                to: 'ada@example.com',
                subject: 'Reset your password',
                is_read: true,
                html: '<p>A password reset was requested. The link expires in 60 minutes.</p>'
            },
            'ResetPassword',
            '12',
            5
        ),
        letter(
            {
                message_id: 'sample-welcome',
                from: 'Ada Lovelace',
                from_mail: 'ada@example.com',
                to: 'team@larashop.test',
                subject: 'Welcome to the workshop',
                is_read: false,
                html: '<p>The workshop starts at 10:00. Bring a laptop.</p>'
            },
            'WelcomeMail',
            '9',
            8
        ),
        letter(
            {
                message_id: 'sample-digest',
                from: 'Digest',
                from_mail: 'news@larashop.test',
                to: 'ada@example.com',
                subject: 'Weekly summary',
                is_read: true,
                html: '<p>12 orders, 3 refunds, and one new customer this week.</p>'
            },
            'WeeklyDigest',
            '40',
            26
        )
    ];
};

const SAMPLES_DISMISSED = 'mail_samples_dismissed';
const dismissSamples = () => localStorage.setItem(SAMPLES_DISMISSED, '1');
const previewMails = ref<Mail[] | null>(
    props.items || mailStore.mails.length || localStorage.getItem(SAMPLES_DISMISSED) ? null : sampleMails()
);

const mailbox = computed(() => {
    const items = props.items ? props.items : mailStore.mails;
    return items.length ? items : (previewMails.value ?? []);
});

const mails = computed(() => {
    const search = globalSearchStore.search.toLowerCase().trim();

    if (!search) return mailbox.value;

    return mailbox.value.filter((mail) => matchesMailSearch(mail, search));
});

const activeTab = ref<'preview' | 'html' | 'headers' | 'context' | 'details'>('preview');
const copiedTab = ref<string | null>(null);

const isEmptyTree = (value: unknown) =>
    isDumpTree(value) &&
    value.ld !== null &&
    typeof value.ld === 'object' &&
    (value.ld as any).t === 'a' &&
    !(value.ld as any).n;

const contextData = computed(() => {
    const raw: any = visited.value?.context;
    if (!raw || typeof raw !== 'object') return null;
    const inner = 'context' in raw && Object.keys(raw).length === 1 ? raw.context : raw;
    if (inner === null || inner === undefined) return null;
    if (typeof inner === 'string') return inner.trim() ? inner : null;
    if (isDumpTree(inner)) return isEmptyTree(inner) ? null : inner;
    if (Array.isArray(inner)) return inner.length > 0 ? inner : null;
    if (typeof inner === 'object') return Object.keys(inner).length > 0 ? inner : null;
    return inner;
});

const hasContext = computed(() => contextData.value !== null);

const detailValue = computed(() => {
    const raw: unknown = Array.isArray(visited.value?.details) ? visited.value?.details[0] : visited.value?.details;
    if (raw === null || raw === undefined) return null;
    if (typeof raw === 'string') return raw.trim() ? raw : null;
    if (isDumpTree(raw)) return isEmptyTree(raw) ? null : raw;
    if (Array.isArray(raw)) return raw.length > 0 ? raw : null;
    if (typeof raw === 'object') return Object.keys(raw).length > 0 ? raw : null;
    return String(raw).trim() ? raw : null;
});

const hasDetails = computed(() => detailValue.value !== null);

const parsedHeaders = computed(() =>
    (visited.value?.headers ?? []).map((raw) => {
        const line = String(raw ?? '');
        const idx = line.indexOf(':');
        if (idx === -1) return { name: line.trim(), value: '' };
        return { name: line.slice(0, idx).trim(), value: line.slice(idx + 1).trim() };
    })
);

watch(visited, () => {
    if (activeTab.value === 'context' && !hasContext.value) activeTab.value = 'preview';
    if (activeTab.value === 'details' && !hasDetails.value) activeTab.value = 'preview';
});

const copyText = async (text: string, key: string) => {
    try {
        await navigator.clipboard.writeText(text);
        copiedTab.value = key;
        setTimeout(() => (copiedTab.value = null), 1500);
    } catch {}
};

const getMimeTypeFromFilename = (filename: string | null): string => {
    if (!filename) return 'application/octet-stream';

    const extension = filename.split('.').pop()?.toLowerCase() || '';
    return mimeTypeMap[extension] || 'application/octet-stream';
};

const openInBrowser = (attachment: Attachment) => {
    if (attachment.path) {
        const currentProject = currentProjectStore.projectInfo?.path ?? '';
        let resolvedPath = attachment.path;

        if (currentProject && resolvedPath.startsWith('/var/www/html')) {
            resolvedPath = resolvedPath.replace('/var/www/html', currentProject.replace(/\/$/, ''));
        }

        window.ipcRenderer.send('main:openLink', 'file:///' + resolvedPath.replace(/^\/+/, ''));

        return;
    }

    if (attachment.body && attachment.filename) {
        const bin = atob(attachment.body);

        const byteArray = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) {
            byteArray[i] = bin.charCodeAt(i);
        }

        const mimeType = getMimeTypeFromFilename(attachment.filename);

        const blob = new Blob([byteArray], { type: mimeType });

        const url = URL.createObjectURL(blob);

        window.open(url, '_blank');

        setTimeout(() => URL.revokeObjectURL(url), 100);
    }
};

const PREVIEW_MODES = [
    { key: 'mobile', label: 'Mobile', width: '415px', icon: DevicePhoneMobileIcon },
    { key: 'tablet', label: 'Tablet', width: '768px', icon: DeviceTabletIcon },
    { key: 'desktop', label: 'Desktop', width: '1024px', icon: ComputerDesktopIcon }
];

const previewWidth = computed(() => PREVIEW_MODES.find((mode) => mode.key === previewMode.value)?.width ?? '415px');

const headerValue = (mail: Mail, name: string) =>
    mail.headers
        ?.find((header) => typeof header === 'string' && header.startsWith(`${name}:`))
        ?.slice(name.length + 1)
        .trim() ?? '';

const sender = (mail: Mail) => mail.from || mail.from_mail || headerValue(mail, 'From');

const addresses = computed(() =>
    visited.value
        ? ['From', 'To', 'Cc', 'Bcc']
              .map((name) => [name, headerValue(visited.value!, name)])
              .filter(([, value]) => value)
        : []
);
</script>

<template>
    <div class="flex flex-col h-full min-h-0 min-w-0 overflow-hidden">
        <div class="text-sm flex flex-col flex-1 min-h-0">
            <div class="flex-1 min-h-0 overflow-hidden">
                <SplitPanes
                    v-if="mails.length > 0"
                    class="h-full"
                    :class="{ 'ld-mail-split': mailPane }"
                    orientation="vertical"
                    :initial-split="28"
                >
                    <template #pane-a>
                        <aside
                            class="ld-mail-column"
                            :class="{ 'ld-mail-tasks': mailPane }"
                            :aria-label="mailPane ? 'Mail' : undefined"
                        >
                            <details
                                v-if="mailPane"
                                class="ld-xp-group ld-xp-mail"
                                :open="mailOpen"
                                @toggle="onMailToggle"
                            >
                                <summary
                                    class="ld-xp-group-title"
                                    :title="visited?.subject || 'Mail'"
                                >
                                    <span>{{ visited?.subject || 'Mail' }}</span>
                                    <span
                                        class="ld-xp-chevron"
                                        aria-hidden="true"
                                    ></span>
                                </summary>
                                <div
                                    ref="mailSelectorHost"
                                    class="ld-xp-group-body ld-xp-mail-list"
                                ></div>
                            </details>
                            <Teleport
                                :to="mailSelectorHost || 'body'"
                                :disabled="!selectorReady"
                            >
                                <div
                                    data-row-list
                                    class="flex flex-col gap-0.5"
                                    :class="mailPane ? 'ld-xp-rows' : 'h-full overflow-auto p-1.5'"
                                >
                                    <div
                                        v-for="mail in mails.slice().reverse()"
                                        :key="mail.message_id"
                                        :id="`ld-anchor-${mail.message_id}`"
                                        :data-row-id="mail.message_id"
                                        tabindex="0"
                                        :aria-selected="isOpen(mail.message_id)"
                                        :class="{ 'is-open': isOpen(mail.message_id) }"
                                        class="ld-row group relative pl-4 pr-2 py-2 rounded-md space-y-0.5"
                                        @click="openId = mail.message_id"
                                        @keydown="onRowKeydown($event, mail.message_id)"
                                    >
                                        <span
                                            v-if="!mail.is_read"
                                            class="absolute left-1.5 top-[0.9rem] size-1.5 rounded-full bg-primary"
                                            title="Unread"
                                        />
                                        <div class="flex items-center gap-2">
                                            <span
                                                class="flex-1 truncate"
                                                :class="
                                                    mail.is_read
                                                        ? 'text-base-content/60'
                                                        : 'font-medium text-base-content'
                                                "
                                                >{{ sender(mail) }}</span
                                            >
                                            <PaperClipIcon
                                                v-if="mail.attachments?.length"
                                                class="size-3.5 shrink-0 text-base-content/40"
                                            />
                                            <span class="shrink-0 text-ld-xs tabular-nums text-base-content/40">{{
                                                dayjs(mail.date).format('HH:mm')
                                            }}</span>
                                            <button
                                                v-if="!isViewer"
                                                type="button"
                                                @click.stop="removeMail(mail.message_id)"
                                                class="grid place-items-center size-4 shrink-0 rounded text-base-content/40 hover:text-error hover:bg-error/10 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity cursor-pointer"
                                                title="Remove mail"
                                            >
                                                <XMarkIcon class="size-3" />
                                            </button>
                                        </div>
                                        <div
                                            class="truncate text-xs"
                                            :class="mail.is_read ? 'text-base-content/45' : 'text-base-content/75'"
                                        >
                                            {{ mail.subject }}
                                        </div>
                                    </div>
                                </div>
                            </Teleport>
                        </aside>
                    </template>

                    <template #pane-b>
                        <div
                            v-if="visited"
                            class="flex flex-col h-full min-h-0 text-sm"
                        >
                            <header class="shrink-0 px-3 sm:px-5 pt-3 sm:pt-4 pb-2.5 space-y-2">
                                <h2
                                    class="text-sm sm:text-base font-semibold leading-snug text-(--lens-strong) select-text"
                                >
                                    {{ visited.subject }}
                                </h2>

                                <dl class="grid grid-cols-1 sm:grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-xs">
                                    <template
                                        v-for="[name, value] in addresses"
                                        :key="name"
                                    >
                                        <dt class="text-faint">{{ name }}</dt>
                                        <dd class="truncate text-base-content select-text">{{ value }}</dd>
                                    </template>
                                </dl>

                                <div class="flex items-center gap-1.5 text-ld-xs text-base-content/40">
                                    <span class="tabular-nums">{{
                                        dayjs(visited.date).format('MMM D, HH:mm:ss')
                                    }}</span>
                                    <template
                                        v-if="
                                            visited.ide_handle?.class_name && visited.ide_handle.class_name !== 'empty'
                                        "
                                    >
                                        <span>·</span>
                                        <DumpLink
                                            :key="visited.message_id"
                                            :ide-handler="visited.ide_handle"
                                            class="hover:text-base-content"
                                        />
                                    </template>
                                </div>

                                <div
                                    v-if="visited.attachments?.length"
                                    class="flex flex-wrap gap-1.5 pt-1"
                                >
                                    <button
                                        v-for="(attachment, index) in visited.attachments"
                                        :key="`attachment-${index}`"
                                        type="button"
                                        class="inline-flex items-center gap-1.5 h-6 px-2 rounded-md text-xs text-base-content/80 ring-1 ring-base-content/10 hover:bg-base-content/5 cursor-pointer"
                                        @click.prevent="openInBrowser(attachment)"
                                    >
                                        <PaperClipIcon class="size-3.5 text-base-content/40" />
                                        {{ attachment.filename }}
                                    </button>
                                </div>
                            </header>

                            <div
                                class="shrink-0 flex items-center justify-between gap-2 px-3 sm:px-4 h-9 border-y border-line bg-(--lens-inset) select-none"
                            >
                                <div
                                    role="tablist"
                                    aria-label="Mail view"
                                    class="flex items-center self-stretch gap-1 overflow-x-auto no-sb"
                                >
                                    <button
                                        type="button"
                                        role="tab"
                                        :aria-selected="activeTab === 'preview'"
                                        class="ld-mail-tab px-2.5 self-stretch text-xs font-medium cursor-pointer transition-colors"
                                        :class="
                                            activeTab === 'preview'
                                                ? 'text-base-content'
                                                : 'text-base-content/55 hover:text-base-content'
                                        "
                                        @click="activeTab = 'preview'"
                                    >
                                        Preview
                                    </button>
                                    <button
                                        type="button"
                                        role="tab"
                                        :aria-selected="activeTab === 'html'"
                                        class="ld-mail-tab px-2.5 self-stretch text-xs font-medium cursor-pointer transition-colors"
                                        :class="
                                            activeTab === 'html'
                                                ? 'text-base-content'
                                                : 'text-base-content/55 hover:text-base-content'
                                        "
                                        @click="activeTab = 'html'"
                                    >
                                        HTML
                                    </button>
                                    <button
                                        type="button"
                                        role="tab"
                                        :aria-selected="activeTab === 'headers'"
                                        class="ld-mail-tab px-2.5 self-stretch text-xs font-medium cursor-pointer transition-colors"
                                        :class="
                                            activeTab === 'headers'
                                                ? 'text-base-content'
                                                : 'text-base-content/55 hover:text-base-content'
                                        "
                                        @click="activeTab = 'headers'"
                                    >
                                        Headers
                                        <span class="ml-1 font-mono text-ld-2xs text-base-content/40">{{
                                            parsedHeaders.length
                                        }}</span>
                                    </button>
                                    <button
                                        v-if="hasContext"
                                        type="button"
                                        role="tab"
                                        :aria-selected="activeTab === 'context'"
                                        class="ld-mail-tab px-2.5 self-stretch text-xs font-medium cursor-pointer transition-colors"
                                        :class="
                                            activeTab === 'context'
                                                ? 'text-base-content'
                                                : 'text-base-content/55 hover:text-base-content'
                                        "
                                        @click="activeTab = 'context'"
                                    >
                                        Context
                                    </button>
                                    <button
                                        v-if="hasDetails"
                                        type="button"
                                        role="tab"
                                        :aria-selected="activeTab === 'details'"
                                        class="ld-mail-tab px-2.5 self-stretch text-xs font-medium cursor-pointer transition-colors"
                                        :class="
                                            activeTab === 'details'
                                                ? 'text-base-content'
                                                : 'text-base-content/55 hover:text-base-content'
                                        "
                                        @click="activeTab = 'details'"
                                    >
                                        Mailable
                                    </button>
                                </div>

                                <div class="flex items-center gap-1.5 shrink-0">
                                    <div
                                        v-if="activeTab === 'preview'"
                                        class="inline-flex items-center h-6.5 p-0.5 rounded-md border border-base-content/12 bg-base-content/[0.03]"
                                    >
                                        <button
                                            v-for="mode in PREVIEW_MODES"
                                            :key="mode.key"
                                            type="button"
                                            class="grid place-items-center w-6.5 h-5.5 rounded cursor-pointer transition-colors"
                                            :class="
                                                previewMode === mode.key
                                                    ? 'bg-base-content/12 text-base-content'
                                                    : 'text-base-content/45 hover:text-base-content'
                                            "
                                            :title="`${mode.label} · ${mode.width}`"
                                            :aria-label="mode.label"
                                            :aria-pressed="previewMode === mode.key"
                                            @click="previewMode = mode.key"
                                        >
                                            <component
                                                :is="mode.icon"
                                                class="size-3.5"
                                            />
                                        </button>
                                    </div>

                                    <button
                                        v-if="activeTab === 'html' && visited.html"
                                        type="button"
                                        class="inline-flex items-center gap-1 h-6.5 px-2 rounded-md border border-base-content/12 bg-base-content/[0.03] text-ld-xs font-medium text-base-content/70 hover:text-base-content hover:bg-base-content/[0.07] cursor-pointer transition-colors"
                                        @click="copyText(visited.html, 'html')"
                                    >
                                        <CheckIcon
                                            v-if="copiedTab === 'html'"
                                            class="size-3.5 text-success"
                                        />
                                        <ClipboardDocumentIcon
                                            v-else
                                            class="size-3.5"
                                        />
                                        <span>{{ copiedTab === 'html' ? 'Copied' : 'Copy HTML' }}</span>
                                    </button>
                                </div>
                            </div>

                            <!-- Tab Panels -->
                            <div
                                v-if="activeTab === 'preview'"
                                role="tabpanel"
                                aria-label="Preview"
                                class="flex-1 min-h-0 flex justify-center-safe overflow-x-auto p-4 bg-base-content/[0.03]"
                            >
                                <iframe
                                    :sandbox="isViewer ? '' : 'allow-popups allow-popups-to-escape-sandbox'"
                                    class="h-full shrink-0 rounded-lg bg-white shadow-sm ring-1 ring-base-content/10"
                                    :style="{ width: previewWidth }"
                                    :srcdoc="previewDocument"
                                />
                            </div>

                            <div
                                v-else-if="activeTab === 'html'"
                                role="tabpanel"
                                aria-label="HTML source"
                                class="flex-1 min-h-0 overflow-auto p-4 bg-base-100"
                            >
                                <pre
                                    class="font-mono text-xs text-base-content/85 whitespace-pre-wrap break-words leading-relaxed select-text"
                                    >{{ visited.html }}</pre>
                            </div>

                            <div
                                v-else-if="activeTab === 'headers'"
                                role="tabpanel"
                                aria-label="Headers"
                                class="flex-1 min-h-0 overflow-auto p-4 bg-base-100"
                            >
                                <div
                                    class="rounded-lg border border-line bg-(--lens-inset) divide-y divide-(--lens-divider) overflow-hidden"
                                >
                                    <div
                                        v-for="(hdr, idx) in parsedHeaders"
                                        :key="idx"
                                        class="grid grid-cols-1 sm:grid-cols-[10rem_1fr] gap-0.5 sm:gap-3 px-3 sm:px-3.5 py-2 text-xs font-mono select-text"
                                    >
                                        <span
                                            class="text-muted truncate"
                                            :title="hdr.name"
                                            >{{ hdr.name }}</span
                                        >
                                        <span class="text-(--lens-strong) break-all">{{ hdr.value }}</span>
                                    </div>
                                </div>
                            </div>

                            <div
                                v-else-if="activeTab === 'context' && hasContext"
                                role="tabpanel"
                                aria-label="Context"
                                class="flex-1 min-h-0 overflow-auto p-4 bg-base-100 select-text"
                            >
                                <div
                                    v-if="isDumpTree(contextData) || typeof contextData === 'string'"
                                    class="text-xs font-mono"
                                    v-safe-html="contextData"
                                ></div>
                                <VueJsonPretty
                                    v-else
                                    :show-icon="true"
                                    :show-length="true"
                                    :show-line="false"
                                    :data="contextData as any"
                                    :show-double-quotes="false"
                                    class="text-xs!"
                                    :deep="3"
                                />
                            </div>

                            <div
                                v-else-if="activeTab === 'details' && hasDetails"
                                role="tabpanel"
                                aria-label="Mailable"
                                class="flex-1 min-h-0 overflow-auto p-4 bg-base-100 select-text"
                            >
                                <div
                                    v-if="isDumpTree(detailValue) || typeof detailValue === 'string'"
                                    class="text-xs font-mono"
                                    v-safe-html="detailValue"
                                ></div>
                                <VueJsonPretty
                                    v-else
                                    :show-icon="true"
                                    :show-length="true"
                                    :show-line="false"
                                    :data="detailValue as any"
                                    :show-double-quotes="false"
                                    class="text-xs!"
                                    :deep="3"
                                />
                            </div>
                        </div>
                    </template>
                </SplitPanes>

                <div
                    v-else
                    class="flex items-center justify-center h-full text-xs text-base-content/70"
                >
                    <EmptyState
                        v-if="mailbox.length === 0"
                        screen="mail"
                    />
                    <p v-else>No messages match this search.</p>
                </div>
            </div>
        </div>
    </div>
</template>

<style scoped>
iframe {
    border: none;
}

.ld-mail-tab {
    position: relative;
}
.ld-mail-tab[aria-selected='true']::after {
    content: '';
    position: absolute;
    inset: auto 4px 0;
    border-block-end: 2px solid var(--lens-accent, var(--color-primary));
}

.ld-mail-column {
    display: flex;
    flex-direction: column;
    width: 100%;
    height: 100%;
    min-height: 0;
    overflow: hidden;
}

.ld-mail-tasks {
    padding: 6px;
    font-family: Tahoma, 'Segoe UI', sans-serif;
}

.ld-xp-group {
    flex: none;
    margin-bottom: 8px;
    overflow: hidden;
    border: 1px solid #24508f;
    border-radius: 4px;
    background: #f4f8fd;
}

.ld-xp-mail {
    margin-bottom: 0;
}

.ld-xp-mail[open] {
    display: flex;
    flex: 1 1 auto;
    flex-direction: column;
    min-height: 0;
}

.ld-xp-mail[open]::details-content {
    flex: 1 1 auto;
    min-height: 0;
    overflow: auto;
}

.ld-xp-group-title {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    width: 100%;
    padding: 3px 6px 3px 8px;
    border: 0;
    background: linear-gradient(180deg, #3a6fbe, #2458a3);
    color: #fff;
    font-size: 12px;
    font-weight: 700;
    cursor: pointer;
    list-style: none;
}

.ld-xp-group-title::-webkit-details-marker {
    display: none;
}

.ld-xp-group-title:focus-visible {
    outline: 2px solid #fff;
    outline-offset: -3px;
}

.ld-xp-group-title span:first-child {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.ld-xp-chevron {
    flex: none;
    width: 0;
    height: 0;
    border-right: 4px solid transparent;
    border-left: 4px solid transparent;
    border-top: 5px solid #fff;
}

.ld-xp-group[open] > .ld-xp-group-title .ld-xp-chevron {
    border-top: 0;
    border-bottom: 5px solid #fff;
}

.ld-xp-mail-list {
    min-height: 100%;
}

.ld-xp-rows :deep(.ld-row) {
    border-radius: 2px;
    padding: 3px 6px 3px 14px;
    background: transparent !important;
    box-shadow: none !important;
    color: #000;
    font-size: 11px;
}

.ld-xp-rows :deep(.ld-row:hover),
.ld-xp-rows :deep(.ld-row:focus-visible),
.ld-xp-rows :deep(.ld-row.is-open) {
    background: #316ac5 !important;
    box-shadow: none !important;
}

.ld-xp-rows :deep(.ld-row:hover),
.ld-xp-rows :deep(.ld-row:hover *),
.ld-xp-rows :deep(.ld-row:focus-visible),
.ld-xp-rows :deep(.ld-row:focus-visible *),
.ld-xp-rows :deep(.ld-row.is-open),
.ld-xp-rows :deep(.ld-row.is-open *) {
    color: #fff !important;
}

.ld-xp-rows :deep(.ld-row:hover .rounded-full),
.ld-xp-rows :deep(.ld-row:focus-visible .rounded-full),
.ld-xp-rows :deep(.ld-row.is-open .rounded-full) {
    background-color: #fff !important;
}

.ld-mail-split :deep(.divider) {
    background: #c0c0c0 !important;
    border-color: #808080 !important;
}

.ld-mail-split :deep(.divider:hover),
.ld-mail-split :deep(.divider:active) {
    background: #b5b5b5 !important;
}

.ld-mail-split :deep(.divider::after),
.ld-mail-split :deep(.divider:hover::after) {
    background: #404040 !important;
}
</style>
