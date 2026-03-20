import { describe, expect, it, vi } from 'vitest';
import { createLogger } from '../src/logging/logger.js';

describe('logger', () => {
  it('writes structured JSON logs with scope and serialized metadata', () => {
    const stdout = vi.fn();
    const stderr = vi.fn();
    const logger = createLogger('Server', {
      level: 'debug',
      now: () => new Date('2026-03-18T09:45:00.000Z'),
      writers: { stdout, stderr },
    });

    logger.info('Repository loaded', {
      repoPath: '/tmp/demo',
      error: new Error('boom'),
    });

    expect(stderr).not.toHaveBeenCalled();
    expect(stdout).toHaveBeenCalledTimes(1);

    const entry = JSON.parse(stdout.mock.calls[0][0]);
    expect(entry).toMatchObject({
      timestamp: '2026-03-18T09:45:00.000Z',
      level: 'info',
      scope: 'Server',
      message: 'Repository loaded',
      meta: {
        repoPath: '/tmp/demo',
        error: {
          name: 'Error',
          message: 'boom',
        },
      },
    });
  });

  it('filters messages below the configured level and routes warn/error to stderr', () => {
    const stdout = vi.fn();
    const stderr = vi.fn();
    const logger = createLogger('LLM', {
      level: 'warn',
      writers: { stdout, stderr },
    });

    logger.info('This should be filtered out');
    logger.warn('Retrying request', { delayMs: 1000 });

    expect(stdout).not.toHaveBeenCalled();
    expect(stderr).toHaveBeenCalledTimes(1);

    const entry = JSON.parse(stderr.mock.calls[0][0]);
    expect(entry).toMatchObject({
      level: 'warn',
      scope: 'LLM',
      message: 'Retrying request',
      meta: { delayMs: 1000 },
    });
  });

  it('creates child loggers with inherited configuration', () => {
    const stdout = vi.fn();
    const parent = createLogger('Backend', {
      level: 'debug',
      writers: { stdout, stderr: vi.fn() },
      now: () => '2026-03-18T09:45:01.000Z',
    });

    parent.child('WebSocket').debug('Client connected');

    const entry = JSON.parse(stdout.mock.calls[0][0]);
    expect(entry).toMatchObject({
      level: 'debug',
      scope: 'Backend:WebSocket',
      message: 'Client connected',
    });
  });
});
