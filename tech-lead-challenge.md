# Tech Challenge — Team Lead Engineering

Hi! Thanks for taking the time to work on this challenge. We're excited to see how you approach it.

This challenge is designed to show us how you think, build, and make decisions as an engineer and leader. There are no trick questions — just a real product to build that reflects the kind of work and thinking we value every day. Take your time within the given window, bring your best craft, and have fun with it.

---

## Context

You are stepping into the role of Team Lead Engineering at **TechFlow**, a B2B SaaS company with roughly 70 employees, currently in a growth phase aiming for sustainable profitability. You inherit a 7-person engineering team. We want a tool that simulates how your team would reason about and discuss any given codebase or technical challenge.

Your assignment: **build it.**

## The Assignment

Build an interactive **Dev Team Simulator** — a multi-agent system that models your engineering team as AI-powered personas. The system takes any local code repository as input and provides an interactive group chat where a human operator can ask questions, and the team personas discuss, debate, and collaborate toward answers.

This is not a toy or demo. The tool must produce genuinely useful output: accurate technical assessments, realistic plans and estimates, and meaningful identification of risks and constraints — all grounded in the actual codebase it is pointed at.

## Your Team

These are the 7 personas your system must model. **All 7 are mandatory.** Each agent must exhibit their described traits, strengths, and weaknesses during conversations. The personas are intentionally complex — that is part of the challenge.

### Sarah — Senior Developer (joined March 2024)

Top performer in the team, technically very strong. She has a tendency toward perfectionism, which also impacts her productivity. She recently asked for a raise — her last one was 1.5 years ago.

### Kai — Senior Developer (joined June 2025)

Very good, reliable developer. He has no leadership ambitions and prefers to work in deep focus. Consistently good productivity.

### Tom — Senior Developer (joined April 2021)

One of the longest-tenured team members with significant legacy knowledge. His performance has been notably below average for approximately 6 months. His code reviews are superficial and sometimes incorrect. He appears disengaged but insists "everything is fine."

### Lara — Mid-Level Developer (joined September 2024)

Engaged and developing well. Realistically still 1–2 years away from senior level. She needs more opportunities to "fail successfully" — to take on challenges where she can learn from mistakes in a safe environment.

### Jonas — Mid-Level Developer (joined February 2023)

Reliable, solid developer. He is risk-averse and dislikes working under pressure. He consistently requests more time for tasks, which results in lower overall productivity.

### Andreas — Mid-Level Developer (joined October 2025)

Very friendly and well-liked across the team. However, he delivers significantly below expectations: he requires extensive guidance and repeatedly makes the same mistakes. He is currently in his probation period.

### Nina — Junior Developer (joined December 2024)

Motivated and talented. She is becoming increasingly uncertain and insecure due to Tom's inconsistent and sometimes incorrect code reviews, which are affecting her confidence and growth.

## Requirements

**All requirements are mandatory.** Each one is numbered for clear reference and will be evaluated individually.

### A. Agent Personas

1. All 7 team personas are implemented as distinct AI agents.
2. Each agent's personality visibly shapes how they respond: Sarah pushes for thoroughness and high standards at the cost of speed. Tom gives superficial or disengaged input and avoids depth. Kai delivers focused, pragmatic assessments and stays out of drama. Jonas flags risks, argues for more conservative timelines, and resists pressure. Andreas asks basic questions and repeats mistakes that have already been addressed. Nina shows genuine technical potential but second-guesses herself and hedges under uncertainty. Lara engages enthusiastically and takes initiative, occasionally overreaching her current experience level.
3. Agents respond to each other in a sequential group discussion — they reference, agree with, challenge, or build on what previous agents said. A round of isolated, independent opinions is not a discussion.
4. Realistic team dynamics emerge from the persona interactions: Nina's confidence erodes when Tom gives shallow or incorrect input. Sarah's high standards create friction with Jonas's caution and Andreas's recurring gaps. Kai stays productive but disengages from unresolved conflict. These dynamics should arise naturally, not be scripted.
5. Discussions converge toward a consolidated outcome. When agents cannot reach agreement, the specific points of disagreement are explicitly surfaced rather than silently dropped.

### B. Codebase Analysis

6. The system accepts a path to any local folder or repository as input and works with arbitrary codebases — not just a single hardcoded demo project.
7. Agents read actual files from the repository and reference specific files, functions, or code sections by name in their discussions.
8. Agents reason about the project's structure, architecture, and technology stack — including dependency manifests (package.json, mix.exs, go.mod, Gemfile, requirements.txt, or equivalent).
9. All technical statements, assessments, plans, and estimates are grounded in what is actually in the codebase. Generic advice or plausible-sounding output that could apply to any project is not acceptable.

### C. Group Chat Interface

10. A chat interface where each agent has a visually distinct identity — immediately recognizable by name and at least one visual differentiator (color, avatar, or similar).
11. The human operator can send messages at any point during the conversation to ask questions, provide direction, correct misunderstandings, or resolve conflicts between agents. Agents incorporate human input into the ongoing discussion just as they respond to each other.
12. The UI displays a clear loading or thinking state while agent responses are being generated. Full token streaming is not required.
13. A running **token cost counter** is visible in the UI, showing the cumulative dollar cost of the current session, updated after each agent response.

### D. Discussion Quality

14. When asked, agents produce actionable plans: task breakdowns with sequencing, dependencies, and effort/timeline estimates tied to actual codebase complexity.
15. Agents proactively surface constraints, risks, open questions, and unknowns — without being explicitly asked to do so.
16. Personality-driven miscommunication and conflict emerge naturally from the persona traits. When discussions derail, human intervention resolves the conflict and agents adjust course accordingly.

### E. Technical Robustness

17. The application runs reliably without crashes, hangs, or unhandled errors during normal use.
18. LLM API calls handle failures gracefully: timeouts, rate limits, and transient errors are retried or surfaced cleanly without crashing the application.
19. The shared conversation state is managed correctly across asynchronous agent operations — no race conditions, no lost or duplicated messages, no corrupted thread state.

### F. Decision Log

20. A file named **`DECISIONS.md`** in the project root documents technology choices (language, framework, LLM provider, key libraries), architectural decisions, and trade-offs — each with their rationale. Non-obvious decisions are called out explicitly. The document must reflect genuine, iterative decision-making — not generated boilerplate.

### G. README

21. A **`README.md`** with complete setup instructions (dependencies, environment, API keys, prerequisites), how to point the system at a target repository, and how to start the application. A reviewer must be able to get the system running by following the README alone — no guesswork, no undocumented steps.

## Constraints

- **Time budget:** 4 hours of working time. You have 1 calendar week from receiving this challenge to submit your solution.
- **Technology:** Use whatever language, framework, and LLM provider(s) you see fit. Your choices are part of the evaluation.
- **LLM APIs:** Any provider is acceptable. The system must work reliably with your chosen provider(s). Include setup instructions for API keys in the README.
- **Target repository:** Use any repository of your choice to demonstrate the system. It can be public or your own. The system must be designed to work with *any* repository — not just the one used for the demo.

## Submission

Deliver a Git repository (GitHub, GitLab, or as an archive) containing:

- Complete, runnable source code
- `README.md` with setup and usage instructions
- `DECISIONS.md` with your decision log
- Any configuration files needed to run the system

---

We're looking forward to seeing your approach. If you have questions about the requirements, reach out — we're happy to clarify. Good luck!
