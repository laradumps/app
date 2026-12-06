export type ReleaseChannel = 'beta' | 'latest';

export interface UpdateFileEntry {
    url: string;
}

export const channelForBeta = (beta: boolean): { allowPrerelease: boolean; channel: ReleaseChannel } => ({
    allowPrerelease: beta,
    channel: beta ? 'beta' : 'latest'
});

export const selectDmgFile = <T extends UpdateFileEntry>(files: readonly T[], arch: string): T | undefined => {
    const dmgs = files.filter((file) => file.url.includes('.dmg'));

    return dmgs.find((file) => file.url.includes(arch)) ?? dmgs[0];
};
