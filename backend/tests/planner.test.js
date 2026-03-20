import { describe, expect, it, vi } from 'vitest';
import {
  buildFallbackNextStep,
  buildFallbackRoundPlan,
  buildNextAgentMessage,
  buildPlanningMessage,
  ORCHESTRATOR_SYSTEM_PROMPT,
  parseNextAgentDecision,
  parseRoundPlan,
  planAgentRound,
  planNextAgent,
} from '../src/orchestrator/planner.js';

describe('round planner', () => {
  it('builds the planner prompt with the latest human message as the highest priority', () => {
    const message = buildPlanningMessage([
      { role: 'human', agentName: 'You', content: 'Earlier question' },
      { role: 'agent', agentName: 'Sarah', content: 'Earlier reply' },
      { role: 'human', agentName: 'You', content: 'How is everyone feeling right now?' },
    ]);

    expect(message).toContain('## Latest Human Message (highest priority)');
    expect(message).toContain('How is everyone feeling right now?');
    expect(message).toContain('Remember: the latest human message matters more than anything above it.');
  });

  it('parses planner JSON and keeps only the first occurrence of each agent', () => {
    const plan = parseRoundPlan(`
\`\`\`json
{"steps":[
  {"agentId":"sarah","task":"Check the auth flow and answer with the main risk.","requiresCodeEvidence":true},
  {"agentId":"sarah","task":"Duplicate that should be ignored.","requiresCodeEvidence":false},
  {"agentId":"nina","task":"Share the part that feels off to you.","requiresCodeEvidence":false}
]}
\`\`\`
    `);

    expect(plan).toEqual({
      steps: [
        {
          agentId: 'sarah',
          task: 'Check the auth flow and answer with the main risk.',
          requiresCodeEvidence: true,
        },
        {
          agentId: 'nina',
          task: 'Share the part that feels off to you.',
          requiresCodeEvidence: false,
        },
      ],
    });
  });

  it('uses a no-code fallback plan for social questions', () => {
    const plan = buildFallbackRoundPlan([
      { role: 'human', agentName: 'You', content: 'How is everyone feeling today?' },
    ]);

    expect(plan.steps.length).toBeGreaterThanOrEqual(4);
    expect(plan.steps.every((step) => step.requiresCodeEvidence === false)).toBe(true);
    expect(plan.steps[0].task).toContain('Answer the human directly');
  });

  it('falls back when the planner response is invalid', async () => {
    const messageCreate = vi.fn().mockResolvedValue({
      stop_reason: 'end_turn',
      content: [{ type: 'text', text: 'not valid json' }],
      usage: { input_tokens: 11, output_tokens: 7 },
    });

    const result = await planAgentRound([
      { role: 'human', agentName: 'You', content: 'Can you review the auth flow?' },
    ], { messageCreate });

    expect(result.source).toBe('fallback');
    expect(result.plan.steps.some((step) => step.requiresCodeEvidence)).toBe(true);
  });

  it('tells the hidden orchestrator not to inspect code for social questions', () => {
    expect(ORCHESTRATOR_SYSTEM_PROMPT).toContain('If the user asks a social, emotional, or team-dynamics question, assign direct human-facing replies and DO NOT tell agents to inspect code.');
    expect(ORCHESTRATOR_SYSTEM_PROMPT).toContain('The latest human message is the highest-priority input by far.');
  });
});

describe('step-by-step planner', () => {
  it('buildNextAgentMessage includes the latest human message and agents-already-spoken list', () => {
    const history = [
      { role: 'human', agentName: 'You', content: 'How does the auth flow work?' },
      { role: 'agent', agentName: 'Sarah', content: 'The main risk is in the middleware.' },
    ];

    const message = buildNextAgentMessage(history, ['sarah']);

    expect(message).toContain('## Latest Human Message (highest priority)');
    expect(message).toContain('How does the auth flow work?');
    expect(message).toContain('Agents already spoken this round: sarah');
  });

  it('buildNextAgentMessage reports no agents spoken when list is empty', () => {
    const history = [
      { role: 'human', agentName: 'You', content: 'What do you think?' },
    ];

    const message = buildNextAgentMessage(history, []);

    expect(message).toContain('No agents have spoken this round yet.');
  });

  it('parseNextAgentDecision returns null for {"done":true}', () => {
    const result = parseNextAgentDecision('{"done":true}');
    expect(result).toBeNull();
  });

  it('parseNextAgentDecision returns a step object for valid next-agent JSON', () => {
    const result = parseNextAgentDecision(
      '{"next":{"agentId":"kai","task":"Check the constraint in the auth flow.","requiresCodeEvidence":true}}'
    );

    expect(result).toEqual({
      agentId: 'kai',
      task: 'Check the constraint in the auth flow.',
      requiresCodeEvidence: true,
    });
  });

  it('planNextAgent falls back to heuristic when LLM returns invalid JSON', async () => {
    const messageCreate = vi.fn().mockResolvedValue({
      stop_reason: 'end_turn',
      content: [{ type: 'text', text: 'not valid json' }],
      usage: { input_tokens: 8, output_tokens: 4 },
    });

    const result = await planNextAgent([
      { role: 'human', agentName: 'You', content: 'Can you review the auth flow?' },
    ], { messageCreate });

    expect(result.source).toBe('fallback');
    expect(result.step).not.toBeNull();
    expect(result.step).toHaveProperty('agentId');
    expect(result.step).toHaveProperty('task');
  });

  it('buildFallbackNextStep skips agents who already spoke', () => {
    const history = [
      { role: 'human', agentName: 'You', content: 'Can you review the auth flow?' },
    ];

    // technical question → fallback order is sarah, kai, nina
    const first = buildFallbackNextStep(history, []);
    expect(first.agentId).toBe('sarah');

    const second = buildFallbackNextStep(history, ['sarah']);
    expect(second.agentId).toBe('kai');

    const third = buildFallbackNextStep(history, ['sarah', 'kai']);
    expect(third.agentId).toBe('nina');

    const done = buildFallbackNextStep(history, ['sarah', 'kai', 'nina']);
    expect(done).toBeNull();
  });
});
