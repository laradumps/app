<script setup lang="ts">
import { computed } from 'vue';
import { useToastStore } from '@ui/stores/toast';
import {
    CheckCircleIcon,
    ExclamationCircleIcon,
    ExclamationTriangleIcon,
    InformationCircleIcon,
    XMarkIcon
} from '@heroicons/vue/20/solid';

const toast = useToastStore();
const items = computed(() => toast.all);

const TONE: Record<string, { border: string; badge: string; icon: any }> = {
    success: {
        border: 'border-base-content/12',
        badge: 'bg-success/12 text-success',
        icon: CheckCircleIcon
    },
    warning: {
        border: 'border-warning/25',
        badge: 'bg-warning/12 text-warning',
        icon: ExclamationTriangleIcon
    },
    error: {
        border: 'border-error/30',
        badge: 'bg-error/12 text-error',
        icon: ExclamationCircleIcon
    },
    info: {
        border: 'border-base-content/12',
        badge: 'bg-info/12 text-info',
        icon: InformationCircleIcon
    }
};

const toneFor = (type: string) => TONE[type] ?? TONE.info;
</script>

<template>
    <Teleport to="body">
        <div class="pointer-events-none fixed z-[9999] top-12 right-3">
            <TransitionGroup
                name="toast-fade"
                tag="div"
                class="flex flex-col items-end gap-2"
            >
                <div
                    v-for="item in items"
                    :key="item.id"
                    role="status"
                    :aria-live="item.type === 'error' ? 'assertive' : 'polite'"
                    class="pointer-events-auto flex items-start gap-2.5 min-w-[13.5rem] max-w-[min(24rem,calc(100vw-1.5rem))] rounded-xl border bg-base-100/95 backdrop-blur-md pl-2.5 pr-2 py-2.5 text-base-content shadow-[0_10px_28px_-6px_rgba(0,0,0,0.42)]"
                    :class="toneFor(item.type).border"
                >
                    <span
                        aria-hidden="true"
                        class="grid place-items-center size-5.5 rounded-lg shrink-0"
                        :class="toneFor(item.type).badge"
                    >
                        <component
                            :is="toneFor(item.type).icon"
                            class="size-3.5"
                        />
                    </span>
                    <span
                        class="flex-1 min-w-0 pt-px text-[0.8125rem] font-medium leading-5 text-base-content/90 break-words"
                    >
                        {{ item.message }}
                    </span>
                    <button
                        v-if="item.action"
                        type="button"
                        class="shrink-0 mt-px rounded-md px-2 py-0.5 text-xs font-medium bg-base-content/8 text-base-content hover:bg-base-content/14 cursor-pointer transition-colors"
                        @click="
                            item.action.run();
                            toast.hide(item.id);
                        "
                    >
                        {{ item.action.label }}
                    </button>
                    <button
                        type="button"
                        class="grid place-items-center size-5.5 -mr-0.5 rounded-lg shrink-0 text-base-content/40 hover:text-base-content hover:bg-base-content/8 focus-visible:text-base-content cursor-pointer transition-colors"
                        :aria-label="$t('settings.close')"
                        @click="toast.hide(item.id)"
                    >
                        <XMarkIcon class="size-3.5" />
                    </button>
                </div>
            </TransitionGroup>
        </div>
    </Teleport>
</template>

<style scoped>
.toast-fade-move,
.toast-fade-enter-active,
.toast-fade-leave-active {
    transition:
        opacity 0.18s ease,
        transform 0.18s ease;
}
.toast-fade-enter-from,
.toast-fade-leave-to {
    opacity: 0;
    transform: translateY(-4px) scale(0.97);
}
.toast-fade-leave-active {
    position: relative;
}
</style>
