<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import type { RequestRecord } from '../request-tree';

export type GateRow = {
    id: string;
    ability: string;
    result: 'allowed' | 'denied';
    target: string;
    source: string;
};

type CatalogFlag = {
    name: string;
    label: string;
    source: 'defined' | 'database' | 'both';
    stored_active: boolean | null;
};

const FLAGS_COOKIE = 'laradumps_lens_flags';

const props = defineProps<{
    auth: RequestRecord['auth'] | null;
    gates: GateRow[];
    flags: NonNullable<RequestRecord['flags']>;
    flagsUrl: string;
}>();

const readOverrides = (): Record<string, boolean> => {
    try {
        const raw = document.cookie
            .split('; ')
            .find((c) => c.startsWith(`${FLAGS_COOKIE}=`))
            ?.slice(FLAGS_COOKIE.length + 1);
        if (!raw) return {};
        const parsed = JSON.parse(decodeURIComponent(raw));
        return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
        return {};
    }
};

const overrides = ref<Record<string, boolean>>(readOverrides());
const catalog = ref<CatalogFlag[]>([]);
const loadingCatalog = ref(false);
const filter = ref('');
const dirty = ref(false);
const newFlag = ref('');

const writeOverrides = (next: Record<string, boolean>) => {
    overrides.value = next;
    dirty.value = true;
    const keys = Object.keys(next);
    if (keys.length === 0) {
        document.cookie = `${FLAGS_COOKIE}=; path=/; max-age=0; SameSite=Lax`;
    } else {
        document.cookie = `${FLAGS_COOKIE}=${encodeURIComponent(JSON.stringify(next))}; path=/; SameSite=Lax`;
    }
};

const setFlag = (name: string, state: 'default' | 'on' | 'off') => {
    const clean = name.trim();
    if (!clean) return;
    const next = { ...overrides.value };
    if (state === 'default') delete next[clean];
    else next[clean] = state === 'on';
    writeOverrides(next);
};

const toggleCheckbox = (name: string, currentlyChecked: boolean) => {
    setFlag(name, currentlyChecked ? 'off' : 'on');
};

const addFlag = () => {
    const clean = newFlag.value.trim();
    if (!clean || !/^[a-zA-Z0-9._:\\-]{1,160}$/.test(clean)) return;
    setFlag(clean, 'on');
    newFlag.value = '';
};

const clearAllOverrides = () => writeOverrides({});

const mergedFlags = computed(() => {
    const map = new Map<
        string,
        { name: string; label: string; checked: boolean; override: 'default' | 'on' | 'off'; source: string }
    >();

    for (const c of catalog.value) {
        const ov = c.name in overrides.value ? (overrides.value[c.name] ? 'on' : 'off') : 'default';
        const checked = ov === 'on' ? true : ov === 'off' ? false : c.stored_active === true;
        map.set(c.name, { name: c.name, label: c.label, checked, override: ov, source: c.source });
    }

    for (const f of props.flags) {
        const existing = map.get(f.name);
        const ov = f.name in overrides.value ? (overrides.value[f.name] ? 'on' : 'off') : 'default';
        const checked = ov === 'on' ? true : ov === 'off' ? false : Boolean(f.value);
        const label = existing?.label ?? (f.name.includes('\\') ? f.name.split('\\').pop() || f.name : f.name);
        map.set(f.name, { name: f.name, label, checked, override: ov, source: existing?.source ?? 'request' });
    }

    for (const [name, val] of Object.entries(overrides.value)) {
        if (!map.has(name)) {
            const label = name.includes('\\') ? name.split('\\').pop() || name : name;
            map.set(name, { name, label, checked: val, override: val ? 'on' : 'off', source: 'custom' });
        }
    }

    const q = filter.value.trim().toLowerCase();
    return [...map.values()].filter((f) => !q || f.name.toLowerCase().includes(q) || f.label.toLowerCase().includes(q));
});

