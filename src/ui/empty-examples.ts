import { isKnownScreen } from '@ui/screens';

const EXAMPLES: Record<string, string> = {
    home: 'ds($value)',
    logs: "Log::info('Order shipped')",
    tail_logs: "Log::info('Order shipped')",
    mail: 'Mail::to($user)->send(new Welcome)',
    queries: "User::where('active', true)->get()",
    gate: "Gate::allows('update', $post)",
    commands: 'php artisan inspire',
    http: "Http::get('https://api.example.com')",
    jobs: 'ShipOrder::dispatch($order)',
    brain: 'CreateOrder::run($payload)',
    profiler: 'ds()->profile(fn () => $report->build())'
};

const MAC_TITLES: Record<string, string> = {
    mail: 'No Mail',
    queries: 'No Queries',
    logs: 'No Logs',
    tail_logs: 'No Log Lines',
    jobs: 'No Jobs',
    profiler: 'No Profiles',
    brain: 'No Workflows',
    http: 'No HTTP Requests',
    gate: 'No Gate Checks',
    commands: 'No Commands'
};

export const emptyExample = (screen: string): string =>
    EXAMPLES[screen] ?? (screen && !isKnownScreen(screen) ? `ds($value)->toScreen('${screen}')` : '');

export const emptyMacTitle = (screen: string): string => MAC_TITLES[screen] ?? 'No Dumps';

export const exampleTokens = (example: string): { text: string; string: boolean }[] =>
    example
        .split(/('[^']*')/)
        .filter((text) => text !== '')
        .map((text) => ({ text, string: text.startsWith("'") }));
