import { beforeEach, describe, expect, it, vi } from 'vitest';

const { runAgentMock, planNextAgentMock } = vi.hoisted(() => ({
  runAgentMock: vi.fn(),
  planNextAgentMock: vi.fn(),
}));

vi.mock('../src/agents/runner.js', () => ({
  runAgent: runAgentMock,
}));

vi.mock('../src/orchestrator/planner.js', () => ({
  planNextAgent: planNextAgentMock,
}));

import { ConversationOrchestrator } from '../src/orchestrator/index.js';

function abortError(message) {
  if (typeof globalThis.DOMException === 'function') {
    return new globalThis.DOMException(message, 'AbortError');
  }

  const error = new Error(message);
  error.name = 'AbortError';
  error.code = 'ABORT_ERR';
  return error;
}

describe('ConversationOrchestrator', () => {
  beforeEach(() => {
    runAgentMock.mockReset();
    planNextAgentMock.mockReset();
  });

  it('interrupts the active round and restarts with the latest human input', async () => {
    const onMessage = vi.fn();
    const onThinking = vi.fn();
    const onInterrupt = vi.fn();
    const onRoundComplete = vi.fn();
    let firstSignal;
    let secondPlannerHistorySnapshot = [];
    let secondHistorySnapshot = [];
    let releaseFirstAgent;

    const firstAgentStarted = new Promise((resolve) => {
      releaseFirstAgent = resolve;
    });

    // Call 1: round 1 → pick sarah (will be aborted)
    // Call 2: round 2, turn 0 → pick sarah again (captures history snapshot)
    // Call 3: round 2, turn 1 → done
    planNextAgentMock
      .mockResolvedValueOnce({
        step: {
          agentId: 'sarah',
          task: 'Check the relevant code and answer with the main risk.',
          requiresCodeEvidence: true,
        },
        usage: { input_tokens: 4, output_tokens: 3 },
        cost: 0.0002,
      })
      .mockImplementationOnce((history) => {
        secondPlannerHistorySnapshot = history.map((message) => message.content);

        return Promise.resolve({
          step: {
            agentId: 'sarah',
            task: 'React directly to the new human question.',
            requiresCodeEvidence: false,
          },
          usage: { input_tokens: 5, output_tokens: 4 },
          cost: 0.0003,
        });
      })
      .mockResolvedValueOnce({
        step: null,
        usage: { input_tokens: 3, output_tokens: 2 },
        cost: 0.0001,
      });

    runAgentMock
      .mockImplementationOnce((_agentId, _history, options) => {
        firstSignal = options.signal;
        releaseFirstAgent();

        return new Promise((_resolve, reject) => {
          options.signal.addEventListener('abort', () => {
            reject(options.signal.reason ?? abortError('Interrupted by human operator.'));
          }, { once: true });
        });
      })
      .mockImplementationOnce((_agentId, history, options) => {
        secondHistorySnapshot = history.map((message) => ({
          role: message.role,
          content: message.content,
        }));
        expect(options.assignment).toEqual({
          agentId: 'sarah',
          task: 'React directly to the new human question.',
          requiresCodeEvidence: false,
        });

        return Promise.resolve({
          agentId: 'sarah',
          agentName: 'Sarah',
          content: 'Fresh answer after the interruption.',
          usage: { input_tokens: 12, output_tokens: 8 },
          cost: 0.0005,
        });
      });

    const orchestrator = new ConversationOrchestrator({
      onMessage,
      onThinking,
      onInterrupt,
      onRoundComplete,
    });

    const firstRound = orchestrator.handleHumanInput('Initial question');
    await firstAgentStarted;

    const secondRound = orchestrator.handleHumanInput('Follow-up that should interrupt');

    await Promise.all([firstRound, secondRound]);

    expect(firstSignal.aborted).toBe(true);
    expect(planNextAgentMock).toHaveBeenCalledTimes(3);
    expect(secondPlannerHistorySnapshot).toEqual([
      'Initial question',
      'Follow-up that should interrupt',
    ]);
    expect(runAgentMock).toHaveBeenCalledTimes(2);
    expect(onThinking).toHaveBeenCalledTimes(2);
    expect(onInterrupt).toHaveBeenCalledTimes(1);
    expect(onInterrupt).toHaveBeenCalledWith('sarah');
    expect(onRoundComplete).toHaveBeenCalledTimes(1);
    expect(secondHistorySnapshot).toEqual([
      { role: 'human', content: 'Initial question' },
      { role: 'human', content: 'Follow-up that should interrupt' },
    ]);

    const emittedMessages = onMessage.mock.calls.map(([message]) => ({
      role: message.role,
      content: message.content,
    }));

    expect(emittedMessages).toEqual([
      { role: 'human', content: 'Initial question' },
      { role: 'human', content: 'Follow-up that should interrupt' },
      { role: 'agent', content: 'Fresh answer after the interruption.' },
    ]);
  });

  it('uses the planner-selected agent order and passes agentsSpeakenThisRound', async () => {
    let secondPlannerOptions;

    // Call 1: pick nina
    // Call 2: pick kai (after nina spoke) — capture options to verify agentsSpeakenThisRound
    // Call 3: done
    planNextAgentMock
      .mockResolvedValueOnce({
        step: {
          agentId: 'nina',
          task: 'React directly with your tentative instinct.',
          requiresCodeEvidence: false,
        },
        usage: { input_tokens: 9, output_tokens: 6 },
        cost: 0.0004,
      })
      .mockImplementationOnce((_history, options) => {
        secondPlannerOptions = { agentsSpeakenThisRound: [...options.agentsSpeakenThisRound] };

        return Promise.resolve({
          step: {
            agentId: 'kai',
            task: 'Check the code path and reduce it to the real constraint.',
            requiresCodeEvidence: true,
          },
          usage: { input_tokens: 8, output_tokens: 5 },
          cost: 0.0003,
        });
      })
      .mockResolvedValueOnce({
        step: null,
        usage: { input_tokens: 5, output_tokens: 2 },
        cost: 0.0001,
      });

    runAgentMock
      .mockResolvedValueOnce({
        agentId: 'nina',
        agentName: 'Nina',
        content: 'Might be off, but this feels earlier in the flow.',
        usage: { input_tokens: 10, output_tokens: 4 },
        cost: 0.0002,
      })
      .mockResolvedValueOnce({
        agentId: 'kai',
        agentName: 'Kai',
        content: 'Main constraint is the auth flow, not the handler.',
        usage: { input_tokens: 11, output_tokens: 5 },
        cost: 0.0003,
      });

    const orchestrator = new ConversationOrchestrator({});
    await orchestrator.handleHumanInput('Can you review the auth flow?');

    expect(runAgentMock.mock.calls.map(([agentId]) => agentId)).toEqual(['nina', 'kai']);
    expect(runAgentMock.mock.calls[0][2].assignment).toEqual({
      agentId: 'nina',
      task: 'React directly with your tentative instinct.',
      requiresCodeEvidence: false,
    });
    expect(runAgentMock.mock.calls[1][2].assignment).toEqual({
      agentId: 'kai',
      task: 'Check the code path and reduce it to the real constraint.',
      requiresCodeEvidence: true,
    });
    expect(secondPlannerOptions.agentsSpeakenThisRound).toEqual(['nina']);

    // total cost: 0.0004 + 0.0003 + 0.0001 + 0.0002 + 0.0003 = 0.0013
    // total tokens: input = 9+8+5+10+11 = 43, output = 6+5+2+4+5 = 22
    const costs = orchestrator.getCosts();
    expect(costs.totalCost).toBeCloseTo(0.0013);
    expect(costs.totalTokens).toEqual({ input: 43, output: 22 });
  });
});
