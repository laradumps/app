<script setup lang="ts">
import IconPin from '@/components/Icons/IconPin.vue';
import MenuRow from '@/components/navbar/MenuRow.vue';
import { useAlwaysOnTop } from '@/composables/useAlwaysOnTop';

const props = defineProps({
    window: {
        type: String,
        required: false,
        default: 'main'
    }
});

const { isAlwaysOnTop, toggleAlwaysOnTop } = useAlwaysOnTop(props.window);
</script>

<template>
    <MenuRow
        toggle
        :label="$t('always_on_top')"
        :model-value="isAlwaysOnTop"
        @update:model-value="toggleAlwaysOnTop()"
    >
        <IconPin
            class="size-4 p-px"
            :active="isAlwaysOnTop"
        />
    </MenuRow>
</template>
