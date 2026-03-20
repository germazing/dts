import { z } from 'zod';
import { AGENT_IDENTITIES, AGENT_IDS } from '../agents/identities.js';
import { callLLM, DEFAULT_MODEL, isAbortError } from '../llm/client.js';
import { logger as rootLogger } from '../logging/logger.js';

const MAX_STEPS = 7;
const logger = rootLogger.child('RoundPlanner');

const STEP_SCHEMA = z.object({
  agentId: z.string().refine((value) => AGENT_IDS.includes(value), {
    message: 'Unknown agentId in round plan.',
  }),
  task: z.string().min(8).max(220),
  requiresCodeEvidence: z.boolean(),
});

const ROUND_PLAN_SCHEMA = z.object({
  steps: z.array(STEP_SCHEMA).min(1).max(MAX_STEPS),
});

const AGENT_CAPABILITIES = {
  sarah: 'Best for core technical risk, architecture pressure, and high-standard synthesis.',
  kai: 'Best for pragmatic technical constraints, grounding, and smallest shippable version.',
  tom: 'Best for broad historical context, but he may be disengaged or not fully current.',
  lara: 'Best for energetic broad proposals, practical next steps, and implementation momentum.',
  jonas: 'Best for rollout risk, hidden dependencies, and cautious estimates.',
  andreas: 'Best for simple clarifying questions and broad-shape understanding, not deep diagnosis.',
  nina: 'Best for tentative instincts, subtle concerns, and junior perspective with some insecurity.',
};

export const ORCHESTRATOR_SYSTEM_PROMPT = `
You are the hidden round orchestrator for a dev-team simulator.
You are NOT one of the visible developer agents and you NEVER speak in the chat yourself.
Your only job is to decide which developer agents should answer next, in what order, and what each should focus on.

## Core Rules
- The latest human message is the highest-priority input by far.
- Older chat history is only supporting context and must not outweigh the latest human message.
- Select only the agents who are likely to add something useful and non-redundant.
- Use as few agents as needed, usually 2-4, but you may choose 1 or up to all 7 when the user explicitly wants broad team input.
- If the user asks a social, emotional, or team-dynamics question, assign direct human-facing replies and DO NOT tell agents to inspect code.
- If the user asks a code-specific, architectural, debugging, security, performance, or implementation question, assign at least one agent to inspect the relevant code before making technical claims.
- Mid-level and junior agents must get realistic tasks for their level. Do not assign deep architecture diagnosis to Andreas or a definitive root-cause verdict to Nina unless the context strongly supports it.
- The tasks should feel like natural internal briefs, not robotic commands.
- Never include yourself in the plan.
- Prefer variety of perspective over total coverage, unless the human explicitly asks about "everyone", "the whole team", or "all of you".

## Agent Roster
- sarah: ${AGENT_CAPABILITIES.sarah}
- kai: ${AGENT_CAPABILITIES.kai}
- tom: ${AGENT_CAPABILITIES.tom}
- lara: ${AGENT_CAPABILITIES.lara}
- jonas: ${AGENT_CAPABILITIES.jonas}
- andreas: ${AGENT_CAPABILITIES.andreas}
- nina: ${AGENT_CAPABILITIES.nina}

## Output Format
Return STRICT JSON only. No markdown. No commentary.
Use this exact shape:
{"steps":[{"agentId":"sarah","task":"Trace the main technical risk and answer directly.","requiresCodeEvidence":true}]}

## Task Writing Guidance
- Each task must be one short sentence.
- Good social task: "Answer the human directly about team mood and do not look at the code."
- Good technical task: "Check the auth flow and answer with the main risk."
- Good synthesis task: "React to the human directly and summarize the tradeoff."
- Bad task: "Perform an exhaustive architectural analysis across the whole codebase."
`.trim();

function formatMessages(messages) {
  if (messages.length === 0) {
    return '*(No earlier context.)*';
  }

  return messages.map((message) => {
    const speaker = message.role === 'human' ? 'Human Operator' : message.agentName;
    return `- ${speaker}: ${message.content}`;
  }).join('\n');
}

