# Dev Team Simulator — Implementation Plan

## Goal
Build a production-quality multi-agent Dev Team Simulator with 7 distinct AI personas,
codebase-aware group chat, persistent agent memory, and a modern React UI.

## Architecture Overview

```
Human Operator
     │
     ▼
React Frontend (HeroUI)
     │  WebSocket
     ▼
Express + ws Server (Node.js v24+)
     │
     ├── ConversationOrchestrator
     │     └── Sequential agent turn-taking
     │           └── AgentRunner (per-agent prompt + LLM call)
     │                 ├── identities.js  (fixed persona)
     │                 ├── memory.js      (persistent per-agent JSON)
     │                 └── llm/client.js  (Anthropic + retries)
     │
     └── CodebaseAnalyzer
           ├── fileWalker (tree + key files)
           └── contextBuilder (formats for LLM)
```

## Phases

### Phase 1: Scaffolding + Skeleton (✅)
- [x] Project directory structure
- [x] backend/package.json, frontend/package.json
- [x] Mock agent responses to verify end-to-end WebSocket flow
- [x] Basic React UI shell

### Phase 2: Agent System (✅)
- [x] All 7 agent identity definitions (identities.js)
- [x] Agent runner with prompt construction (runner.js)
- [x] Per-agent memory system (memory.js — JSON files)
- [x] LLM client with retry logic (client.js)

### Phase 3: Codebase Analysis (✅)
- [x] Directory walker (respects .gitignore patterns)
- [x] Key file reader (package.json, README, entry points)
- [x] Context builder (truncates to fit LLM window)

### Phase 4: Orchestration (✅)
- [x] Sequential turn-taking (Sarah → Kai → Tom → Lara → Jonas → Andreas → Nina)
- [x] Shared conversation state with no race conditions
- [x] Human message injection mid-round
- [x] Cost tracking

### Phase 5: Frontend Polish (✅)
- [x] Distinct agent identities (color, avatar, name)
- [x] Thinking/loading indicator per agent
- [x] Token cost counter ($ cumulative)
- [x] Dark/light mode toggle
- [x] Agent sidebar panel

### Phase 6: Robustness + Docs (✅)
- [x] ESLint: both backend and frontend
- [x] Unit tests: memory, codebase, llm client
- [x] DECISIONS.md
- [x] README.md
- [x] DIARY.md entry

## Key Technical Decisions

| Decision | Choice | Rationale |
|---|---|---|
| Runtime | Node.js v24+ ESM | Required by constraints |
| Backend framework | Express + ws | Simple, proven, no over-engineering |
| LLM Provider | Anthropic Claude | Best instruction-following, persona fidelity |
| Primary model | claude-sonnet-4-6 | Best quality/cost balance |
| Agent memory | JSON files (data/memory/) | Simple, debuggable, no DB needed |
| Codebase context | Pre-loaded key files | Simpler than RAG for MVP |
| Multi-agent protocol | Sequential turns | No race conditions, natural discussion |
| Frontend | React + Vite + HeroUI | Modern, fast, great components |
| Tests | Vitest | Native ESM support |
| Real-time | WebSocket | Bidirectional, good for thinking indicators |

## Agent Turn Order
1. Sarah (domain expert, technically strongest — speaks first)
2. Kai (pragmatic, focused)
3. Tom (legacy knowledge, superficial input)
4. Lara (enthusiastic, sometimes overreaches)
5. Jonas (risk-averse, flags concerns)
6. Andreas (friendly but gaps)
7. Nina (talented but underconfident, speaks last)

Each agent sees all previous agents' responses in the current round.

## WebSocket Protocol

### Client → Server
```json
{ "type": "init", "repoPath": "/path/to/repo" }
{ "type": "message", "content": "Can we add auth?" }
{ "type": "reset" }
```

### Server → Client
```json
{ "type": "repo_loading" }
{ "type": "repo_loaded", "repoPath": "...", "fileCount": 42 }
{ "type": "thinking", "agentId": "sarah" }
{ "type": "message", "message": { "id": "...", "agentId": "sarah", ... } }
{ "type": "cost_update", "totalCost": 0.05, "totalTokens": { "input": 10000, "output": 2000 } }
{ "type": "round_complete" }
{ "type": "error", "error": "..." }
```

## Codebase Context Strategy
1. Always include: file tree (up to depth 5)
2. Always include: manifest files (package.json, go.mod, etc.)
3. Include: README if present
4. Include: top entry-point files (index.js, main.js, app.js, server.js)
5. Token budget: ~40K tokens max for codebase context
6. Truncation: files are truncated individually if too large

## Memory System
- Location: `backend/data/memory/{agentId}.json`
- Format: array of `{ id, content, timestamp }` entries
- Max: 50 entries per agent (rolling window)
- Integration: parsed from `<memory>...</memory>` tags in LLM responses
- Prompt injection: formatted list prepended to system prompt
