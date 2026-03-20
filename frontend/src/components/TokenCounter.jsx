/**
 * Displays cumulative token cost for the current session.
 */
import React from 'react';
import { Tooltip } from '@heroui/react';

function formatCost(usd) {
  if (usd < 0.001) return '$0.00';
  if (usd < 0.01) return `$${usd.toFixed(4)}`;
  if (usd < 1) return `$${usd.toFixed(3)}`;
  return `$${usd.toFixed(2)}`;
}

function formatTokens(n) {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return `${n}`;
}

export function TokenCounter({ totalCost = 0, totalTokens = { input: 0, output: 0 } }) {
  const inputT = totalTokens?.input ?? 0;
  const outputT = totalTokens?.output ?? 0;

  return (
    <Tooltip
      content={
        <div className="text-xs p-1 space-y-1">
          <div className="font-semibold mb-1">Session Token Usage</div>
          <div className="flex justify-between gap-6">
            <span className="text-default-400">Input tokens</span>
            <span>{formatTokens(inputT)}</span>
          </div>
          <div className="flex justify-between gap-6">
            <span className="text-default-400">Output tokens</span>
            <span>{formatTokens(outputT)}</span>
          </div>
          <div className="flex justify-between gap-6 border-t border-default-200 pt-1 mt-1">
            <span className="text-default-400">Total tokens</span>
            <span>{formatTokens(inputT + outputT)}</span>
          </div>
          <div className="text-default-400 text-xs mt-1">
            Pricing: claude-sonnet-4-6
          </div>
        </div>
      }
      placement="bottom-end"
    >
      <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-default-100 hover:bg-default-200 cursor-default transition-colors">
        <div className="w-2 h-2 rounded-full bg-success animate-pulse" />
        <span className="text-xs font-medium text-default-600">
          {formatCost(totalCost)}
        </span>
        <span className="text-xs text-default-400">
          {formatTokens(inputT + outputT)} tokens
        </span>
      </div>
    </Tooltip>
  );
}
