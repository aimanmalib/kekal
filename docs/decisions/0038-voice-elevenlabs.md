# ADR 0038: Voice with ElevenLabs: the card read aloud and a spoken claim

- Status: accepted
- Date: 2026-11-29

## Context

Kekal's buyer has no wallet and may not read English well, or may not read small text on a phone at all: the product is a
warranty card for an air conditioner or a solar installation, bought by ordinary households. The plan (PRD 4.7) always had a
voice step; until now the live site had none (ADR 0034 listed ElevenLabs as not used).

## Decision

- **Listen.** `/w/[pda]` shows a "Listen" button. `GET /api/warranty/[pda]/voice?lang=en|ms` builds a short text from the
  live warranty (product, status, reserve or payout, next deadline) with the `voice.say.*` locale strings and has it read by
  a stock ElevenLabs voice (`eleven_multilingual_v2`, `language_code` set to `en` or `ms`). The text has no relative
  times, so it only changes when the warranty does; each distinct text is generated once and kept on disk
  (`web.voice.cacheDir`). Only generations count against `dailyCap` and `perWarrantyDaily`; replaying is free.
- **Say the fault.** The claim form shows "Say the fault". The browser records at most `maxClaimSecs`, sends it to
  `POST /api/warranty/[pda]/voice/claim`, and ElevenLabs speech to text (`scribe_v1`, `msa` or `eng`) returns the words.
  The holder checks and edits the text and files the claim the usual way: the signature on chain is always a tap, never
  the voice, and only a fingerprint of the text is recorded, as before. The recording is not kept by Kekal.
- **Stock voice only.** The app never uses a cloned voice: anyone can make the site speak.
- **Off by default.** Without the key named by `web.voice.keyEnv` in the server environment the buttons do not show and
  both routes answer 404. `/api/health` lists `elevenlabs` in `features` when the key is set.
- **Microphone.** The `Permissions-Policy` header now allows the microphone for this site only (`microphone=(self)`).

## Consequences

- A buyer can hear the card in Malay or English and describe a fault by speaking; both are labelled as an AI voice.
- The provider sees the read-aloud text and the spoken claim. The read-aloud text contains no personal data (product,
  amounts, dates); a spoken claim may, which the claim form says before recording.
- Cost is bounded by the two daily limits; a cache miss takes about a second.
- Undo: remove the key from the server environment; nothing else depends on voice.