function getLatestHumanMessage(conversationHistory) {
  for (let index = conversationHistory.length - 1; index >= 0; index -= 1) {
    if (conversationHistory[index].role === 'human') {
      return { message: conversationHistory[index], index };
    }
  }

  return { message: null, index: -1 };
}

export function buildPlanningMessage(conversationHistory) {
  const { message: latestHumanMessage, index } = getLatestHumanMessage(conversationHistory);
  if (!latestHumanMessage) {
    throw new Error('Cannot build a round plan without a human message.');
  }

  const earlierContext = conversationHistory
    .slice(Math.max(0, index - 12), index);

  return [
    '## Latest Human Message (highest priority)',
    latestHumanMessage.content,
    '',
    '## Earlier Context (secondary)',
    formatMessages(earlierContext),
    '',
    'Build the next visible round for the developer agents.',
    'Remember: the latest human message matters more than anything above it.',
    'Return strict JSON only.',
  ].join('\n');
}

function cleanJsonCandidate(rawText) {
  const trimmed = String(rawText ?? '').trim();
  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fencedMatch ? fencedMatch[1].trim() : trimmed;
  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');

  if (firstBrace === -1 || lastBrace === -1 || lastBrace < firstBrace) {
    throw new Error('Round planner did not return a JSON object.');
  }

  return candidate.slice(firstBrace, lastBrace + 1);
}

export function parseRoundPlan(rawText) {
  const parsed = JSON.parse(cleanJsonCandidate(rawText));
  const plan = ROUND_PLAN_SCHEMA.parse(parsed);
  const seen = new Set();
  const steps = [];

  for (const step of plan.steps) {
    if (seen.has(step.agentId)) continue;

    seen.add(step.agentId);
    steps.push({
      agentId: step.agentId,
      task: step.task.replace(/\s+/g, ' ').trim(),
      requiresCodeEvidence: step.requiresCodeEvidence,
    });
  }

  if (steps.length === 0) {
    throw new Error('Round planner returned no usable steps.');
  }

  return { steps };
}

