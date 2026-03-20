/**
 * Unit tests for the LLM client utility functions.
 * Note: We do NOT test actual API calls here — that requires credentials and incurs cost.
 */
import { describe, it, expect } from 'vitest';
import { calculateCost, DEFAULT_MODEL } from '../src/llm/client.js';

describe('calculateCost', () => {
  it('calculates cost correctly for claude-sonnet-4-6', () => {
    // 1M input tokens = $3.00, 1M output tokens = $15.00
    const cost = calculateCost(1_000_000, 0, 'claude-sonnet-4-6');
    expect(cost).toBeCloseTo(3.0, 5);
  });

  it('calculates output cost correctly', () => {
    const cost = calculateCost(0, 1_000_000, 'claude-sonnet-4-6');
    expect(cost).toBeCloseTo(15.0, 5);
  });

  it('calculates combined cost correctly', () => {
    // 10K input + 1K output for sonnet
    const cost = calculateCost(10_000, 1_000, 'claude-sonnet-4-6');
    const expected = (10_000 * 3.0 + 1_000 * 15.0) / 1_000_000;
    expect(cost).toBeCloseTo(expected, 8);
  });

  it('uses default model pricing when model is unknown', () => {
    const costDefault = calculateCost(10_000, 1_000, DEFAULT_MODEL);
    const costUnknown = calculateCost(10_000, 1_000, 'unknown-model');
    expect(costDefault).toBeCloseTo(costUnknown, 8);
  });

  it('returns 0 for zero tokens', () => {
    expect(calculateCost(0, 0)).toBe(0);
  });

  it('calculates haiku pricing correctly', () => {
    // $1.00/M input, $5.00/M output
    const cost = calculateCost(1_000_000, 1_000_000, 'claude-haiku-4-5');
    expect(cost).toBeCloseTo(6.0, 5);
  });

  it('calculates opus pricing correctly', () => {
    // $5.00/M input, $25.00/M output
    const cost = calculateCost(1_000_000, 0, 'claude-opus-4-6');
    expect(cost).toBeCloseTo(5.0, 5);
  });
});

describe('DEFAULT_MODEL', () => {
  it('is defined and is a non-empty string', () => {
    expect(DEFAULT_MODEL).toBeTruthy();
    expect(typeof DEFAULT_MODEL).toBe('string');
  });
});
