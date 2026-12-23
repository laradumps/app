import { markRaw } from 'vue';
import { defineStore } from 'pinia';
import { CodeSnippet, Payload } from '@ui/types/Payload';
import { IdeHandle } from '@ui/types/IdeHandle';
import { useSettingsStore } from '@ui/stores/settings';
import { mergeRepeat, type RepeatInfo } from '@ui/utils/repeats';
import { sameProject } from '@ui/utils/projectPath';

export type Log = {
    log_id: string;
    level: string;
    context: string | string[];
    message: any;
    created_at: Date;
    ide_handle: IdeHandle;
    code_snippet: CodeSnippet[];
    color: string;
    queries: string[];
    requests: any[];
    related_job?: { job_id: string; display_name: string };
    app?: {
        php_version: string;
        laravel_version: string;
        environment: string;
    };
    channel?: string;
    fp?: string;
    request_id?: string;
    application_path?: string;
    repeat?: RepeatInfo;
};

type State = {
    logs: Record<string, Log>;
    incoming: Record<string, Log>;
};

const PAGE_SIZE = 25;
const MAX_LOADED_PAGES = 5;
const MAX_BUFFERED_PAGES = 5;

const trim = (items: Record<string, Log>, max: number) => {
    const keys = Object.keys(items);
    if (keys.length <= max) {
        return;
    }

    const time = (id: string) => new Date(items[id].created_at).getTime();
    keys.sort((a, b) => time(a) - time(b));

    const toRemove = keys.length - max;
    for (let i = 0; i < toRemove; i++) {
        delete items[keys[i]];
    }
};

let persistTimer: ReturnType<typeof setTimeout> | null = null;

const loadStoredLogs = (): Record<string, Log> => {
    const raw = JSON.parse(localStorage.getItem('logs') || '{}') as Record<string, Log>;
    return Object.fromEntries(Object.entries(raw).map(([id, entry]) => [id, markRaw(entry)]));
};

export const useLogStore = defineStore('logStore', {
    state: (): State => ({
        logs: loadStoredLogs(),
        incoming: {}
    }),
    getters: {
        pageSize(): number {
            return PAGE_SIZE;
        },
        all(): Record<string, Log> {
            return { ...this.logs, ...this.incoming };
        },
        incomingCount(): number {
            return Object.keys(this.incoming).length;
        },
        maxItems(): number {
            const settingsStore = useSettingsStore();
            const limit = Number(settingsStore.settings.limit_laravel_logs);

            if (Number.isFinite(limit) && limit > 0) {
                return Math.max(PAGE_SIZE, limit);
            }

            return PAGE_SIZE * MAX_LOADED_PAGES;
        }
    },
    actions: {
        recycle(maxItems: number, dropIncoming = false) {
            if (dropIncoming) {
                this.incoming = {};
            }
            trim(this.logs, maxItems);
            this.store();
        },
        add(content: Payload) {
            if (!content.log_application) {
                return;
            }

            if (content.fp && this._mergeRepeat(content)) {
                return;
            }

            const rawId = content.log_application.context[1];
            const log_id = `log_${rawId}`;

            const bucket = this.logs[log_id]
                ? this.logs
                : this.incoming[log_id]
                  ? this.incoming
                  : this._bucketForNewLog();

            if (!bucket[log_id]) {
                this._initialize(bucket, content);

                if (bucket === this.incoming) {
                    trim(this.incoming, this.pageSize * MAX_BUFFERED_PAGES);
                }
            }
        },
        _mergeRepeat(content: Payload): boolean {
            for (const bucket of [this.logs, this.incoming]) {
                const previous = Object.values(bucket).find((log) => log.fp === content.fp);
                if (!previous) continue;

                const at = new Date();
                bucket[previous.log_id] = markRaw({
                    ...previous,
                    created_at: at,
                    request_id: content.request_id || previous.request_id,
                    repeat: mergeRepeat(
                        previous.repeat,
                        previous.created_at,
                        previous.request_id,
                        at,
                        content.repeat_n ?? 1,
                        content.request_id
                    )
                });
                if (bucket === this.logs) this.store();
                return true;
            }
            return false;
        },
        _bucketForNewLog(): Record<string, Log> {
            return Object.keys(this.logs).length >= this.pageSize ? this.incoming : this.logs;
        },
        loadIncoming(loadAll = false) {
            const values = Object.values(this.incoming).sort(
                (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
            );
            const page = loadAll ? values : values.slice(0, this.pageSize);

            for (const log of page) {
                this.logs[log.log_id] = log;
                delete this.incoming[log.log_id];
            }

            trim(this.logs, this.maxItems);
            this.store();
        },
        store() {
            if (persistTimer) clearTimeout(persistTimer);
            persistTimer = setTimeout(() => {
                localStorage.setItem('logs', JSON.stringify(this.logs));
            }, 300);
        },
        clear(keepPath?: string) {
            const kept = (bucket: Record<string, Log>) =>
                Object.fromEntries(
                    Object.entries(bucket).filter(([, log]) => sameProject(log.application_path, keepPath))
                );
            this.logs = kept(this.logs);
            this.incoming = kept(this.incoming);
            localStorage.removeItem('logs');
            this.store();
        },
        _initialize(bucket: Record<string, Log>, payload: Payload) {
            const { log_application, code_snippet, ide_handle } = payload;

            if (!log_application) {
                return;
            }

            const log_id = `log_${log_application.context[1]}`;

            bucket[log_id] = markRaw({
                log_id,
                level: log_application.level,
                context: log_application.context,
                message: log_application.message,
                created_at: new Date(),
                code_snippet,
                ide_handle,
                color: this._parseColor(log_application.level),
                queries: log_application.queries || [],
                requests: log_application.request || [],
                related_job: payload.related_job || undefined,
                app: log_application.app || undefined,
                application_path: payload.application_path,
                ...(payload.fp ? { fp: payload.fp, request_id: payload.request_id || '' } : {}),
                ...((payload.repeat_n ?? 1) > 1
                    ? {
                          repeat: mergeRepeat(
                              undefined,
                              new Date(),
                              payload.request_id,
                              new Date(),
                              payload.repeat_n! - 1,
                              payload.request_id
                          )
                      }
                    : {})
            });
        },
        _parseColor(level: string) {
            switch (level) {
                case 'error':
                case 'critical':
                case 'alert':
                case 'emergency':
                    return 'red';
                case 'warning':
                    return 'orange';
                case 'info':
                    return 'blue';
                case 'notice':
                    return 'green';
                default:
                    return 'gray';
            }
        }
    }
});
