import {
    HomeIcon,
    CircleStackIcon,
    DocumentTextIcon,
    BriefcaseIcon,
    EnvelopeIcon,
    CpuChipIcon,
    ChartBarIcon,
    BugAntIcon,
    GlobeAltIcon,
    WindowIcon
} from '@heroicons/vue/24/outline';

export const SCREEN_ICONS: Record<string, any> = {
    home: HomeIcon,
    queries: CircleStackIcon,
    logs: DocumentTextIcon,
    jobs: BriefcaseIcon,
    mail: EnvelopeIcon,
    brain: CpuChipIcon,
    profiler: ChartBarIcon,
    xdebug_inspector: BugAntIcon,
    http: GlobeAltIcon
};

export const screenIcon = (screenName: string) => SCREEN_ICONS[screenName] ?? WindowIcon;
