# Departmental Exam Platform guidance

For UI work, use [.agents/skills/departmental-ui-design/SKILL.md](.agents/skills/departmental-ui-design/SKILL.md). It defines the shared visual language, accessible motion, examination navigation and paper-review safety requirements. Also follow the existing instructions in `frontend/AGENTS.md` when changing the frontend.

Keep the existing PostgreSQL connection through the SSH tunnel at `127.0.0.1:15432`. Use disposable test schemas for write verification. Never reset the shared database, reimport existing papers, publish real drafts as a test, change configured prices without instruction, or commit secrets.
