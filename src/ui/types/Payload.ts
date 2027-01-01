import type { RepeatInfo } from '@ui/utils/repeats';
import type { DumpTree } from '@ui/utils/dumpTree';
import { IdeHandle } from '@ui/types/IdeHandle';

export interface QueryPayload {
    sql: string;
    pattern?: string;
    site?: string;
    bindings: string[];
    time: number | null;
    connection?: any;
    connectionName: any;
    readWriteType?: string | null;
}

export interface QueryFrame {
    file: string;
    line: number;
}

export interface QueriesPayload {
    driver: string;
    database: string;
    query: QueryPayload;
    origin: string;
    uri: string;
    method: string;
    /** xhr, livewire or inertia; absent for a page load, the console or an older package. */
    kind?: string | null;
    explain_nodes?: undefined | string[];
    time: number | null;
    trace?: QueryFrame[];
    failed?: boolean;
    error?: string;
    transaction?: 'begin' | 'commit' | 'rollback';
}

export interface ModelPayload {
    attributes: string[];
    relations: string[];
    className: string;
    variable_name?: string;
}

export interface DumpPayload {
    dump?: string | DumpTree | null;
    variable_type: string;
    variable_name?: string | null;
}

export interface GroupedDumpItem {
    name: string;
    line: number;
    dump: string | DumpTree;
    variable_type: string;
}

export interface GroupedDumpPayload {
    items: GroupedDumpItem[];
}

export interface TimeTrackPayload {
    tracker_id: string;
    end_time: string;
    time: string;
    elapsed_time?: string;
    label?: string;
}

export interface ColorPayload {
    color: string;
}

export interface JSONPayload {
    string: string;
    variable_name?: string;
}

export interface ValidatePayload {
    type: string;
    content: string;
    is_case_sensitive: boolean;
    is_whole_word: boolean;
}

/** Contract v5 `table`: a grid when `columns` is set, otherwise `rows` are [key, value] pairs. */
export interface TablePayload {
    name: string;
    columns: string[];
    rows: unknown[][];
}

export interface MailablePayload {
    html: string;
}

export interface LogApplicationPayload {
    message: string;
    level: string;
    context: string | string[];
    exception: any;
    value: string;
    queries: string[];
    request: any;
    app?: {
        php_version: string;
        laravel_version: string;
        environment: string;
    };
}

export interface ScreenPayload {
    screen_name: string;
    raise_in: number;
    pinned: boolean;
    visible: boolean;
    new_window: boolean;
}

export interface LabelPayload {
    label: string;
}

export interface CodeSnippet {
    file: string;
    line: number;
    route?: string | null;
    snippet: Record<string, string> | unknown[];
    vars?: DumpTree;
}

export interface StrContainsPayload {
    success: boolean;
    regex_mode: string;
    search_string: string;
}

export interface MailPayload {
    html: string;
    channel: string;
    details: any;
    headers: any;
    attachments: any;
    messageId: string;
}

export interface JobPayload {
    job_id: string;
    status: string;
    job: any;
    display_name: string;
    exception: string[];
    exception_message: string | null;
}

export interface ContextPayload {
    context: [];
}

export interface LivewirePayload {
    components?: Record<string, unknown>[];
    focus?: string[];
    [legacy: string]: unknown;
}

export interface Payload {
    id: string;
    index: string;
    type: string;
    request_id: never;
    sent_at?: number;
    ide_handle: IdeHandle;
    xdebug: any; // todo
    date_time: Date;
    truncated?: boolean;
    fp?: string;
    repeat_n?: number;
    held_at?: Date;
    auto_invoke_app?: string | boolean;
    repeat?: RepeatInfo;
    application_path: string;
    dump?: DumpPayload;
    dump_group?: GroupedDumpPayload;
    model?: ModelPayload;
    queries?: QueriesPayload;
    query?: QueryPayload;
    time_track?: TimeTrackPayload;
    pause?: { lock: string; timeout?: number };
    trace?: unknown[];
    html?: string;
    mail: MailPayload;
    color?: string;
    json?: JSONPayload;
    validate?: ValidatePayload;
    str_contains?: StrContainsPayload;
    validate_json?: boolean;
    is_json?: boolean;
    table?: TablePayload;
    http?: Record<string, unknown>;
    mailable?: MailablePayload;
    log_application?: LogApplicationPayload;
    to_screen: ScreenPayload;
    with_label: LabelPayload;
    code_snippet: CodeSnippet[];
    jobs: JobPayload;
    related_job?: { job_id: string; display_name: string } | null;
    show_badge_count: boolean;
    extra: Record<string, any>;
    context?: ContextPayload;
    livewire?: LivewirePayload;
    origin?: Record<string, unknown>;
}
