import { ref } from 'vue';

const selectedId = ref<string | null>(null);

export type DumpCommand = 'toggle' | 'copy' | 'delete' | 'open';

export function useDumpSelection() {
    return {
        selectedId,
        run: (id: string, cmd: DumpCommand) =>
            window.dispatchEvent(new CustomEvent('ld-dump-command', { detail: { id, cmd } }))
    };
}
