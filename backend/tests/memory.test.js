/**
 * Unit tests for the agent memory system.
 */
import { describe, it, expect } from 'vitest';

import { vi } from 'vitest';
import {
  extractMemoryFromResponse,
  stripMemoryTag,
  formatMemoriesForPrompt,
  normalizeMemoryContent,
  prepareMemoryForStorage,
  buildCompactionMessage,
  parseCompactedMemories,
  MAX_MEMORY_CHARS,
  MAX_MEMORIES,
} from '../src/agents/memory.js';

describe('extractMemoryFromResponse', () => {
  it('extracts content from a <memory> tag', () => {
    const response = 'Some text. <memory>Team decided to use Redis on 2026-03-17</memory>';
    expect(extractMemoryFromResponse(response)).toBe('Team decided to use Redis on 2026-03-17');
  });

  it('returns null if no <memory> tag present', () => {
    const response = 'Just a normal response with no memory tag.';
    expect(extractMemoryFromResponse(response)).toBeNull();
  });

  it('handles multiline memory content', () => {
    const response = 'Text. <memory>Line 1\nLine 2\nLine 3</memory>';
    expect(extractMemoryFromResponse(response)).toBe('Line 1\nLine 2\nLine 3');
  });

  it('handles empty memory tags gracefully', () => {
    const response = 'Text <memory></memory>';
    expect(extractMemoryFromResponse(response)).toBe('');
  });
});

describe('stripMemoryTag', () => {
  it('removes the <memory> tag from the response', () => {
    const response = 'Important insight. <memory>Remember this</memory>';
    expect(stripMemoryTag(response)).toBe('Important insight.');
  });

  it('leaves responses without <memory> tags unchanged', () => {
    const response = 'This is fine.';
    expect(stripMemoryTag(response)).toBe('This is fine.');
  });

  it('removes multiple <memory> tags if present', () => {
    const response = 'A <memory>first</memory> and B <memory>second</memory>';
    expect(stripMemoryTag(response)).toBe('A  and B');
  });
});

describe('formatMemoriesForPrompt', () => {
  it('returns a default message for empty memories', () => {
    const result = formatMemoriesForPrompt([]);
    expect(result).toContain('No long-term memories');
  });

  it('returns a default message for null', () => {
    const result = formatMemoriesForPrompt(null);
    expect(result).toContain('No long-term memories');
  });

  it('formats memories with timestamps', () => {
    const memories = [
      { id: '1', content: 'Team uses Redis', timestamp: '2026-03-17T10:00:00Z' },
      { id: '2', content: 'Auth is JWT-based', timestamp: '2026-03-16T09:00:00Z' },
    ];
    const result = formatMemoriesForPrompt(memories);
    expect(result).toContain('- Team uses Redis');
    expect(result).toContain('- Auth is JWT-based');
    expect(result).not.toContain('2026-03-17');
    expect(result).not.toContain('2026-03-16');
  });

  it('handles memories with missing timestamps gracefully', () => {
    const memories = [{ id: '1', content: 'Some note', timestamp: undefined }];
    const result = formatMemoriesForPrompt(memories);
    expect(result).toContain('- Some note');
    expect(result).not.toContain('unknown');
  });
});

describe('normalizeMemoryContent', () => {
  it('collapses repeated whitespace', () => {
    expect(normalizeMemoryContent('  I should   slow down\twhen reviewing.  ')).toBe(
      'I should slow down when reviewing.'
    );
  });
});

