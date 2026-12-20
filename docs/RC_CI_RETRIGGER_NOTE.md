# Release candidate CI retrigger

This note records the owner's request to retrigger the release-candidate checks after the previous GitHub Actions runs failed before runner allocation.

- Branch: `release/ilam-shooting-rc-2026-12-20`
- Purpose: create a new branch commit so configured push workflows can be scheduled again.
- Scope: documentation only; no application code, database, production, or deployment configuration is changed.
- Required verification: inspect the new GitHub Actions run records and confirm that jobs receive runners and execute steps. A queued or failed-before-runner job is not a passing test.

<!-- CI retrigger check: 2026-12-20; documentation-only comment update. -->
