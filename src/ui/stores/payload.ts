import { defineStore } from 'pinia';
import { markRaw, toRaw } from 'vue';
import { Payload, ScreenPayload, TimeTrackPayload, ValidatePayload } from '@ui/types/Payload';
import { useGlobalSearchStore } from '@ui/stores/global-search';
import { useColorStore } from '@ui/stores/colors';
import * as Helper from '@ui/utils/helpers';
import { previewText } from '@ui/utils/dumpTree';
import { matchesDumpSearch } from '@ui/utils/searchMatchers';
import { oldestOverCap } from '@ui/utils/screenCap';
import { sameProject } from '@ui/utils/projectPath';
import { mergeRepeat } from '@ui/utils/repeats';
import { formatDuration } from '@ui/utils/duration';
import dayjs from 'dayjs';

let payloadCount = 0;

const NO_PAYLOADS: readonly Payload[] = Object.freeze([]);

const SEEN_DUMP_KEY = 'laradumps.seen-dump';

export const hasSeenDump = (): boolean => {
    try {
        return localStorage.getItem(SEEN_DUMP_KEY) === '1';
    } catch {
        return false;
    }
};

const markSeenDump = () => {
    try {
        localStorage.setItem(SEEN_DUMP_KEY, '1');
    } catch {
        // No storage: the first-dump hero keeps showing, nothing else breaks.
    }
};
export const usePayloadStore = defineStore('payload', {
    state: () => ({
        payload: [] as Payload[],
        filteredPayload: [] as Payload[]
    }),
    getters: {
        byScreen(state): Map<string | undefined, Payload[]> {
            const map = new Map<string | undefined, Payload[]>();
            for (const payload of state.payload) {
                const screen = payload.to_screen?.screen_name;
                const list = map.get(screen);
                if (list) list.push(payload);
                else map.set(screen, [payload]);
            }
            return map;
        },
        dumpsBagFiltered(state): Payload[] {
            const search = useGlobalSearchStore().search.toLowerCase();
            const colorStore = useColorStore();

            return state.filteredPayload
                .filter((dump) => !search || matchesDumpSearch(dump, search))
                .filter((dump) => {
                    if (colorStore.colors.length > 0 && dump.color) {
                        return colorStore.colors.includes(dump.color);
                    }
                    return true;
                });
        }
    },
    actions: {
        findPayloadIndex(id: string): number {
            return this.filteredPayload.findIndex((payload) => payload.id === id);
        },
        mergeRepeat(object: Payload): boolean {
            const screen = object.to_screen?.screen_name;
            const index = this.payload.findLastIndex(
                (payload) => payload.fp === object.fp && payload.to_screen?.screen_name === screen
            );
            if (index === -1) return false;

            const previous = this.payload[index];
            const merged = markRaw({
                ...previous,
                date_time: object.date_time,
                sent_at: object.sent_at ?? previous.sent_at,
                repeat: mergeRepeat(
                    previous.repeat,
                    previous.date_time,
                    previous.request_id,
                    object.date_time,
                    object.repeat_n ?? 1,
                    object.request_id
                )
            }) as Payload & Record<string, unknown>;
            delete merged._formatted_date_time;
            delete merged._formatted_minute;

            this.payload.splice(index, 1);
            this.payload.push(merged);

            const filteredIndex = this.findPayloadIndex(previous.id);
            if (filteredIndex !== -1) {
                this.filteredPayload.splice(filteredIndex, 1);
                this.filteredPayload.push(merged);
            }
            return true;
        },
        add(object: Payload, activeScreen?: string, limit = 500): boolean {
            if (object.fp && this.mergeRepeat(object)) return true;

            if ((object.repeat_n ?? 1) > 1) {
                object.repeat = mergeRepeat(
                    undefined,
                    object.date_time,
                    object.request_id,
                    object.date_time,
                    object.repeat_n! - 1,
                    object.request_id
                );
            }

            if (!object.index) {
                object.index = String(++payloadCount);
            }

            const rawObject = markRaw(object);

            const oldest = oldestOverCap(toRaw(this.payload), rawObject.to_screen?.screen_name, limit);
            if (oldest !== -1) {
                const [evicted] = this.payload.splice(oldest, 1);
                const filteredIndex = this.findPayloadIndex(evicted.id);
                if (filteredIndex !== -1) this.filteredPayload.splice(filteredIndex, 1);
            }

            this.payload.push(rawObject);
            if (this.payload.length === 1) markSeenDump();

            if (rawObject.type !== 'screen' && activeScreen && rawObject.to_screen?.screen_name === activeScreen) {
                this.filteredPayload.push(rawObject);
            }
            return false;
        },
        get(screen: string): Payload[] {
            return this.byScreen.get(screen) ?? (NO_PAYLOADS as Payload[]);
        },
        findById(id: string) {
            return this.payload.findIndex((payload) => payload.id === id);
        },
        clear(screen: String) {
            this.payload = this.payload.filter((payload) => payload.to_screen?.screen_name !== screen);
            this.filteredPayload = this.filteredPayload.filter((payload) => payload.to_screen?.screen_name !== screen);
        },
        /** Empties every screen. With `keepPath`, the dumps of that project stay. */
        clearAll(keepPath?: string) {
            const kept = (payload: Payload) => sameProject(payload.application_path, keepPath);
            this.payload = this.payload.filter(kept);
            this.filteredPayload = this.filteredPayload.filter(kept);
            if (!this.payload.length) payloadCount = 0;
        },
        recycle(maxItems: number) {
            if (this.payload.length > maxItems) {
                this.payload.splice(0, this.payload.length - maxItems);
            }
            const kept = new Set(this.payload.map((payload) => payload.id));
            this.filteredPayload = this.filteredPayload.filter((payload) => kept.has(payload.id));
        },
        updatePayload(content: { id: string; [key: string]: any }, field: string, transform?: (value: any) => any) {
            const indexPayload = this.findById(content.id);
            const indexFiltered = this.findPayloadIndex(content.id);

            if (indexPayload !== -1) {
                this.payload[indexPayload] = markRaw({
                    ...this.payload[indexPayload],
                    [field]: transform ? transform(content[field]) : content[field]
                });
            }

            if (indexFiltered !== -1) {
                this.filteredPayload[indexFiltered] = markRaw({
                    ...this.filteredPayload[indexFiltered],
                    [field]: transform ? transform(content[field]) : content[field]
                });
            }
        },
        updateColorPayload(content: { id: string; color: { color: string } }) {
            this.updatePayload(content, 'color', (color) => color.color);
        },
        updateScreenPayload(content: { id: string; to_screen: ScreenPayload }, activeScreen?: string) {
            this.updatePayload(content, 'to_screen');
            if (activeScreen) this.showScreen(activeScreen);
        },
        showScreen(screen: string) {
            this.filteredPayload = this.payload.filter(
                (payload) => payload.type !== 'screen' && payload.to_screen?.screen_name === screen
            );
        },
        updateJSONValidatePayload(content: { id: string; json_validate: any }) {
            const apply = (item: Payload): Payload => {
                const toValidate = previewText(item?.dump?.dump) || previewText(item?.json?.string);
                return markRaw({
                    ...item,
                    validate_json: true,
                    is_json: toValidate ? Helper.isJson(toValidate) : false
                });
            };

            const indexPayload = this.findById(content.id);
            const indexFiltered = this.findPayloadIndex(content.id);

            if (indexPayload !== -1) {
                this.payload[indexPayload] = apply(this.payload[indexPayload]);
            }

            if (indexFiltered !== -1) {
                this.filteredPayload[indexFiltered] = apply(this.filteredPayload[indexFiltered]);
            }
        },
        updateValidatePayload(content: { id: string; validate: ValidatePayload }) {
            const apply = (item: Payload): Payload => {
                const textContent = item?.json?.string || JSON.stringify(item?.dump?.dump);
                return markRaw({
                    ...item,
                    str_contains: Helper.strContains(textContent, content.validate.content, {
                        is_case_sensitive: content.validate.is_case_sensitive,
                        is_whole_word: content.validate.is_whole_word
                    })
                });
            };

            const indexPayload = this.findById(content.id);
            const indexFiltered = this.findPayloadIndex(content.id);

            if (indexPayload !== -1) {
                this.payload[indexPayload] = apply(this.payload[indexPayload]);
            }

            if (indexFiltered !== -1) {
                this.filteredPayload[indexFiltered] = apply(this.filteredPayload[indexFiltered]);
            }
        },
        updateTimeTrackPayload(content: { id: string; with_label: { label: string }; time_track: TimeTrackPayload }) {
            const exist = this.payload.find((payload) => payload.with_label?.label === content.with_label?.label);

            if (!exist) {
                return;
            }

            const _end = dayjs.unix(Number(content.time_track.end_time));
            const _start = dayjs.unix(Number(exist.time_track?.time));
            const elapsed = formatDuration(_end.diff(_start));

            const apply = (item: Payload): Payload =>
                markRaw({
                    ...item,
                    time_track: { ...item.time_track, elapsed_time: elapsed }
                });

            const indexPayload = this.findById(exist.id);
            const indexFiltered = this.findPayloadIndex(exist.id);

            if (indexPayload !== -1) {
                this.payload[indexPayload] = apply(this.payload[indexPayload]);
            }

            if (indexFiltered !== -1) {
                this.filteredPayload[indexFiltered] = apply(this.filteredPayload[indexFiltered]);
            }
        },
        updateLabelPayload(content: { id: string; label: any }) {
            this.updatePayload(content, 'with_label');
        },
        removePayload(id: string) {
            const indexPayload = this.findById(id);
            const indexFiltered = this.findPayloadIndex(id);

            if (indexPayload !== -1) {
                this.payload.splice(indexPayload, 1);
            }

            if (indexFiltered !== -1) {
                this.filteredPayload.splice(indexFiltered, 1);
            }
        }
    }
});
