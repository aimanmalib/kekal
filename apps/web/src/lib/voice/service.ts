// Read-aloud audio and spoken-claim text with their limits (ADR 0038). Each distinct text is generated once and kept
// on disk; only generations count against web.voice.dailyCap and perWarrantyDaily, so replaying a card is free.
import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { webConfig } from "../web-config";
import type { Lang } from "../i18n";
import { speak, transcribe, type VoiceConfig } from "./elevenlabs";

const DAY = 86_400;

export interface VoiceDeps {
  key: string | null;
  store: { hit(key: string, windowSecs: number, at: number): Promise<number> };
  cacheDir: string;
  now: number;
  fetch?: typeof fetch;
  cfg?: VoiceConfig;
}

export type Failure = { ok: false; status: number; error: string; retryAfterSecs?: number };
export type AudioResult = { ok: true; audio: Uint8Array; cached: boolean } | Failure;
export type TextResult = { ok: true; text: string } | Failure;

const capped = (now: number): Failure => ({ ok: false, status: 429, error: "voice_cap", retryAfterSecs: DAY - (now % DAY) });

/** Hits both counters; false when either is over its limit. */
async function withinLimits(d: VoiceDeps, kind: "tts" | "stt", warranty: string, daily: number, perWarranty: number): Promise<boolean> {
  if ((await d.store.hit(`voice:${kind}`, DAY, d.now)) > daily) return false;
  return (await d.store.hit(`voice:${kind}:${warranty}`, DAY, d.now)) <= perWarranty;
}

const inflight = new Map<string, Promise<Uint8Array>>();

/** Where generated audio is kept: KEKAL_VOICE_CACHE_DIR (the image points it at the data volume), else web.voice.cacheDir under `cwd`. */
export function voiceCacheDir(env: Record<string, string | undefined> = process.env, cwd: string = process.cwd()): string {
  return env.KEKAL_VOICE_CACHE_DIR?.trim() || join(cwd, webConfig.voice.cacheDir);
}

export function audioFile(cacheDir: string, text: string, lang: Lang, cfg: VoiceConfig = webConfig.voice): string {
  const hash = createHash("sha256").update([cfg.voiceId, cfg.ttsModel, cfg.outputFormat, lang, text].join("\n")).digest("hex");
  return join(cacheDir, `${hash}.mp3`);
}

export async function statusAudio(warranty: string, text: string, lang: Lang, d: VoiceDeps): Promise<AudioResult> {
  const cfg = d.cfg ?? webConfig.voice;
  if (!d.key) return { ok: false, status: 404, error: "voice_off" };
  if (text.length > cfg.maxChars) return { ok: false, status: 422, error: "voice_too_long" };
  const file = audioFile(d.cacheDir, text, lang, cfg);
  try {
    return { ok: true, audio: new Uint8Array(await readFile(file)), cached: true };
  } catch {
    // not generated yet
  }
  let job = inflight.get(file);
  if (!job) {
    if (!(await withinLimits(d, "tts", warranty, cfg.dailyCap, cfg.perWarrantyDaily))) return capped(d.now);
    const key = d.key;
    job = (async () => {
      const audio = await speak(text, lang, key, cfg, d.fetch);
      await mkdir(d.cacheDir, { recursive: true });
      const tmp = `${file}.${process.pid}.${d.now}.tmp`;
      await writeFile(tmp, audio);
      await rename(tmp, file);
      return audio;
    })();
    inflight.set(file, job);
    job.then(
      () => inflight.delete(file),
      () => inflight.delete(file),
    );
  }
  try {
    return { ok: true, audio: await job, cached: false };
  } catch (e) {
    console.error("voice: read aloud", (e as Error).message);
    return { ok: false, status: 502, error: "voice_failed" };
  }
}

export async function claimText(warranty: string, audio: Blob, lang: Lang, d: VoiceDeps): Promise<TextResult> {
  const cfg = d.cfg ?? webConfig.voice;
  if (!d.key) return { ok: false, status: 404, error: "voice_off" };
  if (audio.size === 0) return { ok: false, status: 400, error: "voice_empty" };
  if (audio.size > cfg.maxClaimBytes) return { ok: false, status: 413, error: "voice_too_big" };
  if (!(await withinLimits(d, "stt", warranty, cfg.transcribeDailyCap, cfg.transcribePerWarrantyDaily))) return capped(d.now);
  try {
    const text = await transcribe(audio, lang, d.key, cfg, d.fetch);
    return { ok: true, text: text.slice(0, webConfig.warrantyPage.claimMaxChars) };
  } catch (e) {
    console.error("voice: spoken claim", (e as Error).message);
    return { ok: false, status: 502, error: "voice_failed" };
  }
}
