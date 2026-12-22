# Documentation Rules

Status: Decided
Last updated: 2026-12-22

## Principles

1. `documentation/` is the source of truth. Code follows docs, not the reverse.
2. One topic per file. Keep files small so agents can read them fully.
3. No duplication. Define a term once in `00-meta/glossary.md` and link to it.
4. Mark uncertainty explicitly with `TBD`. Never silently invent missing facts.
5. All files, code, comments, and commit messages are in English.

## File Header

Every file starts with:

```text
Status: Draft | Decided | Implemented | Superseded
Last updated: YYYY-MM-DD
```

## Lifecycle

- New idea: `Draft`.
- Team agreement: change to `Decided`, add entry to `05-architecture-decisions/decision-log.md`.
- Code merged that reflects the doc: change to `Implemented`.
- Replaced by a later decision: change to `Superseded` and name the replacement at
  the top. Keep superseded ADRs for history.
- A superseded or fully carried out plan or comparison may be removed once its
  valid content is in a current document (D-71). Point links to its last version
  in Git. Never remove ADRs, decision-log rows, or sprint reviews.
- A decision change adds a new dated row or ADR. Superseded rows stay in the
  log; never delete decision history.
- A `TBD` row blocks production implementation. A timeboxed spike may explore it
  under D-18; spike code is throwaway and is not merged as production.

## ADR Threshold

D-36 sets the threshold: use an ADR when a decision selects or changes the
stack, transport, an architecture boundary, a cross-component contract, or a
build/runtime interface constraint that changes how components are built or
interact. Link the ADR from the decision-log row.

Product rules stay in `02-game-domain/`, delivery decisions in
`06-development/roadmap.md` and `06-development/sprint-reviews.md`, and process
decisions in `06-development/workflow.md`. Product tuning, performance targets,
and privacy rules stay in their module documents and dated decision-log rows
unless they change an interface or stack choice. Do not create an ADR for every
product or process decision.

## Read-First Protocol for Agents

1. Read `documentation/README.md` (router).
2. Read `00-meta/documentation-rules.md` (this file) and `00-meta/glossary.md`.
3. Read the module file(s) for the task (see router table). Code tasks also
   need `06-development/architecture.md` and `06-development/protocol.md`.
4. Check `05-architecture-decisions/decision-log.md` for open `TBD` items.
5. Only then inspect code. If there is no code yet, check
   `06-development/roadmap.md` for the current milestone.

## Update-After Protocol for Agents

1. Implement the change in a focused way.
2. Update the relevant `documentation/` file(s) and bump `Last updated`.
3. If a decision changed, add a row to the decision log or a new ADR.
4. Never describe a planned feature as implemented unless code supports it.

## Hierarchy of Truth

1. `documentation/` files with status `Decided` or `Implemented`.
2. Code.
3. Chat or issue discussion.

If docs and code disagree, fix code or update docs with a dated decision — do not leave them inconsistent.
