/**
 * Per-agent persistent memory system.
 * Memories are stored as JSON files in data/memory/{agentId}.json
 * They grow over time via <memory> tags embedded in LLM responses.
 */

import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MEMORY_DIR = path.join(__dirname, '..', '..', 'data', 'memory');
export const MAX_MEMORIES = 20;
export const MAX_MEMORY_CHARS = 160;

const FIRST_PERSON_RE = /^(i\b|i'm\b|i’m\b|i've\b|i’ve\b|i'll\b|i’ll\b)/i;
const REFLECTIVE_RE = /\b(i should|i shouldn't|i should not|i need to|i tend to|i work better|i learn(?:ed)? to|i get|i become|i default|i over-index|i assume|i trust|i speak up|i slow down|i ask for help)\b/i;
const CAUSAL_RE = /\b(when|if|because|instead of|so that)\b/i;
const FACT_REPORT_RE = /^(i confirmed|i checked|i found|i verified|i flagged)\b/i;
const FILE_OR_CODE_RE = /(?:^|[\s(])(?:[\w.-]+\/)+[\w.-]+|(?:^|[\s(])[\w.-]+\.(?:js|ts|jsx|tsx|py|rb|go|rs|java|md|json|ya?ml|toml)\b/;
const DATE_RE = /\b\d{4}-\d{2}-\d{2}\b|\b(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+\d{1,2}(?:,\s*\d{4})?\b/i;
const LINE_REF_RE = /\bline\s+\d+\b|#L\d+(?:C\d+)?\b/i;
const LIST_RE = /^\s*(?:[-*]|\d+[.)])\s/;
const ENUMERATION_RE = /\(\d+\)|\b\d+[.)]\s/;
const MULTI_SENTENCE_RE = /[.!?].+\S/;

async function ensureMemoryDir() {
  await fs.mkdir(MEMORY_DIR, { recursive: true });
}

export function normalizeMemoryContent(content) {
  return typeof content === 'string'
    ? content.replace(/\s+/g, ' ').trim()
    : '';
}

export function prepareMemoryForStorage(content, existingMemories = []) {
  if (typeof content !== 'string') return null;
  if (!content.trim()) return null;
  if (/\r?\n/.test(content)) return null;
  if (LIST_RE.test(content)) return null;

  const normalized = normalizeMemoryContent(content);

  if (!normalized) return null;
  if (normalized.length > MAX_MEMORY_CHARS) return null;
  if (!FIRST_PERSON_RE.test(normalized)) return null;
  if (FACT_REPORT_RE.test(normalized)) return null;
  if (!(REFLECTIVE_RE.test(normalized) || CAUSAL_RE.test(normalized))) return null;
  if (FILE_OR_CODE_RE.test(normalized)) return null;
  if (DATE_RE.test(normalized)) return null;
  if (LINE_REF_RE.test(normalized)) return null;
  if (ENUMERATION_RE.test(normalized)) return null;
  if (MULTI_SENTENCE_RE.test(normalized)) return null;

  const lastMemory = existingMemories.at(-1)?.content;
  if (lastMemory && normalizeMemoryContent(lastMemory).toLowerCase() === normalized.toLowerCase()) {
    return null;
  }

  return normalized;
}

/**
 * Load all memories for a given agent.
 * Returns [] if no memory file exists yet.
 */
export async function loadMemory(agentId) {
  await ensureMemoryDir();
  const filePath = path.join(MEMORY_DIR, `${agentId}.json`);
  try {
    const raw = await fs.readFile(filePath, 'utf-8');
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

/**
 * Overwrite the memory file for an agent.
 */
export async function saveMemory(agentId, memories) {
  await ensureMemoryDir();
  const filePath = path.join(MEMORY_DIR, `${agentId}.json`);
  await fs.writeFile(filePath, JSON.stringify(memories, null, 2), 'utf-8');
}

/**
 * Append a new memory entry, capping at MAX_MEMORIES.
 * Returns the updated memory array.
 */
/**
 * Append a new memory entry.
 * If adding pushes past MAX_MEMORIES and a `compact` callback is provided,
 * calls compact(memories) to distill them down. Falls back to trimming oldest.
 *
 * @param {string} agentId
 * @param {string} content
 * @param {{ compact?: (memories: Array) => Promise<Array> }} [options]
 */
export async function addMemory(agentId, content, { compact } = {}) {
  const memories = await loadMemory(agentId);
  const normalized = prepareMemoryForStorage(content, memories);
  if (!normalized) {
    return memories;
  }

  const entry = {
    id: `mem_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    content: normalized,
    timestamp: new Date().toISOString(),
  };
  memories.push(entry);

  if (memories.length > MAX_MEMORIES) {
    if (compact) {
      const compacted = await compact(memories);
      await saveMemory(agentId, compacted);
      return compacted;
    }
    const trimmed = memories.slice(-MAX_MEMORIES);
    await saveMemory(agentId, trimmed);
    return trimmed;
  }

  await saveMemory(agentId, memories);
  return memories;
}

// ─── Memory compaction helpers ────────────────────────────────────────────────

export const COMPACTION_SYSTEM_PROMPT = `
You are reviewing your long-term personal memories from past team discussions.
Your task is to compact them: distill, merge, and abstract them into a smaller set of higher-value insights.

Rules:
- Target roughly half the number of input memories
- Merge similar or overlapping memories into one more general insight
- Drop memories that are too narrow, too specific, or no longer useful
- Each output memory must be one sentence, first-person ("I should", "I tend to", "I work better when", etc.), max 160 characters
- No file names, dates, function names, or implementation details
- Abstract patterns, not specific events

Output ONLY a JSON array of strings. No explanation. No other text.
Example: ["I work better when I name the real constraint early.", "I should push for evidence when someone sounds certain but has not checked."]
`.trim();

export function buildCompactionMessage(memories) {
  const list = memories.map((m, i) => `${i + 1}. ${m.content}`).join('\n');
  const target = Math.floor(memories.length / 2);
  return [
    `## Your Accumulated Memories (${memories.length} total)`,
    list,
    '',
    `Distill these into roughly ${target} high-value memories.`,
    'Output a JSON array of strings only.',
  ].join('\n');
}

export function parseCompactedMemories(rawText) {
  try {
    const match = String(rawText ?? '').match(/\[[\s\S]*?\]/);
    if (!match) return [];
    const parsed = JSON.parse(match[0]);
    if (!Array.isArray(parsed)) return [];

    const now = new Date().toISOString();
    return parsed
      .filter((item) => typeof item === 'string')
      .map((content) => normalizeMemoryContent(content))
      .filter((content) => content && content.length <= MAX_MEMORY_CHARS)
      .map((content, i) => ({
        id: `mem_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 6)}`,
        content,
        timestamp: now,
        compacted: true,
      }));
  } catch {
    return [];
  }
}

/**
 * Format loaded memories into a prompt-ready string.
 */
export function formatMemoriesForPrompt(memories) {
  if (!memories || memories.length === 0) {
    return 'No long-term memories yet - this is a fresh context.';
  }
  return memories
    .map((m) => normalizeMemoryContent(m.content))
    .filter(Boolean)
    .map((content) => `- ${content}`)
    .join('\n');
}

/**
 * Extract memory content from a <memory>...</memory> tag in an LLM response.
 * Returns null if no tag found.
 */
export function extractMemoryFromResponse(response) {
  const match = response.match(/<memory>([\s\S]*?)<\/memory>/i);
  return match ? match[1].trim() : null;
}

/**
 * Remove <memory>...</memory> tags from a response string for display.
 */
export function stripMemoryTag(response) {
  return response.replace(/<memory>[\s\S]*?<\/memory>/gi, '').trim();
}
