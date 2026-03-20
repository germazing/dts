import { describe, it, expect, vi } from 'vitest';
import {
  buildToolResultBlock,
  callLLM,
  createAbortError,
  extractTextContent,
} from '../src/llm/client.js';

describe('extractTextContent', () => {
  it('joins only text blocks', () => {
    const content = extractTextContent([
      { type: 'text', text: 'Hello ' },
      { type: 'tool_use', id: 'tool_1', name: 'repo_search_code', input: { query: 'auth' } },
      { type: 'text', text: 'world' },
    ]);

    expect(content).toBe('Hello world');
  });
});

describe('buildToolResultBlock', () => {
  it('builds a normal tool_result block', () => {
    expect(buildToolResultBlock('tool_1', 'ok')).toEqual({
      type: 'tool_result',
      tool_use_id: 'tool_1',
      content: 'ok',
    });
  });

  it('marks error tool results', () => {
    expect(buildToolResultBlock('tool_1', 'boom', true)).toEqual({
      type: 'tool_result',
      tool_use_id: 'tool_1',
      content: 'boom',
      is_error: true,
    });
  });
});

describe('callLLM tool loop', () => {
  it('executes tool requests and sends tool_result blocks back to Claude', async () => {
    const messageCreate = vi
      .fn()
      .mockResolvedValueOnce({
        stop_reason: 'tool_use',
        content: [
          {
            type: 'tool_use',
            id: 'toolu_1',
            name: 'repo_search_code',
            input: { query: 'requireAuth' },
          },
        ],
        usage: { input_tokens: 100, output_tokens: 20 },
      })
      .mockResolvedValueOnce({
        stop_reason: 'end_turn',
        content: [{ type: 'text', text: 'Checked `src/auth.js` and `src/server.js`.' }],
        usage: { input_tokens: 50, output_tokens: 30 },
      });

    const executeTool = vi.fn().mockResolvedValue({
      content: 'src/auth.js:1: export function requireAuth(token) {',
      summary: 'searched code in . for "requireAuth"',
    });
    const onToolActivity = vi.fn();

    const result = await callLLM({
      systemPrompt: 'system',
      userMessage: 'Find auth usage.',
      model: 'claude-haiku-4-5',
      tools: [
        {
          name: 'repo_search_code',
          description: 'Search code',
          input_schema: {
            type: 'object',
            properties: { query: { type: 'string' } },
            required: ['query'],
          },
        },
      ],
      executeTool,
      onToolActivity,
      messageCreate,
    });

    expect(result.content).toBe('Checked `src/auth.js` and `src/server.js`.');
    expect(result.usage.input_tokens).toBe(150);
    expect(result.usage.output_tokens).toBe(50);
    expect(result.cost).toBeGreaterThan(0);
    expect(executeTool).toHaveBeenCalledWith('repo_search_code', { query: 'requireAuth' }, undefined);
    expect(onToolActivity).toHaveBeenCalledWith({
      toolName: 'repo_search_code',
      summary: 'searched code in . for "requireAuth"',
      input: { query: 'requireAuth' },
      isError: false,
    });

    const secondRequest = messageCreate.mock.calls[1][0];
    expect(secondRequest.messages.at(-1)).toEqual({
      role: 'user',
      content: [
        {
          type: 'tool_result',
          tool_use_id: 'toolu_1',
          content: 'src/auth.js:1: export function requireAuth(token) {',
        },
      ],
    });
  });

  it('returns tool errors as error tool_result blocks and continues the loop', async () => {
    const messageCreate = vi
      .fn()
      .mockResolvedValueOnce({
        stop_reason: 'tool_use',
        content: [
          {
            type: 'tool_use',
            id: 'toolu_2',
            name: 'repo_read_file',
            input: { path: 'src/missing.js' },
          },
        ],
        usage: { input_tokens: 10, output_tokens: 5 },
      })
      .mockResolvedValueOnce({
        stop_reason: 'end_turn',
        content: [{ type: 'text', text: 'That file is missing.' }],
        usage: { input_tokens: 10, output_tokens: 5 },
      });

    await callLLM({
      systemPrompt: 'system',
      userMessage: 'Read the missing file.',
      tools: [
        {
          name: 'repo_read_file',
          description: 'Read file',
          input_schema: {
            type: 'object',
            properties: { path: { type: 'string' } },
            required: ['path'],
          },
        },
      ],
      executeTool: vi.fn().mockRejectedValue(new Error('No such file')),
      messageCreate,
    });

    const secondRequest = messageCreate.mock.calls[1][0];
    expect(secondRequest.messages.at(-1)).toEqual({
      role: 'user',
      content: [
        {
          type: 'tool_result',
          tool_use_id: 'toolu_2',
          content: 'No such file',
          is_error: true,
        },
      ],
    });
  });

  it('propagates AbortError when the active Claude request is interrupted', async () => {
    const controller = new globalThis.AbortController();
    const messageCreate = vi.fn((_params, options) =>
      new Promise((_resolve, reject) => {
        options.signal.addEventListener('abort', () => {
          reject(options.signal.reason ?? createAbortError());
        }, { once: true });
      })
    );

    const pending = callLLM({
      systemPrompt: 'system',
      userMessage: 'Keep thinking.',
      messageCreate,
      signal: controller.signal,
    });

    controller.abort(createAbortError('Interrupted by human operator.'));

    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    expect(messageCreate).toHaveBeenCalledTimes(1);
  });
});
