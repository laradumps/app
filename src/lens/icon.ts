const D = 'M95 310 143 272H527V646H239L95 534ZM192 378V498L274 562H435V356H214Z';
const S = 'M550 372 592 329H887L929 372V455H845V413H634V497H887L929 540V710L887 751H230L163 667H845V583H592L550 552Z';

const LIGHT =
    '<g class="ld-l" transform="translate(512 512) scale(.92) translate(-512 -511.5)">' +
    `<path fill="#383838" fill-rule="evenodd" d="${D}"/><path fill="#000" d="${S}"/>` +
    '</g>';

const DARK =
    '<g class="ld-d" transform="translate(512 512) scale(.92) translate(-512 -511.5)">' +
    `<path fill="#F5B70A" fill-rule="evenodd" d="${D}"/><path fill="#F5B70A" d="${S}"/>` +
    '</g>';

const BY_HOST =
    '<style>.ld-d{display:none}:host(:not([data-theme=light])) .ld-l{display:none}:host(:not([data-theme=light])) .ld-d{display:inline}</style>';

const BY_SCHEME =
    '<style>.ld-d{display:none}@media (prefers-color-scheme: dark){.ld-l{display:none}.ld-d{display:inline}}</style>';

export const LENS_SVG = `<svg viewBox="0 0 1024 1024" width="100%" height="100%" aria-hidden="true" focusable="false">${BY_HOST}${LIGHT}${DARK}</svg>`;

export const LENS_FAVICON = `${BY_SCHEME}${LIGHT}${DARK}`;
