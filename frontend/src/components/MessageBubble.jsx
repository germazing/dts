/**
 * A single message bubble in the chat window.
 * Handles both human and agent messages with distinct styling.
 */
import React from 'react';
import { getAgent } from '../config/agents.js';

function formatTimestamp(iso) {
  const d = new Date(iso);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

/** Render message text with basic inline code support */
function MessageText({ content }) {
  // Split on `code` blocks and render them distinctly
  const parts = content.split(/(`[^`]+`)/g);
  return (
    <>
      {parts.map((part, i) => {
        if (part.startsWith('`') && part.endsWith('`')) {
          return (
            <code
              key={i}
              className="font-mono text-[0.82em] bg-white/10 dark:bg-white/10 light:bg-black/10 px-1.5 py-0.5 rounded"
            >
              {part.slice(1, -1)}
            </code>
          );
        }
        return <span key={i}>{part}</span>;
      })}
    </>
  );
}

export function MessageBubble({ message }) {
  const isHuman = message.role === 'human';
  const isSystem = message.role === 'system';

  if (isHuman) {
    return (
      <div className="flex justify-end message-in">
        <div className="max-w-[75%] flex flex-col items-end gap-1">
          <div className="flex items-center gap-2 mb-0.5">
            <span className="text-xs text-default-400">{formatTimestamp(message.timestamp)}</span>
            <span className="text-xs font-semibold text-primary">You</span>
          </div>
          <div className="px-4 py-3 rounded-2xl rounded-br-sm bg-primary text-primary-foreground">
            <p className="text-sm leading-relaxed whitespace-pre-wrap">{message.content}</p>
          </div>
        </div>

        {/* Human avatar */}
        <div className="w-8 h-8 rounded-full flex items-center justify-center bg-primary text-primary-foreground font-bold text-sm ml-2.5 flex-shrink-0 self-end">
          👤
        </div>
      </div>
    );
  }

  if (isSystem) {
    const agent = message.agentId ? getAgent(message.agentId) : null;

    return (
      <div className="flex justify-center message-in">
        <div
          className={`max-w-[85%] rounded-2xl border px-4 py-2.5 ${
            message.isError
              ? 'bg-danger-50 border-danger-200 text-danger-700 dark:bg-danger-950/30 dark:border-danger-800 dark:text-danger-200'
              : 'bg-default-100 border-default-200 text-default-700 dark:bg-content2/70 dark:border-default-100 dark:text-default-300'
          }`}
        >
          <div className="flex items-center gap-2 text-[11px] uppercase tracking-[0.16em] mb-1">
            <span>{message.isTool ? 'Tool Activity' : 'System'}</span>
            {agent && (
              <span style={{ color: agent.color }}>
                {agent.name}
              </span>
            )}
            {message.toolName && (
              <code className="font-mono normal-case tracking-normal bg-black/5 dark:bg-white/10 px-1.5 py-0.5 rounded">
                {message.toolName}
              </code>
            )}
            <span className="text-default-400 normal-case tracking-normal ml-auto">
              {formatTimestamp(message.timestamp)}
            </span>
          </div>

          <p className="text-sm leading-relaxed whitespace-pre-wrap">
            <MessageText content={message.content} />
          </p>
        </div>
      </div>
    );
  }

  // Agent message
  const agent = getAgent(message.agentId);

  return (
    <div className="flex items-end gap-2.5 message-in">
      {/* Avatar */}
      <div
        className="w-8 h-8 rounded-full flex items-center justify-center text-white font-bold text-sm flex-shrink-0"
        style={{ backgroundColor: agent.color }}
      >
        {agent.avatar}
      </div>

      {/* Content */}
      <div className="flex flex-col gap-1 max-w-[80%]">
        <div className="flex items-center gap-1.5 mb-0.5">
          <span className="text-xs font-semibold" style={{ color: agent.color }}>
            {agent.name}
          </span>
          <span className="text-xs text-default-400">{agent.role}</span>
          <span className="text-xs text-default-400 ml-auto">{formatTimestamp(message.timestamp)}</span>
        </div>

        <div
          className="px-4 py-3 rounded-2xl rounded-bl-sm agent-message"
          style={{
            backgroundColor: agent.bgColor,
            border: `1px solid ${agent.borderColor}`,
          }}
        >
          <p className="text-sm leading-relaxed text-foreground whitespace-pre-wrap">
            <MessageText content={message.content} />
          </p>
        </div>

        {/* Cost badge (subtle) */}
        {message.cost != null && message.cost > 0 && (
          <span className="text-xs text-default-300 self-start ml-1">
            ${message.cost.toFixed(4)}
          </span>
        )}
      </div>
    </div>
  );
}
