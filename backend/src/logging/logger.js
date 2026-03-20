const LEVEL_PRIORITIES = Object.freeze({
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
  fatal: 50,
});

const DEFAULT_LEVEL = 'info';

function resolveLevel(level) {
  const normalized = String(level ?? DEFAULT_LEVEL).trim().toLowerCase();
  return Object.hasOwn(LEVEL_PRIORITIES, normalized) ? normalized : DEFAULT_LEVEL;
}

function shouldLog(currentLevel, configuredLevel) {
  return LEVEL_PRIORITIES[currentLevel] >= LEVEL_PRIORITIES[configuredLevel];
}

function serializeValue(value, seen = new WeakSet()) {
  if (value instanceof Error) {
    return {
      name: value.name,
      message: value.message,
      stack: value.stack,
    };
  }

  if (value == null || typeof value === 'number' || typeof value === 'boolean' || typeof value === 'string') {
    return value;
  }

  if (typeof value === 'bigint') {
    return value.toString();
  }

  if (typeof value === 'function' || typeof value === 'symbol') {
    return String(value);
  }

  if (Array.isArray(value)) {
    return value.map((item) => serializeValue(item, seen));
  }

  if (typeof value === 'object') {
    if (seen.has(value)) {
      return '[Circular]';
    }

    seen.add(value);

    const output = {};
    for (const [key, childValue] of Object.entries(value)) {
      output[key] = serializeValue(childValue, seen);
    }

    seen.delete(value);
    return output;
  }

  return String(value);
}

function defaultWriters() {
  return {
    stdout: (line) => process.stdout.write(`${line}\n`),
    stderr: (line) => process.stderr.write(`${line}\n`),
  };
}

function normalizeTimestamp(now) {
  const value = typeof now === 'function' ? now() : new Date();
  return value instanceof Date ? value.toISOString() : String(value);
}

export function createLogger(scope = 'App', options = {}) {
  const configuredLevel = resolveLevel(options.level ?? process.env.LOG_LEVEL);
  const writers = options.writers ?? defaultWriters();
  const now = options.now ?? (() => new Date());

  const write = (level, message, meta) => {
    if (!shouldLog(level, configuredLevel)) {
      return;
    }

    const entry = {
      timestamp: normalizeTimestamp(now),
      level,
      scope,
      message: String(message),
    };

    if (meta !== undefined) {
      entry.meta = serializeValue(meta);
    }

    const line = JSON.stringify(entry);
    if (level === 'warn' || level === 'error' || level === 'fatal') {
      writers.stderr(line);
      return;
    }

    writers.stdout(line);
  };

  return {
    scope,
    level: configuredLevel,
    child(childScope) {
      const nextScope = childScope ? `${scope}:${childScope}` : scope;
      return createLogger(nextScope, {
        level: configuredLevel,
        writers,
        now,
      });
    },
    debug(message, meta) {
      write('debug', message, meta);
    },
    info(message, meta) {
      write('info', message, meta);
    },
    warn(message, meta) {
      write('warn', message, meta);
    },
    error(message, meta) {
      write('error', message, meta);
    },
    fatal(message, meta) {
      write('fatal', message, meta);
    },
  };
}

export const logger = createLogger('Backend');
