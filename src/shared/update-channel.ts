export type UpdateChannel = 'latest' | 'beta';

export interface UpdateChannelConfig {
    channel: UpdateChannel;
    allowPrerelease: boolean;
    allowDowngrade: boolean;
}

export const COMPOSER_DOWNGRADE_COMMAND =
    'composer require laradumps/laradumps:^4.0 laradumps/laradumps-core:^4.0 --dev -W';

export function isPrereleaseVersion(version: string | undefined | null): boolean {
    return /^\d+\.\d+\.\d+-[0-9A-Za-z.-]+/.test((version ?? '').trim());
}

export function isBetaChannelActive(version: string | undefined | null, betaChannel?: boolean): boolean {
    return Boolean(betaChannel) || isPrereleaseVersion(version);
}

export function updateChannelConfig(
    options: {
        betaChannel?: boolean;
        restoreStable?: boolean;
        version?: string | null;
    } = {}
): UpdateChannelConfig {
    if (options.restoreStable) {
        return {
            channel: 'latest',
            allowPrerelease: false,
            allowDowngrade: true
        };
    }

    if (isBetaChannelActive(options.version, options.betaChannel)) {
        return {
            channel: 'beta',
            allowPrerelease: true,
            allowDowngrade: false
        };
    }

    return {
        channel: 'latest',
        allowPrerelease: false,
        allowDowngrade: false
    };
}

export function shouldUseDmgForMacUpdate(version: string | undefined | null): boolean {
    const trimmed = (version ?? '').trim();
    return /^4\./.test(trimmed) || isPrereleaseVersion(trimmed);
}

export function selectDmgFile<T extends { url: string }>(files: T[], arch: string): T | undefined {
    const dmgs = files.filter((file) => file.url.toLowerCase().includes('.dmg'));
    if (dmgs.length === 0) return undefined;

    if (arch === 'arm64') {
        return (
            dmgs.find((file) => file.url.toLowerCase().includes('arm64')) ??
            dmgs.find((file) => !/(arm64|x64)/.test(file.url.toLowerCase())) ??
            dmgs[0]
        );
    }

    if (arch === 'x64') {
        return (
            dmgs.find((file) => file.url.toLowerCase().includes('x64')) ??
            dmgs.find((file) => !file.url.toLowerCase().includes('arm64')) ??
            dmgs[0]
        );
    }

    return dmgs.find((file) => !/(arm64|x64)/.test(file.url.toLowerCase())) ?? dmgs[0];
}
