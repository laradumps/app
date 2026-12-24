import { markRaw } from 'vue';
import { defineStore } from 'pinia';
import { Log } from '@/store/logs';
import { bucketFor, dropOldestLogs, dropWaiting, showWaiting } from '@/utils/pagedBuckets';

const MAX_TAIL_ENTRIES = 2000;

export type TailMeta = {
    filePath?: string;
    size?: number;
    truncated?: boolean;
    watching?: boolean;
    exists?: boolean;
};

export type TailError = {
    code: string;
    message: string;
};

export type DiscoveredLogFile = {
    path: string;
    name: string;
    dir: string;
    size: number;
    mtimeMs: number;
};

type State = {
    entries: Record<string, Log>;
    incoming: Record<string, Log>;
    filePath: string;
    watching: boolean;
    truncated: boolean;
    error: TailError | null;
    availableFiles: DiscoveredLogFile[];
    loadingFiles: boolean;
};

export const useTailLogStore = defineStore('tailLogStore', {
    state: (): State => ({
        entries: {},
        incoming: {},
        filePath: '',
        watching: false,
        truncated: false,
        error: null,
        availableFiles: [],
        loadingFiles: false
    }),
    getters: {
        incomingCount(): number {
            return Object.keys(this.incoming).length;
        }
    },
    actions: {
        addBatch(items: Log[]) {
            if (!items || items.length === 0) {
                return;
            }

            for (const entry of items) {
                if (entry?.log_id) {
                    bucketFor(this.entries, this.incoming, entry.log_id)[entry.log_id] = markRaw(entry);
                }
            }

            dropWaiting(this.incoming);
            this._enforceLimit();
        },
        loadIncoming(loadAll = false) {
            showWaiting(this.entries, this.incoming, loadAll);
            this._enforceLimit();
        },
        recycle(maxItems: number, dropIncoming = false) {
            if (dropIncoming) {
                this.incoming = {};
            }
            dropOldestLogs(this.entries, maxItems);
        },
        clear() {
            this.entries = {};
            this.incoming = {};
        },
        clearAll() {
            this.clear();
            this.filePath = '';
            this.watching = false;
            this.availableFiles = [];
            this.error = null;
        },
        setMeta(meta: TailMeta) {
            if (meta.filePath !== undefined) this.filePath = meta.filePath;
            if (meta.watching !== undefined) this.watching = meta.watching;
            if (meta.truncated !== undefined) this.truncated = meta.truncated;
            if (meta.exists) this.error = null;
        },
        setError(error: TailError) {
            this.error = error;
        },
        async refreshFiles(projectPath?: string) {
            this.loadingFiles = true;
            try {
                const files = await window.ipcRenderer.invoke('tail-log:list-files', { projectPath });
                this.availableFiles = Array.isArray(files) ? files : [];
            } catch {
                this.availableFiles = [];
            } finally {
                this.loadingFiles = false;
            }
        },
        _enforceLimit() {
            const keys = Object.keys(this.entries);
            if (keys.length <= MAX_TAIL_ENTRIES) {
                return;
            }

            keys.sort((a, b) => (parseInt(a.slice(5), 10) || 0) - (parseInt(b.slice(5), 10) || 0));

            const toRemove = keys.length - MAX_TAIL_ENTRIES;
            for (let i = 0; i < toRemove; i++) {
                delete this.entries[keys[i]];
            }
        }
    }
});
