import { escapeHtml, isHtmlContent, sanitizeReleaseNotesHtml } from './sanitizeReleaseNotesHtml';

interface ReleaseNoteEntry {
    version?: string | null;
    note?: string | null;
}

export function formatReleaseNotesHtml(notes: unknown): string {
    if (!notes) {
        return '';
    }

    let raw = '';

    if (typeof notes === 'string') {
        raw = notes.trim();
    } else if (Array.isArray(notes)) {
        raw = (notes as ReleaseNoteEntry[])
            .map((entry) => {
                const version = entry?.version ? `<h2>${escapeHtml(String(entry.version))}</h2>` : '';
                const body = String(entry?.note ?? '');
                const safeBody = isHtmlContent(body) ? body : escapeHtml(body).replace(/\n/g, '<br>');
                return `${version}${safeBody}`.trim();
            })
            .filter(Boolean)
            .join('');
    }

    if (!raw) {
        return '';
    }

    if (isHtmlContent(raw)) {
        return sanitizeReleaseNotesHtml(raw);
    }

    return `<p>${escapeHtml(raw).replace(/\n/g, '<br>')}</p>`;
}
