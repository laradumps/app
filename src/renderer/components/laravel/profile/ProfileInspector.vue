<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import type { Profile, ProfileEntry } from '@/store/profile';
import {
    ArrowsPointingInIcon,
    CheckIcon,
    ClipboardDocumentIcon,
    CodeBracketIcon,
    XMarkIcon
} from '@heroicons/vue/24/outline';
import { entryLabel, formatDuration, legendDotColor, typeColors, typeLabels } from './profileHelpers';
import { generateLink } from '@ui/utils/ideHandler';

const props = defineProps<{
    entry: ProfileEntry;
    profile: Profile;
    canZoom?: boolean;
}>();

const emit = defineEmits<{
    (e: 'close'): void;
    (e: 'zoom', id: string): void;
}>();

const copied = ref(false);

const selfDurationMs = computed(() => {
    const children = props.profile.entries.filter((item) => item.parent_id === props.entry.id);
    const childSum = children.reduce((sum, child) => sum + (child.duration_ms ?? 0), 0);
    return Math.max(0, (props.entry.duration_ms ?? 0) - childSum);
});

const shareOfTotal = computed(() => {
    const total = props.profile.total_duration_ms || 1;
    return (((props.entry.duration_ms ?? 0) / total) * 100).toFixed(1);
});

const ideHref = computed(() => {
    const file = props.entry.origin?.file;
    const line = props.entry.origin?.line;
    if (!file) return undefined;
    const base = props.profile.ide_handle || {};
    return generateLink({
        ...base,
        real_path: file,
        line: String(line ?? 1)
    });
});

const shortFile = computed(() => {
    const file = props.entry.origin?.file;
    if (!file) return '';
    return file.replace(/^.*?\/((?:app|src|vendor|routes|database|config|tests|bootstrap|resources)\/)/, '$1');
});

const metadataEntries = computed(() => {
    const meta = props.entry.metadata;
    if (!meta || typeof meta !== 'object') return [];
    return Object.entries(meta).filter(([, val]) => val !== null && val !== undefined && val !== '');
});

const copyMetadata = async () => {
    try {
        await navigator.clipboard.writeText(JSON.stringify(props.entry.metadata, null, 2));
        copied.value = true;
        setTimeout(() => (copied.value = false), 1500);
    } catch {}
};

const onKeydown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
        emit('close');
    }
};

onMounted(() => window.addEventListener('keydown', onKeydown));
onUnmounted(() => window.removeEventListener('keydown', onKeydown));
</script>

