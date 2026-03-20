# Dev Team Simulator

This document records the key technical and architectural decisions made during development, with their rationale and trade-offs.

## Initial Plan and Research ~1 hour

**Setup**
- Given the 4 hour timeframe, I decided to let this project being built by Claude Code.
- I interpreted the task to build a Web-based Chat-System. This is a decision that I made in favor of portability and setup.
- As I am proficient with full-stack JS applications, I chose deliberately to built this in NodeJS + ReactJS.

**Agent System**
- I spent roughly 30 minutes on checking out how to build a multi-agent system. There were two options eventually in the short-list:
  - Build it from scratch using Claude/openAI/OLLAMA as LLM provider
  - Use OpenClaw as ready-to-extend system
- **Decision**
  - I could not get OpenClaw up and running within the first 15 minutes and this was what actually made the final decision for the LLM provider. (see Appendix on my remarks regarding OpenClaw)

## 1. MVP - ~1.5 hour
- The initial system constist of the core-architecture:
  1. Overall Setup
    - basic linting framework (eslint as the de-facto standard for Javascript)
    - basic testing framework (using vitest as it as a clear API and fast-execution)
  2. Frontend:
    - Startpage to retrieve repository-path
    - Web-Chat
  3. Backend:
    - Express-Setup to use Websockets
    - Naiive Orchestrator (simple array)
    - Agent-identities (immutable)
    - LLM-API usage including token-estimation
    - Static code analysis
- Each of those systems was built in a minimal version with defered expandabilty in mind. This decision was made to reduce complexity in Claude Code and to get a feeling what type of setup might already be "good enough" and where more iterations would be needed.
- I decided to base the backend on ExpressJS and Websockets. Both having their limitations in terms of speed, but neglectable in the amount this will be used. If it is used beyond 10k users simultaneously, this needs to be addressed.
- Decision was made against a proper database system in the background. This was mostly based on time-constraints and to keep the setup small. This has the obvious downside that a production-ready system would need e.g. a Redis Instance for caching and scalability, in addition a database system like Postgres or MongoDB could have been used to keep user-data safe.
- **LLM System**:
  - I used Antrophic Claude as single LLM agent-provider. As I was using Claude Code already and having an API key at-hand that sounded the easiest thing to go with from the beginnning. I neglegted to have an API layer inbetween to make switching LLM-providers easy. This decision was to reduce initial imlpentation time and complexity.
  - I used `claude-haiku-4-5` as default model. It keeps planner-driven multi-agent rounds affordable while still following persona and tool-use instructions well.
  - The challenge required the system to be robust against errors. As the vital part is the connection towards the LLMs, there is a retry-logic in-place with an exponential backoff strategy. This should be enough for most API-limit based errors.
  - Each agent receives one `user` message containing the full conversation transcript, rather than using the alternating `user/assistant` message format.
    - **Rationale:**
      - The Anthropic API requires alternating `user`/`assistant` messages. With 7+ agents, the conversation is a multi-party transcript — it doesn't map cleanly to a two-party alternating format.
      - The single-turn approach (system prompt = identity; user message = full transcript + turn prompt) is simpler, more reliable, and gives the model full context in a natural format.
      - It is slightly more expensive per token (the transcript is repeated for each agent), but this is worth the reliability gain.
- **Orchestrator**
  - As stated above, the initial MVP used a simple fixed array structure to iterate over all agents - boring but good to have something up-and-running fast.
- **Code Analysis**
  - Initially, the agents only needed to have a static code-base analysis to reason about the project.
- **HeroUI** was chosen as the UI framework. Mainly because it provides a modern, accessible component-library that look great in both dark and light mode with minimal configuration
  - **Trade-offs:**
    - HeroUI requires framer-motion as a peer dependency (adds ~50KB gzipped to the bundle)
    - HeroUI's tailwind plugin adds build-time complexity but is well-documented

## 2. Agent Memories ~ 0.5 hours
**Goal**: Implement basics for a long-term memory for agents to support behavioural change over time.

As a long-term goal, the agents should not behave in a static manner but actually "grow" with their history, learn from the human-operator/team lead and with the interaction with their "colleagues". This involved to include a reasoning-step within each turn of an agent.
- For readability and testing purpose, these memories where stored in a file. This would need to be moved to a proper database for scaled purposes.
- Memories are supposed to be short and only should cover behavioural pivots rather than factual information.

## 3. MCP Repo Analysis ~ 0.5 hours
**Goal**: Replace the static preloaded codebase context with agent-driven repo analysis tools.

In order to allow real usecase behaviour, the static codebase analysis was replaced with a more sophisticated implementation. An MCP server implementation alongside a `ripgrep` implementation was used. This allows the LLMs to access directly the file-system and to reason about these elments faster.

