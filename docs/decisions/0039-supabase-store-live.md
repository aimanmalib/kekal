# ADR 0039: The live site runs on the Supabase Postgres store

- Status: accepted
- Date: 2026-11-29

## Context

ADR 0022 added a Postgres store behind the same async interface as SQLite, tested on a throwaway Postgres container, but the
live site stayed on SQLite (ADR 0034: "not switched on"). The web app and the keeper share the store: warranty metadata,
demo sessions, rate-limit counters and the keeper's last run.

## Decision

- The live web app and keeper run with `DATA_BACKEND=supabase`, connected to a hosted Supabase Postgres through its
  transaction pooler (port 6543, `prepare: false`, TLS required). The connection string is in the server environment only.
- The app's own migration code (`migratePostgres`, advisory lock, `schema_migrations`) created the tables, including the
  Postgres-only row-level-security file.
- The rows were copied from a consistent SQLite snapshot (`VACUUM INTO`), the containers were recreated with the new
  environment, and a second snapshot taken after the switch was copied again so nothing written in between was lost. Row
  counts matched on both sides.
- `/api/health` reports `dataBackend: "supabase"` and lists `supabase` in `features`.

## Consequences

- The store no longer lives on one host's disk; the web app and the keeper can run on different machines.
- Each store call now crosses the network (the pooler is in Tokyo): measured page times are on the measurements page.
- Undo: set `DATA_BACKEND=sqlite` (or remove the variable) and recreate the containers. The SQLite file is kept as it was
  at the switch; rows written to Postgres after that would need copying back.
