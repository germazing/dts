/**
 * Left sidebar showing all 7 team members with their status.
 */
import React from 'react';
import { Chip, Tooltip } from '@heroui/react';
import { AGENT_ORDER, getAgent } from '../config/agents.js';

export function AgentPanel({ thinkingAgents = new Set(), activeAgents = new Set() }) {
  return (
    <div className="flex flex-col gap-1 p-3 h-full overflow-y-auto">
      <p className="text-xs font-semibold uppercase tracking-widest text-default-400 mb-2 px-1">
        Team
      </p>
      {AGENT_ORDER.map((agentId) => {
        const agent = getAgent(agentId);
        const isThinking = thinkingAgents.has(agentId);
        const hasSpoken = activeAgents.has(agentId);

        return (
          <Tooltip
            key={agentId}
            content={
              <div className="max-w-[200px] p-1">
                <p className="font-semibold text-sm">{agent.name}</p>
                <p className="text-xs text-default-400">{agent.role}</p>
                <p className="text-xs mt-1 text-default-500">{agent.description}</p>
              </div>
            }
            placement="right"
            delay={300}
          >
            <div
              className={`
                flex items-center gap-2.5 px-2.5 py-2 rounded-xl cursor-default
                transition-all duration-200
                ${isThinking ? 'bg-opacity-20 scale-[1.02]' : 'hover:bg-default-100'}
              `}
              style={isThinking ? { backgroundColor: agent.bgColor } : {}}
            >
              {/* Avatar */}
              <div
                className="w-8 h-8 rounded-full flex items-center justify-center text-white font-bold text-sm flex-shrink-0 relative"
                style={{ backgroundColor: agent.color }}
              >
                {agent.avatar}
                {isThinking && (
                  <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-warning border-2 border-background animate-pulse" />
                )}
              </div>

              {/* Name + role */}
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-sm font-medium text-foreground truncate">
                    {agent.name}
                  </span>
                  <span className="text-xs">{agent.emoji}</span>
                </div>
                <p className="text-xs text-default-400 truncate">{agent.role}</p>
              </div>

              {/* Status indicator */}
              <div className="flex-shrink-0">
                {isThinking ? (
                  <Chip size="sm" color="warning" variant="dot" className="text-xs">
                    thinking
                  </Chip>
                ) : hasSpoken ? (
                  <div className="w-2 h-2 rounded-full bg-success opacity-70" />
                ) : (
                  <div className="w-2 h-2 rounded-full bg-default-300 opacity-40" />
                )}
              </div>
            </div>
          </Tooltip>
        );
      })}
    </div>
  );
}
