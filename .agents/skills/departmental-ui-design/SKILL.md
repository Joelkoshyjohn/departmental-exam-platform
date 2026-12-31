---
name: departmental-ui-design
description: Design or improve customer and administrator interfaces in the Departmental Exam Platform, including accessible motion, exam navigation and safe paper-level review workflows. Use for UI work in this repository.
---

# Departmental interface design

Preserve the public name **Departmental Exam Preparation Platform**. Read `frontend/AGENTS.md` and the relevant installed Next.js documentation. Use the sibling `frontend-design` and `motion-ref` skills when available.

## Visual language

Use navy `#102a5b`, blue `#2058bd`, ink `#10213c`, muted text `#526681`, canvas `#f6f9ff`, and white surfaces. Shared variables live in `frontend/app/globals.css`. Retain Manrope for English and Noto Sans Malayalam with Nirmala UI fallback; Malayalam needs natural letter spacing and generous line height. Use 4/8/12/16/24/32px spacing. Give headings hierarchy without uppercasing every label. Keep content left aligned and readable, with compact paper tables and restrained panel shadows. Preserve the original study photography; add original illustrations only when they explain a learning task.

Reuse `AuthCard`, `PasswordField`, `StudyLayout`, the admin shell, `study-panel`, button classes and status patterns before creating another component. Dense management belongs in a table with scoped headers and a keyboard-scrollable container; the entire mobile page must not overflow. Use consistent line icons, visible focus and comfortably sized controls. Empty and failed states should explain a next action; loading states must not invent counts or prices.

## Interaction and motion

Use CSS for feedback, with 180–250ms transitions for navigation/buttons and 300ms notification entry. Native dialogs provide focus containment, Escape dismissal and focus restoration. Animate opacity/transform rather than continuously measuring layout. Respect reduced motion globally, including smooth scrolling. Keep timed mock exams free from decorative motion; practice question changes may use a brief fade. Save feedback must reflect server confirmation.

## Platform-specific invariants

- Resolve examination IDs and subject IDs from the catalog; never link every examination to KSR. Account Test → KSR → Higher/Lower → year → paper → practice/mock must retain the selected subject.
- Display actual published sample counts and backend plan prices; use regular price when no offer is available. Distinguish absent data from zero.
- `admin/paper-review.tsx` uses `review/papers` and `papers/:id/review-action`. Keep validate, submit, independent approval and publish as explicit steps. Show success/failure/skipped results and a recoverable refresh path for unknown network outcomes.
- Unresolved questions cannot advance. Official deletions are retained and handled by existing scoring rules. Source evidence and independent review remain mandatory. Never weaken MFA, RBAC, CSRF, audit logging or immutable published versions for UI convenience.
- Do not publish real drafts, change prices, reimport papers or reset the database during design verification. Keep PostgreSQL on the existing SSH tunnel `127.0.0.1:15432`. Use the disposable-schema helpers for write tests.

## Verification and delivery

Run the app and inspect desktop and mobile screenshots, including keyboard navigation, Malayalam, loading/errors and reduced motion. Test authenticated journeys with isolated data. Run backend unit/integration tests, browser tests, frontend lint, both production builds, dependency audits and migration status as requested. Report blocked checks honestly. Do not include credentials, MFA setup secrets, private documents or real customer information in screenshots or commits. Preserve existing user edits and follow the user's Git delivery instruction.
