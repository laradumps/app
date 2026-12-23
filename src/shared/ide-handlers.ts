export const IDE_HANDLERS = {
    'phpstorm://open?file={filepath}&line={line}': 'PHPStorm',
    'phpstorm://open?file={wsl_config}{filepath}&line={line}': 'PHPStorm WSL',
    'vscode://file/{filepath}:{line}': 'VS Code',
    'vscode://vscode-remote/{wsl_config}{filepath}:{line}': 'VS Code Remote',
    'vscode-insiders://file/{filepath}:{line}': 'VS Code Insiders',
    'cursor://file/{filepath}:{line}': 'Cursor',
    'zed://file/{filepath}:{line}': 'Zed',
    'subl://open?url=file://{filepath}&line={line}': 'Sublime',
    'atom://core/open/file?filename={filepath}&line={line}': 'Atom',
    'windsurf://file/{filepath}:{line}': 'WindSurf'
};

const LINK_PREFIXES = Object.keys(IDE_HANDLERS).map((handler) => handler.split('{')[0]);

export const isEditorLink = (url: string): boolean => LINK_PREFIXES.some((prefix) => url.startsWith(prefix));
