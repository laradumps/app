const D = 'M95 310 143 272H527V646H239L95 534ZM192 378V498L274 562H435V356H214Z';
const S = 'M550 372 592 329H887L929 372V455H845V413H634V497H887L929 540V710L887 751H230L163 667H845V583H592L550 552Z';

const LIGHT =
    '<g class="ld-l" transform="translate(512 512) scale(.92) translate(-512 -511.5)">' +
    `<path fill="#383838" fill-rule="evenodd" d="${D}"/><path fill="#000" d="${S}"/>` +
    '</g>';

const dark = (radius: number) =>
    '<g class="ld-d">' +
    `<rect width="1024" height="1024" rx="${radius}" fill="#0D0D0C"/>` +
    '<circle cx="160" cy="110" r="34" fill="#5A5A54"/><circle cx="235" cy="110" r="34" fill="#5A5A54"/><circle cx="310" cy="110" r="34" fill="#F5B70A"/>' +
    '<g transform="translate(512 566) scale(.92) translate(-512 -511.5)">' +
    `<path fill="#C48A00" fill-rule="evenodd" d="${D}"/><path fill="#F5B70A" d="${S}"/><path fill="#E3342F" d="M163 667H845V751H230Z"/>` +
    '</g></g>';

const DARK = dark(170);

const BY_HOST =
    '<style>.ld-d{display:none}:host(:not([data-theme=light])) .ld-l{display:none}:host(:not([data-theme=light])) .ld-d{display:inline}</style>';

const BY_SCHEME =
    '<style>.ld-d{display:none}@media (prefers-color-scheme: dark){.ld-l{display:none}.ld-d{display:inline}}</style>';

export const LENS_SVG = `<svg viewBox="0 0 1024 1024" width="100%" height="100%" aria-hidden="true" focusable="false">${BY_HOST}${LIGHT}${DARK}</svg>`;

export const LENS_SVG_FULL = `<svg viewBox="0 0 1024 1024" width="100%" height="100%" aria-hidden="true" focusable="false">${BY_HOST}${LIGHT}${dark(0)}</svg>`;

export const LENS_FAVICON = `${BY_SCHEME}${LIGHT}${DARK}`;