describe('prepareMemoryForStorage', () => {
  it('accepts a concise reflective memory', () => {
    const memory = prepareMemoryForStorage(
      'I should verify integration wiring before trusting a passing test.'
    );
    expect(memory).toBe('I should verify integration wiring before trusting a passing test.');
  });

  it('rejects factual bug-report style memories', () => {
    const memory = prepareMemoryForStorage(
      'parse.worker.ts passed undefined deps on 2026-03-17 and Sarah flagged it.'
    );
    expect(memory).toBeNull();
  });

  it('rejects multiline memories', () => {
    const memory = prepareMemoryForStorage(
      'I should speak up sooner when I see a risk.\nI keep waiting too long.'
    );
    expect(memory).toBeNull();
  });

  it('rejects over-limit memories', () => {
    const tooLong = `I should ${'say less and reflect more '.repeat(8)}`.slice(0, MAX_MEMORY_CHARS + 5);
    expect(prepareMemoryForStorage(tooLong)).toBeNull();
  });

  it(`rejects over-${MAX_MEMORIES} entries via addMemory`, async () => {
    // addMemory calls loadMemory (fs), so we test the compact callback path
    // by building a fake "already at capacity" scenario via the compact param
    const { addMemory } = await import('../src/agents/memory.js');

    const compactMock = vi.fn().mockResolvedValue([
      { id: 'c1', content: 'I should stay direct when under pressure.', timestamp: new Date().toISOString(), compacted: true },
    ]);

    // Build a memory file with MAX_MEMORIES entries first
    const { saveMemory } = await import('../src/agents/memory.js');
    const full = Array.from({ length: MAX_MEMORIES }, (_, i) => ({
      id: `m${i}`,
      content: `I tend to over-explain when I am not sure about item ${i + 1}.`,
      timestamp: new Date().toISOString(),
    }));
    await saveMemory('__test_compact__', full);

    const result = await addMemory(
      '__test_compact__',
      'I should ask for clarification before diving deep into a problem.',
      { compact: compactMock },
    );

    expect(compactMock).toHaveBeenCalledOnce();
    expect(result).toHaveLength(1);
    expect(result[0].compacted).toBe(true);

    // cleanup
    const { saveMemory: save } = await import('../src/agents/memory.js');
    await save('__test_compact__', []);
  });

  it('rejects duplicates of the most recent memory', () => {
    const existing = [
      {
        id: '1',
        content: 'I should verify integration wiring before trusting a passing test.',
        timestamp: '2026-03-17T10:00:00Z',
      },
    ];
    expect(
      prepareMemoryForStorage(
        ' I should   verify integration wiring before trusting a passing test. ',
        existing
      )
    ).toBeNull();
  });
});

describe('buildCompactionMessage', () => {
  it('includes the memory count and targets half', () => {
    const memories = [
      { id: '1', content: 'I should push for evidence sooner.', timestamp: '' },
      { id: '2', content: 'I work better when I name the constraint early.', timestamp: '' },
      { id: '3', content: 'I tend to over-explain under pressure.', timestamp: '' },
      { id: '4', content: 'I should ask questions before diving deep.', timestamp: '' },
    ];
    const msg = buildCompactionMessage(memories);
    expect(msg).toContain('4 total');
    expect(msg).toContain('Distill these into roughly 2');
    expect(msg).toContain('I should push for evidence sooner.');
  });
});

describe('parseCompactedMemories', () => {
  it('parses a valid JSON array into memory entries', () => {
    const raw = '["I work better when I name the constraint early.", "I should push back when timelines feel unrealistic."]';
    const result = parseCompactedMemories(raw);
    expect(result).toHaveLength(2);
    expect(result[0].content).toBe('I work better when I name the constraint early.');
    expect(result[0].compacted).toBe(true);
    expect(result[0].id).toBeTruthy();
  });

  it('extracts JSON array even when surrounded by text', () => {
    const raw = 'Here are the compacted memories: ["I should ask before diving deep."] Done.';
    const result = parseCompactedMemories(raw);
    expect(result).toHaveLength(1);
  });

  it('returns [] for invalid JSON', () => {
    expect(parseCompactedMemories('not json')).toEqual([]);
    expect(parseCompactedMemories('')).toEqual([]);
    expect(parseCompactedMemories(null)).toEqual([]);
  });

  it('drops entries exceeding MAX_MEMORY_CHARS', () => {
    const tooLong = 'I '.padEnd(MAX_MEMORY_CHARS + 10, 'x');
    const raw = JSON.stringify(['I should stay direct.', tooLong]);
    const result = parseCompactedMemories(raw);
    expect(result).toHaveLength(1);
    expect(result[0].content).toBe('I should stay direct.');
  });
});
