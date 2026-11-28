// ElevenLabs over fetch (ADR 0038): text to speech for the read-aloud card, speech to text for a spoken claim.
// The key comes from the server environment only (web.voice.keyEnv); this module is never imported by a client page.
import { webConfig } from "../web-config";
import type { Lang } from "../i18n";

export type VoiceConfig = typeof webConfig.voice;

export class VoiceError extends Error {
  constructor(
    readonly kind: "upstream" | "empty",
    message: string,
  ) {
    super(message);
  }
}

/** The API key, or null when voice is off in this deployment. */
export function voiceKey(env: Record<string, string | undefined> = process.env, cfg: VoiceConfig = webConfig.voice): string | null {
  const k = env[cfg.keyEnv]?.trim();
  return k ? k : null;
}

/** MP3 bytes of `text` read by the configured stock voice in `lang`. */
export async function speak(text: string, lang: Lang, key: string, cfg: VoiceConfig = webConfig.voice, f: typeof fetch = fetch): Promise<Uint8Array> {
  const url = `${cfg.apiBase}/v1/text-to-speech/${encodeURIComponent(cfg.voiceId)}?output_format=${encodeURIComponent(cfg.outputFormat)}`;
  const res = await f(url, {
    method: "POST",
    headers: { "xi-api-key": key, "content-type": "application/json", accept: "audio/mpeg" },
    body: JSON.stringify({ text, model_id: cfg.ttsModel, language_code: (cfg.languageCodes as Record<string, string>)[lang] ?? lang }),
    signal: AbortSignal.timeout(cfg.timeoutSecs * 1000),
  });
  if (!res.ok) throw new VoiceError("upstream", `text to speech answered HTTP ${res.status}`);
  const audio = new Uint8Array(await res.arrayBuffer());
  if (audio.byteLength === 0) throw new VoiceError("empty", "text to speech returned no audio");
  return audio;
}

/** The words in a recorded claim, as text the holder checks before sending. */
export async function transcribe(audio: Blob, lang: Lang, key: string, cfg: VoiceConfig = webConfig.voice, f: typeof fetch = fetch): Promise<string> {
  const form = new FormData();
  form.set("model_id", cfg.sttModel);
  form.set("language_code", (cfg.sttLanguageCodes as Record<string, string>)[lang] ?? lang);
  form.set("tag_audio_events", "false");
  form.set("file", audio, "claim");
  const res = await f(`${cfg.apiBase}/v1/speech-to-text`, {
    method: "POST",
    headers: { "xi-api-key": key },
    body: form,
    signal: AbortSignal.timeout(cfg.timeoutSecs * 1000),
  });
  if (!res.ok) throw new VoiceError("upstream", `speech to text answered HTTP ${res.status}`);
  const text = String(((await res.json()) as { text?: unknown }).text ?? "").trim();
  if (!text) throw new VoiceError("empty", "no words were heard");
  return text;
}
