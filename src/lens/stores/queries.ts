import { markRaw } from 'vue';
import { defineStore } from 'pinia';
import { Payload } from '@ui/types/Payload';
import { useQueriesBlockedStore } from './queries-blocked';

export type Query = Payload;

type State = {
    payload: Query[];
};

export const useQueriesPayloadStore = defineStore('queriesPayload', {
    state: (): State => ({
        payload: []
    }),
    actions: {
        add(payload: Payload) {
            const queriesBlockedStore = useQueriesBlockedStore();
            if (payload.queries && queriesBlockedStore.blocked.includes(payload.queries.query.sql)) {
                return;
            }

            this._removeOldestIfExceedsLimit();

            const queryData: Query = markRaw({ ...payload });
            this.payload.push(queryData);
        },
        clear() {
            this.payload = [];
        },
        recycle(maxItems: number) {
            if (this.payload.length > maxItems) {
                this.payload.splice(0, this.payload.length - maxItems);
            }
        },
        _removeOldestIfExceedsLimit() {
            if (this.payload.length >= 30_000) this.payload.shift();
        },
        hasExplainNodes(requestId: string): boolean {
            return this.payload.some(
                (payload) =>
                    payload.request_id === requestId &&
                    payload.queries?.explain_nodes &&
                    payload.queries.explain_nodes.length > 0
            );
        }
    }
});
