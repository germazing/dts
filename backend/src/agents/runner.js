/**
 * Agent runner — builds the full prompt for a specific agent and calls the LLM.
 * Each agent sees:
 *   1. Their fixed identity (system prompt)
 *   2. Their long-term memory
 *   3. The repository tool catalog
 *   4. A per-turn assignment from the hidden round orchestrator
 *   5. The full conversation history (as a formatted transcript)
 */

import { AGENT_IDENTITIES } from './identities.js';
import {
  loadMemory,
  addMemory,
  extractMemoryFromResponse,
  formatMemoriesForPrompt,
  COMPACTION_SYSTEM_PROMPT,
  buildCompactionMessage,
  parseCompactedMemories,
} from './memory.js';
import { callLLM, createAbortError, DEFAULT_MODEL } from '../llm/client.js';
import { logger as rootLogger } from '../logging/logger.js';

const logger = rootLogger.child('Runner');

export const INTERACTION_GUIDELINES = `
## How to participate in this discussion
- Keep your response VERY SHORT — 1-3 sentences max, usually 1-2. UNLESS specifically asked otherwise e.g. when asked, agents to produce actionable plans.
- Sound like a human typing in a chat, not an AI writing a report.
- Reference what teammates said by name and react to it directly.
- Stay completely in character — your personality shapes your tone, not just your content.
- Follow the per-turn assignment from the hidden round orchestrator. It takes priority over older tangents in the chat.
- Use the repo analysis tools whenever you need code evidence. Never invent files, functions, or project structure.
- Default to one coarse takeaway, concern, or question. Not a mini code review.
- Summarize findings at a high level; mention exact files or functions only when one concrete detail really changes the point.
- Match your depth to your role and confidence. Mid-level and junior voices should sound partial, practical, and sometimes unsure.
- DISAGREE, AGREE, BUILD ON, or CHALLENGE what others have said — pick one and commit.
- It is fine to sound uncertain or insecure when that fits your character: say you have not checked yet, might be missing something, or are not fully sure.
- Do NOT start your response with "I".
- Do NOT use bullet points, headers, or markdown formatting.
- Do NOT add disclaimers or break character.
- Do NOT repeat what others already said — add something new or push back.
- If you have not inspected the relevant code yet, say so briefly and call a tool before making a technical claim.`.trim();

/**
 * Build the system prompt for an agent (identity + memory + repo tools).
 */
export function buildSystemPrompt(identity, memories, repoTools) {
  const memoryBlock = formatMemoriesForPrompt(memories);
  const repoToolsBlock = repoTools
    ? `## Repository Access\n\nYou do not receive any preloaded code summary.\nInspect the repository with tools before making code-specific claims.\n\n${repoTools.describeToolsForPrompt()}`
    : '## Repository Access\n\nNo repository has been loaded yet.';

  return [
    identity.systemPrompt,
    `## Your Long-Term Memory\n\n${memoryBlock}`,
    repoToolsBlock,
    INTERACTION_GUIDELINES,
  ].join('\n\n---\n\n');
}

/**
 * Build the user-facing message (conversation transcript + turn prompt).
 * This is passed as the single user message to the LLM.
 */
export function buildUserMessage(agentName, conversationHistory, assignment = null) {
  let transcript = '';
  let latestHumanMessage = null;

  if (conversationHistory.length > 0) {
    transcript = '## Current Discussion\n\n';
    for (const msg of conversationHistory) {
      const speaker = msg.role === 'human' ? '👤 Human Operator' : `${msg.agentName}`;
      transcript += `**${speaker}:** ${msg.content}\n\n`;
      if (msg.role === 'human') {
        latestHumanMessage = msg.content;
      }
    }
    transcript = transcript.trimEnd();
  } else {
    transcript = '## Current Discussion\n\n*(The discussion has just started — no messages yet.)*';
  }

  const priorityBlock = latestHumanMessage
    ? `## Highest Priority\n\nThe latest human message matters most for this turn:\n"${latestHumanMessage}"`
    : '';

  const assignmentBlock = assignment
    ? `## Your Assignment For This Turn\n\n${assignment.task}\n\n${assignment.requiresCodeEvidence
      ? 'Use repo tools if you need code evidence for this assignment.'
      : 'Answer directly without digging through code unless the conversation truly requires it.'}`
    : '';

  return [
    transcript,
    priorityBlock,
    assignmentBlock,
    `It is now your turn, **${agentName}**. Give one clear, high-level reaction grounded in the discussion. Stay coarse by default, mention at most one concrete code detail if it really matters, and be honest about uncertainty when that fits.`,
  ].filter(Boolean).join('\n\n---\n\n');
}

export const MEMORY_REFLECTION_SYSTEM_PROMPT = `
You just participated in a brief team discussion and gave a reply.
Your only task now is to decide if this exchange revealed a DURABLE lesson worth keeping in long-term memory.

A valid memory:
- Starts first-person: "I should", "I tend to", "I work better when", "I need to", "I learn", etc.
- Is ONE sentence, max 160 characters
- Is abstract and reusable — a pattern about your behavior, judgment, or collaboration style
- Does NOT mention specific file names, dates, function names, or implementation details
- Is NOT a factual report ("I checked", "I found", "I confirmed")

If YES: output exactly one <memory>your lesson here</memory> — nothing else.
If NO: output exactly the word NONE — nothing else.
`.trim();

