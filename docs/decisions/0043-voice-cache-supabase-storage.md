# 0043. The read-aloud audio cached in Supabase Storage

Date: 2026-11-29 · Status: accepted

## Context

Listen (ADR 0038) keeps each generated MP3 on the container's disk. A redeploy or a new container starts with an empty
cache, so the next listener waits for a new ElevenLabs generation and it counts against the daily limit again. The live
data already lives in Supabase (ADR 0039).

## Decision

- A second cache layer in Supabase Storage, a **private** bucket (`web.voice.storage`: bucket `kekal-voice`, timeout
  2.5 s), reached with plain `fetch` to the Storage REST API and the service role key, server side only
  (`apps/web/src/lib/voice/storage.ts`).
- Order: disk, then Storage, then ElevenLabs. A Storage hit is written back to disk and counts against no limit; a new
  generation is uploaded without making the listener wait. `x-voice-cache` says `hit`, `storage` or `miss`.
- Fail-safe: when Storage is not configured, times out or errors, the route behaves as before; it never throws.

## Consequences

- The web container needs `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` in its env file (outside the repository).
- The service role key is now in the web container; it grants no more than the Postgres connection string it already had.
- Undo: `web.voice.storage.enabled: false`, or remove the two env values.
