/**
 * ConversationOrchestrator — manages the full multi-agent discussion lifecycle.
 *
 * Responsibilities:
 * - Maintains shared conversation state (history, cost, repo context)
 * - Coordinates sequential agent turns (no race conditions)
 * - Injects human messages naturally into the discussion
 * - Emits events via callbacks (onThinking, onMessage, onError, onCostUpdate, onToolActivity)
 */

import { runAgent } from '../agents/runner.js';
import { createAbortError, isAbortError } from '../llm/client.js';
import { logger as rootLogger } from '../logging/logger.js';
import { planNextAgent } from './planner.js';

const logger = rootLogger.child('Orchestrator');
const MAX_TURNS_PER_ROUND = 7;

export class ConversationOrchestrator {
  constructor({
    onThinking,
    onMessage,
    onError,
    onCostUpdate,
    onToolActivity,
    onInterrupt,
    onRoundComplete,
  }) {
    this.conversationHistory = [];
    this.repoTools = null;
    this.totalCost = 0;
    this.totalTokens = { input: 0, output: 0 };
    this.isRunning = false;
    this._roundRequested = false;
    this._roundLoopPromise = null;
    this._activeAbortController = null;
    this._currentAgentId = null;

    // Event callbacks
    this.onThinking = onThinking ?? (() => {});
    this.onMessage = onMessage ?? (() => {});
    this.onError = onError ?? (() => {});
    this.onCostUpdate = onCostUpdate ?? (() => {});
    this.onToolActivity = onToolActivity ?? (() => {});
    this.onInterrupt = onInterrupt ?? (() => {});
    this.onRoundComplete = onRoundComplete ?? (() => {});
  }

  /** Set the repo tool session for on-demand analysis */
  setRepoTools(repoTools) {
    this.repoTools = repoTools;
  }

  /** Add a human message and start the agent round */
  async handleHumanInput(content) {
    const msg = this._createMessage({ role: 'human', agentId: 'human', agentName: 'You', content });
    this.conversationHistory.push(msg);
    this.onMessage(msg);

    this._roundRequested = true;

    if (this.isRunning && this._activeAbortController && !this._activeAbortController.signal.aborted) {
      this.onInterrupt(this._currentAgentId);
      this._activeAbortController.abort(createAbortError('Interrupted by human operator.'));
    }

    await this._ensureRoundLoop();
  }

  async _ensureRoundLoop() {
    if (this._roundLoopPromise) {
      return this._roundLoopPromise;
    }

    this._roundLoopPromise = (async () => {
      try {
        while (this._roundRequested) {
          this._roundRequested = false;
          await this._runAgentRound();
        }
      } finally {
        this._roundLoopPromise = null;
      }
    })();

    await this._roundLoopPromise;
    this.onRoundComplete();
  }

  /** Accumulate cost/token usage and emit a cost update */
  _trackCost(cost, usage) {
    this.totalCost += cost;
    this.totalTokens.input += usage.input_tokens;
    this.totalTokens.output += usage.output_tokens;
    this.onCostUpdate({
      totalCost: this.totalCost,
      totalTokens: { ...this.totalTokens },
    });
  }

  /** Run the planner step-by-step: after each agent speaks, re-plan who goes next */
  async _runAgentRound() {
    this.isRunning = true;
    this._activeAbortController = new globalThis.AbortController();
    const { signal } = this._activeAbortController;
    const agentsSpeakenThisRound = [];

    logger.info('Round started', { historyLength: this.conversationHistory.length });

    try {
      for (let turn = 0; turn < MAX_TURNS_PER_ROUND; turn++) {
        if (signal.aborted) return;

        const { step, usage: plannerUsage, cost: plannerCost, source: plannerSource } = await planNextAgent(
          this.conversationHistory,
          { agentsSpeakenThisRound, signal },
        );

        if (signal.aborted) return;

        if (plannerCost > 0 || plannerUsage.input_tokens > 0 || plannerUsage.output_tokens > 0) {
          this._trackCost(plannerCost, plannerUsage);
        }

        if (!step) {
          logger.info('Planner → done', { source: plannerSource, turn, agents: agentsSpeakenThisRound });
          break;
        }

        logger.info(`Planner → ${step.agentId}: "${step.task}"`, {
          source: plannerSource,
          turn,
          alreadySpoken: agentsSpeakenThisRound,
        });

        const agentId = step.agentId;
        this._currentAgentId = agentId;
        this.onThinking(agentId);

        try {
          const result = await runAgent(
            agentId,
            this.conversationHistory,
            {
              repoTools: this.repoTools,
              assignment: step,
              onToolActivity: (event) => this.onToolActivity(event),
              signal,
            },
          );

          if (signal.aborted) return;

          const msg = this._createMessage({
            role: 'agent',
            agentId: result.agentId,
            agentName: result.agentName,
            content: result.content,
            usage: result.usage,
            cost: result.cost,
          });

          this.conversationHistory.push(msg);
          this.onMessage(msg);
          this._trackCost(result.cost, result.usage);
          agentsSpeakenThisRound.push(agentId);
        } catch (error) {
          if (isAbortError(error) || signal.aborted) {
            return;
          }

          const errorMsg = error?.message ?? 'Unknown error';
          logger.error(`Agent ${agentId} failed`, { agentId, error });
          this.onError(agentId, errorMsg);
        } finally {
          if (this._currentAgentId === agentId) {
            this._currentAgentId = null;
          }
        }
      }
    } finally {
      this.isRunning = false;
      this._currentAgentId = null;
      this._activeAbortController = null;
    }
  }

  /** Reset all conversation state (keeps repo context) */
  reset() {
    this.conversationHistory = [];
    this.totalCost = 0;
    this.totalTokens = { input: 0, output: 0 };
    this._roundRequested = false;
    this._currentAgentId = null;
    this._activeAbortController?.abort(createAbortError('Conversation reset.'));
    this.isRunning = false;
  }

  getHistory() {
    return this.conversationHistory;
  }

  getCosts() {
    return { totalCost: this.totalCost, totalTokens: { ...this.totalTokens } };
  }

  async dispose() {
    this._roundRequested = false;
    this._activeAbortController?.abort(createAbortError('Conversation disposed.'));
    await this._roundLoopPromise?.catch(() => {});
    await this.repoTools?.close?.();
    this.repoTools = null;
  }

  _createMessage({ role, agentId, agentName, content, usage, cost }) {
    return {
      id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      role,
      agentId,
      agentName,
      content,
      usage: usage ?? null,
      cost: cost ?? null,
      timestamp: new Date().toISOString(),
    };
  }
}
