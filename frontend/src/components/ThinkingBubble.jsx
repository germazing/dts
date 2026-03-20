/**
 * Animated "thinking" indicator shown while an agent is generating a response.
 */
import React from 'react';
import { getAgent } from '../config/agents.js';

export function ThinkingBubble({ agentId }) {
  const agent = getAgent(agentId);

  return (
    <div className="flex items-end gap-2.5 message-in">
      {/* Avatar */}
      <div
        className="w-8 h-8 rounded-full flex items-center justify-center text-white font-bold text-sm flex-shrink-0"
        style={{ backgroundColor: agent.color }}
      >
        {agent.avatar}
      </div>

      {/* Bubble */}
      <div className="flex flex-col gap-1 max-w-[80%]">
        <div className="flex items-center gap-1.5 mb-0.5">
          <span className="text-xs font-semibold" style={{ color: agent.color }}>
            {agent.name}
          </span>
          <span className="text-xs text-default-400">{agent.role}</span>
        </div>

        <div
          className="px-4 py-3 rounded-2xl rounded-bl-sm"
          style={{
            backgroundColor: agent.bgColor,
            border: `1px solid ${agent.borderColor}`,
          }}
        >
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-default-400 mr-1">thinking</span>
            <span
              className="thinking-dot w-1.5 h-1.5 rounded-full"
              style={{ backgroundColor: agent.color }}
            />
            <span
              className="thinking-dot w-1.5 h-1.5 rounded-full"
              style={{ backgroundColor: agent.color }}
            />
            <span
              className="thinking-dot w-1.5 h-1.5 rounded-full"
              style={{ backgroundColor: agent.color }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
