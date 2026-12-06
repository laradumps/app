import DOMPurify from 'dompurify';
import type { Directive } from 'vue';
import { isViewer } from '../../shared/platform';
import { isDumpTree, renderDumpTree } from '@ui/utils/dumpTree';

// In the browser viewer, remote <style> would restyle the viewer's own chrome; the desktop app keeps Symfony's dump styles.
export const sanitizeHtml = (html: unknown): string =>
    DOMPurify.sanitize(html == null ? '' : String(html), isViewer ? { FORBID_TAGS: ['style'] } : {});

// Whole e-mail document (keeps <head> styles) for a sandboxed srcdoc iframe in the viewer.
export const sanitizeDocument = (html: unknown): string =>
    DOMPurify.sanitize(html == null ? '' : String(html), { WHOLE_DOCUMENT: true });

// Lens ships dumps as a tree instead of sf-dump HTML; the tree renders with DOM text nodes, no HTML parsing.
const render = (el: HTMLElement, value: unknown) =>
    isDumpTree(value) ? renderDumpTree(el, value) : (el.innerHTML = sanitizeHtml(value));

export const vSafeHtml: Directive<HTMLElement, unknown> = {
    mounted(el, { value }) {
        render(el, value);
    },
    updated(el, { value, oldValue }) {
        if (value !== oldValue) render(el, value);
    }
};
