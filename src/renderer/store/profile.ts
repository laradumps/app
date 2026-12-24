import { defineStore } from 'pinia';
import { useSettingsStore } from '@ui/stores/settings';
import { sameProject } from '@ui/utils/projectPath';
import { dropOldest } from '@/utils/pagedBuckets';

export interface ProfileEntry {
    id: string;
    type: 'app' | 'event' | 'sql' | 'eloquent' | 'view' | 'controller' | 'http' | 'cache' | 'job' | 'method';
    name: string;
    start_ms: number;
    duration_ms: number | null;
    parent_id: string | null;
    metadata: Record<string, any>;
    origin: {
        class: string | null;
        method: string | null;
        file: string | null;
        line: number | null;
    };
}

export interface ProfileSummary {
    total_entries: number;
    by_type: Record<string, { count: number; total_duration_ms: number }>;
}

export interface Profile {
    id: string;
    profile_id: string;
    label: string;
    start_time: number;
    end_time: number | null;
    total_duration_ms: number;
    entries: ProfileEntry[];
    summary: ProfileSummary;
    date_time: string;
    ide_handle?: any;
    application_path?: string;
}

export const useProfileStore = defineStore('profile', {
    state: () => ({
        profiles: {} as Record<string, Profile>,
        selectedProfileId: null as string | null
    }),

    getters: {
        profileList: (state): Profile[] => {
            return Object.values(state.profiles).sort(
                (a, b) => new Date(b.date_time).getTime() - new Date(a.date_time).getTime()
            );
        },

        selectedProfile: (state): Profile | null => {
            if (!state.selectedProfileId) return null;
            return state.profiles[state.selectedProfileId] || null;
        }
    },

    actions: {
        addProfile(payload: any) {
            const profileData = payload.profiler || payload.profile || payload.content || payload;

            const profile: Profile = {
                id: payload.id,
                profile_id: profileData.profile_id,
                label: profileData.label,
                start_time: profileData.start_time,
                end_time: profileData.end_time,
                total_duration_ms: profileData.total_duration_ms,
                entries: profileData.entries || [],
                summary: profileData.summary || { total_entries: 0, by_type: {} },
                date_time: payload.date_time || new Date().toISOString(),
                ide_handle: payload.ide_handle,
                application_path: payload.application_path
            };

            this.profiles[profile.id] = profile;

            this.selectedProfileId = profile.id;

            this.recycle(useSettingsStore().settings.limit_dumps || 500);
        },

        selectProfile(id: string) {
            this.selectedProfileId = id;
        },

        clear(keepPath?: string) {
            this.profiles = Object.fromEntries(
                Object.entries(this.profiles).filter(([, profile]) => sameProject(profile.application_path, keepPath))
            );
            if (!this.profiles[this.selectedProfileId ?? '']) this.selectedProfileId = null;
        },

        recycle(maxItems: number) {
            dropOldest(this.profiles, maxItems, (profile) => profile.date_time, this.selectedProfileId);
        }
    }
});
