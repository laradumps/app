import { execFileSync, spawn } from 'child_process';
import electron from 'electron';
import { createServer } from 'vite';

const server = await createServer();
await server.listen();
server.printUrls();

execFileSync(process.execPath, ['build.js', '--dev'], { stdio: 'inherit' });
spawn(electron, ['.'], { stdio: 'inherit' });
