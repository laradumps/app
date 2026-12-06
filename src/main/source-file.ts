import fs from 'fs';

const SOURCE_EXTENSION = /\.(php|phtml|inc)$/i;

// The renderer asks for the PHP file Xdebug stopped in. Only PHP sources are served,
// checked after realpath so a symlink named x.php cannot point at another file.
// shortcut: any PHP file on disk is readable, limit to project roots if Xdebug ever only needs those.
export const readSourceFile = async (filePath: unknown): Promise<string> => {
    if (typeof filePath !== 'string' || filePath === '') throw new Error('Invalid file path');

    const realPath = await fs.promises.realpath(filePath);
    if (!SOURCE_EXTENSION.test(realPath)) throw new Error('Only PHP source files can be opened');
    if (!(await fs.promises.stat(realPath)).isFile()) throw new Error('Not a file');

    return fs.promises.readFile(realPath, 'utf-8');
};