- The official MCP filesystem server provides a clean, read-only interface for listing directories, finding paths, and reading files
- Anthropic tool use fits naturally with the existing provider and lets the model request analysis as needed
- `ripgrep` fills the one important gap the filesystem server does not cover well: searching file contents
- **Trade-offs**:
  - More moving parts per turn: tool calls add latency and orchestration complexity
  - The backend now manages a repo-scoped MCP child process per loaded session
  - Content search depends on `rg` being installed on the backend machine
  - Agents can still waste tokens if they overuse tools or read too broadly

## 4. Human-operator interruption & Fixed Chat Shell Scrolling ~0.5 hours
**Goal**: Removal of quirks in the web-chat interaction.

This iteration started the real-life testing, identifying a scroll-behaviour which scrolled the entire screen, not only the chat-windows. This needed to be fixed.

Up until this point, it was not able to send messages while an agent-turn was running. This was not possible on the client, nor on the server. This needed to be reworked as it was a direct acceptance criteria in the challenge. The human operator can now send new messages at any point in time, which will lead to an interrupt of what a possibly-running agent is currently reasoning.

## 5. Rebalanced Agent Prompts Toward Shorter, Coarser Replies ~0.25 hours
**Goal**: Align agent-chat messages towards more human-like interactions.

Further interactive testing revealed that even the junior dev-agents (Nina) held a long monologue with many details - something a human in that scenario would not answer. The system prompts of the agents were altered to align better in how humans would answer in such cases.

## 6. Replaced Fixed Rounds With a Hidden Planner Agent ~0.25 hours
**Goal**: Adding a sophisticated agent planner to simulate better team dynamics.

The initial array-based orchestration was not enough to have a turn-based dynamic interactions. This needed to be replaced by an (invisible) orchestration agent. This agent decides after each message (human or agent):
  1. who is best suited to speak next in this exact context
  2. does that agent need to perform any code-analysis beforehand

THe decision to let the orchestration agent decided if more code-evidence is needed or not was deliberate to remove work-load (read "context") from the individual agents. This might be needed to change in upcoming iterations.
- Having one agent run before the next agent speaks has a toll on tokens, this needs to be evaluated further and adapted if it becomes too expensive.
- Planner quality matters: if it picks poorly or returns invalid JSON, the backend falls back to heuristic turn selection.

## 7. Logging, Cleanups, Agent-Refinments ~0.5 hours
**Goal**: Refining the current implementation with most-pressing issues.

- In this phase, a server-side logging mechanism was added to inspect agent behaviours more clearer.
- I found that memories were growing over time which could lead to a context-rod. Looking at the memories they were sometimes repetitive, hence a compacting phase was introduced.
- Re-using the possibility to add different models for different agents, the more advanced agent-personas (Senior Developers) received the more expensive and "most advanced" models, whereas the mid-level agents and juniors received less-capable models. This decision was made to make the conversation even more realistic, though needs to be evaluated over time.
- Top-level scripts in NPM were added and the `README.md` file was cleaned-up.

# Appendix

## OpenClaw
There is a wide range of feeling on OpenClaw online, whereas the concerns are mostly with permissions and their negative implications on a host-system. I still believe that - if handled correctly within a sandbox environment - this tool would have been a very nice fit for this type of application. Given the fact that there were [multiple errors](https://github.com/openclaw/openclaw/issues/15622) when trying to install/start it in a Docker-environment, which left already a bitter sweet taste in terms of security-risks, I decided to refrain from using it due to the time constraint.

## Time spent
In the interest of transparency, I acknowledge that the total time spent—including problem analysis, LLM research, planning, testing, and iterative development—ultimately exceeded the initial 4-hour timeframe. The cumulative effort amounted to short-of 5 hours.

## What I would have liked to do differently
Upon reflection, both the server and client implementations established a robust foundation, including initial testing frameworks. However, the project lacked a systematic evaluation of the interaction dynamics between the development team agents and the human operator. This gap led to numerous iterative chat sessions and some ad hoc decisions, such as selecting LLM models for specific agents. Incorporating a more structured, real-world scenario to assess agent-human interactions and experiment with various configurations—including prompt engineering—would have streamlined the process, improved reliability, and enabled more confident decision-making.

## Non-decisions (deliberate omissions)

| What we did NOT do | Why |
|---|---|
| Database for chat history | Per-session state in-memory is sufficient; adds no value for a single-operator tool |
| Authentication | Not in scope — this is a local developer tool |
| Message streaming | Adds complexity for marginal UX benefit; agent responses are rendered atomically |
| RAG / embeddings | On-demand tools solve the immediate grounding problem with less infrastructure; semantic retrieval can still be added later if repo scale demands it |
| Docker container | Useful for distribution but adds challenge to access local repositories, API key handling, ... |

