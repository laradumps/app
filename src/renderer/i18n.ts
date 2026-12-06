import { createI18n } from 'vue-i18n';

import en from '@ui/lang/en';
import ptBR from '@ui/lang/pt-BR';
import esES from '@ui/lang/es-ES';
import faIR from '@ui/lang/fa-IR';
import arAR from '@ui/lang/ar-AR';
import itIT from '@ui/lang/it-IT';
import zhCN from '@ui/lang/zh-CN';
import idID from '@ui/lang/id-ID';
import alAL from '@ui/lang/al-AL';
import trTR from '@ui/lang/tr-TR';
import koKR from '@ui/lang/ko-KR';

/** Exported so code outside components (toasts from composables) can translate too. */
export const i18n = createI18n({
    locale: 'en',
    legacy: false,
    fallbackLocale: 'en',
    fallbackWarn: false,
    silentFallbackWarn: true,
    missingWarn: false,
    silentTranslationWarn: true,
    messages: {
        en,
        pt_BR: ptBR,
        es_ES: esES,
        fa_IR: faIR,
        ar_AR: arAR,
        it_IT: itIT,
        zh_CN: zhCN,
        id_ID: idID,
        al_AL: alAL,
        tr_TR: trTR,
        ko_KR: koKR
    }
});
