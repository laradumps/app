import { isPrereleaseVersion } from './update-channel.ts';

export const MIN_CORE_MAJOR = 5;

export const packageRequirement = (kind: 'laravel' | 'php', appVersion?: string | null): string => {
    const [laravel, core] = isPrereleaseVersion(appVersion) ? ['6.x-dev', '5.x-dev'] : ['^6.0', '^5.0'];
    const corePackage = `laradumps/laradumps-core:${core}`;
    return kind === 'laravel' ? `laradumps/laradumps:${laravel} ${corePackage}` : corePackage;
};

export const supportsApp = (coreVersion: string | undefined): boolean => {
    const major = /^v?(\d+)\./.exec(coreVersion ?? '')?.[1];
    return !major || Number(major) >= MIN_CORE_MAJOR;
};