onMounted(async () => {
    loadingCatalog.value = true;
    try {
        const res = await fetch(props.flagsUrl, { headers: { Accept: 'application/json' } });
        if (res.ok) {
            const data = await res.json();
            if (Array.isArray(data?.flags)) catalog.value = data.flags;
        }
    } catch {
    } finally {
        loadingCatalog.value = false;
    }
});

const reloadPage = () => window.location.reload();
</script>

<template>
    <div class="h-full overflow-auto p-3 sm:p-4 space-y-4 text-ld-md">
        <div
            v-if="dirty"
            class="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 px-3 py-2 rounded-lg border border-(--lens-warn-ring) bg-(--lens-warn-soft) text-xs"
        >
            <span class="text-(--lens-strong)">Flag overrides saved in cookie. Reload to apply.</span>
            <button
                type="button"
                class="shrink-0 px-2.5 py-1 rounded-md bg-(--lens-accent) text-(--lens-accent-content) font-semibold cursor-pointer"
                @click="reloadPage"
            >
                Reload
            </button>
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <section class="min-w-0 space-y-2.5">
                <div class="flex items-center justify-between gap-2">
                    <h3 class="text-xs font-medium text-muted">Auth &amp; Gates</h3>
                    <span
                        v-if="auth"
                        class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border border-line bg-(--lens-inset) text-xs font-mono text-(--lens-strong)"
                    >
                        <span class="size-1.5 rounded-full bg-(--lens-post)"></span>
                        <span>{{ auth.label }}</span>
                        <span
                            v-if="auth.id !== null"
                            class="text-muted"
                            >#{{ auth.id }}</span
                        >
                        <span
                            v-if="auth.guard"
                            class="text-ld-2xs text-muted"
                            >({{ auth.guard }})</span
                        >
                    </span>
                    <span
                        v-else
                        class="px-2 py-0.5 rounded-md border border-line bg-(--lens-inset) text-xs text-muted"
                    >
                        Guest
                    </span>
                </div>

                <div
                    v-if="gates.length"
                    class="rounded-lg border border-line bg-(--lens-inset) divide-y divide-(--lens-divider) overflow-hidden"
                >
                    <div
                        v-for="g in gates"
                        :key="g.id"
                        class="flex flex-wrap sm:flex-nowrap items-center gap-2 px-3 py-2 text-xs"
                        :class="g.result === 'denied' ? 'bg-(--lens-error-soft)/35' : ''"
                    >
                        <span
                            class="shrink-0 px-1.5 py-px rounded-md ring-1 ring-inset font-mono text-ld-2xs font-medium"
                            :class="
                                g.result === 'allowed'
                                    ? 'bg-(--lens-post-soft) text-(--lens-post) ring-(--lens-post-ring)'
                                    : 'bg-(--lens-error-soft) text-(--lens-error) ring-(--lens-error-ring)'
                            "
                        >
                            {{ g.result === 'allowed' ? 'allow' : 'deny' }}
                        </span>
                        <span class="font-mono font-medium text-(--lens-strong) truncate">{{ g.ability }}</span>
                        <span
                            v-if="g.target"
                            class="font-mono text-muted truncate"
                            :title="g.target"
                            >{{ g.target }}</span
                        >
                        <span
                            v-if="g.source"
                            class="ml-auto shrink-0 font-mono text-ld-xs text-faint"
                            >{{ g.source }}</span
                        >
                    </div>
                </div>
                <p
                    v-else
                    class="px-3 py-4 rounded-lg border border-line bg-(--lens-inset) text-xs text-muted"
                >
                    No Gate or Policy checks ran on this request.
                </p>
            </section>

            <section class="min-w-0 space-y-2.5">
                <div class="flex items-center justify-between gap-2">
                    <h3 class="text-xs font-medium text-muted">
                        Feature Flags <span class="text-faint">(in-memory)</span>
                    </h3>
                    <button
                        v-if="Object.keys(overrides).length"
                        type="button"
                        class="text-ld-xs text-(--lens-error) hover:underline cursor-pointer"
                        @click="clearAllOverrides"
                    >
                        Reset all ({{ Object.keys(overrides).length }})
                    </button>
                </div>

                <div class="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                    <input
                        v-if="catalog.length > 5"
                        v-model="filter"
                        type="search"
                        :placeholder="`Filter ${catalog.length} flags…`"
                        class="flex-1 min-w-0 h-8 px-2.5 rounded-md border border-(--lens-line-strong) bg-(--lens-inset) text-(--lens-strong) text-xs outline-none focus:border-(--lens-accent)"
                    />
                    <form
                        class="flex items-center gap-1.5 flex-1 min-w-0"
                        @submit.prevent="addFlag"
                    >
                        <input
                            v-model="newFlag"
                            type="text"
                            placeholder="Add custom flag…"
                            class="flex-1 min-w-0 h-8 px-2.5 rounded-md border border-(--lens-line-strong) bg-(--lens-inset) text-(--lens-strong) font-mono text-xs outline-none focus:border-(--lens-accent)"
                        />
                        <button
                            type="submit"
                            class="h-8 px-2.5 shrink-0 rounded-md border border-(--lens-line-strong) bg-(--lens-raised) text-(--lens-strong) text-xs font-medium cursor-pointer hover:border-(--lens-accent)"
                        >
                            + Add
                        </button>
                    </form>
                </div>

                <div
                    v-if="mergedFlags.length"
                    class="rounded-lg border border-line bg-(--lens-inset) divide-y divide-(--lens-divider) overflow-hidden"
                >
                    <div
                        v-for="f in mergedFlags"
                        :key="f.name"
                        class="flex items-center gap-2.5 px-3 py-2 text-xs hover:bg-(--lens-raised)/50 transition-colors"
                    >
                        <label class="flex items-center gap-2.5 flex-1 min-w-0 cursor-pointer select-none">
                            <input
                                type="checkbox"
                                class="sr-only"
                                :checked="f.checked"
                                @change="toggleCheckbox(f.name, f.checked)"
                            />
                            <span
                                aria-hidden="true"
                                class="relative inline-flex h-4.5 w-8 shrink-0 items-center rounded-full transition-colors p-0.5"
                                :class="f.checked ? 'bg-(--lens-accent)' : 'bg-(--lens-line-strong)'"
                            >
                                <span
                                    class="inline-block size-3.5 rounded-full bg-white shadow-xs transition-transform"
                                    :class="f.checked ? 'translate-x-3.5' : 'translate-x-0'"
                                ></span>
                            </span>
                            <span
                                class="font-mono truncate"
                                :class="f.checked ? 'text-(--lens-strong) font-medium' : 'text-muted'"
                                :title="f.name"
                                >{{ f.label }}</span
                            >
                        </label>
                        <span
                            v-if="f.override !== 'default'"
                            class="px-1.5 py-px rounded-md bg-(--lens-accent-soft) text-(--lens-accent-text) ring-1 ring-inset ring-(--lens-accent-ring) text-ld-2xs font-medium shrink-0"
                            >sim {{ f.override }}</span
                        >
                        <button
                            v-if="f.override !== 'default'"
                            type="button"
                            class="text-ld-xs text-muted hover:text-(--lens-strong) cursor-pointer shrink-0"
                            title="Revert to database/default value"
                            @click="setFlag(f.name, 'default')"
                        >
                            reset
                        </button>
                    </div>
                </div>
                <p
                    v-else
                    class="px-3 py-4 rounded-lg border border-line bg-(--lens-inset) text-xs text-muted leading-relaxed"
                >
                    {{
                        loadingCatalog
                            ? 'Loading feature flags…'
                            : 'No Pennant feature flags found. Add a custom flag above to simulate it in memory.'
                    }}
                </p>
            </section>
        </div>
    </div>
</template>
