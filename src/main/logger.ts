type LogLevel = 'info' | 'warn' | 'error';

export type LogEntry = { level: LogLevel; message: string; timestamp: number };

export type Logger = Record<LogLevel, (message: string) => void>;

export const createLogger = (send: (entry: LogEntry) => void): Logger => {
    const write = (level: LogLevel) => (message: string) => {
        const timestamp = Date.now();
        console[level](`[${new Date(timestamp).toISOString()}] [${level.toUpperCase()}]`, message);
        send({ level, message, timestamp });
    };

    return { info: write('info'), warn: write('warn'), error: write('error') };
};
