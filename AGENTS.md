# Agents working in this repo

Read `PLAN.md` first: architecture, hard rules, API contract, and which paths your task owns.

- Work only in your worktree (`.worktrees/<ID>`) on your task branch. Commit after every working step.
- No API keys are needed to build or run. Never open, print or commit `.env*` files or any secret.
- Write new code; the old repo `../agentic-commerce-template` is a read-only reference.
- Happy-path sanity check only. No test suites.
- Finish with a short report: what works (command + result line), what you could not do, files outside your paths
  you needed changed.
