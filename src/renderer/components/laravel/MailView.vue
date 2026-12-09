<script lang="ts" setup>
import ViewToolbar from '@/components/common/ViewToolbar.vue';
import EmptyHero from '@/components/app/EmptyHero.vue';
import MailView from '../../../lens/components/MailView.vue';
import { useKeptRecords } from '@/composables/useKeptRecords';
import { usePayloadStore } from '@ui/stores/payload';
import { computed } from 'vue';

defineProps<{
    inScreenWindow?: boolean;
}>();

const payloadStore = usePayloadStore();
const records = useKeptRecords('mail');
const mails = computed(() => records.value.mails.value);

const removeMail = (messageId: string) => {
    records.value.mails.value = records.value.mails.value.filter((mail) => mail.message_id !== messageId);

    const matchingIds = (payloadStore.get('mail') as Array<{ id?: string; mail?: { messageId?: string } }>)
        .filter((payload) => payload.mail?.messageId === messageId && payload.id)
        .map((payload) => payload.id as string);

    for (const id of matchingIds) {
        payloadStore.removePayload(id);
    }
};
</script>

<template>
    <div class="h-full min-h-0 flex flex-col overflow-hidden">
        <ViewToolbar
            :count="mails.length"
            noun="email"
            :can-clear="payloadStore.get('mail').length > 0"
            @clear="payloadStore.clear('mail')"
        />
        <EmptyHero
            v-if="mails.length === 0"
            class="flex-1"
            screen="mail"
        />
        <MailView
            v-else
            class="flex-1 min-h-0"
            :items="mails"
            :in-screen-window="Boolean(inScreenWindow)"
            @remove="removeMail"
        />
    </div>
</template>
