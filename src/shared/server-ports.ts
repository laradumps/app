export const DEFAULT_PORT = 9191;

const MAX_PORTS = 10;

export const appPort = { current: DEFAULT_PORT };

const isPort = (value: number) => Number.isInteger(value) && value >= 1024 && value <= 65535;

export const serverPorts = (saved: unknown): number[] => {
    const ports = Array.isArray(saved) ? [...new Set(saved.filter(isPort))].slice(0, MAX_PORTS) : [];
    return ports.length ? ports : [DEFAULT_PORT];
};

export const parsePorts = (text: string, taken: number): number[] | null => {
    const ports = [
        ...new Set(
            text
                .split(/[\s,;]+/)
                .filter(Boolean)
                .map(Number)
        )
    ];
    const valid = ports.length && ports.length <= MAX_PORTS && ports.every((port) => isPort(port) && port !== taken);
    return valid ? ports : null;
};

export const serverAddress = (saved: unknown): string => `127.0.0.1:${serverPorts(saved).join(', ')}`;