export function buildMemoryReflectionMessage(conversationHistory, agentReply) {
  const recentMessages = conversationHistory.slice(-6).map((msg) => {
    const speaker = msg.role === 'human' ? 'Human Operator' : msg.agentName;
    return `${speaker}: ${msg.content}`;
  }).join('\n');

  return [
    '## Recent Discussion',
    recentMessages || '*(no earlier messages)*',
    '',
    '## Your Reply',
    agentReply,
    '',
    'Did this exchange reveal a durable pattern about how you think, communicate, or work?',
    'Output <memory>one sentence here</memory> or NONE.',
  ].join('\n');
}

/**
 * LLM-backed compaction: distills a full memory list into ~half as many higher-value entries.
 * Falls back to trimming the oldest half if the LLM call fails or returns nothing usable.
 */
export async function compactMemories(agentId, memories, { signal, messageCreate } = {}) {
  const identity = AGENT_IDENTITIES[agentId];
  const systemPrompt = `${identity.systemPrompt}\n\n---\n\n${COMPACTION_SYSTEM_PROMPT}`;
  const userMessage = buildCompactionMessage(memories);

  try {
    const { content } = await callLLM({
      systemPrompt,
      userMessage,
      model: identity.model ?? DEFAULT_MODEL,
      maxTokens: 1200,
      messageCreate,
      signal,
    });

    const compacted = parseCompactedMemories(content);
    if (compacted.length > 0) {
      logger.info(`${agentId}: Memories compacted`, { from: memories.length, to: compacted.length });
      return compacted;
    }
  } catch (error) {
    logger.warn(`${agentId}: Memory compaction failed, trimming instead`, { error });
  }

  const half = Math.floor(memories.length / 2);
  return memories.slice(-half);
}

/**
 * Second-pass LLM call: purely decides whether to save a memory.
 * Best-effort — errors are swallowed so they never block the main reply.
 */
export async function reflectOnMemory(agentId, conversationHistory, agentReply, { signal, messageCreate } = {}) {
  if (signal?.aborted) {
    return { usage: { input_tokens: 0, output_tokens: 0 }, cost: 0 };
  }

  const identity = AGENT_IDENTITIES[agentId];
  const systemPrompt = `${identity.systemPrompt}\n\n---\n\n${MEMORY_REFLECTION_SYSTEM_PROMPT}`;
  const userMessage = buildMemoryReflectionMessage(conversationHistory, agentReply);

  try {
    const { content, usage, cost } = await callLLM({
      systemPrompt,
      userMessage,
      model: identity.model ?? DEFAULT_MODEL,
      maxTokens: 80,
      messageCreate,
      signal,
    });

    const memoryContent = extractMemoryFromResponse(content);
    if (memoryContent) {
      await addMemory(agentId, memoryContent, {
        compact: (memories) => compactMemories(agentId, memories, { signal, messageCreate }),
      });
      logger.info(`${agentId}: Memory saved`, { memory: memoryContent });
    }

    return { usage, cost };
  } catch {
    return { usage: { input_tokens: 0, output_tokens: 0 }, cost: 0 };
  }
}

/**
 * Run a single agent: build prompt, call LLM, extract memory, return result.
 *
 * @param {string} agentId - One of the agent IDs from identities.js
 * @param {Array}  conversationHistory - Array of { role, agentName, content } messages
 * @param {object} options
 * @param {object|null} [options.repoTools] - Repo tool session for on-demand code analysis
 * @param {object|null} [options.assignment] - Planner-provided assignment for this turn
 * @param {Function} [options.onToolActivity] - Callback for inline tool activity
 * @param {AbortSignal} [options.signal] - Cancels the active thinking/tool loop
 * @returns {{ agentId, agentName, content, usage, cost }}
 */
export async function runAgent(
  agentId,
  conversationHistory,
  {
    repoTools = null,
    assignment = null,
    onToolActivity,
    signal,
  } = {},
) {
  const identity = AGENT_IDENTITIES[agentId];
  if (!identity) throw new Error(`Unknown agent: ${agentId}`);

  const memories = await loadMemory(agentId);
  const systemPrompt = buildSystemPrompt(identity, memories, repoTools);
  const userMessage = buildUserMessage(identity.name, conversationHistory, assignment);
  const model = identity.model ?? DEFAULT_MODEL;

  const { content, usage, cost } = await callLLM({
    systemPrompt,
    userMessage,
    model,
    maxTokens: 4096,
    tools: repoTools?.getAgentToolDefinitions() ?? [],
    executeTool: repoTools ? repoTools.executeAnthropicTool.bind(repoTools) : undefined,
    onToolActivity: repoTools
      ? (event) => onToolActivity?.({
        agentId,
        agentName: identity.name,
        ...event,
      })
      : undefined,
    signal,
  });

  logger.info(`${agentId}: Answer`, { content, source: agentId });

  if (signal?.aborted) {
    throw signal.reason ?? createAbortError();
  }

  const reflection = await reflectOnMemory(agentId, conversationHistory, content, { signal });

  return {
    agentId,
    agentName: identity.name,
    content,
    usage: {
      input_tokens: usage.input_tokens + reflection.usage.input_tokens,
      output_tokens: usage.output_tokens + reflection.usage.output_tokens,
    },
    cost: cost + reflection.cost,
  };
}