function looksLikeSocialQuestion(text) {
  return /\b(feel|feeling|morale|doing|holding up|how are you|how's everyone|how is everyone|team mood|stress|burned out)\b/i.test(text);
}

function explicitlyAsksForEveryone(text) {
  return /\b(everyone|everybody|all of you|whole team|team)\b/i.test(text);
}

function looksLikeHistoryQuestion(text) {
  return /\b(history|historical|legacy|used to|why is this|why did we|how did we end up)\b/i.test(text);
}

function looksLikeEstimateQuestion(text) {
  return /\b(how long|estimate|timeline|effort|how much work|ship this|this sprint|take to)\b/i.test(text);
}

function looksLikeTechnicalQuestion(text) {
  return /\b(code|repo|file|function|bug|error|failing|test|auth|database|api|refactor|architecture|security|performance|implementation|flow|middleware|schema|endpoint|service)\b/i.test(text)
    || /[`/][\w.-]+/.test(text);
}

function buildFallbackStep(agentId, task, requiresCodeEvidence) {
  return { agentId, task, requiresCodeEvidence };
}

export function buildFallbackRoundPlan(conversationHistory) {
  const { message: latestHumanMessage } = getLatestHumanMessage(conversationHistory);
  const latestText = latestHumanMessage?.content ?? '';

  if (looksLikeSocialQuestion(latestText)) {
    const agentIds = explicitlyAsksForEveryone(latestText)
      ? AGENT_IDS
      : ['lara', 'jonas', 'nina', 'tom'];

    return {
      steps: agentIds.map((agentId) => buildFallbackStep(
        agentId,
        agentId === 'tom'
          ? 'Answer the human directly about how things feel for you lately and do not look at the code.'
          : 'Answer the human directly from your own perspective and do not look at the code.',
        false
      )),
    };
  }

  if (looksLikeHistoryQuestion(latestText) && looksLikeTechnicalQuestion(latestText)) {
    return {
      steps: [
        buildFallbackStep('tom', 'Share the broad historical context if it still seems relevant.', false),
        buildFallbackStep('sarah', 'Check the relevant code path and answer with the main technical risk.', true),
        buildFallbackStep('kai', 'Ground the discussion in what actually constrains the current implementation.', true),
      ],
    };
  }

  if (looksLikeEstimateQuestion(latestText) || /\b(risk|rollout|dependency|dependencies)\b/i.test(latestText)) {
    return {
      steps: [
        buildFallbackStep('kai', 'Check the relevant area and reduce the work to the real constraint.', looksLikeTechnicalQuestion(latestText)),
        buildFallbackStep('jonas', 'Answer with the rollout risks or hidden dependencies that worry you most.', false),
        buildFallbackStep('lara', 'React with the smallest practical version you think could work.', false),
      ],
    };
  }

  if (looksLikeTechnicalQuestion(latestText)) {
    return {
      steps: [
        buildFallbackStep('sarah', 'Inspect the relevant code and answer with the main technical risk.', true),
        buildFallbackStep('kai', 'Inspect the code and summarize the core constraint in plain terms.', true),
        buildFallbackStep('nina', 'Share the area that feels off to you, even if you are not fully sure yet.', false),
      ],
    };
  }

  return {
    steps: [
      buildFallbackStep('lara', 'Answer the human directly with the broadest practical reaction.', false),
      buildFallbackStep('jonas', 'Answer cautiously with the main concern you think the team should keep in mind.', false),
      buildFallbackStep('nina', 'Answer directly and share any tentative instinct you have.', false),
    ],
  };
}

/**
 * Plan the next round of visible developer replies.
 *
 * @param {Array} conversationHistory
 * @param {object} options
 * @param {AbortSignal} [options.signal]
 * @param {Function} [options.messageCreate]
 * @returns {{ plan: {steps: Array}, usage: object, cost: number, source: string }}
 */
export async function planAgentRound(conversationHistory, { signal, messageCreate } = {}) {
  const userMessage = buildPlanningMessage(conversationHistory);

  try {
    const { content, usage, cost } = await callLLM({
      systemPrompt: ORCHESTRATOR_SYSTEM_PROMPT,
      userMessage,
      model: DEFAULT_MODEL,
      maxTokens: 4096,
      messageCreate,
      signal,
    });

    return {
      plan: parseRoundPlan(content),
      usage,
      cost,
      source: 'llm',
    };
  } catch (error) {
    if (isAbortError(error) || signal?.aborted) {
      throw error;
    }

    logger.warn('Falling back to heuristic plan', { error });

    return {
      plan: buildFallbackRoundPlan(conversationHistory),
      usage: { input_tokens: 0, output_tokens: 0 },
      cost: 0,
      source: 'fallback',
    };
  }
}

export function describeAgentCapabilities() {
  return Object.entries(AGENT_CAPABILITIES).map(([agentId, summary]) => ({
    agentId,
    name: AGENT_IDENTITIES[agentId].name,
    summary,
  }));
}

// ─── Step-by-step planner (one agent at a time) ──────────────────────────────

export const NEXT_STEP_SYSTEM_PROMPT = `
You are the hidden step orchestrator for a dev-team simulator.
You are NOT one of the visible developer agents and you NEVER speak in the chat yourself.
Your only job is to pick the SINGLE next developer who should speak, or declare the discussion done.

## Core Rules
- The latest human message is the primary signal.
- Agents may directly respond to what a teammate just said — agent-to-agent reactions are encouraged.
- Do NOT repick an agent who already spoke this round, unless they were explicitly named by a teammate.
- Return {"done":true} when the discussion is sufficiently covered (typically 2–5 turns).
- Mid-level and junior agents must get realistic tasks for their level. Do not assign deep architecture diagnosis to Andreas or a definitive root-cause verdict to Nina unless the context strongly supports it.

## Agent Roster
- sarah: ${AGENT_CAPABILITIES.sarah}
- kai: ${AGENT_CAPABILITIES.kai}
- tom: ${AGENT_CAPABILITIES.tom}
- lara: ${AGENT_CAPABILITIES.lara}
- jonas: ${AGENT_CAPABILITIES.jonas}
- andreas: ${AGENT_CAPABILITIES.andreas}
- nina: ${AGENT_CAPABILITIES.nina}

## Output Format
Return STRICT JSON only. No markdown. No commentary.
Either: {"done":true}
Or: {"next":{"agentId":"sarah","task":"Check the auth flow and answer with the main risk.","requiresCodeEvidence":true}}
`.trim();

const NEXT_STEP_SCHEMA = z.union([
  z.object({ done: z.literal(true) }),
  z.object({
    next: z.object({
      agentId: z.string().refine((value) => AGENT_IDS.includes(value), {
        message: 'Unknown agentId in next-step decision.',
      }),
      task: z.string().min(8).max(220),
      requiresCodeEvidence: z.boolean(),
    }),
  }),
]);

export function buildNextAgentMessage(conversationHistory, agentsSpeakenThisRound = []) {
  const { message: latestHumanMessage } = getLatestHumanMessage(conversationHistory);
  if (!latestHumanMessage) {
    throw new Error('Cannot build a next-step plan without a human message.');
  }

  const recentContext = conversationHistory.slice(-16);
  const alreadySpoken = agentsSpeakenThisRound.length > 0
    ? `Agents already spoken this round: ${agentsSpeakenThisRound.join(', ')}`
    : 'No agents have spoken this round yet.';

  return [
    '## Latest Human Message (highest priority)',
    latestHumanMessage.content,
    '',
    '## Recent Conversation (last up to 16 messages)',
    formatMessages(recentContext),
    '',
    '## Round Status',
    alreadySpoken,
    '',
    'Pick the single best next agent to speak, or return {"done":true} if the discussion is sufficiently covered.',
    'Return strict JSON only.',
  ].join('\n');
}

export function parseNextAgentDecision(rawText) {
  const parsed = JSON.parse(cleanJsonCandidate(rawText));
  const result = NEXT_STEP_SCHEMA.parse(parsed);

  if ('done' in result) {
    return null;
  }

  const { agentId, task, requiresCodeEvidence } = result.next;
  return {
    agentId,
    task: task.replace(/\s+/g, ' ').trim(),
    requiresCodeEvidence,
  };
}

export function buildFallbackNextStep(conversationHistory, agentsSpeakenThisRound = []) {
  const { steps } = buildFallbackRoundPlan(conversationHistory);
  const spoken = new Set(agentsSpeakenThisRound);

  for (const step of steps) {
    if (!spoken.has(step.agentId)) {
      return step;
    }
  }

  return null;
}

/**
 * Pick the single next agent to speak, or return null if the discussion is done.
 *
 * @param {Array} conversationHistory
 * @param {object} options
 * @param {string[]} [options.agentsSpeakenThisRound]
 * @param {AbortSignal} [options.signal]
 * @param {Function} [options.messageCreate]
 * @returns {{ step: object|null, usage: object, cost: number, source: string }}
 */
export async function planNextAgent(conversationHistory, { agentsSpeakenThisRound = [], signal, messageCreate } = {}) {
  const userMessage = buildNextAgentMessage(conversationHistory, agentsSpeakenThisRound);

  try {
    const { content, usage, cost } = await callLLM({
      systemPrompt: NEXT_STEP_SYSTEM_PROMPT,
      userMessage,
      model: DEFAULT_MODEL,
      maxTokens: 4096,
      messageCreate,
      signal,
    });

    return {
      step: parseNextAgentDecision(content),
      usage,
      cost,
      source: 'llm',
    };
  } catch (error) {
    if (isAbortError(error) || signal?.aborted) {
      throw error;
    }

    logger.warn('Falling back to heuristic next step', { error });

    return {
      step: buildFallbackNextStep(conversationHistory, agentsSpeakenThisRound),
      usage: { input_tokens: 0, output_tokens: 0 },
      cost: 0,
      source: 'fallback',
    };
  }
}
