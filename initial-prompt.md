Read AGENTS.md file first!

You are an expert Staff+ Engineer and Engineering Manager with strong experience in building AI systems, multi-agent architectures, and developer tools.
Your task is to DESIGN and IMPLEMENT (conceptually and with code where relevant) a production-quality system based on the following challenge.
You should think step-by-step, make pragmatic engineering decisions, and balance speed vs quality given constraints.

You must build this system in an iterative and modular way. This will ensure to always have a running version ready and each part/module of this system can be replaced/extended with every new iteration.

---

# GOAL

Design and implement an **interactive Dev Team Simulator**:

A multi-agent system where:
- Each agent represents a team member (with personality, strengths, weaknesses)
- The system ingests ANY local code repository
- Agents collaboratively discuss technical questions in a **group chat format**
- Output must be **useful, realistic, and grounded in the actual codebase**

This is NOT a toy. The system must produce:
- Real technical insights
- Realistic plans and estimates
- Concrete risks and constraints

## Agent Personas

The system must be built to allow multiple agents with different personalities (identities) to co-exist. Each agent can use a different LLM provider and model in the background which is defined in their identity.
- Each agent consists of a default setup in the identity which is fixed throughout lifetime.
- Each agent must have the ability to "grow" through interactions with their human operator and with the other agents. The agent can reason about each interaction and choose to add this reasoning to their long-term memory.
- Each agent must incorporate their initial identity as well as their long-term memory for each response.

# HARD REQUIREMENTS

## 0. Modular System

- The system must be built iteratively with a modular setup.
- This allows to mock certain parts in the beginning and iterate over each part individually
- For example, code analysis can be simply returning an empty file at the beginning and afterwards being replaced with a more sophisticated implementation

## A. Agent System

- Each persona must behave distinctly and consistently#
- Each agent MUST respond in a human-like fashion
- Agents MUST interact with each other (not just independent answers)
- Conversations must:
  - Reference previous messages
  - Include agreement, disagreement, debate
- Realistic team dynamics MUST emerge naturally
- Discussions MUST converge OR explicitly highlight disagreements

## B. Codebase Awareness
- System must accept ANY local repository path
- Agents must:
  - Read real files
  - Reference specific files/functions
  - Understand architecture and dependencies
- NO generic answers — everything must be grounded in the code

## C. Interface (conceptual or implemented)
- Group chat UI (or clearly described architecture)
- Distinct identity per agent
- Human-in-the-loop interaction supported
- Show:
  - Loading/thinking state
  - Token cost tracking

## D. Output Quality
Agents must:
- Produce actionable plans (tasks, dependencies, estimates)
- Identify risks and unknowns proactively
- Exhibit personality-driven conflict and misalignment

## E. Technical Design
- System must be robust:
  - Handle LLM failures (timeouts, retries)
  - Avoid race conditions in async agent interactions
  - Maintain consistent shared conversation state

## F. Documentation
You must produce:

### 1. DECISIONS.md
Explain:
- Tech stack choices
- Architecture decisions
- Trade-offs
- Why each decision was made

### 2. README.md
Include:
- Setup instructions
- How to run the system
- How to point it to a repo
- Required dependencies and API keys

# YOUR TASK

Produce a COMPLETE solution including:

## 1. System Architecture
- High-level design
- Components (agents, orchestrator, memory, code ingestion)
- Data flow

## 2. Agent Design
- Prompting strategy for personas
- How personality is enforced
- How agents interact (turn-taking, memory, conflict handling)

## 3. Codebase Analysis Strategy
- How repo is parsed
- How relevant context is retrieved (RAG, embeddings, etc.)

## 4. Multi-Agent Orchestration
- How discussion is coordinated
- How convergence is achieved
- How human input is injected

## 5. Example Interaction
Show a realistic sample conversation between agents analyzing a codebase

## 6. Implementation (important)
Provide:
- Key code snippets OR full implementation (preferred)
- Focus on:
  - Agent loop
  - State management
  - Tooling for repo access

## 7. DECISIONS.md (inline)

## 8. README.md (inline)

---

# STYLE

- Be concrete, not abstract
- Prefer practical solutions over theoretical ones
- Make reasonable assumptions when needed
- Clearly explain trade-offs
- Avoid unnecessary complexity
- Write a PLAN first, write it down into PLAN.md and follow this plan accordingly, re-read the PLAN.md file from time to time

---

# OUTPUT FORMAT

Structure your answer exactly like this:

1. Architecture
2. Agent Design
3. Codebase Analysis
4. Orchestration
5. Example Conversation
6. Implementation
7. DECISIONS.md
8. README.md

---

Begin.