# 0042. Ask Kekal: a public ElevenLabs voice agent that explains Kekal

Date: 2026-11-29 · Status: accepted

## Context

Kekal already uses ElevenLabs text to speech (Listen) and speech to text (Say the fault) inside the web app (ADR 0038).
Shop owners and buyers who meet Kekal for the first time ask the same questions: what happens if the shop closes, who
pays, do I need a wallet. The hackathon's ElevenLabs track lists "Deploy Agents" among its integration paths.

## Decision

- An ElevenLabs Conversational AI agent, "Ask Kekal", public at [https://elevenlabs.io/app/talk-to?agent_id=agent_6801m8jyss73efqsdptr3drmaz7q](https://elevenlabs.io/app/talk-to?agent_id=agent_6801m8jyss73efqsdptr3drmaz7q).
- It answers only from a knowledge document made of this README's Why, How it works, Status, Try it and Limits sections
  and the voice facts of ADR 0038; it says it does not know otherwise, gives no financial or legal advice, and says that
  Kekal is a devnet demo with no shop using it yet.
- English with Malay as a second language; a stock ElevenLabs voice (Sarah), never a cloned voice.
- Cost guard on the owner's plan: calls end after 180 seconds, at most 2 at once and 60 a day; no sign-in needed.
- The agent lives in the ElevenLabs account, not in this repository; it is created and changed through the ElevenLabs
  API.

## Consequences

- Three saved agent tests pass (an English and a Malay question about a shop that closes, and a question about which shops
  use Kekal), and one public call without an API key was answered correctly. A spoken call through a microphone has not
  been checked by ear.
- The knowledge document is a copy: when the README changes, the document has to be updated too.
- Undo: delete the agent and its knowledge document through the ElevenLabs API; the site does not depend on it.
