# Dev Team Simulator

A multi-agent system that models a 7-person engineering team as AI-powered personas. Point it at any local codebase and ask the team anything — they'll discuss, debate, and collaborate based on your actual code.

---

## Prerequisites

- **Node.js v24+** — check with `node --version`
  - [Installation Instructions](https://nodejs.org/en/download)
- **ripgrep (`rg`)**
  - [Installation Instructions](https://github.com/burntsushi/ripgrep?tab=readme-ov-file#installation)
- **Anthropic API key**
  - [Follow instructions to obtain API Key](https://www.merge.dev/blog/anthropic-api-key)

---

## Setup

### 0. Install Prerequsites (see above)

```bash
# install node v24
# install ripgrep
# obtain Anthropic API Key
```

### 1. Clone / extract the project

```bash
git clone https://github.com/germazing/dev-team-simulator.git
cd dev-team-simulator
```

### 2. Install dependencies

```bash
npm run build
```

### 3. Configure the API key

```bash
cd backend
cp .env.example .env
```

Edit `.env` and add your Anthropic API key:

```
ANTHROPIC_API_KEY=sk-ant-your-key-here
```

---

## Running the System

### Dev Environment
For dev environment (including auto-reload) you can run this directly from the terminal.

```bash
npm run dev
```

Expected output:
```
[backend]
[backend] > dev-team-simulator-backend@1.0.0 dev
[backend] > node --watch src/server.js
[backend]
[frontend]
[frontend] > dev-team-simulator-frontend@1.0.0 dev
[frontend] > vite
[frontend]
[frontend]
[frontend]   VITE v6.4.1  ready in 184 ms
[frontend]
[frontend]   ➜  Local:   http://localhost:5173/
[frontend]   ➜  Network: use --host to expose
```

Open [http://localhost:5173](http://localhost:5173) in your browser.

### Production Environment
For prod environment you can run this directly from the terminal.

```bash
npm run prod
```

Open [http://localhost:3001](http://localhost:3001) in your browser.

---

## Usage

### Pointing at a repository

1. In the browser, enter the **absolute path** to any local folder
2. Click **"Load Repository & Start Discussion"**
3. The backend will validate the path and start a read-only repo tool session for the agents

```
Examples:
  /Users/you/code/my-project
  ~/projects/api-server
  /home/user/repos/some-library
```

### Starting a discussion

Once the repository is loaded, type your question in the chat input and press **Enter** (or click **Send**).

The team will respond sequentially, seeing and reacting what each agent said before.

**Example questions:**
- "Are there any obvious security concerns?"
- "What would you refactor first?"

### Human-in-the-loop

You can send follow-up messages at any time — between rounds or while a round is in progress. If a message arrives mid-turn, the backend interrupts the active response, replans, and continues from your latest input. Agents incorporate your input into the ongoing discussion.

### Token cost tracking

A live cost counter is visible in the top bar. It shows the cumulative USD cost of the current session and total token usage. Hover over it for a breakdown.

---

## How Agents Respond

Each agent response is shaped by three components injected into every request:

1. **Fixed identity** — personality, work style, strengths, weaknesses (never changes)
2. **Long-term memory** — insights accumulated across sessions, stored in `backend/data/memory/{agentId}.json`
3. **Repository tools** — on-demand analysis tools the agent can call during its turn

Agents can grow their memory based on the recent conversation history. These are automatically saved and injected into future sessions. Like any real memory their are compacted over time.

### Repository analysis tools

Agents have to inspect the repository on demand using these tools:

- `repo_list_dir(path)` — list files/directories at a repo-relative path
- `repo_find_paths(path, pattern, excludePatterns?)` — glob-search for file or directory paths
- `repo_read_file(path, head?, tail?)` — read one text file, optionally bounded to first/last N lines
- `repo_read_many(paths)` — read a small batch of files in one go
- `repo_search_code(query, path?, glob?, maxResults?)` — search file contents with ripgrep

Tool usage is shown inline in the chat so you can see what each agent inspected before answering.

### Turn selection

A hidden planner chooses the next best agent based on the latest human message and the recent discussion. Replies are still generated one at a time, so each selected agent sees the latest conversation state before responding.

---

## Running Tests

```bash
npm run test
```

## Running the Linter

```bash
npm run lint
```

---

## Project Structure

```
dev-team-simulator/
├── package.json                        # Root: runs backend + frontend concurrently
│
├── backend/
│   ├── src/
│   │   ├── server.js                   # Entry point: Express HTTP + WebSocket server
│   │   │                               #   One ConversationOrchestrator per connection
│   │   │                               #   Routes: init → load repo, message → run round
│   │   │
│   │   ├── orchestrator/
│   │   │   ├── index.js                # ConversationOrchestrator — central coordinator
│   │   │   │                           #   Holds conversation history + cost tracking
│   │   │   │                           #   Queues rounds, handles mid-turn interrupts
│   │   │   └── planner.js              # Hidden LLM orchestrator — picks next agent
│   │   │                               #   Decides who speaks, what task they get
│   │   │                               #   Falls back to heuristics if LLM fails
│   │   │
│   │   ├── agents/
│   │   │   ├── identities.js           # 7 fixed agent personas (never changes at runtime)
│   │   │   │                           #   Each has: name, role, model override, system prompt
│   │   │   ├── runner.js               # Per-agent LLM execution
│   │   │   │                           #   Builds 3-layer prompt: identity + memory + tools
│   │   │   │                           #   Runs memory reflection as a 2nd LLM pass
│   │   │   └── memory.js               # Load/save agent memories from disk (JSON)
│   │   │
│   │   ├── llm/
│   │   │   └── client.js               # Anthropic SDK wrapper
│   │   │                               #   Retry logic (exponential backoff, 429/5xx)
│   │   │                               #   Tool-use loop (up to 6 rounds)
│   │   │                               #   Token + cost tracking per call
│   │   │
│   │   ├── codebase/
│   │   │   ├── analyzer.js             # Directory walker — builds repo context summary
│   │   │   │                           #   ASCII file tree, key file contents, entry points
│   │   │   └── tools.js                # MCP filesystem bridge — 5 repo analysis tools
│   │   │                               #   Agents call these live during their LLM turn
│   │   │
│   │   └── logging/
│   │       └── logger.js               # Structured logger (timestamps, levels)
│   │
│   ├── data/
│   │   └── memory/                     # Persisted agent memories (one JSON per agent)
│   │       ├── sarah.json
│   │       ├── kai.json
│   │       └── ...
│   │
│   └── tests/                          # Vitest unit + integration tests
│
└── frontend/
    └── src/
        ├── App.jsx                     # Top-level state + WebSocket event dispatcher
        │                               #   All global state lives here (messages, costs, etc.)
        ├── components/
        │   ├── ChatWindow.jsx          # Message list + input box
        │   ├── AgentPanel.jsx          # Sidebar: agent avatars + status
        │   ├── MessageBubble.jsx       # Individual message rendering
        │   ├── RepoLoader.jsx          # Path input + "Load Repository" button
        │   ├── ThinkingBubble.jsx      # Animated "agent is thinking" indicator
        │   └── TokenCounter.jsx        # Live cost + token display in header
        ├── hooks/
        │   ├── useWebSocket.js         # WS connection lifecycle + message dispatch
        │   └── useRecentRepos.js       # LocalStorage for recent repo paths
        └── config/
            └── agents.js              # Frontend visual config: colors, avatars, emojis
```

### Request flow

```
Browser                Backend                          Anthropic API
───────                ───────                          ─────────────
   │                      │                                   │
   │─── WebSocket ────────►│                                   │
   │    {type:'init',      │                                   │
   │     repoPath}         │──── analyzeRepository() ─────────►│
   │                       │     initializeRepoToolSession()   │
   │                       │◄────────────────────────────────  │
   │◄── repo_loaded ───────│                                   │
   │                       │                                   │
   │─── {type:'message'} ──►│                                   │
   │                       │── planNextAgent() ───────────────►│ (planner LLM)
   │                       │◄─ {agentId, task} ────────────── │
   │                       │                                   │
   │◄── thinking ──────────│                                   │
   │                       │── runAgent() ────────────────────►│ (agent LLM)
   │                       │   [system: identity+memory+tools] │
   │                       │   [user: transcript+assignment]   │
   │                       │◄─ tool_use: repo_read_file() ─── │
   │◄── tool_activity ─────│   executeAnthropicTool()         │
   │                       │──► tool_result ──────────────────►│
   │                       │◄─ final response ──────────────── │
   │◄── message ───────────│                                   │
   │◄── cost_update ───────│── reflectOnMemory() (2nd pass) ──►│
   │                       │◄─ memory learnings ───────────── │
   │                       │   save to data/memory/{id}.json   │
   │                       │                                   │
   │                       │   (repeat for next agent)         │
   │◄── round_complete ────│                                   │
```

---

## Configuration

### Changing the LLM model per agent

In `backend/src/agents/identities.js`, each agent has a `model` field:

```javascript
sarah: {
  model: null,  // null = use default (claude-haiku-4-5)
  // or:
  model: 'claude-opus-4-6',  // override for this agent
}
```

Available models: `claude-haiku-4-5`, `claude-sonnet-4-6`, `claude-opus-4-6`

### Repo analysis behavior

Agents inspect the repository live rather than receiving preloaded source context.

- Path inputs are repo-relative once a repository is loaded
- Tool access is read-only
- `repo_search_code` depends on `rg` being available on the backend machine

---

## Troubleshooting

**"Unable to connect to backend"**
- Make sure the backend is running: `cd backend && npm start`
- Check that port 3001 is not in use: `lsof -i :3001`

**"ANTHROPIC_API_KEY environment variable is not set"**
- Copy `.env.example` to `.env` and add your API key

**"Repository path not found"**
- Use an absolute path (starts with `/` on Mac/Linux)
- Verify the path exists: `ls /your/path`

**Agents give generic answers**
- The repository might not have loaded correctly. Check the backend terminal for errors.
- Try a repository with a `package.json`, `README.md`, or similar manifest file

**High costs**
- Each planner step and visible agent reply triggers another LLM call. The default model is already `claude-haiku-4-5`; reserve per-agent Sonnet or Opus overrides for cases where you want more reasoning depth.
- The token counter in the header shows live costs.
