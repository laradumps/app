import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { composerRequire } from '../shared/install-command.ts';
import { failureDetail, inspectProject, isCommandMissing, missesConfig, projectRuntime } from './project-checks.ts';

const project = (files: Record<string, string>) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ld-project-'));
    for (const [name, content] of Object.entries(files)) {
        fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
        fs.writeFileSync(path.join(dir, name), content);
    }
    return dir;
};

test('a folder without composer.json is not a project', () => {
    assert.equal(inspectProject(project({ 'photo.jpg': '' })).valid, false);
});

test('only a PHP project or a folder that is gone misses its laradumps.yaml', () => {
    assert.equal(missesConfig(project({ 'composer.json': '{}' })), true);
    assert.equal(missesConfig(project({ 'composer.json': '{}', 'laradumps.yaml': '' })), false);
    assert.equal(missesConfig(project({ 'go.mod': 'module shop' })), false);
    assert.equal(missesConfig(project({ 'package.json': '{}' })), false);
    assert.equal(missesConfig(path.join(os.tmpdir(), 'ld-project-that-is-gone')), true);
});

test('a Laravel project is told apart from plain PHP by artisan', () => {
    assert.equal(inspectProject(project({ 'composer.json': '{}', artisan: '' })).kind, 'laravel');
    assert.equal(inspectProject(project({ 'composer.json': '{}' })).kind, 'php');
});

test('LaraDumps counts as installed only when declared and in vendor', () => {
    const composer = JSON.stringify({ 'require-dev': { 'laradumps/laradumps': '^5.0' } });
    assert.equal(inspectProject(project({ 'composer.json': composer })).installed, false);
    const full = inspectProject(
        project({ 'composer.json': composer, 'vendor/laradumps/laradumps/composer.json': '{}', 'laradumps.yaml': '' })
    );
    assert.equal(full.installed, true);
    assert.equal(full.hasConfig, true);
});

test('where a project runs comes from its files, and a doubt says nothing', () => {
    const inDocker = "project:\n  workdir: '/var/www/html/'\n";
    assert.equal(projectRuntime(project({ artisan: '' })), 'local');
    assert.equal(projectRuntime(project({ '.ddev/config.yaml': '' })), 'ddev');
    assert.equal(projectRuntime(project({ 'laradumps.yaml': inDocker })), 'docker');
    assert.equal(
        projectRuntime(project({ 'laradumps.yaml': inDocker, 'compose.yaml': '', 'vendor/bin/sail': '' })),
        'sail'
    );
    assert.equal(projectRuntime(project({ 'compose.yaml': '', 'laradumps.yaml': 'version: 4' })), null);
    assert.equal(projectRuntime(project({ 'laradumps.yaml': ': not [ yaml' })), 'local');
    assert.equal(projectRuntime('/no/such/folder'), null);
    assert.equal(projectRuntime('relative'), null);
    assert.equal(projectRuntime(undefined), null);
});

test('a missing command is told apart from a command that failed', () => {
    assert.equal(isCommandMissing(Object.assign(new Error('x'), { code: 127 })), true);
    assert.equal(
        isCommandMissing(new Error("'composer.bat' is not recognized as an internal or external command")),
        true
    );
    assert.equal(
        isCommandMissing(Object.assign(new Error('Your requirements could not be resolved'), { code: 2 })),
        false
    );
});

test('the failure detail keeps the last lines of the output', () => {
    assert.equal(failureDetail(new Error('one\n\n two \nthree\nfour\nfive')), 'two\nthree\nfour\nfive');
});

test('a package from before app 5 is outdated, a development branch is not', () => {
    const withCore = (version: string) =>
        inspectProject(
            project({
                'composer.json': '{}',
                'vendor/composer/installed.json': JSON.stringify({
                    packages: [{ name: 'laradumps/laradumps-core', version }]
                })
            })
        ).outdated;
    assert.equal(withCore('v4.3.0'), true);
    assert.equal(withCore('v5.0.0'), false);
    assert.equal(withCore('5.x-dev'), false);
    assert.equal(withCore('dev-main'), false);
    assert.equal(inspectProject(project({ 'composer.json': '{}' })).outdated, false);
    const localCheckout = project({
        'composer.json': '{}',
        'vendor/composer/installed.json': JSON.stringify({
            packages: [{ name: 'laradumps/laradumps-core', version: '4.99.0', dist: { type: 'path' } }]
        })
    });
    assert.equal(inspectProject(localCheckout).outdated, false);
});

test('a beta app asks for the development branches, a stable app for the released major', () => {
    assert.equal(
        composerRequire('laravel', '5.0.0-beta.23'),
        'require laradumps/laradumps:6.x-dev laradumps/laradumps-core:5.x-dev --dev -W'
    );
    assert.equal(
        composerRequire('laravel', '5.1.0'),
        'require laradumps/laradumps:^6.0 laradumps/laradumps-core:^5.0 --dev -W'
    );
    assert.equal(composerRequire('php', '5.1.0'), 'require laradumps/laradumps-core:^5.0 --dev -W');
});
