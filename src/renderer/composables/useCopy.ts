import { useI18n } from 'vue-i18n';
import { useToastStore } from '@ui/stores/toast';

export function useCopy() {
    const toast = useToastStore();
    const { t } = useI18n();

    return async (text: string): Promise<void> => {
        await navigator.clipboard.writeText(text);
        toast.show(t('toast_copied_to_clipboard'), 'success');
    };
}
