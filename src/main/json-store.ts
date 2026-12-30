import fs from 'node:fs';
import path from 'node:path';

const child = (node: any, key: string): any =>
    typeof node === 'object' && node !== null && Object.hasOwn(node, key) ? node[key] : undefined;

export class JsonStore<T extends Record<string, any> = Record<string, any>> {
    file: string;

    constructor(file: string) {
        this.file = file;
    }

    get<K extends string>(key: K, fallback?: unknown): K extends keyof T ? T[K] : any {
        return key.split('.').reduce(child, this.read()) ?? fallback;
    }

    set(key: string, value: unknown): void {
        const data = this.read();
        const keys = key.split('.');
        const last = keys.pop() as string;
        let node = data;
        for (const part of keys) {
            if (typeof child(node, part) !== 'object' || node[part] === null) node[part] = {};
            node = node[part];
        }
        node[last] = value;
        this.write(data);
    }

    delete(key: string): void {
        const data = this.read();
        delete data[key];
        this.write(data);
    }

    private read(): Record<string, any> {
        try {
            return JSON.parse(fs.readFileSync(this.file, 'utf8'));
        } catch (error: any) {
            if (error?.code === 'ENOENT') return {};
            throw error;
        }
    }

    private write(data: Record<string, any>): void {
        const json = JSON.stringify(data, null, '\t');
        const temporary = `${this.file}.${process.pid}.tmp`;
        fs.mkdirSync(path.dirname(this.file), { recursive: true });
        try {
            fs.writeFileSync(temporary, json, { mode: 0o600, flush: true });
            fs.renameSync(temporary, this.file);
        } catch {
            fs.rmSync(temporary, { force: true });
            fs.writeFileSync(this.file, json, { mode: 0o600, flush: true });
        }
    }
}
