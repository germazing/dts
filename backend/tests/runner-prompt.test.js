import { describe, expect, it } from 'vitest';
import { AGENT_IDENTITIES } from '../src/agents/identities.js';
import {
  INTERACTION_GUIDELINES,
  buildSystemPrompt,
  buildUserMessage,
} from '../src/agents/runner.js';

describe('agent prompt guidance', () => {
  it('pushes agents toward short, coarse, uncertainty-friendly replies', () => {
    expect(INTERACTION_GUIDELINES).toContain('1-3 sentences max');
    expect(INTERACTION_GUIDELINES).toContain('one coarse takeaway, concern, or question');
    expect(INTERACTION_GUIDELINES).toContain('It is fine to sound uncertain or insecure');
  });

  it('asks each turn for a high-level reaction instead of a detailed code dump', () => {
    const userMessage = buildUserMessage('Sarah', [
      { role: 'human', agentName: 'You', content: 'What worries the team most here?' },
    ], {
      task: 'Answer the human directly with the main risk you see.',
      requiresCodeEvidence: false,
    });

    expect(userMessage).toContain('Give one clear, high-level reaction');
    expect(userMessage).toContain('mention at most one concrete code detail');
    expect(userMessage).toContain('be honest about uncertainty');
    expect(userMessage).toContain('The latest human message matters most for this turn');
    expect(userMessage).toContain('## Your Assignment For This Turn');
  });

  it('keeps role depth realistic across senior, mid-level, and junior personas', () => {
    expect(AGENT_IDENTITIES.sarah.systemPrompt).toContain('main risk or tradeoff');
    expect(AGENT_IDENTITIES.lara.systemPrompt).toContain('Speak in broad proposals, not deep diagnosis');
    expect(AGENT_IDENTITIES.andreas.systemPrompt).toContain('Ask simple clarifying questions rather than deep technical analyses');
    expect(AGENT_IDENTITIES.nina.systemPrompt).toContain('Use gentle uncertainty');
  });

  it('includes the shared coarse-reply guidance in the full system prompt', () => {
    const systemPrompt = buildSystemPrompt(AGENT_IDENTITIES.kai, [], {
      describeToolsForPrompt() {
        return '- `repo_read_file(path)` reads a file.';
      },
    });

    expect(systemPrompt).toContain('one coarse takeaway, concern, or question');
    expect(systemPrompt).toContain('Match your depth to your role and confidence');
  });

  it('tells agents that the round assignment takes priority over older tangents', () => {
    expect(INTERACTION_GUIDELINES).toContain('Follow the per-turn assignment from the hidden round orchestrator');
  });
});
