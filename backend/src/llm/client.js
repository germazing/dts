/**
 * LLM client wrapper for Anthropic Claude.
 * Includes retry logic with exponential backoff for transient errors
 * and an optional tool-use loop.
 */

import Anthropic from '@anthropic-ai/sdk';
import { logger as rootLogger } from '../logging/logger.js';

let _client = null;
const logger = rootLogger.child('LLM');

function getClient() {
  if (!_client) {
    if (!process.env.ANTHROPIC_API_KEY) {
      throw new Error('ANTHROPIC_API_KEY environment variable is not set');
    }
    _client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  }
  return _client;
}

export const DEFAULT_MODEL = 'claude-haiku-4-5';

/**
 * Pricing per 1M tokens (USD).
 * Update these when Anthropic changes pricing.
 */
const PRICING = {
  'claude-sonnet-4-6': { input: 3.0, output: 15.0 },
  'claude-haiku-4-5': { input: 1, output: 5 },
  'claude-opus-4-6': { input: 5, output: 25.0 },
};

/**
 * Calculate cost in USD for a given usage and model.
 */
export function calculateCost(inputTokens, outputTokens, model = DEFAULT_MODEL) {
  const pricing = PRICING[model] ?? PRICING[DEFAULT_MODEL];
  return (inputTokens * pricing.input + outputTokens * pricing.output) / 1_000_000;
}

const RETRY_DELAYS_MS = [1000, 3000, 8000];
const MAX_RETRIES = 3;
const MAX_TOOL_ROUNDS = 6;

export function isAbortError(error) {
  return error?.name === 'AbortError' || error?.code === 'ABORT_ERR';
}

export function createAbortError(message = 'The operation was aborted.') {
  if (typeof globalThis.DOMException === 'function') {
    return new globalThis.DOMException(message, 'AbortError');
  }

  const error = new Error(message);
  error.name = 'AbortError';
  error.code = 'ABORT_ERR';
  return error;
}

function isRetryableError(error) {
  if (!error) return false;
  if (error.status === 429) return true; // Rate limit
  if (error.status >= 500) return true;  // Server errors
  if (error.code === 'ECONNRESET') return true;
  if (error.message?.toLowerCase().includes('timeout')) return true;
  return false;
}

/**
 * Extract text blocks from an Anthropic message content array.
 */
export function extractTextContent(contentBlocks = []) {
  return contentBlocks
    .filter((block) => block.type === 'text')
    .map((block) => block.text)
    .join('')
    .trim();
}

export function buildToolResultBlock(toolUseId, content, isError = false) {
  return {
    type: 'tool_result',
    tool_use_id: toolUseId,
    content,
    ...(isError ? { is_error: true } : {}),
  };
}

function waitForRetryDelay(delayMs, signal) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup();
      resolve();
    }, delayMs);

    const onAbort = () => {
      cleanup();
      reject(signal.reason ?? createAbortError());
    };

    const cleanup = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    };

    if (signal) {
      if (signal.aborted) {
        cleanup();
        reject(signal.reason ?? createAbortError());
        return;
      }

      signal.addEventListener('abort', onAbort, { once: true });
    }
  });
}

async function createMessageWithRetry(createMessage, params) {
  let lastError;

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    if (params.signal?.aborted) {
      throw params.signal.reason ?? createAbortError();
    }

    if (attempt > 0) {
      const delay = RETRY_DELAYS_MS[attempt - 1] ?? RETRY_DELAYS_MS.at(-1);
      logger.warn(`Retry attempt ${attempt}/${MAX_RETRIES} after ${delay}ms`, {
        delayMs: delay,
        error: lastError,
      });
      await waitForRetryDelay(delay, params.signal);
    }

    try {
      return await createMessage(params.body, { signal: params.signal });
    } catch (error) {
      lastError = error;
      if (isAbortError(error) || params.signal?.aborted) {
        throw error;
      }
      if (!isRetryableError(error) || attempt >= MAX_RETRIES) {
        throw error;
      }
    }
  }

  throw lastError;
}

/**
 * Call the Anthropic API with automatic retry on transient failures.
 *
 * @param {object} options
 * @param {string} options.systemPrompt - The full system prompt for the agent
 * @param {string} options.userMessage  - The user/conversation message
 * @param {string} [options.model]      - Model ID (defaults to DEFAULT_MODEL)
 * @param {number} [options.maxTokens]  - Max output tokens (default 1024)
 * @param {Array}  [options.tools]      - Optional Anthropic tool definitions
 * @param {Function} [options.executeTool] - Tool executor invoked on tool_use
 * @param {Function} [options.onToolActivity] - Callback for inline tool activity
 * @param {Function} [options.messageCreate] - Test seam for overriding messages.create
 * @param {AbortSignal} [options.signal] - Cancels the active thinking/tool loop
 * @returns {{ content: string, usage: object, cost: number }}
 */
export async function callLLM({
  systemPrompt,
  userMessage,
  model = DEFAULT_MODEL,
  maxTokens = 1024,
  tools = [],
  executeTool,
  onToolActivity,
  messageCreate,
  signal,
}) {
  const createMessage = messageCreate ?? ((params, options) => getClient().messages.create(params, options));
  const messages = [{ role: 'user', content: userMessage }];
  const usage = { input_tokens: 0, output_tokens: 0 };
  let cost = 0;

  for (let toolRound = 0; toolRound <= MAX_TOOL_ROUNDS; toolRound++) {
    const response = await createMessageWithRetry(createMessage, {
      body: {
        model,
        max_tokens: maxTokens,
        system: systemPrompt,
        messages,
        ...(tools.length > 0 ? { tools } : {}),
      },
      signal,
    });

    usage.input_tokens += response.usage.input_tokens;
    usage.output_tokens += response.usage.output_tokens;
    cost += calculateCost(response.usage.input_tokens, response.usage.output_tokens, model);

    if (response.stop_reason !== 'tool_use' || tools.length === 0) {
      return {
        content: extractTextContent(response.content),
        usage,
        cost,
      };
    }

    if (typeof executeTool !== 'function') {
      throw new Error('The model requested a tool, but no tool executor was configured.');
    }

    const toolUses = response.content.filter((block) => block.type === 'tool_use');
    if (toolUses.length === 0) {
      return {
        content: extractTextContent(response.content),
        usage,
        cost,
      };
    }

    messages.push({ role: 'assistant', content: response.content });

    const toolResults = [];
    for (const toolUse of toolUses) {
      try {
        if (signal?.aborted) {
          throw signal.reason ?? createAbortError();
        }

        const result = await executeTool(toolUse.name, toolUse.input, signal);
        onToolActivity?.({
          toolName: toolUse.name,
          summary: result.summary,
          input: toolUse.input,
          isError: false,
        });
        toolResults.push(buildToolResultBlock(toolUse.id, result.content));
      } catch (error) {
        if (isAbortError(error) || signal?.aborted) {
          throw error;
        }

        const errorMessage = error?.message ?? 'Tool execution failed';
        onToolActivity?.({
          toolName: toolUse.name,
          summary: `${toolUse.name} failed: ${errorMessage}`,
          input: toolUse.input,
          isError: true,
        });
        toolResults.push(buildToolResultBlock(toolUse.id, errorMessage, true));
      }
    }

    messages.push({ role: 'user', content: toolResults });
  }

  throw new Error(`Tool loop exceeded ${MAX_TOOL_ROUNDS} rounds without a final answer.`);
}
