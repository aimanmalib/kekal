// Read-aloud audio and spoken-claim text with their limits (ADR 0038). Each distinct text is generated once and kept
// on disk; only generations count against web.voice.dailyCap and perWarrantyDaily, so replaying a card is free.
// Supabase Storage (web.voice.storage), when configured, is a second cache between the disk and ElevenLabs, so a
// redeploy does not mean paying for the same audio again. A Storage hit counts against no limit.
import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { webConfig } from "../web-config";
import type { Lang } from "../i18n";
import { speak, transcribe, type VoiceConfig } from "./elevenlabs";
import type { VoiceStorage } from "./storage";

const DAY = 86_400;

export interface VoiceDeps {
  key: string | null;
  store: { hit(key: string, windowSecs: number, at: number): Promise<number> };
  cacheDir: string;
  now: number;
  fetch?: typeof fetch;
  cfg?: VoiceConfig;
  /** The second cache layer; absent or null when Storage is off. */
  storage?: VoiceStorage | null;
}

export type Failure = { ok: false; status: number; error: string; retryAfterSecs?: number };
/** `cached` is true for a disk or Storage hit; `storage` is true only for a Storage hit. */
export type AudioResult = { ok: true; audio: Uint8Array; cached: boolean; storage?: boolean } | Failure;
export type TextResult = { ok: true; text: string } | Failure;

const capped = (now: number): Failure => ({ ok: false, status: 429, error: "voice_cap", retryAfterSecs: DAY - (now % DAY) });

/** Hits both counters; false when either is over its limit. */
async function withinLimits(d: VoiceDeps, kind: "tts" | "stt", warranty: string, daily: number, perWarranty: number): Promise<boolean> {
  if ((await d.store.hit(`voice:${kind}`, DAY, d.now)) > daily) return false;
  return (await d.store.hit(`voice:${kind}:${warranty}`, DAY, d.now)) <= perWarranty;
}

const inflight = new Map<string, Promise<Uint8Array>>();
const lookups = new Map<string, Promise<Uint8Array | null>>();

/** Writes `audio` to `file` through a temporary name, so a reader never sees half a file. */
async function keep(file: string, cacheDir: string, audio: Uint8Array, now: number): Promise<void> {
  await mkdir(cacheDir, { recursive: true });
  const tmp = `${file}.${process.pid}.${now}.tmp`;
  await writeFile(tmp, audio);
  await rename(tmp, file);
}

/** The copy in Supabase Storage, also written to the disk cache (best effort); null on a miss. One lookup per file at a time. */
function fromStorage(file: string, storage: VoiceStorage, d: VoiceDeps): Promise<Uint8Array | null> {
  let job = lookups.get(file);
  if (!job) {
    job = (async () => {
      const audio = await storage.get(basename(file));
      if (audio) await keep(file, d.cacheDir, audio, d.now).catch((e: Error) => console.error("voice: keep stored audio", e.message));
      return audio;
    })().catch(() => null);
    lookups.set(file, job);
    void job.then(() => lookups.delete(file));
  }
  return job;
}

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
  if (!job && d.storage) {
    const stored = await fromStorage(file, d.storage, d);
    if (stored) return { ok: true, audio: stored, cached: true, storage: true };
    // A generation may have started while Storage was asked.
    job = inflight.get(file);
  }
  if (!job) {
    if (!(await withinLimits(d, "tts", warranty, cfg.dailyCap, cfg.perWarrantyDaily))) return capped(d.now);
    const key = d.key;
    const storage = d.storage;
    job = (async () => {
      const audio = await speak(text, lang, key, cfg, d.fetch);
      await keep(file, d.cacheDir, audio, d.now);
      // Not awaited: the listener does not wait for the upload, and put never throws.
      if (storage) void storage.put(basename(file), audio);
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
