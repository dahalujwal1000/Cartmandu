## What and why

<!-- One concern per PR. Link the phase deliverable this belongs to. -->

## How to verify

## Checklist (AGENTS.md 12.2)

- [ ] One concern, under about 400 changed lines where possible
- [ ] Tests added or updated, and they pass locally (`make test`)
- [ ] `make lint` and type checks pass
- [ ] Migrations included and reversible; no edits to old migrations
- [ ] OpenAPI export and generated client updated if the API changed (`make openapi`)
- [ ] Docs, ADR or model card updated if behaviour or design changed
- [ ] No secrets, no real personal data, no large binaries
- [ ] Screenshots for UI changes (mobile width and desktop)

## Handoff note

<!-- What is left, and any risk. -->
