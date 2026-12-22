export type LogLevel = 'info' | 'warn' | 'error';

export interface AppLogEntry {
  ts: string;
  level: LogLevel;
  event: string;
  details?: Record<string, unknown>;
}

const LOG_STORAGE_KEY = 'chopsteaks_logs_v1';
const MAX_LOG_ENTRIES = 50;

let inMemoryLogs: AppLogEntry[] = [];
let globalHandlersInstalled = false;

function readStoredLogs(): AppLogEntry[] {
  if (inMemoryLogs.length > 0) return inMemoryLogs;
  try {
    const raw = window.localStorage.getItem(LOG_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      inMemoryLogs = parsed.slice(-MAX_LOG_ENTRIES);
      return inMemoryLogs;
    }
  } catch {
    // Ignore storage access errors (e.g., private mode)
  }
  return [];
}

function persistLogs(entries: AppLogEntry[]) {
  inMemoryLogs = entries.slice(-MAX_LOG_ENTRIES);
  try {
    window.localStorage.setItem(LOG_STORAGE_KEY, JSON.stringify(inMemoryLogs));
  } catch {
    // Ignore quota or storage errors
  }
  if (typeof window !== 'undefined') {
    (window as unknown as { __chopsteaksLogs?: AppLogEntry[] }).__chopsteaksLogs = inMemoryLogs;
  }
}

export function getAppLogs(): AppLogEntry[] {
  return [...readStoredLogs()];
}

export function clearAppLogs(): void {
  persistLogs([]);
}

function writeLog(level: LogLevel, event: string, details?: Record<string, unknown>) {
  const entry: AppLogEntry = {
    ts: new Date().toISOString(),
    level,
    event,
    ...(details && Object.keys(details).length > 0 ? { details } : {}),
  };

  const prefix = `[ChopSteaks][${event}]`;
  if (level === 'error') {
    console.error(prefix, details ?? '');
  } else if (level === 'warn') {
    console.warn(prefix, details ?? '');
  } else {
    console.info(prefix, details ?? '');
  }

  try {
    const next = [...readStoredLogs(), entry];
    persistLogs(next);
  } catch {
    // Never let logging throw
  }
}

export function logInfo(event: string, details?: Record<string, unknown>) {
  writeLog('info', event, details);
}

export function logWarn(event: string, details?: Record<string, unknown>) {
  writeLog('warn', event, details);
}

export function logError(event: string, err?: unknown, details?: Record<string, unknown>) {
  const errorMeta =
    err instanceof Error
      ? { error: err.message, stack: err.stack?.slice(0, 800) }
      : err !== undefined
        ? { error: String(err) }
        : {};
  writeLog('error', event, { ...details, ...errorMeta });
}

export function installGlobalErrorLogging() {
  if (globalHandlersInstalled || typeof window === 'undefined') return;
  globalHandlersInstalled = true;

  // Expose recent logs for easy inspection in browser DevTools
  (window as unknown as { __chopsteaksLogs?: AppLogEntry[] }).__chopsteaksLogs = readStoredLogs();

  window.addEventListener('error', (event) => {
    logError('window_error', event.error ?? event.message, {
      filename: event.filename || undefined,
      lineno: event.lineno || undefined,
      colno: event.colno || undefined,
    });
  });

  window.addEventListener('unhandledrejection', (event) => {
    logError('unhandled_rejection', event.reason);
  });
}