<template>
    <aside
        aria-label="Span Inspector"
        class="w-80 xl:w-88 shrink-0 border-l border-base-content/10 bg-base-200/50 flex flex-col min-h-0 select-text"
    >
        <!-- Header -->
        <div class="shrink-0 flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-base-content/10">
            <div class="flex items-center gap-2 min-w-0">
                <span
                    class="size-2.5 rounded-full shrink-0"
                    :class="legendDotColor(entry.type)"
                ></span>
                <span
                    class="px-1.5 py-0.5 rounded text-ld-2xs font-semibold uppercase tracking-wide text-white shrink-0"
                    :class="typeColors[entry.type] || 'bg-base-content/40'"
                >
                    {{ typeLabels[entry.type] || entry.type }}
                </span>
                <span
                    class="text-xs font-semibold text-base-content truncate"
                    :title="entryLabel(entry)"
                >
                    {{ entryLabel(entry) }}
                </span>
            </div>
            <div class="flex items-center gap-1 shrink-0">
                <button
                    v-if="canZoom"
                    type="button"
                    class="inline-flex items-center gap-1 h-6 px-2 rounded-md text-ld-xs font-medium text-base-content/70 hover:text-base-content hover:bg-base-content/10 cursor-pointer transition-colors"
                    title="Focus in Flame Graph"
                    @click="emit('zoom', entry.id)"
                >
                    <ArrowsPointingInIcon class="size-3.5" />
                    <span>Focus</span>
                </button>
                <button
                    type="button"
                    class="grid place-items-center size-6 rounded-md text-base-content/50 hover:text-base-content hover:bg-base-content/10 cursor-pointer transition-colors"
                    :aria-label="$t('settings.close')"
                    @click="emit('close')"
                >
                    <XMarkIcon class="size-4" />
                </button>
            </div>
        </div>

        <!-- Body -->
        <div class="flex-1 overflow-y-auto p-3.5 space-y-3.5 text-xs">
            <!-- Timing metrics -->
            <div class="grid grid-cols-2 gap-2">
                <div class="rounded-lg border border-base-content/8 bg-base-100/80 px-2.5 py-2">
                    <div class="text-ld-2xs uppercase tracking-wider text-base-content/45">
                        {{ $t('total') }}
                    </div>
                    <div class="mt-0.5 font-mono text-ld-md font-semibold text-base-content tabular-nums">
                        {{ formatDuration(entry.duration_ms) }}
                        <span class="text-ld-2xs font-normal text-base-content/50">({{ shareOfTotal }}%)</span>
                    </div>
                </div>
                <div class="rounded-lg border border-base-content/8 bg-base-100/80 px-2.5 py-2">
                    <div class="text-ld-2xs uppercase tracking-wider text-base-content/45">
                        {{ $t('profiler.self') }}
                    </div>
                    <div class="mt-0.5 font-mono text-ld-md font-semibold text-base-content tabular-nums">
                        {{ formatDuration(selfDurationMs) }}
                    </div>
                </div>
            </div>

            <div class="flex items-center justify-between rounded-lg border border-base-content/8 bg-base-100/60 px-2.5 py-1.5 font-mono text-ld-xs text-base-content/65 tabular-nums">
                <span>{{ $t('profiler.start') }} {{ formatDuration(entry.start_ms) }}</span>
                <span class="text-base-content/30">→</span>
                <span>{{ $t('profiler.end') }} {{ formatDuration((entry.start_ms || 0) + (entry.duration_ms || 0)) }}</span>
            </div>

            <!-- Full name -->
            <div
                v-if="entry.name"
                class="space-y-1"
            >
                <div class="text-ld-2xs font-semibold uppercase tracking-wider text-base-content/45">
                    {{ $t('profiler.name') }}
                </div>
                <div class="rounded-lg border border-base-content/8 bg-base-100/80 px-2.5 py-2 font-mono text-ld-xs text-base-content break-all leading-relaxed">
                    {{ entry.name }}
                </div>
            </div>

            <!-- Origin -->
            <div
                v-if="entry.origin?.class || entry.origin?.file"
                class="space-y-1"
            >
                <div class="text-ld-2xs font-semibold uppercase tracking-wider text-base-content/45">
                    {{ $t('origin') }}
                </div>
                <div class="rounded-lg border border-base-content/8 bg-base-100/80 px-2.5 py-2 space-y-1 font-mono text-ld-xs">
                    <div
                        v-if="entry.origin.class"
                        class="text-base-content break-all"
                    >
                        {{ entry.origin.class }}<span v-if="entry.origin.method">::{{ entry.origin.method }}()</span>
                    </div>
                    <a
                        v-if="entry.origin.file && ideHref"
                        :href="ideHref"
                        class="inline-flex items-center gap-1 text-primary hover:underline break-all"
                        :title="`${entry.origin.file}:${entry.origin.line ?? 1}`"
                    >
                        <CodeBracketIcon class="size-3.5 shrink-0" />
                        <span>{{ shortFile }}<template v-if="entry.origin.line">:{{ entry.origin.line }}</template></span>
                    </a>
                    <div
                        v-else-if="entry.origin.file"
                        class="text-base-content/60 break-all"
                    >
                        {{ shortFile }}<template v-if="entry.origin.line">:{{ entry.origin.line }}</template>
                    </div>
                </div>
            </div>

            <!-- Metadata -->
            <div
                v-if="metadataEntries.length > 0"
                class="space-y-1"
            >
                <div class="flex items-center justify-between">
                    <span class="text-ld-2xs font-semibold uppercase tracking-wider text-base-content/45">
                        {{ $t('profiler.metadata') }}
                    </span>
                    <button
                        type="button"
                        class="inline-flex items-center gap-1 text-ld-2xs text-base-content/50 hover:text-base-content cursor-pointer"
                        @click="copyMetadata"
                    >
                        <CheckIcon
                            v-if="copied"
                            class="size-3 text-success"
                        />
                        <ClipboardDocumentIcon
                            v-else
                            class="size-3"
                        />
                        <span>{{ copied ? 'Copied' : 'Copy' }}</span>
                    </button>
                </div>
                <div class="rounded-lg border border-base-content/8 bg-base-100/80 divide-y divide-base-content/6 overflow-hidden">
                    <div
                        v-for="[key, val] in metadataEntries"
                        :key="key"
                        class="px-2.5 py-1.5 font-mono text-ld-xs"
                    >
                        <div class="text-base-content/45 text-ld-2xs">{{ key }}</div>
                        <div class="text-base-content/90 break-all whitespace-pre-wrap mt-0.5">{{
                            typeof val === 'object' ? JSON.stringify(val, null, 2) : String(val)
                        }}</div>
                    </div>
                </div>
            </div>
        </div>
    </aside>
</template>
