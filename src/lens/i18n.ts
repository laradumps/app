import { createI18n } from 'vue-i18n';
import en from '@ui/lang/en';
import ptBR from '@ui/lang/pt-BR';

/** Stands in for @/i18n in Lens build (see vite.lens.config.js): two languages instead of eleven. */
export const i18n = createI18n({
    legacy: false,
    locale: navigator.language.toLowerCase().startsWith('pt') ? 'pt_BR' : 'en',
    fallbackLocale: 'en',
    fallbackWarn: false,
    silentFallbackWarn: true,
    missingWarn: false,
    silentTranslationWarn: true,
    messages: { en, pt_BR: ptBR }
});
