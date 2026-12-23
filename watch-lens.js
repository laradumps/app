import { spawn } from 'child_process';
import { cpSync, existsSync, realpathSync, watch } from 'fs';
import { resolve } from 'path';

const root = import.meta.dirname;
const bundle = resolve(root, '../laradumps/resources/lens');
const files = ['loader.js', 'page.js', 'livewire.js', 'inertia.js', 'app.js', 'app.js.gz', 'app.js.br'];
const targets = process.argv.slice(2).map((project) => resolve(project, 'vendor/laradumps/laradumps/resources/lens'));

let timer = null;
let running = false;
let again = false;

const sync = () => {
    for (const target of targets) {
        if (!existsSync(target)) {
            console.warn(`skip ${target}: no laradumps/laradumps in vendor`);
            continue;
        }
        if (realpathSync(target) === realpathSync(bundle)) {
            continue;
        }
        files.forEach((file) => cpSync(resolve(bundle, file), resolve(target, file)));
        console.log(`synced ${target}`);
    }
};

const build = () => {
    if (running) {
        again = true;
        return;
    }
    running = true;
    const started = Date.now();
    spawn(process.execPath, [resolve(root, 'build-lens.js')], { stdio: 'inherit' }).on('exit', (code) => {
        running = false;
        if (code === 0) {
            sync();
            console.log(`Lens rebuilt in ${Date.now() - started} ms, watching...`);
        }
        if (again) {
            again = false;
            build();
        }
    });
};

for (const dir of ['src/lens', 'src/ui', 'src/shared']) {
    watch(resolve(root, dir), { recursive: true }, () => {
        clearTimeout(timer);
        timer = setTimeout(build, 200);
    });
}

build();
