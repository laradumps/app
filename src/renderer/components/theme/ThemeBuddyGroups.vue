<script setup lang="ts">
export type Buddy = { id: string; label: string; count: number; on: boolean; dot: string };

const props = defineProps<{
    online: Buddy[];
    offline: Buddy[];
    // Switch mode (log levels): `on` means observed and is announced as a switch; otherwise `on` is a pressed filter.
    switches?: boolean;
}>();

defineEmits<{ toggle: [id: string] }>();
</script>

<template>
    <template
        v-for="group in [
            { key: 'online', items: props.online },
            { key: 'offline', items: props.offline }
        ]"
        :key="group.key"
    >
        <h2
            data-ld-part="buddies-group"
            class="px-2.5 py-2 font-bold border-b border-base-content/10"
        >
            {{ $t(`theme_buddies.${group.key}`, { n: group.items.length }) }}
        </h2>
        <ul>
            <li
                v-for="buddy in group.items"
                :key="buddy.id"
            >
                <button
                    type="button"
                    data-ld-part="buddy"
                    :data-ld-online="group.key === 'online' ? '' : undefined"
                    :role="switches ? 'switch' : undefined"
                    :aria-checked="switches ? buddy.on : undefined"
                    :aria-pressed="switches ? undefined : buddy.on"
                    :title="buddy.label"
                    class="flex items-center gap-2 w-full px-2.5 py-1 text-left cursor-pointer hover:bg-base-content/10 aria-pressed:font-bold"
                    :class="group.key === 'offline' && 'text-base-content/60'"
                    @click="$emit('toggle', buddy.id)"
                >
                    <span
                        aria-hidden="true"
                        class="size-2.5 shrink-0 rounded-full"
                        :class="group.key === 'online' ? buddy.dot : 'bg-base-content/25'"
                    ></span>
                    <span class="truncate min-w-0">{{ buddy.label }}</span>
                    <span
                        v-if="buddy.count"
                        class="shrink-0 text-base-content/60"
                        >({{ buddy.count }})</span
                    >
                </button>
            </li>
        </ul>
    </template>
</template>
