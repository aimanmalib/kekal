# ADR 0036: Demo narration in the builder's own voice (an AI clone), with a music bed

- Status: accepted
- Date: 2026-11-29

## Context

The demo video was narrated by a stock synthetic voice (ADR 0019, ADR 0035). The script is written in the first person:
"I write the software for a small solar shop in Malaysia", "I am a solo builder in Malaysia". Read by a stock voice, the
"I" in the video was not the person who built Kekal. The video was also quiet between lines: about a fifth of it had no
narration for 1.5 s or more, and nothing else was playing.

## Decision

- **The twelve lines are read by an AI clone of the builder's own voice** (ElevenLabs instant voice clone, made from his
  recordings in his own account; model `eleven_v3`, English). The voice is synthetic and the video says so: the first label
  reads "Voice: Aiman (AI clone)" and the closing card names the clone and the music. Each line was transcribed back
  (ElevenLabs Scribe) and compared with the script; one line where "shop's" was heard as "shorts" was generated again.
- **The clone's audio is not in this repository**: a voice is biometric data. The cut reads any narration folder in the
  format `scripts/video/narrate.py` writes (`narration.json` plus one file per line), so a recorded human voice can still
  replace it without touching the footage.
- **The cut is retimed to the new line lengths.** Each line keeps its place against the pictures, the gaps between lines
  keep their length, and each scene shrinks or grows by the change in the lines it carries; scenes whose last moment
  matters (the payout, the dormant path, the test total) lose footage at their start, the others at their end. The clone
  reads 7 s faster in total, so the video goes from 100.3 s to 93.3 s. No scene, clip or label changes otherwise.
- **Music**: "Happy Beats / Business Moves Vol. 11" by Sascha Ende, ende.app (CC BY 4.0), from the first scene of the
  product at work ("Kekal keeps it") to the end, faded in and out, about 14 dB under the voice and pressed down further
  while a line plays. The whole mix is normalised to -16.5 LUFS integrated, true peak at most -2 dBTP.

## Consequences

The voice in the video is the voice of the person named in the README and on the submission, still labelled as AI.
Cutting the video again needs the clone's narration folder, which lives outside the repository; `demo-cut.json` records
the line lengths it was timed against, and the build refuses a voice whose lines differ.
