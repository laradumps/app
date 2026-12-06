import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

// The renderer runs sandboxed with contextIsolation: `process` does not exist there and one
// reference blanks the window. Platform checks go through appPlatform (src/renderer/platform.ts).
test('renderer sources do not reference process', () => {
    const root = path.dirname(fileURLToPath(import.meta.url));
    const offenders = (fs.readdirSync(root, { recursive: true }) as string[])
        .filter((file) => /\.(ts|vue|js)$/.test(file) && !file.includes('.test.'))
        .flatMap((file) =>
            fs
                .readFileSync(path.join(root, file), 'utf8')
                .split('\n')
                .map((line, index) => ({ line, at: `${file}:${index + 1}` }))
                .filter(({ line }) => /(^|[^.\w$])process\.\w/.test(line))
                .map(({ at }) => at)
        );

    assert.deepEqual(offenders, []);
});
