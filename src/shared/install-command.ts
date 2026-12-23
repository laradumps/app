import { isPrereleaseVersion } from './update-channel.ts';

const MIN_CORE_MAJOR = 5;

export const composerRequire = (kind: 'laravel' | 'php', appVersion?: string | null): string => {
    const [laravel, core] = isPrereleaseVersion(appVersion) ? ['6.x-dev', '5.x-dev'] : ['^6.0', '^5.0'];
    const corePackage = `laradumps/laradumps-core:${core}`;
    return `require ${kind === 'laravel' ? `laradumps/laradumps:${laravel} ` : ''}${corePackage} --dev -W`;
};

export const supportsApp = (coreVersion: string | undefined): boolean => {
    const major = /^v?(\d+)\./.exec(coreVersion ?? '')?.[1];
    return !major || Number(major) >= MIN_CORE_MAJOR;
};
