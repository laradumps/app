import { markRaw } from 'vue';
import { defineStore } from 'pinia';
import { ContextPayload, MailPayload } from '@ui/types/Payload';
import { IdeHandle } from '@ui/types/IdeHandle';
import { useSettingsStore } from '@ui/stores/settings';

export type Mail = {
    message_id: string;
    from_mail: string;
    from: string;
    to: string;
    date: Date;
    subject: string;
    is_read: boolean;
    headers: string[];
    details: unknown[];
    html: string;
    attachments: Attachment[];
    ide_handle: IdeHandle;
    context: ContextPayload;
    related_job?: { job_id: string; display_name: string };
};

type State = {
    mails: Mail[];
};

export interface Attachment {
    path: string | null;
    filename: string | null;
    body: string | null;
}

export const mimeTypeMap: { [key: string]: string } = {
    pdf: 'application/pdf',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
    gif: 'image/gif',
    txt: 'text/plain',
    html: 'text/plain;charset=utf-8'
};

const decodeMimeEncodedWord = (encodedText: string) =>
    encodedText.replace(/=\?utf-8\?Q\?(.*?)\?=/gi, (_match: string, content: string) => {
        const decoded = content
            .replace(/_/g, ' ')
            .replace(/=([A-Fa-f0-9]{2})/g, (_hex: string, hex: string) => String.fromCharCode(parseInt(hex, 16)));

        return decodeURIComponent(escape(decoded));
    });

export const toMail = (
    payload: MailPayload,
    ide_handle: IdeHandle,
    context: ContextPayload,
    related_job?: { job_id: string; display_name: string }
): Mail => {
    const headers: string[] = Array.isArray(payload.headers) ? payload.headers : [];
    const fromHeader = headers.find((header) => header.startsWith('From:')) ?? '';
    const subjectHeader = headers.find((header) => header.startsWith('Subject:')) ?? '';
    const toHeader = headers.find((header) => header.startsWith('To:')) ?? '';
    const matches = fromHeader.match(/From:\s*(.*)\s*<(.+)>/) ?? [];

    return {
        message_id: payload.messageId,
        from_mail: matches[2] ?? '',
        subject: decodeMimeEncodedWord(subjectHeader.replace('Subject: ', '').trim()),
        date: new Date(),
        from: matches[1] ?? '',
        to: toHeader.replace('To: ', '').trim(),
        is_read: false,
        ...payload,
        ide_handle,
        context,
        related_job
    };
};

let persistTimer: ReturnType<typeof setTimeout> | null = null;

export const useMailStore = defineStore('mailStore', {
    state: (): State => ({
        mails: (JSON.parse(localStorage.getItem('emails') || '[]') as Mail[]).map((mail) => markRaw(mail))
    }),
    actions: {
        addOrUpdateMail(
            payload: MailPayload,
            ide_handle: IdeHandle,
            context: ContextPayload,
            related_job?: { job_id: string; display_name: string }
        ) {
            const existingMailIndex = this.mails.findIndex((mail) => mail.message_id === payload.messageId);
            if (existingMailIndex === -1) {
                this._initialize(payload, ide_handle, context, related_job);
                this.store();

                return;
            }

            this.mails[existingMailIndex] = markRaw({ ...this.mails[existingMailIndex], ...payload });
        },
        store() {
            if (persistTimer) clearTimeout(persistTimer);
            persistTimer = setTimeout(() => {
                localStorage.setItem('emails', JSON.stringify(this.mails));
            }, 300);
        },
        clear() {
            this.mails = [];
            this.store();
        },
        recycle(maxItems: number) {
            if (this.mails.length > maxItems) {
                this.mails.splice(0, this.mails.length - maxItems);
                this.store();
            }
        },
        remove(messageId: string) {
            const index = this.mails.findIndex((mail) => mail.message_id === messageId);
            if (index !== -1) {
                this.mails.splice(index, 1);
                this.store();
            }
        },
        _initialize(
            payload: MailPayload,
            ide_handle: IdeHandle,
            context: ContextPayload,
            related_job?: { job_id: string; display_name: string }
        ) {
            const limit = useSettingsStore().settings.limit_dumps || 500;
            while (this.mails.length >= limit) {
                this.mails.shift();
            }

            this.mails.push(markRaw(toMail(payload, ide_handle, context, related_job)));
        },
        visited(message_id: string) {
            const index = this.mails.findIndex((m) => m.message_id === message_id);
            if (index !== -1) {
                this.mails[index] = markRaw({ ...this.mails[index], is_read: true });
            }
        }
    }
});
